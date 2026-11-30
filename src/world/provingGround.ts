import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { TRACK_VERSION } from '../config';
import { surfaceTexture } from '../track/surface';
import type { BuiltTrack } from '../track/generator';

export type ProvingZone = 'arena' | 'straight' | 'obstacles';

export interface ProvingSpawn {
  x: number;
  y: number;
  z: number;
  heading: number;
  label: string;
}

export const PROVING_SPAWNS: Record<ProvingZone, ProvingSpawn> = {
  arena: {
    x: 95,
    y: 0,
    z: 0,
    heading: 0,
    label: 'Circular Testing Arena (360m Skidpad)',
  },
  straight: {
    x: -260,
    y: 0,
    z: -180,
    heading: 0,
    label: '2.4 km Maximum-Speed Straight',
  },
  obstacles: {
    x: 280,
    y: 0,
    z: -250,
    heading: 0,
    label: 'Obstacle, Slalom & Braking Course',
  },
};

function makeSignTexture(title: string, subtitle: string, accent = '#f59e0b'): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, 496, 176);
    ctx.fillStyle = accent;
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 256, 78);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillText(subtitle, 256, 142);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function provingGroundRecovery(x: number, z: number): ProvingSpawn {
  if (x < -140) {
    return {
      x: -260,
      y: 0,
      z: Math.max(-180, Math.min(2050, z)),
      heading: 0,
      label: 'Max-Speed Straight',
    };
  }
  if (x > 210) {
    return { ...PROVING_SPAWNS.obstacles };
  }
  return { ...PROVING_SPAWNS.arena };
}

/**
 * Build the complete connected DriveX Proving Ground facility:
 * Section A: Massive 360m Diameter Circular Testing Arena (center 0,0)
 * Section B: 2,400m 4-Lane Maximum-Speed Testing Straight (x = -260, z = -220..+2180)
 * Section C: Obstacle, Slalom, Braking, Parking & Figure-8 Course (x = +220..+520, z = -300..+300)
 */
export function buildProvingGroundWorld(initialZone: ProvingZone = 'arena'): BuiltTrack {
  const group = new THREE.Group();
  group.name = 'proving-ground-world';

  const barriers: CANNON.Body[] = [];

  // ── Base Ground Plane (Physics + Visual Terrain) ─────────────
  const ground = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
  ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  ground.updateAABB();

  const grassTex = surfaceTexture('grass');
  const asphaltTex = surfaceTexture('asphalt');
  const asphaltNorm = surfaceTexture('asphalt-normal');
  const concreteTex = surfaceTexture('concrete');

  const grassMat = new THREE.MeshStandardMaterial({
    color: 0x6f8c54,
    map: grassTex,
    roughness: 0.96,
  });
  const baseTerrain = new THREE.Mesh(new THREE.PlaneGeometry(3600, 3600), grassMat);
  const terrainUV = baseTerrain.geometry.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < terrainUV.count; i++) {
    terrainUV.setXY(i, terrainUV.getX(i) * 320, terrainUV.getY(i) * 320);
  }
  baseTerrain.rotation.x = -Math.PI / 2;
  baseTerrain.position.set(0, -0.05, 800);
  baseTerrain.receiveShadow = true;
  group.add(baseTerrain);

  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0x3b4048,
    map: asphaltTex,
    normalMap: asphaltNorm,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.88,
  });

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    map: concreteTex,
    roughness: 0.82,
  });

  const whiteMarkMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    side: THREE.DoubleSide,
  });
  const yellowMarkMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    side: THREE.DoubleSide,
  });
  const redMarkMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    side: THREE.DoubleSide,
  });
  const cyanMarkMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
  });

  // Helper to add a collidable barrier box (both visual + Cannon static body)
  const barrierPositions: Array<{
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    ry: number;
    isCone?: boolean;
  }> = [];

  const addCollidableBox = (
    x: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    ry = 0,
    isCone = false,
  ): void => {
    const body = new CANNON.Body({
      mass: 0,
      shape: new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2)),
      position: new CANNON.Vec3(x, sy / 2, z),
    });
    if (ry !== 0) {
      body.quaternion.setFromEuler(0, ry, 0);
    }
    body.updateAABB();
    barriers.push(body);
    barrierPositions.push({ x, y: sy / 2, z, sx, sy, sz, ry, isCone });
  };

  // ══════════════════════════════════════════════════════════════
  // SECTION A: MASSIVE CIRCULAR TESTING ARENA (360m Outer Diameter)
  // ══════════════════════════════════════════════════════════════
  const outerR = 180;
  const innerR = 42;
  const skidpadGeo = new THREE.RingGeometry(innerR, outerR, 128, 1);
  const skidUV = skidpadGeo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < skidUV.count; i++) {
    skidUV.setXY(i, skidUV.getX(i) * 45, skidUV.getY(i) * 45);
  }
  const skidpadMesh = new THREE.Mesh(skidpadGeo, asphaltMat);
  skidpadMesh.rotation.x = -Math.PI / 2;
  skidpadMesh.position.y = 0.01;
  skidpadMesh.receiveShadow = true;
  group.add(skidpadMesh);

  // Concentric test lane rings (R = 65m, 95m, 125m, 155m)
  for (const r of [65, 95, 125, 155]) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r - 0.22, r + 0.22, 120),
      r === 95 ? yellowMarkMat : whiteMarkMat,
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.022;
    group.add(ring);
  }

  // Outer & Inner Kerb Rings
  for (const [r, w, mat] of [
    [innerR + 0.8, 1.4, redMarkMat],
    [outerR - 0.8, 1.4, cyanMarkMat],
  ] as const) {
    const kerb = new THREE.Mesh(new THREE.RingGeometry(r - w / 2, r + w / 2, 120), mat);
    kerb.rotation.x = -Math.PI / 2;
    kerb.position.y = 0.025;
    group.add(kerb);
  }

  // Central Landscaped Island + DriveX Telemetry Control Tower
  const centerIsland = new THREE.Mesh(
    new THREE.CylinderGeometry(innerR - 0.5, innerR, 0.35, 64),
    concreteMat,
  );
  centerIsland.position.set(0, 0.15, 0);
  centerIsland.receiveShadow = true;
  group.add(centerIsland);

  const towerBase = new THREE.Mesh(
    new THREE.CylinderGeometry(7, 9.5, 18, 24),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.6 }),
  );
  towerBase.position.set(0, 9, 0);
  towerBase.castShadow = true;
  const towerGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(8.8, 7.6, 5.5, 24),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.35,
      roughness: 0.15,
      metalness: 0.85,
    }),
  );
  towerGlass.position.set(0, 20.5, 0);
  const towerRoof = new THREE.Mesh(
    new THREE.CylinderGeometry(2, 9.5, 3, 24),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.5 }),
  );
  towerRoof.position.set(0, 24.5, 0);
  group.add(towerBase, towerGlass, towerRoof);

  // Collidable inner island perimeter segments
  const innerSegs = 24;
  for (let i = 0; i < innerSegs; i++) {
    const a = (i / innerSegs) * Math.PI * 2;
    const bx = Math.cos(a) * (innerR - 0.5);
    const bz = Math.sin(a) * (innerR - 0.5);
    addCollidableBox(bx, bz, 1.5, 1.4, 11.5, -a);
  }

  // Collidable outer arena boundary segments (leaving West portal to Max-Speed Straight and East portal to Obstacle Course)
  const outerSegs = 64;
  for (let i = 0; i < outerSegs; i++) {
    const a = (i / outerSegs) * Math.PI * 2;
    // Leave portal openings around East (a ≈ 0) and West (a ≈ π) and North-West link
    const deg = ((a * 180) / Math.PI + 360) % 360;
    if (deg < 14 || deg > 346) continue; // East portal to Obstacle Course
    if (deg > 164 && deg < 196) continue; // West portal to High-Speed Straight
    if (deg > 125 && deg < 145) continue; // North-West Diagonal Return Road
    const bx = Math.cos(a) * (outerR + 0.6);
    const bz = Math.sin(a) * (outerR + 0.6);
    addCollidableBox(bx, bz, 1.4, 1.5, 18.2, -a);
  }

  // Skidpad Slalom / Drift Clipping Cones along R = 110m arc
  for (let deg = 25; deg <= 150; deg += 25) {
    const rad = (deg * Math.PI) / 180;
    addCollidableBox(Math.cos(rad) * 110, Math.sin(rad) * 110, 0.7, 0.9, 0.7, 0, true);
  }

  // ══════════════════════════════════════════════════════════════
  // SECTION B: 2,400M MAXIMUM-SPEED STRAIGHT (x = -260, z = -220..+2180)
  // ══════════════════════════════════════════════════════════════
  const straightX = -260;
  const straightWidth = 28;
  const straightLength = 2400;
  const straightCenterZ = 980; // spans -220 to +2180

  const straightGeo = new THREE.PlaneGeometry(straightWidth, straightLength);
  const sUV = straightGeo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < sUV.count; i++) {
    sUV.setXY(i, sUV.getX(i) * 4, sUV.getY(i) * 300);
  }
  const straightMesh = new THREE.Mesh(straightGeo, asphaltMat);
  straightMesh.rotation.x = -Math.PI / 2;
  straightMesh.position.set(straightX, 0.012, straightCenterZ);
  straightMesh.receiveShadow = true;
  group.add(straightMesh);

  // Connecting Apron Road between Circular Arena (x = -180, z = 0) and Straight (x = -260, z = 0)
  const westConnector = new THREE.Mesh(new THREE.PlaneGeometry(90, 32), asphaltMat);
  westConnector.rotation.x = -Math.PI / 2;
  westConnector.position.set(-220, 0.014, 0);
  group.add(westConnector);

  // High-Speed Diagonal Return Apron at z = 200 back into Circular Arena
  const diagConnector = new THREE.Mesh(new THREE.PlaneGeometry(135, 24), asphaltMat);
  diagConnector.rotation.x = -Math.PI / 2;
  diagConnector.rotation.z = -Math.PI / 5;
  diagConnector.position.set(-190, 0.014, 145);
  group.add(diagConnector);

  // Continuous side edge lines on the 2.4km Straight
  for (const side of [-1, 1]) {
    const edgeLine = new THREE.Mesh(
      new THREE.PlaneGeometry(0.35, straightLength),
      side < 0 ? yellowMarkMat : whiteMarkMat,
    );
    edgeLine.rotation.x = -Math.PI / 2;
    edgeLine.position.set(straightX + side * (straightWidth / 2 - 1.2), 0.024, straightCenterZ);
    group.add(edgeLine);
  }

  // Distance Marker Gantries & Signboards along the 2,400m Straight (Start at z = -180)
  const startLineZ = -180;
  const distanceMilestones: Array<{ dist: number; label: string; accent: string }> = [
    { dist: 0, label: 'START / 0m', accent: '#10b981' },
    { dist: 100, label: '100m', accent: '#38bdf8' },
    { dist: 200, label: '200m', accent: '#38bdf8' },
    { dist: 402, label: '1/4 MILE (402m)', accent: '#f59e0b' },
    { dist: 600, label: '600m', accent: '#38bdf8' },
    { dist: 1000, label: '1.0 KILOMETER', accent: '#ec4899' },
    { dist: 1500, label: '1,500m VMAX', accent: '#a855f7' },
    { dist: 2000, label: '2.0 KM BRAKE ZONE', accent: '#ef4444' },
  ];

  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.4,
    metalness: 0.7,
  });

  for (const m of distanceMilestones) {
    const mz = startLineZ + m.dist;
    // Painted road stripe across all 4 lanes
    const stripe = new THREE.Mesh(
      new THREE.PlaneGeometry(straightWidth - 2, 1.4),
      m.dist === 402 || m.dist === 1000 ? yellowMarkMat : whiteMarkMat,
    );
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(straightX, 0.025, mz);
    group.add(stripe);

    // Overhead Gantry Arch
    const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.8, 8.5, 0.8), pillarMat);
    leftPost.position.set(straightX - straightWidth / 2 - 0.6, 4.25, mz);
    const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.8, 8.5, 0.8), pillarMat);
    rightPost.position.set(straightX + straightWidth / 2 + 0.6, 4.25, mz);
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(straightWidth + 2, 1.1, 0.9),
      pillarMat,
    );
    beam.position.set(straightX, 8.2, mz);

    const signTex = makeSignTexture('MAX-SPEED RUNWAY', m.label, m.accent);
    const signBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 3.2),
      new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide }),
    );
    signBoard.position.set(straightX, 8.2, mz - 0.55);
    group.add(leftPost, rightPost, beam, signBoard);
  }

  // Collidable Safety Guardrails along both sides of the 2,400m Straight
  const segLen = 60;
  for (let z = -220; z < 2180; z += segLen) {
    const cz = z + segLen / 2;
    // Left guardrail (continuous)
    addCollidableBox(straightX - straightWidth / 2 - 1.2, cz, 1.4, 1.5, segLen);
    // Right guardrail (leave opening around z = -20..+30 and z = +110..+175 for Arena connectors)
    if ((cz > -35 && cz < 35) || (cz > 105 && cz < 185)) continue;
    addCollidableBox(straightX + straightWidth / 2 + 1.2, cz, 1.4, 1.5, segLen);
  }
  // End caps of the 2.4km straight
  addCollidableBox(straightX, -222, straightWidth + 4, 1.6, 1.6);
  addCollidableBox(straightX, 2182, straightWidth + 4, 1.6, 1.6);

  // ══════════════════════════════════════════════════════════════
  // SECTION C: OBSTACLE, SLALOM, BRAKING & HANDLING COURSE (East Sector)
  // ══════════════════════════════════════════════════════════════
  const obsCenterX = 370;
  const obsWidth = 310;
  const obsLength = 600;

  // Massive paved handling pad + East Connector Road from Circular Arena
  const eastConnector = new THREE.Mesh(new THREE.PlaneGeometry(60, 32), asphaltMat);
  eastConnector.rotation.x = -Math.PI / 2;
  eastConnector.position.set(195, 0.014, 0);
  group.add(eastConnector);

  const obsPadGeo = new THREE.PlaneGeometry(obsWidth, obsLength);
  const oUV = obsPadGeo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < oUV.count; i++) {
    oUV.setXY(i, oUV.getX(i) * 45, oUV.getY(i) * 85);
  }
  const obsPad = new THREE.Mesh(obsPadGeo, asphaltMat);
  obsPad.rotation.x = -Math.PI / 2;
  obsPad.position.set(obsCenterX, 0.012, 0);
  obsPad.receiveShadow = true;
  group.add(obsPad);

  // Perimeter safety barriers around the Obstacle Course (with West entry portal at z = 0)
  for (let z = -280; z <= 280; z += 56) {
    addCollidableBox(obsCenterX + obsWidth / 2, z, 1.4, 1.5, 56);
    if (Math.abs(z) > 35) {
      addCollidableBox(obsCenterX - obsWidth / 2, z, 1.4, 1.5, 56);
    }
  }
  addCollidableBox(obsCenterX, -300, obsWidth, 1.5, 1.5);
  addCollidableBox(obsCenterX, 300, obsWidth, 1.5, 1.5);

  // 1. Slalom Cone Course (x = 280, z = -200 to +60)
  const slalomX = 280;
  const slalomLaneLeft = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 280), whiteMarkMat);
  slalomLaneLeft.rotation.x = -Math.PI / 2;
  slalomLaneLeft.position.set(slalomX - 8, 0.024, -60);
  const slalomLaneRight = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 280), whiteMarkMat);
  slalomLaneRight.rotation.x = -Math.PI / 2;
  slalomLaneRight.position.set(slalomX + 8, 0.024, -60);
  group.add(slalomLaneLeft, slalomLaneRight);

  for (let i = 0; i < 10; i++) {
    const cz = -195 + i * 26;
    const offset = (i % 2 === 0 ? -1 : 1) * 1.4;
    addCollidableBox(slalomX + offset, cz, 0.75, 1.0, 0.75, 0, true);
  }

  // 2. Stopping-Distance Braking Zone (x = 280, z = +110 to +240)
  const brakeStartZ = 110;
  const brakeLine = new THREE.Mesh(new THREE.PlaneGeometry(16, 1.5), redMarkMat);
  brakeLine.rotation.x = -Math.PI / 2;
  brakeLine.position.set(slalomX, 0.026, brakeStartZ);
  group.add(brakeLine);

  const brakeSign = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 2.4),
    new THREE.MeshBasicMaterial({
      map: makeSignTexture('BRAKING TEST ZONE', 'BRAKE AT RED LINE', '#ef4444'),
      side: THREE.DoubleSide,
    }),
  );
  brakeSign.position.set(slalomX - 10, 3.2, brakeStartZ);
  group.add(brakeSign);

  for (let d = 10; d <= 80; d += 10) {
    const tick = new THREE.Mesh(new THREE.PlaneGeometry(12, 0.35), yellowMarkMat);
    tick.rotation.x = -Math.PI / 2;
    tick.position.set(slalomX, 0.025, brakeStartZ + d);
    group.add(tick);
  }

  // 3. ISO Double-Lane-Change (Moose Test) Chicane & S-Bends (x = 365, z = -200 to +80)
  const chicaneX = 365;
  // Entry gate barriers
  addCollidableBox(chicaneX - 4.5, -170, 0.9, 1.1, 18);
  addCollidableBox(chicaneX + 4.5, -170, 0.9, 1.1, 18);
  // Offset middle lane gate (shifted left by 8m)
  addCollidableBox(chicaneX - 12.5, -125, 0.9, 1.1, 20);
  addCollidableBox(chicaneX - 3.5, -125, 0.9, 1.1, 20);
  // Exit lane gate (back to center)
  addCollidableBox(chicaneX - 4.5, -80, 0.9, 1.1, 18);
  addCollidableBox(chicaneX + 4.5, -80, 0.9, 1.1, 18);

  // S-Bend apex barriers (z = -20 to +100)
  addCollidableBox(chicaneX - 5, -20, 10, 1.2, 1.5);
  addCollidableBox(chicaneX + 5, 25, 10, 1.2, 1.5);
  addCollidableBox(chicaneX - 5, 70, 10, 1.2, 1.5);

  // 4. Figure-Eight Handling Course (x = 455, z = +80 to +240)
  const figX = 455;
  for (const cz of [125, 195]) {
    const loopRing = new THREE.Mesh(
      new THREE.RingGeometry(18, 32, 64),
      cyanMarkMat,
    );
    loopRing.rotation.x = -Math.PI / 2;
    loopRing.position.set(figX, 0.024, cz);
    group.add(loopRing);
    // Collidable center island of each Figure-8 loop
    addCollidableBox(figX, cz, 12, 1.2, 12);
  }

  // 5. Precision Reverse & Parallel Parking Bays (x = 455, z = -220 to -120)
  for (let b = 0; b < 3; b++) {
    const bz = -220 + b * 24;
    const bayOutline = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 4.2), yellowMarkMat);
    bayOutline.rotation.x = -Math.PI / 2;
    bayOutline.position.set(465, 0.023, bz);
    group.add(bayOutline);
    addCollidableBox(465, bz - 2.3, 7.5, 0.9, 0.4, 0, true);
    addCollidableBox(465, bz + 2.3, 7.5, 0.9, 0.4, 0, true);
    addCollidableBox(469, bz, 0.4, 0.9, 4.6, 0, true);
  }

  // ── Batch Render All Barriers & Cones via InstancedMesh ─────
  const wallItems = barrierPositions.filter((b) => !b.isCone);
  const coneItems = barrierPositions.filter((b) => b.isCone);

  if (wallItems.length > 0) {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.55,
      metalness: 0.2,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      roughness: 0.5,
    });
    const wallInst = new THREE.InstancedMesh(unitBox, wallMat, wallItems.length);
    const stripeInst = new THREE.InstancedMesh(unitBox, stripeMat, wallItems.length);
    wallInst.castShadow = true;
    wallInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    wallItems.forEach((item, idx) => {
      dummy.position.set(item.x, item.y, item.z);
      dummy.rotation.set(0, item.ry, 0);
      dummy.scale.set(item.sx, item.sy, item.sz);
      dummy.updateMatrix();
      wallInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(item.x, item.y + item.sy * 0.35, item.z);
      dummy.scale.set(item.sx * 1.02, item.sy * 0.28, item.sz * 1.01);
      dummy.updateMatrix();
      stripeInst.setMatrixAt(idx, dummy.matrix);
    });
    wallInst.instanceMatrix.needsUpdate = true;
    stripeInst.instanceMatrix.needsUpdate = true;
    group.add(wallInst, stripeInst);
  }

  if (coneItems.length > 0) {
    const coneGeo = new THREE.ConeGeometry(0.42, 1.0, 16);
    const coneMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.25,
      roughness: 0.4,
    });
    const coneInst = new THREE.InstancedMesh(coneGeo, coneMat, coneItems.length);
    coneInst.castShadow = true;
    const dummy = new THREE.Object3D();
    coneItems.forEach((item, idx) => {
      dummy.position.set(item.x, 0.5, item.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      coneInst.setMatrixAt(idx, dummy.matrix);
    });
    coneInst.instanceMatrix.needsUpdate = true;
    group.add(coneInst);
  }


  // ── Facility architecture & landscape (visual only, instanced) ─────────
  const scenery = new THREE.Group();
  scenery.name = 'proving-ground-scenery';
  const archConcreteMat = new THREE.MeshStandardMaterial({ color: 0xb9bfc7, roughness: 0.82 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x39414b, roughness: 0.45, metalness: 0.7 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x1f2933, roughness: 0.7 });
  const screenMat = new THREE.MeshStandardMaterial({ color: 0x0d1117, roughness: 0.35, metalness: 0.4 });

  // Pit garages and control building along the start of the runway
  for (let i = 0; i < 6; i++) {
    const bay = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.BoxGeometry(16, 7, 26), archConcreteMat);
    shell.position.y = 3.5;
    shell.castShadow = true;
    shell.receiveShadow = true;
    const shutter = new THREE.Mesh(new THREE.BoxGeometry(12, 5, 0.4), steelMat);
    shutter.position.set(0, 2.6, 13.1);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(13, 2.2, 0.3), screenMat);
    glass.position.set(0, 5.8, 13.15);
    bay.add(shell, shutter, glass);
    bay.position.set(-335, 0, -150 + i * 34);
    scenery.add(bay);
  }
  const control = new THREE.Group();
  const controlBase = new THREE.Mesh(new THREE.BoxGeometry(30, 12, 20), archConcreteMat);
  controlBase.position.y = 6;
  controlBase.castShadow = true;
  const controlGlass = new THREE.Mesh(new THREE.BoxGeometry(29, 3.4, 20.4), screenMat);
  controlGlass.position.y = 10.2;
  const controlRoof = new THREE.Mesh(new THREE.BoxGeometry(33, 0.8, 23), steelMat);
  controlRoof.position.y = 12.4;
  control.add(controlBase, controlGlass, controlRoof);
  control.position.set(-352, 0, 90);
  scenery.add(control);

  // Grandstand overlooking the runway launch line
  const stand = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const tier = new THREE.Mesh(new THREE.BoxGeometry(58, 1.1, 3.2), seatMat);
    tier.position.set(0, 0.9 + i * 1.05, -i * 3.1);
    const step = new THREE.Mesh(new THREE.BoxGeometry(58, 0.9 + i * 1.05, 3.0), archConcreteMat);
    step.position.set(0, (0.9 + i * 1.05) / 2, -i * 3.1 - 1.5);
    step.receiveShadow = true;
    stand.add(tier, step);
  }
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(60, 0.5, 22), steelMat);
  canopy.position.set(0, 9.6, -10);
  canopy.castShadow = true;
  stand.add(canopy);
  for (const px of [-28, 0, 28]) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 9.6, 8), steelMat);
    mast.position.set(px, 4.8, 0.6);
    stand.add(mast);
  }
  stand.position.set(-206, 0, -110);
  stand.rotation.y = Math.PI;
  scenery.add(stand);

  // Floodlight masts around the skidpad
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 20, 8), steelMat);
    mast.position.set(Math.cos(a) * 196, 10, Math.sin(a) * 196);
    const head = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.1, 0.6), screenMat);
    head.position.set(Math.cos(a) * 196, 20.1, Math.sin(a) * 196);
    head.lookAt(0, 18, 0);
    scenery.add(mast, head);
  }

  // Distance boards along the runway edges
  for (let z = -150; z <= 2150; z += 250) {
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.2, 0.2), steelMat);
      post.position.set(-260 + side * 17, 1.6, z);
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.2, 2.4), seatMat);
      board.position.set(-260 + side * 17, 2.9, z);
      scenery.add(post, board);
    }
  }

  // Palm and broadleaf planting, instanced, kept clear of driving surfaces
  const palmTrunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 7.4, 6);
  const palmCrownGeo = new THREE.ConeGeometry(2.4, 3.2, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b5946, roughness: 1 });
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x3f5b36, roughness: 1, flatShading: true });
  const spots: Array<[number, number]> = [];
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2;
    const r = 230 + ((i * 17) % 60);
    spots.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  for (let i = 0; i < 60; i++) {
    spots.push([-360 - ((i * 11) % 120), 260 + i * 26]);
    spots.push([560 + ((i * 13) % 90), -280 + i * 14]);
  }
  const trunks = new THREE.InstancedMesh(palmTrunkGeo, trunkMat, spots.length);
  const crowns = new THREE.InstancedMesh(palmCrownGeo, crownMat, spots.length);
  const dummy2 = new THREE.Object3D();
  spots.forEach(([x, z], i) => {
    const s = 0.8 + ((i * 7) % 10) / 20;
    dummy2.position.set(x, 3.7 * s, z);
    dummy2.rotation.set(0, (i * 1.7) % 6.28, 0);
    dummy2.scale.setScalar(s);
    dummy2.updateMatrix();
    trunks.setMatrixAt(i, dummy2.matrix);
    dummy2.position.y = 7.4 * s;
    dummy2.updateMatrix();
    crowns.setMatrixAt(i, dummy2.matrix);
  });
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  trunks.computeBoundingSphere();
  crowns.computeBoundingSphere();
  scenery.add(trunks, crowns);
  group.add(scenery);

  // Spawn configuration for the selected Proving Ground zone
  const sp = PROVING_SPAWNS[initialZone];
  const dirX = Math.sin(sp.heading);
  const dirZ = Math.cos(sp.heading);
  const points = [
    new THREE.Vector3(sp.x, 0, sp.z),
    new THREE.Vector3(sp.x + dirX * 20, 0, sp.z + dirZ * 20),
    new THREE.Vector3(sp.x + dirX * 40, 0, sp.z + dirZ * 40),
  ];
  const tangents = points.map(() => new THREE.Vector3(dirX, 0, dirZ));

  return {
    meta: {
      id: `proving-ground-${initialZone}`,
      mode: 'preset',
      seed: 1,
      presetId: null,
      createdAt: 0,
      version: TRACK_VERSION,
    },
    group,
    points,
    tangents,
    halfWidths: [180, 180, 180],
    lengths: [0, 20, 40],
    totalLength: 2400,
    roadWidth: 28,
    barrierHeight: 1.5,
    barrierAabbs: [],
    roadGeometry: { positions: [], indices: [] },
    terrain: null,
    physics: { ground, barriers },
  };
}
