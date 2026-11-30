import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { surfaceTexture } from '../track/surface';

const smooth = (v: number) => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};

export function villageHeight(x: number, z: number): number {
  return 15 * smooth((x - 208) / 80) * Math.sin(Math.PI * Math.max(0, Math.min(1, z / 205))) ** 2;
}

export function hillRoadX(z: number): number {
  const t = Math.max(0, Math.min(1, z / 200));
  return 200 + 73 * Math.sin(Math.PI * t) + 8 * Math.sin(Math.PI * 2 * t);
}

function addTerrain(group: THREE.Group, surfaces: CANNON.Body[], density: number): void {
  const terrain = new THREE.PlaneGeometry(100, 220, 20, 44);
  terrain.rotateX(-Math.PI / 2);
  terrain.translate(250, 0, 100);
  const vertices = terrain.attributes.position;
  const uv = terrain.attributes.uv;
  for (let i = 0; i < vertices.count; i++) {
    vertices.setY(i, villageHeight(vertices.getX(i), vertices.getZ(i)) - 0.025);
    uv.setXY(i, uv.getX(i) * 13, uv.getY(i) * 24);
  }
  terrain.computeVertexNormals();
  const mesh = new THREE.Mesh(terrain, new THREE.MeshStandardMaterial({ color: 0x93ad78, map: surfaceTexture('grass'), roughness: 1 }));
  mesh.name = 'eastern-ridge';
  mesh.receiveShadow = true;
  group.add(mesh);

  const positions: number[] = [];
  const index: number[] = [];
  const roadUV: number[] = [];
  for (let z = 0; z <= 200; z += 2.5) {
    const x = hillRoadX(z);
    const slope = (hillRoadX(z + 0.5) - hillRoadX(z - 0.5));
    const width = 5.1 / Math.hypot(1, slope);
    for (const side of [-1, 1]) {
      const wx = x + side * width;
      const wz = z - side * width * slope;
      positions.push(wx, villageHeight(wx, wz) + 0.042, wz);
      roadUV.push((side + 1) / 2, z / 10);
    }
    if (z > 0) {
      const n = positions.length / 3 - 4;
      index.push(n, n + 2, n + 1, n + 2, n + 3, n + 1);
    }
  }
  const road = new THREE.BufferGeometry();
  road.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  road.setAttribute('uv', new THREE.Float32BufferAttribute(roadUV, 2));
  road.setIndex(index);
  road.computeVertexNormals();
  const hillRoad = new THREE.Mesh(road, new THREE.MeshStandardMaterial({ color: 0xcaced1, map: surfaceTexture('asphalt'), roughness: 0.92 }));
  hillRoad.name = 'ridge-loop-road';
  hillRoad.receiveShadow = true;
  group.add(hillRoad);

  surfaces.push(new CANNON.Body({ mass: 0, shape: new CANNON.Trimesh(Array.from(vertices.array), Array.from(terrain.index!.array)) }));
  surfaces.push(new CANNON.Body({ mass: 0, shape: new CANNON.Trimesh(positions, index) }));

  const markers = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.14, 0.012, 1),
    new THREE.MeshStandardMaterial({ color: 0xe3d9a5, roughness: 1 }),
    23,
  );
  const pose = new THREE.Object3D();
  for (let i = 0; i < markers.count; i++) {
    const z = 12 + i * 8;
    const x = hillRoadX(z);
    const run = hillRoadX(z + 1) - x;
    const rise = villageHeight(x + run, z + 1) - villageHeight(x, z);
    pose.position.set(x, villageHeight(x, z) + 0.068, z);
    pose.rotation.set(-Math.atan2(rise, Math.hypot(run, 1)), Math.atan2(run, 1), 0, 'YXZ');
    pose.scale.z = 2.7 * Math.hypot(run, rise, 1);
    pose.updateMatrix();
    markers.setMatrixAt(i, pose.matrix);
  }
  group.add(markers);

  const rocks = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: 0x545a48, roughness: 1 }),
    Math.floor(34 * density),
  );
  for (let i = 0; i < rocks.count; i++) {
    const z = 15 + (i * 37 % 171);
    const x = 287 + i % 8;
    if (Math.abs(x - hillRoadX(z)) < 10) pose.position.set(x, -3, z);
    else pose.position.set(x, villageHeight(x, z) + 0.25, z);
    pose.rotation.set(0.2, i * 1.8, 0.2);
    pose.scale.set(1.1, 0.4 + i % 5 * 0.16, 1.65);
    pose.updateMatrix();
    rocks.setMatrixAt(i, pose.matrix);
  }
  group.add(rocks);
}

export function addVillageDistrict(group: THREE.Group, surfaces: CANNON.Body[], density: number): void {
  addTerrain(group, surfaces, density);
  const metal = new THREE.MeshStandardMaterial({ color: 0x544e46, roughness: 0.55 });
  const stucco = new THREE.MeshStandardMaterial({ color: 0xeadac0, roughness: 0.96 });
  const tile = new THREE.MeshStandardMaterial({ color: 0x9f4731, roughness: 0.80 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x263d3c, metalness: 0.48, roughness: 0.28 });
  const elevation = 0.018;
  const box = (x: number, y: number, z: number, w: number, h: number, l: number, material: THREE.Material, collide = false) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    mesh.castShadow = h > 0.2;
    group.add(mesh);
    if (collide) surfaces.push(new CANNON.Body({ mass: 0, position: new CANNON.Vec3(x, y, z), shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, l / 2)) }));
    return mesh;
  };
  box(19, elevation, -44, 21, 0.03, 27, metal);
  box(24, 1.65, -49, 7.4, 3.3, 19, stucco, true).name = 'junction-workshop';
  box(24, 3.38, -49, 8.8, 0.37, 20, tile);
  for (const z of [-55, -49, -43]) box(20.26, 1.17, z, 0.12, 2.32, 4, glass);
  box(-22, 1.82, -89, 13, 3.64, 8, stucco, true).name = 'roadside-cafe';
  box(-22, 3.83, -89, 15, 0.42, 9, tile);
  box(-16, 1.85, -89, 1.1, 2.1, 6, glass);
  box(-13, 2.93, -89, 5, 0.17, 10, tile);
  for (const z of [-93, -85]) box(-11, 1.45, z, 0.19, 2.9, 0.19, metal, true);
  box(-23, elevation, 31, 29, 0.030, 29, metal);
  box(-23, 4.36, 31, 22, 0.55, 11, tile).name = 'palm-junction-fuel';
  for (const x of [-31, -15]) for (const z of [27, 35]) box(x, 2.16, z, 0.29, 4.32, 0.29, stucco, true);
  for (const x of [-25, -20]) box(x, 0.62, 31, 0.95, 1.24, 0.52, glass, true);
  for (let i = 0; i < 6; i++) box(14, elevation + 0.016, -54 + 3.25 * i, 4, 0.012, 0.08, stucco);
}
