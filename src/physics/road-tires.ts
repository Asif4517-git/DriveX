import { RaycastVehicle, Vec3 } from 'cannon-es';

const WHEEL_INERTIA = 1.1; // kg·m²
const ROLLING_RESISTANCE = 0.013;
const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

export class RoadTires extends RaycastVehicle {
  readonly wheelOmega = [0, 0, 0, 0]; // rad/s, positive forwards
  readonly slipRatios = [0, 0, 0, 0];
  readonly slipAngles = [0, 0, 0, 0];
  tractionActive = false;
  absActive = false;
  tractionControl = true;
  abs = true;
  handbrake = false;
  private readonly axle = new Vec3();
  private readonly forward = new Vec3();
  private readonly velocity = new Vec3();
  private readonly offset = new Vec3();
  private readonly impulse = new Vec3();

  surfaceGrip: (x: number, z: number) => number = () => 1;

  resetTires(): void {
    this.wheelOmega.fill(0);
    this.slipRatios.fill(0);
    this.slipAngles.fill(0);
    this.tractionActive = false;
    this.absActive = false;
    for (const wheel of this.wheelInfos) {
      wheel.rotation = 0;
      wheel.deltaRotation = 0;
      wheel.isInContact = false;
    }
  }

  override updateVehicle(dt: number): void {
    // Cannon supplies the raycast suspension. Render the rotation integrated by the tyre model.
    const rotations = this.wheelInfos.map((wheel) => wheel.rotation);
    super.updateVehicle(dt);
    for (let index = 0; index < this.wheelInfos.length; index++) {
      const wheel = this.wheelInfos[index];
      wheel.deltaRotation = this.wheelOmega[index] * dt;
      wheel.rotation = rotations[index] + wheel.deltaRotation;
    }
  }

  override updateFriction(dt: number): void {
    this.sliding = false;
    this.numWheelsOnGround = 0;
    this.tractionActive = false;
    this.absActive = false;
    const body = this.chassisBody;
    const quarterMass = body.mass / 4;

    for (let index = 0; index < this.wheelInfos.length; index++) {
      const wheel = this.wheelInfos[index];
      const hit = wheel.raycastResult;
      const radius = wheel.radius;
      const drivenForce = -wheel.engineForce;
      let brakeTorque = wheel.brake * radius / dt;
      let driveTorque = drivenForce * radius;
      const brakeSlip = Math.abs(this.slipRatios[index]) > 0.18;
      const handbraked = this.handbrake && index >= 2;
      if (this.tractionControl && Math.abs(driveTorque) > 30
          && Math.sign(driveTorque) * this.slipRatios[index] > 0.16) {
        driveTorque *= Math.max(0.24, 1 - Math.abs(this.slipRatios[index]) * 1.8);
        this.tractionActive = true;
      }
      if (this.abs && !handbraked && brakeSlip && brakeTorque > 10 && body.velocity.lengthSquared() > 16) {
        brakeTorque *= 0.35;
        this.absActive = true;
      }

      let omega = this.wheelOmega[index] + driveTorque * dt / WHEEL_INERTIA;
      wheel.forwardImpulse = 0;
      wheel.sideImpulse = 0;
      wheel.sliding = false;
      wheel.skidInfo = 1;
      this.slipRatios[index] = 0;
      this.slipAngles[index] = 0;
      if (!hit.body || wheel.suspensionForce <= 0) {
        this.wheelOmega[index] = clamp(omega - clamp(omega, brakeTorque * dt / WHEEL_INERTIA), 430);
        continue;
      }

      this.numWheelsOnGround++;
      const normal = hit.hitNormalWorld;
      this.axle.set(1, 0, 0);
      this.getWheelTransformWorld(index).quaternion.vmult(this.axle, this.axle);
      this.axle.addScaledVector(-this.axle.dot(normal), normal, this.axle);
      this.axle.normalize();
      this.axle.cross(normal, this.forward);
      this.forward.normalize();
      body.getVelocityAtWorldPoint(hit.hitPointWorld, this.velocity);
      const longitudinal = this.velocity.dot(this.forward);
      // At low wheel speed the rolling contact may attempt to spin the wheel up
      // during the same step. Account for the brake's static holding torque.
      const brakeLimit = brakeTorque * dt / WHEEL_INERTIA;
      // A brake can hold a nearly stationary wheel, but it cannot create
      // opposite wheel rotation. The previous implementation injected reverse
      // angular velocity here, producing a residual crawl after hard braking.
      if (Math.abs(omega) <= brakeLimit) omega = 0;
      else omega -= Math.sign(omega) * brakeLimit;
      const lateral = this.velocity.dot(this.axle);
      const referenceSpeed = Math.max(3, Math.abs(longitudinal));
      const load = wheel.suspensionForce;
      const grip = 1.04 * wheel.frictionSlip / 5 * this.surfaceGrip(hit.hitPointWorld.x, hit.hitPointWorld.z);
      const limit = grip * load * dt;

      // Solve the tyre's rolling-speed error against the inertia of both the wheel
      // and chassis. The combined ellipse then limits the available contact impulse.
      const slipVelocity = omega * radius - longitudinal;
      const longitudinalCompliance = referenceSpeed / (load * 14 * dt);
      const lateralCompliance = referenceSpeed / (load * 12 * dt);
      const rollingLoss = ROLLING_RESISTANCE * load * dt * clamp(longitudinal / 0.8, 1);
      const normalImpulse = slipVelocity / (radius * radius / WHEEL_INERTIA + 1 / quarterMass + longitudinalCompliance);
      const lateralImpulse = -lateral / (1 / quarterMass + lateralCompliance);
      const magnitude = Math.hypot(normalImpulse - rollingLoss, lateralImpulse);
      const scale = magnitude > limit ? limit / magnitude : 1;
      wheel.forwardImpulse = (normalImpulse - rollingLoss) * scale;
      wheel.sideImpulse = lateralImpulse * scale;
      wheel.skidInfo = scale;
      wheel.sliding = scale < 0.94;
      this.sliding ||= wheel.sliding;
      this.wheelOmega[index] = clamp(omega - normalImpulse * scale * radius / WHEEL_INERTIA, 430);
      this.slipRatios[index] = (this.wheelOmega[index] * radius - longitudinal) / referenceSpeed;
      this.slipAngles[index] = Math.atan2(lateral, referenceSpeed);

      this.forward.scale(wheel.forwardImpulse, this.impulse);
      this.impulse.addScaledVector(wheel.sideImpulse, this.axle, this.impulse);
      hit.hitPointWorld.vsub(body.position, this.offset);
      body.applyImpulse(this.impulse, this.offset);
    }
  }
}
