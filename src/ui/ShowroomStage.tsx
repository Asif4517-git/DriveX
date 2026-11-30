import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildCar, type CarVisual } from '../car/createCar';
import { getVehicleById } from '../car/vehicles';
import { CAR } from '../config';

export type ShowroomCameraView =
  | 'orbit'
  | 'front'
  | 'rear'
  | 'left'
  | 'right'
  | 'closeup'
  | 'elevated';

interface Props {
  vehicleId: string;
  carColor: string;
  cameraView: ShowroomCameraView;
  className?: string;
  interactive?: boolean;
}

export function ShowroomStage({
  vehicleId,
  carColor,
  cameraView,
  className = '',
  interactive = true,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const carRef = useRef<CarVisual | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const camRef = useRef<THREE.PerspectiveCamera | null>(null);
  const goalPos = useRef<THREE.Vector3 | null>(null);
  const goalTarget = useRef<THREE.Vector3 | null>(null);
  const spec = getVehicleById(vehicleId);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.className = 'block h-full w-full';
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0e12);
    scene.fog = new THREE.Fog(0x0b0e12, 18, 48);

    // Image-based studio reflections (three.js built-in room environment)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const environment = pmrem.fromScene(room, 0.04);
    scene.environment = environment.texture;
    room.dispose();
    scene.environmentIntensity = 0.9;
    pmrem.dispose();

    // Soft overhead softbox + directional key for shape readability
    scene.add(new THREE.HemisphereLight(0xdbe6f2, 0x0b0e12, 0.55));
    const key = new THREE.DirectionalLight(0xfff3e2, 2.5);
    key.position.set(5.5, 8.5, 4.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -8;
    key.shadow.camera.right = 8;
    key.shadow.camera.top = 8;
    key.shadow.camera.bottom = -8;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 3;
    scene.add(key);
    const strip = new THREE.RectAreaLight(0xdfe9f5, 5, 9, 2.6);
    strip.position.set(0, 5.6, -1);
    strip.lookAt(0, 0, 0);
    scene.add(strip);
    const rim = new THREE.DirectionalLight(0x9fc3e8, 1.4);
    rim.position.set(-6, 3.2, -6);
    scene.add(rim);

    // Dark studio floor with a soft contact pool and thin inlay line
    const floorMat = new THREE.MeshPhysicalMaterial({
      color: 0x14181d,
      roughness: 0.28,
      metalness: 0.55,
      clearcoat: 0.35,
      clearcoatRoughness: 0.4,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 80), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const inlay = new THREE.Mesh(
      new THREE.RingGeometry(4.6, 4.64, 120),
      new THREE.MeshBasicMaterial({ color: 0x8b97a5, transparent: true, opacity: 0.5 }),
    );
    inlay.rotation.x = -Math.PI / 2;
    inlay.position.y = 0.005;
    scene.add(inlay);

    const car = buildCar(carColor, spec.id);
    car.group.position.y = 0;
    for (const w of car.wheels) {
      w.position.y = CAR.wheelRadius;
      scene.add(w);
    }
    scene.add(car.group);
    carRef.current = car;

    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 90);
    const size = Math.max(4.6, spec.dims.length * 1.5);
    camera.position.set(size * 0.8, size * 0.32, size * 0.95);
    camRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, CAR.wheelRadius + spec.dims.height * 0.32, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.enabled = interactive;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.55;
    controls.minDistance = spec.dims.length * 0.9;
    controls.maxDistance = spec.dims.length * 2.8;
    controls.maxPolarAngle = Math.PI / 2.04;
    controls.addEventListener('start', () => {
      controls.autoRotate = false;
      goalPos.current = null;
    });
    controlsRef.current = controls;

    const resize = () => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    renderer.setAnimationLoop(() => {
      if (goalPos.current && goalTarget.current) {
        const far = camera.position.distanceTo(goalPos.current) > 1.2;
        if (far) {
          // deterministic framing regardless of frame rate
          camera.position.copy(goalPos.current);
          controls.target.copy(goalTarget.current);
          goalPos.current = null;
        } else {
          camera.position.lerp(goalPos.current, 0.16);
          controls.target.lerp(goalTarget.current, 0.18);
          if (camera.position.distanceTo(goalPos.current) < 0.03) goalPos.current = null;
        }
      }
      controls.update();
      renderer.render(scene, camera);
    });

    return () => {
      ro.disconnect();
      controls.dispose();
      renderer.setAnimationLoop(null);
      car.dispose();
      environment.dispose();
      floor.geometry.dispose();
      floorMat.dispose();
      inlay.geometry.dispose();
      (inlay.material as THREE.Material).dispose();
      renderer.dispose();
    };
  }, [spec.id, interactive]);

  useEffect(() => {
    carRef.current?.setColor(carColor);
  }, [carColor]);

  useEffect(() => {
    const controls = controlsRef.current;
    const camera = camRef.current;
    if (!controls || !camera) return;
    const L = spec.dims.length;
    const H = spec.dims.height;
    const target = new THREE.Vector3(0, CAR.wheelRadius + H * 0.32, 0);
    const presets: Record<ShowroomCameraView, [THREE.Vector3, THREE.Vector3]> = {
      orbit: [new THREE.Vector3(L * 1.0, L * 0.42, L * 1.25), target],
      front: [new THREE.Vector3(0.01, H * 0.92, L * 1.75), new THREE.Vector3(0, H * 0.42, 0)],
      rear: [new THREE.Vector3(0.01, H * 1.0, -L * 1.85), new THREE.Vector3(0, H * 0.42, 0)],
      left: [new THREE.Vector3(-L * 1.8, H * 0.85, 0.01), new THREE.Vector3(0, H * 0.4, 0)],
      right: [new THREE.Vector3(L * 1.8, H * 0.85, 0.01), new THREE.Vector3(0, H * 0.4, 0)],
      closeup: [new THREE.Vector3(L * 0.75, H * 0.62, L * 0.72), new THREE.Vector3(spec.dims.width * 0.34, CAR.wheelRadius + 0.04, spec.dims.wheelbase * 0.42)],
      elevated: [new THREE.Vector3(L * 1.35, L * 1.2, L * 1.5), target],
    };
    if (cameraView === 'orbit') {
      controls.autoRotate = true;
      goalPos.current = presets.orbit[0];
      goalTarget.current = presets.orbit[1];
    } else {
      controls.autoRotate = false;
      goalPos.current = presets[cameraView][0];
      goalTarget.current = presets[cameraView][1];
    }
  }, [cameraView, spec]);

  return <div ref={hostRef} className={`relative overflow-hidden ${className}`} />;
}
