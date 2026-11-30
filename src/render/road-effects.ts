import * as THREE from 'three';

const MAX_PARTICLES = 104;
const MAX_MARKS = 360;

export class RoadEffects {
  private readonly points = new Float32Array(MAX_PARTICLES * 3);
  private readonly life = new Float32Array(MAX_PARTICLES);
  private readonly smoke = new THREE.BufferGeometry();
  private readonly marks = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.18, 1),
    new THREE.MeshBasicMaterial({ color: 0x262932, transparent: true, opacity: 0.44, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }),
    MAX_MARKS,
  );
  private readonly pose = new THREE.Object3D();
  private lastPosition = new THREE.Vector3();
  private next = 0;
  private markIndex = 0;
  private sampleTime = 0;

  constructor(scene: THREE.Scene) {
    this.smoke.setAttribute('position', new THREE.BufferAttribute(this.points, 3).setUsage(THREE.DynamicDrawUsage));
    this.smoke.setAttribute('life', new THREE.BufferAttribute(this.life, 1).setUsage(THREE.DynamicDrawUsage));
    const haze = new THREE.Points(this.smoke, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute float life;
        varying float fade;
        void main() {
          fade = life;
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * view;
          gl_PointSize = clamp((175.0 - 50.0 * life) / -view.z, 1.0, 36.0);
        }`,
      fragmentShader: `
        varying float fade;
        void main() {
          float alpha = (1.0 - smoothstep(0.04, 0.5, distance(gl_PointCoord, vec2(0.5)))) * fade * 0.23;
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(0.72, 0.70, 0.65, alpha);
        }`,
    }));
    this.marks.count = 0;
    this.marks.frustumCulled = false;
    haze.frustumCulled = false;
    scene.add(haze, this.marks);
  }

  update(dt: number, speed: number, slip: number, rearWheels: THREE.Object3D[], radius: number): void {
    for (let i = 0; i < this.life.length; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] = Math.max(0, this.life[i] - dt * 0.91);
      this.points[i * 3 + 1] += dt * 0.89;
    }
    this.sampleTime += dt;
    if (speed > 4 && slip > 0.25 && this.sampleTime > 0.047) {
      const forward = rearWheels[0].position;
      const distance = this.lastPosition.distanceTo(forward);
      if (distance > 0.22) {
        const heading = Math.atan2(forward.x - this.lastPosition.x, forward.z - this.lastPosition.z);
        for (const wheel of rearWheels) {
          const { x, y, z } = wheel.position;
          this.points.set([x, y - radius * 0.43, z], this.next * 3);
          this.life[this.next] = 1;
          this.next = (this.next + 1) % MAX_PARTICLES;
          if (distance < 3.2) {
            this.pose.position.set(x, y - radius + 0.026, z);
            this.pose.rotation.set(-Math.PI / 2, 0, -heading, 'YXZ');
            this.pose.scale.set(1, Math.min(1.35, distance + 0.12), 1);
            this.pose.updateMatrix();
            this.marks.setMatrixAt(this.markIndex, this.pose.matrix);
            this.marks.count = Math.min(MAX_MARKS, this.marks.count + 1);
            this.markIndex = (this.markIndex + 1) % MAX_MARKS;
          }
        }
        this.lastPosition.copy(forward);
        this.marks.instanceMatrix.needsUpdate = true;
      }
      this.sampleTime = 0;
    }
    this.smoke.attributes.position.needsUpdate = true;
    this.smoke.attributes.life.needsUpdate = true;
  }
}
