import * as THREE from 'three';
import { powertrainFor } from '../physics/powertrain-profile';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CAR } from '../config';
import { getVehicleById, loadSelectedVehicleId, type BodyStyle, type VehicleSpec } from './vehicles';

export interface CarVisual {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  dims: { width: number; height: number; length: number };
  setColor(color: string): void;
  setBraking(braking: boolean): void;
  setHeadlights?(on: boolean): void;
  setReversing?(on: boolean): void;
  dispose(): void;
}

export function resolveAssetUrl(rel: string): string {
  const base = import.meta.env?.BASE_URL || '/';
  return `${base.endsWith('/') ? base : base + '/'}${rel.replace(/^\/+/, '')}`;
}

type Pt = [number, number];



/** Rounded-rectangle cross-section in the X/Y plane. */
function sectionRing(halfW: number, yLow: number, yHigh: number, r: number, seg = 14): Pt[] {
  const pts: Pt[] = [];
  const rr = Math.min(r, halfW * 0.9, (yHigh - yLow) * 0.45);
  const corners: Array<[number, number, number]> = [
    [halfW - rr, yHigh - rr, Math.PI / 2],
    [-(halfW - rr), yHigh - rr, Math.PI],
    [-(halfW - rr), yLow + rr, -Math.PI / 2],
    [halfW - rr, yLow + rr, 0],
  ];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= seg / 4; i++) {
      const a = a0 + (i / (seg / 4)) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
  }
  return pts;
}

function loftHull(slices: Array<{ z: number; hw: number; yl: number; yh: number; r: number }>): THREE.BufferGeometry {
  const rings = slices.map((s) => ({ z: s.z, ring: sectionRing(s.hw, s.yl, s.yh, s.r) }));
  const n = rings[0].ring.length;
  const positions: number[] = [];
  for (const { z, ring } of rings) for (const [x, y] of ring) positions.push(x, y, z);
  const indices: number[] = [];
  for (let sIdx = 0; sIdx < rings.length - 1; sIdx++) {
    for (let i = 0; i < n; i++) {
      const a = sIdx * n + i;
      const b = sIdx * n + ((i + 1) % n);
      const c = (sIdx + 1) * n + i;
      const d = (sIdx + 1) * n + ((i + 1) % n);
      indices.push(a, c, b, b, c, d);
    }
  }
  const first = 0;
  const last = (rings.length - 1) * n;
  const c0i = positions.length / 3;
  positions.push(0, (slices[0].yl + slices[0].yh) / 2, slices[0].z);
  const c1i = positions.length / 3;
  const lastSlice = slices[slices.length - 1];
  positions.push(0, (lastSlice.yl + lastSlice.yh) / 2, lastSlice.z);
  for (let i = 0; i < n; i++) {
    indices.push(c0i, first + ((i + 1) % n), first + i);
    indices.push(c1i, last + i, last + ((i + 1) % n));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function bodyHull(style: BodyStyle, L: number, W: number, H: number, y0: number): THREE.BufferGeometry {
  const belt = y0 + H * (style === 'suv' || style === 'boxy4x4' || style === 'mpv' ? 0.62 : 0.5);
  const nose = style === 'supercar' ? 0.38 : style === 'classic' ? 0.62 : 0.5;
  const tail = style === 'hatch' ? 0.58 : style === 'boxy4x4' ? 0.95 : 0.66;
  const slices: Array<{ z: number; hw: number; yl: number; yh: number; r: number }> = [];
  const SEG = 9;
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG;
    const z = -L * 0.5 + t * L;
    const frontT = Math.max(0, (t - 0.62) / 0.38);
    const rearT = Math.max(0, (0.32 - t) / 0.32);
    const taperF = style === 'supercar' ? 0.72 : style === 'boxy4x4' ? 0.94 : 0.82;
    const taperR = style === 'boxy4x4' ? 0.96 : 0.86;
    const hw = (W / 2) * (1 - frontT ** 1.8 * (1 - taperF)) * (1 - rearT ** 1.6 * (1 - taperR));
    const yl = y0 + (frontT > 0.5 ? (frontT - 0.5) * 0.1 : 0);
    const yh = belt - frontT ** 2 * nose * 0.16 + rearT ** 2 * (1 - tail) * 0.06;
    slices.push({ z, hw: Math.max(0.18, hw), yl, yh, r: style === 'supercar' ? 0.16 : 0.12 });
  }
  return loftHull(slices);
}

function cabinHull(style: BodyStyle, L: number, W: number, H: number, y0: number): THREE.BufferGeometry {
  const belt = y0 + H * (style === 'suv' || style === 'boxy4x4' || style === 'mpv' ? 0.62 : 0.5);
  const roof = y0 + H * 0.96;
  const zStart = style === 'boxy4x4' || style === 'mpv' ? -L * 0.42 : -L * 0.34;
  const zEnd = style === 'sedan' ? L * 0.14 : style === 'hatch' ? L * 0.1 : L * 0.08;
  const slices: Array<{ z: number; hw: number; yl: number; yh: number; r: number }> = [];
  const SEG = 7;
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG;
    const z = zStart + t * (zEnd - zStart);
    const rake = Math.sin(t * Math.PI);
    const hw = (W / 2) * (0.86 - 0.1 * (1 - rake));
    const yh = belt + (roof - belt) * (0.25 + 0.75 * rake ** 0.65);
    slices.push({ z, hw: Math.max(0.15, hw), yl: belt - 0.02, yh, r: 0.1 });
  }
  return loftHull(slices);
}

function spokeWheel(radius: number, width: number, rimColor: number): THREE.Group {
  const wheel = new THREE.Group();
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 30, 1),
    new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.92, metalness: 0.02 }),
  );
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  wheel.add(tire);

  const shoulder = new THREE.TorusGeometry(radius * 0.86, width * 0.16, 10, 30);
  shoulder.rotateY(Math.PI / 2);
  for (const s of [-1, 1]) {
    const sh = new THREE.Mesh(
      shoulder,
      new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.85 }),
    );
    sh.position.x = s * width * 0.4;
    wheel.add(sh);
  }

  const rimMat = new THREE.MeshStandardMaterial({ color: rimColor, roughness: 0.26, metalness: 0.92 });
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.66, radius * 0.66, width * 0.9, 24), rimMat);
  barrel.rotation.z = Math.PI / 2;
  wheel.add(barrel);

  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.52, radius * 0.52, width * 0.2, 22),
    new THREE.MeshStandardMaterial({ color: 0x7d848c, roughness: 0.42, metalness: 0.8 }),
  );
  disc.rotation.z = Math.PI / 2;
  wheel.add(disc);

  const caliper = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.42, radius * 0.42, radius * 0.3),
    new THREE.MeshStandardMaterial({ color: 0xb42318, roughness: 0.4, metalness: 0.4 }),
  );
  caliper.position.set(0, radius * 0.4, radius * 0.32);
  wheel.add(caliper);

  const spokeMat = new THREE.BoxGeometry(0.05, radius * 1.72, 0.035);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      for (const offset of [-0.09, 0.09]) {
        const s = new THREE.Mesh(spokeMat, rimMat);
        s.position.set(side * (width * 0.44), 0, offset);
        s.rotation.x = (i * Math.PI) / 5;
        wheel.add(s);
      }
    }
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.2, radius * 0.2, 0.03, 18),
      new THREE.MeshStandardMaterial({ color: 0x0d1013, roughness: 0.25, metalness: 0.9 }),
    );
    cap.rotation.z = Math.PI / 2;
    cap.position.x = side * width * 0.46;
    wheel.add(cap);
  }
  return wheel;
}

export function buildCar(color: string, vehicleId?: string): CarVisual {
  const spec: VehicleSpec = getVehicleById(vehicleId ?? loadSelectedVehicleId());
  const d = spec.dims;
  const group = new THREE.Group();
  group.name = `car-${spec.id}`;

  let paint = color;
  let braking = false;
  let disposed = false;
  const paintMats = new Set<THREE.MeshStandardMaterial>();
  const brakeMats = new Set<THREE.MeshStandardMaterial>();

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paint,
    roughness: spec.style === 'classic' ? 0.32 : 0.2,
    metalness: spec.style === 'classic' ? 0.35 : 0.66,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
  });
  paintMats.add(paintMat);
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.55, metalness: 0.3 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc9d2dc, roughness: 0.16, metalness: 0.95 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0c141c,
    roughness: 0.06,
    metalness: 0.4,
    transparent: true,
    opacity: 0.82,
    clearcoat: 1,
  });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d6, emissiveIntensity: 1.25, roughness: 0.12 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x8f1515, emissive: 0xd01c16, emissiveIntensity: 0.5, roughness: 0.24 });
  const drlMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdbeafe, emissiveIntensity: 1.1 });
  const reverseMat = new THREE.MeshStandardMaterial({ color: 0xa9aab0, emissive: 0xe8efff, emissiveIntensity: 0 });
  brakeMats.add(tailMat);

  const W = d.width;
  const L = d.length;
  const y0 = d.clearance;

  const shell = new THREE.Group();
  shell.name = 'car-body';

  // main painted hull (lofted rounded cross-sections, tapering nose and tail)
  const body = new THREE.Mesh(bodyHull(spec.style, L, W, d.height, y0), paintMat);
  body.castShadow = true;
  body.receiveShadow = true;
  shell.add(body);

  // greenhouse: tapered glass hull, narrower than the body
  const cabinGeo = cabinHull(spec.style, L, W, d.height, y0);
  const cabin = new THREE.Mesh(cabinGeo, glassMat);
  cabin.castShadow = true;
  shell.add(cabin);
  const cabinBox = new THREE.Box3().setFromBufferAttribute(cabinGeo.attributes.position as THREE.BufferAttribute);
  const cabinLen = Math.max(0.6, cabinBox.max.z - cabinBox.min.z);
  const cabinZ = (cabinBox.max.z + cabinBox.min.z) / 2;
  const beltY = y0 + d.height * (spec.style === 'suv' || spec.style === 'boxy4x4' || spec.style === 'mpv' ? 0.62 : 0.5);
  const roofY = y0 + d.height * 0.96;

  // pillars
  const pillarMat = spec.style === 'coupe' || spec.style === 'supercar' ? trimMat : paintMat;
  for (const sx of [-1, 1]) {
    for (const pz of [-cabinLen * 0.46, cabinLen * 0.44]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.055, roofY - beltY, 0.09), pillarMat);
      pillar.position.set(sx * W * 0.4, (beltY + roofY) / 2, cabinZ + pz);
      shell.add(pillar);
    }
  }
  // roof panel
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W * 0.66, 0.045, cabinLen * 0.62), pillarMat);
  roof.position.set(0, roofY, cabinZ - cabinLen * 0.02);
  roof.castShadow = true;
  shell.add(roof);

  // Explicit front / rear glazing planes and C-pillars (reads as a car from every angle)
  const roofPanelY = y0 + d.height * 0.945;
  const glassH = (roofPanelY - beltY) * 0.92;
  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(W * 0.68, glassH, 0.04), glassMat);
  rearGlass.position.set(0, beltY + glassH * 0.5, cabinZ - cabinLen * 0.4);
  rearGlass.rotation.x = THREE.MathUtils.degToRad(spec.style === 'sedan' ? 26 : 18);
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(W * 0.7, glassH, 0.04), glassMat);
  frontGlass.position.set(0, beltY + glassH * 0.5, cabinZ + cabinLen * 0.4);
  frontGlass.rotation.x = THREE.MathUtils.degToRad(-30);
  shell.add(rearGlass, frontGlass);
  for (const sx of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.07, glassH, cabinLen * 0.44), paintMat);
    c.position.set(sx * W * 0.34, beltY + glassH * 0.5, cabinZ - cabinLen * 0.16);
    shell.add(c);
  }
  // Rear hatch / boot shoulder so the tail is not a flat slab
  const hatch = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, d.height * 0.1, L * 0.16), paintMat);
  hatch.position.set(0, beltY - 0.02, -L * 0.42);
  hatch.rotation.x = THREE.MathUtils.degToRad(spec.style === 'sedan' ? -4 : -13);
  shell.add(hatch);

  // sills, bumpers, splitter, diffuser
  for (const sx of [-1, 1]) {
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, L * 0.5), trimMat);
    sill.position.set(sx * W * 0.49, y0 + 0.07, 0);
    shell.add(sill);
    const mirrorArm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.035, 0.05), trimMat);
    mirrorArm.position.set(sx * W * 0.49, beltY + 0.02, L * 0.1);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.075, 0.14), paintMat);
    mirror.position.set(sx * W * 0.55, beltY + 0.04, L * 0.09);
    mirror.castShadow = true;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.03, 0.13), chromeMat);
    handle.position.set(sx * W * 0.5, beltY - 0.1, -L * 0.02);
    shell.add(mirrorArm, mirror, handle);
  }
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(W * 0.96, 0.07, 0.2), trimMat);
  splitter.position.set(0, y0 + 0.02, L * 0.49);
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, 0.08, 0.16), trimMat);
  diffuser.position.set(0, y0 + 0.04, -L * 0.49);
  shell.add(splitter, diffuser);

  // grille
  const grilleY = y0 + d.height * 0.3;
  const grille = new THREE.Mesh(new THREE.BoxGeometry(W * 0.44, d.height * 0.15, 0.05), trimMat);
  grille.position.set(0, grilleY, L * 0.492);
  shell.add(grille);
  if (spec.style === 'classic' || spec.style === 'boxy4x4') {
    for (let i = -2; i <= 2; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.035, d.height * 0.13, 0.06), chromeMat);
      bar.position.set(i * W * 0.075, grilleY, L * 0.497);
      shell.add(bar);
    }
  } else {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.46, 0.025, 0.06), chromeMat);
    bar.position.set(0, grilleY + d.height * 0.06, L * 0.497);
    shell.add(bar);
  }

  // lamps
  const lampY = y0 + d.height * 0.38;
  for (const sx of [-1, 1]) {
    if (spec.style === 'classic' || spec.style === 'boxy4x4') {
      const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 22), chromeMat);
      bezel.rotation.x = Math.PI / 2;
      bezel.position.set(sx * W * 0.33, lampY, L * 0.49);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.07, 22), headMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(sx * W * 0.33, lampY, L * 0.497);
      shell.add(bezel, lens);
    } else {
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.085, 0.1), headMat);
      housing.position.set(sx * W * 0.34, lampY, L * 0.475);
      housing.rotation.y = sx * -0.12;
      shell.add(housing);
      const drl = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.018, 0.1), drlMat);
      drl.position.set(sx * W * 0.34, lampY + 0.052, L * 0.478);
      shell.add(drl);
    }
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.11, 0.06), tailMat);
    tail.position.set(sx * W * 0.34, y0 + d.height * 0.44, -L * 0.503);
    shell.add(tail);
    const reverseLamp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 0.03), reverseMat);
    reverseLamp.position.set(sx * W * 0.25, y0 + d.height * 0.29, -L * 0.512);
    shell.add(reverseLamp);
  }
  {
    // full-width rear light signature on every body style
    const bar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.62, 0.035, 0.05), tailMat);
    bar.position.set(0, y0 + d.height * 0.52, -L * 0.503);
    shell.add(bar);
    const bumperTrim = new THREE.Mesh(new THREE.BoxGeometry(W * 0.94, d.height * 0.14, 0.07), trimMat);
    bumperTrim.position.set(0, y0 + d.height * 0.17, -L * 0.5);
    shell.add(bumperTrim);
    const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.02), new THREE.MeshStandardMaterial({ color: 0xe8e4d5, roughness: 0.6 }));
    rearPlate.position.set(0, y0 + d.height * 0.27, -L * 0.505);
    shell.add(rearPlate);
  }
  if (spec.style === 'coupe' || spec.style === 'supercar') {
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.7, 0.03, 0.06), tailMat);
    tailBar.position.set(0, y0 + d.height * 0.48, -L * 0.492);
    shell.add(tailBar);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(W * 0.8, 0.035, 0.2), trimMat);
    wing.position.set(0, y0 + d.height * 0.74, -L * 0.45);
    for (const sx of [-1, 1]) {
      const stay = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.13, 0.12), trimMat);
      stay.position.set(sx * W * 0.28, y0 + d.height * 0.66, -L * 0.44);
      shell.add(stay);
    }
    shell.add(wing);
  }
  if (spec.style === 'boxy4x4' || spec.style === 'mpv') {
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.045, cabinLen * 0.9), chromeMat);
      rail.position.set(sx * W * 0.34, roofY + 0.04, cabinZ);
      shell.add(rail);
    }
  }
  if (spec.style === 'boxy4x4') {
    const spare = spokeWheel(0.36, 0.24, 0x22262b);
    spare.rotation.z = Math.PI / 2;
    spare.position.set(0, y0 + d.height * 0.34, -L * 0.55);
    shell.add(spare);
  }
  if (spec.style === 'classic') {
    for (const sz of [L * 0.5, -L * 0.5]) {
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(W * 1.02, 0.08, 0.1), chromeMat);
      bumper.position.set(0, y0 + 0.12, sz);
      shell.add(bumper);
    }
  }
  // exhaust tips
  for (const sx of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 12), chromeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(sx * W * 0.26, y0 + 0.1, -L * 0.5);
    shell.add(pipe);
  }
  group.add(shell);

  // wheels
  const wheels: THREE.Mesh[] = [];
  const wheelRadius = powertrainFor(spec).wheelRadius;
  const rimColor = spec.style === 'classic' ? 0xd7dde4 : spec.style === 'boxy4x4' ? 0x2c3137 : 0xbfc8d2;
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]] as Array<[number, number]>) {
    const assembly = spokeWheel(wheelRadius, Math.min(0.30, wheelRadius * 0.74), rimColor);
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ visible: false }));
    mesh.position.set(sx * W * 0.46, wheelRadius, sz * d.wheelbase / 2);
    mesh.add(assembly);
    mesh.castShadow = true;
    group.add(mesh);
    wheels.push(mesh);
  }

  // Licensed hero model (CC BY 4.0). Uses the model's own wheel nodes, attached to the
  // authoritative physics wheel transforms (same contract as the upstream project).
  if (spec.glb && typeof document !== 'undefined') {
    new GLTFLoader().load(
      resolveAssetUrl(spec.glb),
      (gltf) => {
        if (disposed) return;
        const model = gltf.scene;
        const names = ['WheelFrontR', 'WheelFrontL', 'WheelRearR', 'WheelRearL'];
        const src = names.map((n) => model.getObjectByName(n));
        if (src.some((w) => !w)) return;
        src.forEach((w) => w!.removeFromParent());
        group.remove(shell);
        shell.traverse((o) => {
          if (o instanceof THREE.Mesh) o.geometry.dispose();
        });
        // Upstream-documented transform: source is Z-up with a 2.80 m wheelbase.
        model.scale.set(1, 1, (CAR.length * 0.74) / 2.8);
        model.position.y = -0.24 - 0.38 - 0.38376;
        model.position.z = -((1.48568 - 1.31406) * 0.5 * ((CAR.length * 0.74) / 2.8));
        model.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          o.castShadow = true;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) {
            if (m instanceof THREE.MeshPhysicalMaterial && m.transmission > 0) {
              m.transmission = 0;
              m.transparent = true;
              m.opacity = 0.62;
            }
            if (m instanceof THREE.MeshStandardMaterial && m.name.startsWith('Paint')) {
              m.color.set(paint);
              paintMats.add(m);
            }
            if (m instanceof THREE.MeshStandardMaterial && m.name === 'Brakelight') {
              m.emissive.set(0xd51b10);
              m.emissiveIntensity = 0.4;
              brakeMats.add(m);
            }
          }
        });
        // Re-anchor so the body sits on the ground contact plane.
        const bounds = new THREE.Box3().setFromObject(model);
        model.position.y += -bounds.min.y - CAR.wheelRadius + CAR.wheelRadius;
        group.add(model);
        src.forEach((wheel, i) => {
          const target = wheels[i];
          for (const child of [...target.children]) target.remove(child);
          target.geometry.dispose();
          target.geometry = new THREE.BufferGeometry();
          target.material = new THREE.MeshBasicMaterial({ visible: false });
          wheel!.position.set(0, 0, 0);
          wheel!.quaternion.identity();
          wheel!.scale.setScalar(CAR.wheelRadius / 0.384);
          target.add(wheel!);
        });
      },
      undefined,
      () => { /* offline: keep the sculpted body and procedural wheels */ },
    );
  }

  return {
    group,
    wheels,
    dims: { width: W, height: d.height, length: L },
    setColor(next: string) {
      paint = next;
      for (const m of paintMats) m.color.set(next);
      group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial && m.name.startsWith('Paint')) m.color.set(next);
        }
      });
    },
    setBraking(on: boolean) {
      if (on === braking) return;
      braking = on;
      for (const m of brakeMats) m.emissiveIntensity = on ? 2.2 : 0.5;
    },
    setHeadlights(on: boolean) {
      headMat.emissiveIntensity = on ? 2.5 : 0.12;
      drlMat.emissiveIntensity = on ? 1.7 : 0.48;
    },
    setReversing(on: boolean) {
      reverseMat.emissiveIntensity = on ? 1.8 : 0;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        geos.add(o.geometry);
        const list = Array.isArray(o.material) ? o.material : [o.material];
        list.forEach((m) => mats.add(m));
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      group.removeFromParent();
    },
  };
}
