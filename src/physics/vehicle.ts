import * as CANNON from 'cannon-es';
import { CAR } from '../config';
import { RoadTires } from './road-tires';
import type { PowertrainProfile } from './powertrain-profile';
import {
  AIR_ANGULAR_DAMPING,
  ATI_SQUAT_FACTOR,
  ATI_SQUAT_MAX,
  BRAKE_BIAS_FRONT,
  BRAKE_FORCE,
  CENTERING_MIN_LATERAL_SPEED,
  CENTERING_MIN_SPEED,
  CENTERING_SLIP_FADE,
  CENTERING_SLIP_FLOOR,
  CENTERING_STRENGTH,
  CHASSIS_ANGULAR_DAMPING,
  CHASSIS_LINEAR_DAMPING,
  CHASSIS_MASS,
  CHASSIS_SHAPE_HEIGHT_RATIO,
  CHASSIS_SHAPE_LENGTH_INSET,
  CHASSIS_SHAPE_OFFSET_Y,
  COAST_BRAKE,
  COLLISION_BOUNCE,
  COLLISION_MIN_IMPACT,
  COLLISION_MIN_REBOUND,
  COLLISION_NORMAL_SPEED_THRESHOLD,
  COLLISION_SPEED_RETAIN,
  CORNERING_LATERAL_DAMPING,
  CUSTOM_SLIDING_ROTATIONAL_SPEED,
  DAMPING_RELAXATION,
  DRIFT_EXIT_MIN_SPEED,
  DRIFT_MIN_SPEED,
  DRIFT_SLIP_ENTER,
  DRIFT_SLIP_EXIT,
  ENGINE_BRAKE,
  ENGINE_FORCE,
  FIXED_TIME_STEP,
  FORWARD_MAX_SPEED,
  FRONT_DAMPING_COMPRESSION,
  FRONT_DRIVE_RATIO,
  GRAVITY,
  GRIP_FRONT,
  GRIP_FRONT_SLIDING,
  GRIP_REAR,
  GRIP_REAR_PLANTED,
  GRIP_ROLL_END,
  GRIP_ROLL_START,
  MAX_AIR_UPWARD_SPEED,
  MAX_STEER_FAST,
  MAX_STEER_SLOW,
  MAX_SUBSTEPS,
  MAX_SUSPENSION_FORCE,
  MAX_SUSPENSION_TRAVEL,
  PITCH_COUNTER_AIR_MAX,
  PITCH_COUNTER_D,
  PITCH_COUNTER_MAX,
  PITCH_COUNTER_P,
  PITCH_COUNTER_THRESHOLD,
  REVERSE_DETECT_SPEED,
  REVERSE_FORCE_RATIO,
  REVERSE_MAX_SPEED,
  REVERSE_TURN_MAX_SPEED,
  ROLL_INFLUENCE,
  ROLL_STAB_D,
  ROLL_STAB_P,
  ROLL_STAB_TORQUE_MAX,
  ROLL_STAB_UP_LIMIT,
  SLIP_FORWARD_SPEED_FLOOR,
  SPEED_TAPER_RANGE_RATIO,
  SPEED_TAPER_START_RATIO,
  SQUAT_SPEED_GATE,
  STEER_FALLOFF_SPEED,
  STEER_INPUT_DEADZONE,
  STEER_SLEW_ACCEL,
  STEER_SLEW_SPEED_POWER,
  STEER_SLEW_VMAX,
  SUSPENSION_REST_LENGTH,
  SUSPENSION_STIFFNESS,
  THROTTLE_RAMP_RATE,
  THROTTLE_RAMP_RELEASE_MULTIPLIER,
  WHEEL_FRICTION_SLIP,
  WHEEL_X_EXTRA,
  WHEEL_Y_OFFSET,
  WHEEL_Z_RATIO,
  type VehiclePhysicsProfile,
} from './vehicle-tuning';
export { CHASSIS_SPAWN_HEIGHT, type VehiclePhysicsProfile } from './vehicle-tuning';

export interface VehicleInput {
  throttle: number;
  brake: number;
  steering: number;
  handbrake?: boolean;
  driveFactor?: number;
  wheelTorque?: number;
  /**
   * Reconstructed realistic handling mode (enabled in all live gameplay & 10-scenario tests):
   * - Speed-sensitive lateral-G bounded steering authority
   * - Progressive turn-in rate at speed with crisp countersteering
   * - Planted rear tire grip (Rear > Front) so normal turns never snap into a drift
   * - Decoupled handbrake rear breakaway with controlled yaw inertia
   */
  progressiveSteer?: boolean;
}

export interface VehicleState {
  position: CANNON.Vec3;
  quaternion: CANNON.Quaternion;
  forward: CANNON.Vec3;
  up: CANNON.Vec3;
  velocity: CANNON.Vec3;
  angularVelocity: CANNON.Vec3;
  forwardSpeed: number;
  absoluteSpeed: number;
  lateralSpeed?: number;
  lateralG?: number;
  longitudinalG?: number;
}

export class CarPhysics {
  readonly world: CANNON.World;
  readonly chassis: CANNON.Body;
  fixedTimeStep = FIXED_TIME_STEP;
  maxSubSteps = MAX_SUBSTEPS;
  onBarrierCollide: ((impactSpeed: number) => void) | null = null;

  private readonly vehicle: CANNON.RaycastVehicle;
  private readonly roadTires: RoadTires | null;
  private readonly barrierIds = new Set<number>();
  private readonly onCollide: (event: { body: CANNON.Body; contact: CANNON.ContactEquation }) => void;
  private barrierHit: { body: CANNON.Body; normal: CANNON.Vec3; impact: number } | null = null;

  private steerCurrent = 0;
  private steerVel = 0;
  private throttleActual = 0;
  private handbrakeBlend = 0;
  private drift = false;
  private prevForwardSpeed = 0;
  private longitudinalG = 0;
  private lateralG = 0;

  private engineForce = ENGINE_FORCE;
  private frontDriveRatio = FRONT_DRIVE_RATIO;
  private forwardMaxSpeed = FORWARD_MAX_SPEED;
  private brakeForce = BRAKE_FORCE;
  private gripFront = GRIP_FRONT;
  private gripRear = GRIP_REAR;
  private maxSteerSlow = MAX_STEER_SLOW;
  private maxSteerFast = MAX_STEER_FAST;
  private readonly roadLoadForce = new CANNON.Vec3();
  private readonly wheelbase: number;

  constructor(
    profile?: VehiclePhysicsProfile,
    private readonly powertrain?: PowertrainProfile,
    dimensions = { width: CAR.width as number, height: CAR.height as number, length: CAR.length as number, wheelbase: CAR.length * WHEEL_Z_RATIO * 2 },
  ) {
    this.wheelbase = dimensions.wheelbase;
    if (profile) {
      if (profile.engineForce !== undefined) this.engineForce = profile.engineForce;
      if (profile.frontDriveRatio !== undefined) this.frontDriveRatio = profile.frontDriveRatio;
      if (profile.maxSpeedKmh !== undefined) this.forwardMaxSpeed = profile.maxSpeedKmh / 3.6;
      if (profile.brakeForce !== undefined) this.brakeForce = profile.brakeForce;
      if (profile.gripFront !== undefined) this.gripFront = profile.gripFront;
      if (profile.gripRear !== undefined) this.gripRear = profile.gripRear;
      if (profile.maxSteerSlow !== undefined) this.maxSteerSlow = profile.maxSteerSlow;
      if (profile.maxSteerFast !== undefined) this.maxSteerFast = profile.maxSteerFast;
    }

    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, GRAVITY, 0) });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);

    const chassisShape = new CANNON.Box(
      new CANNON.Vec3(
        dimensions.width / 2,
        dimensions.height * CHASSIS_SHAPE_HEIGHT_RATIO,
        dimensions.length / 2 - CHASSIS_SHAPE_LENGTH_INSET,
      ),
    );
    this.chassis = new CANNON.Body({
      mass: profile?.mass ?? CHASSIS_MASS,
      linearDamping: powertrain ? 0 : CHASSIS_LINEAR_DAMPING,
      angularDamping: powertrain ? 0.28 : CHASSIS_ANGULAR_DAMPING,
      collisionFilterGroup: powertrain ? 2 : 1,
    });
    this.chassis.addShape(chassisShape, new CANNON.Vec3(0, CHASSIS_SHAPE_OFFSET_Y, 0));

    const Vehicle = powertrain ? RoadTires : CANNON.RaycastVehicle;
    this.vehicle = new Vehicle({
      chassisBody: this.chassis,
      indexRightAxis: 0,
      indexForwardAxis: 2,
      indexUpAxis: 1,
    });
    this.roadTires = this.vehicle instanceof RoadTires ? this.vehicle : null;

    const wheelOptionsBase = {
      radius: powertrain?.wheelRadius ?? CAR.wheelRadius,
      directionLocal: new CANNON.Vec3(0, -1, 0),
      suspensionStiffness: profile?.suspensionStiffness ?? SUSPENSION_STIFFNESS,
      suspensionRestLength: SUSPENSION_REST_LENGTH,
      maxSuspensionTravel: MAX_SUSPENSION_TRAVEL,
      frictionSlip: WHEEL_FRICTION_SLIP,
      dampingRelaxation: DAMPING_RELAXATION,
      dampingCompression: FRONT_DAMPING_COMPRESSION,
      maxSuspensionForce: MAX_SUSPENSION_FORCE,
      rollInfluence: ROLL_INFLUENCE,
      axleLocal: new CANNON.Vec3(-1, 0, 0),
      useCustomSlidingRotationalSpeed: true,
      customSlidingRotationalSpeed: CUSTOM_SLIDING_ROTATIONAL_SPEED,
    };

    const zFront = dimensions.wheelbase / 2;
    const zRear = -zFront;
    const xOffset = powertrain ? dimensions.width * 0.46 : CAR.width / 2 + WHEEL_X_EXTRA;
    const yOffset = WHEEL_Y_OFFSET;

    for (const [x, z] of [
      [-xOffset, zFront],
      [xOffset, zFront],
      [-xOffset, zRear],
      [xOffset, zRear],
    ]) {
      this.vehicle.addWheel({
        ...wheelOptionsBase,
        chassisConnectionPointLocal: new CANNON.Vec3(x, yOffset, z),
      });
    }

    this.vehicle.addToWorld(this.world);

    this.onCollide = (event) => {
      if (!this.barrierIds.has(event.body.id)) return;
      const contact = event.contact;
      if (!contact) return;
      const impact = Math.abs(contact.getImpactVelocityAlongNormal?.() ?? 0);
      if (impact > 0) {
        this.onBarrierCollide?.(impact);
        if (!this.barrierHit || impact > this.barrierHit.impact) {
          const n = contact.ni.clone();
          const contactPoint = new CANNON.Vec3();
          if (contact.bi === this.chassis) {
            contact.bi.position.vadd(contact.ri, contactPoint);
          } else {
            contact.bj.position.vadd(contact.rj, contactPoint);
          }
          const away = this.chassis.position.vsub(contactPoint);
          if (away.length() > 0 && n.dot(away) < 0) n.negate(n);
          this.barrierHit = { body: event.body, normal: n, impact };
        }
      }
    };
    this.chassis.addEventListener('collide', this.onCollide);
  }

  configureRoad(surfaceGrip: (x: number, z: number) => number, tractionControl: boolean, abs: boolean): void {
    if (!this.roadTires) return;
    this.roadTires.surfaceGrip = surfaceGrip;
    this.roadTires.tractionControl = tractionControl;
    this.roadTires.abs = abs;
  }

  getWheelKinematics() {
    const wheels = this.roadTires;
    if (!wheels) return { omega: 0, slipping: false, abs: false, traction: false, contacts: 0, slip: 0 };
    const front = this.frontDriveRatio;
    const omega = ((wheels.wheelOmega[0] + wheels.wheelOmega[1]) * front
      + (wheels.wheelOmega[2] + wheels.wheelOmega[3]) * (1 - front)) / 2;
    const frontSlip = Math.max(Math.abs(wheels.slipRatios[0]), Math.abs(wheels.slipRatios[1]));
    const rearSlip = Math.max(Math.abs(wheels.slipRatios[2]), Math.abs(wheels.slipRatios[3]));
    const drivenSlip = front === 1 ? frontSlip : front === 0 ? rearSlip : Math.max(frontSlip, rearSlip);
    return {
      omega, slipping: drivenSlip > 0.25, abs: wheels.absActive, traction: wheels.tractionActive,
      contacts: wheels.numWheelsOnGround, slip: Math.max(frontSlip, rearSlip),
    };
  }

  setProfile(profile: VehiclePhysicsProfile): void {
    if (profile.mass !== undefined) {
      this.chassis.mass = profile.mass;
      this.chassis.updateMassProperties();
    }
    if (profile.engineForce !== undefined) this.engineForce = profile.engineForce;
    if (profile.frontDriveRatio !== undefined) this.frontDriveRatio = profile.frontDriveRatio;
    if (profile.maxSpeedKmh !== undefined) this.forwardMaxSpeed = profile.maxSpeedKmh / 3.6;
    if (profile.brakeForce !== undefined) this.brakeForce = profile.brakeForce;
    if (profile.gripFront !== undefined) this.gripFront = profile.gripFront;
    if (profile.gripRear !== undefined) this.gripRear = profile.gripRear;
    if (profile.maxSteerSlow !== undefined) this.maxSteerSlow = profile.maxSteerSlow;
    if (profile.maxSteerFast !== undefined) this.maxSteerFast = profile.maxSteerFast;
    if (profile.suspensionStiffness !== undefined) {
      for (const w of this.vehicle.wheelInfos) {
        w.suspensionStiffness = profile.suspensionStiffness;
      }
    }
  }

  addGround(body: CANNON.Body): void {
    body.updateAABB();
    this.world.addBody(body);
  }

  markBarrier(body: CANNON.Body): void {
    this.barrierIds.add(body.id);
  }

  maxSteerAt(speed: number): number {
    const t = Math.min(1, Math.max(0, speed) / STEER_FALLOFF_SPEED);
    const eased = 1 - Math.pow(1 - t, 1.7);
    return this.maxSteerSlow + (this.maxSteerFast - this.maxSteerSlow) * eased;
  }

  /**
   * Speed-sensitive steering limit for realistic road driving:
   * - Generous steering authority at low speed (0–25 km/h) for tight junctions and U-turns
   * - Progressive lateral-G bounded steering at medium speeds (35–90 km/h)
   * - Composed, progressive steering at high speeds (100–220 km/h) so the car never snap-rotates
   */
  realisticSteerLimitAt(speed: number): number {
    const s = Math.max(0, speed);
    if (s <= 6.5) return 0.56;
    const maxLatAccel = 8.8; // ~0.9G progressive cornering envelope
    const kinematicAngle = Math.atan((this.wheelbase * maxLatAccel) / (s * s));
    return Math.min(0.56, Math.max(this.roadTires ? 0.012 : 0.055, kinematicAngle));
  }

  private computeSlipAngle(): number {
    const fwd = new CANNON.Vec3(0, 0, 1);
    this.chassis.quaternion.vmult(fwd, fwd);
    const right = new CANNON.Vec3(1, 0, 0);
    this.chassis.quaternion.vmult(right, right);
    const v = this.chassis.velocity;
    const fwdComp = Math.max(Math.abs(v.dot(fwd)), SLIP_FORWARD_SPEED_FLOOR);
    return Math.atan2(Math.abs(v.dot(right)), fwdComp);
  }

  private trackSteer(target: number, dt: number, progressive = false): void {
    const diff = target - this.steerCurrent;
    if (Math.abs(diff) < 1e-5) {
      this.steerCurrent = target;
      this.steerVel = 0;
      return;
    }
    const speed = Math.max(0, this.forwardSpeed());
    const speedT = Math.min(1, speed / STEER_FALLOFF_SPEED);
    let vmax = STEER_SLEW_VMAX * (1 + STEER_SLEW_SPEED_POWER * speedT);
    let accel = STEER_SLEW_ACCEL;

    if (progressive && speed > 3) {
      const isTurningOut =
        Math.abs(target) > Math.abs(this.steerCurrent) && target * this.steerCurrent >= -1e-4;
      if (isTurningOut) {
        // Smooth, progressive turn-in that softens at higher speeds
        vmax = Math.max(0.65, 1.85 * (1 - 0.55 * speedT));
        accel = 12;
      } else {
        // Crisp return-to-center and countersteering
        vmax = 3.2;
        accel = 28;
      }
    }

    const goalVel = Math.sign(diff) * Math.min(vmax, Math.sqrt(2 * accel * Math.abs(diff)));
    const dvMax = accel * dt;
    this.steerVel += Math.max(-dvMax, Math.min(dvMax, goalVel - this.steerVel));
    const next = this.steerCurrent + this.steerVel * dt;
    if ((next - target) * diff >= 0 || Math.abs(next - target) < 1e-5) {
      this.steerCurrent = target;
      this.steerVel = 0;
      return;
    }
    this.steerCurrent = next;
  }

  update(input: VehicleInput, dt: number): void {
    const fwdBefore = this.forwardSpeed();
    const absFwd = Math.abs(fwdBefore);
    const maxAngle =
      input.progressiveSteer && !input.handbrake
        ? this.realisticSteerLimitAt(absFwd)
        : this.maxSteerAt(absFwd);
    const targetSteer = input.steering * maxAngle;
    this.trackSteer(targetSteer, dt, !!input.progressiveSteer && !input.handbrake);

    const throttleRate =
      input.throttle !== 0
        ? THROTTLE_RAMP_RATE
        : THROTTLE_RAMP_RATE * THROTTLE_RAMP_RELEASE_MULTIPLIER;
    this.throttleActual +=
      (input.throttle - this.throttleActual) * Math.min(1, throttleRate * dt);

    const hbTarget = input.handbrake ? 1 : 0;
    const hbRate = input.handbrake ? 14 : 6;
    this.handbrakeBlend += (hbTarget - this.handbrakeBlend) * Math.min(1, hbRate * dt);

    const slipAngle = this.computeSlipAngle();
    const absSpeed = this.chassis.velocity.length();

    if (!this.drift) {
      const enterThreshold = input.progressiveSteer && !input.handbrake ? 0.28 : DRIFT_SLIP_ENTER;
      if (
        absSpeed > DRIFT_MIN_SPEED &&
        (slipAngle > enterThreshold || (input.handbrake && slipAngle > 0.14))
      ) {
        this.drift = true;
      }
    } else if (slipAngle < DRIFT_SLIP_EXIT || absSpeed < DRIFT_EXIT_MIN_SPEED) {
      this.drift = false;
    }

    const contactCount = this.vehicle.wheelInfos.filter((w) => w.isInContact).length;
    if (!this.roadTires && contactCount >= 2 && absSpeed > CENTERING_MIN_SPEED) {
      const right = new CANNON.Vec3(1, 0, 0);
      this.chassis.quaternion.vmult(right, right);
      right.y = 0;
      if (right.lengthSquared() > 1e-6) {
        right.normalize();
        const lateralSpeed = this.chassis.velocity.dot(right);
        if (Math.abs(lateralSpeed) > CENTERING_MIN_LATERAL_SPEED) {
          const cornerDamp = input.progressiveSteer ? 8.8 : CORNERING_LATERAL_DAMPING;
          const centerStrength = input.progressiveSteer
            ? 9.5
            : CENTERING_STRENGTH *
              Math.max(CENTERING_SLIP_FLOOR, 1 - slipAngle / CENTERING_SLIP_FADE);
          const strength = input.handbrake
            ? 0.45
            : Math.abs(input.steering) < STEER_INPUT_DEADZONE
              ? centerStrength
              : cornerDamp;
          const fraction = 1 - Math.exp(-strength * (contactCount / 4) * Math.max(0, dt));
          this.chassis.velocity.x -= right.x * lateralSpeed * fraction;
          this.chassis.velocity.z -= right.z * lateralSpeed * fraction;
        }
      }

      // Realistic yaw inertia & rear-tire self-aligning stability when progressiveSteer is active
      if (input.progressiveSteer) {
        const wheelbase = CAR.length * WHEEL_Z_RATIO * 2;
        const kinematicYaw =
          (fwdBefore * Math.tan(this.steerCurrent)) / Math.max(1.8, wheelbase);
        const currentYaw = this.chassis.angularVelocity.y;
        if (!input.handbrake) {
          if (Math.abs(input.steering) < STEER_INPUT_DEADZONE) {
            this.chassis.angularVelocity.y *= Math.exp(-9.5 * (contactCount / 4) * dt);
          } else {
            const yawExcess = currentYaw - kinematicYaw;
            const damp = 1 - Math.exp(-9.5 * (contactCount / 4) * dt);
            this.chassis.angularVelocity.y -= yawExcess * damp;
          }
        } else if (Math.abs(input.steering) > STEER_INPUT_DEADZONE && absFwd > 5) {
          // Under handbrake with steering input: progressive slide bounded by slip-angle equilibrium (~0.35 rad)
          const slipMargin = Math.max(0, 0.38 - slipAngle);
          const targetSlideYaw =
            kinematicYaw + Math.sign(input.steering) * slipMargin * 2.4;
          this.chassis.angularVelocity.y +=
            (targetSlideYaw - currentYaw) * Math.min(1, 6.0 * dt);
        }
      }
    }

    const gripT = Math.min(
      1,
      Math.max(0, (slipAngle - GRIP_ROLL_START) / (GRIP_ROLL_END - GRIP_ROLL_START)),
    );
    const frontSlip = this.gripFront + (GRIP_FRONT_SLIDING - this.gripFront) * gripT;
    const baseRearSlip = input.progressiveSteer && !this.roadTires ? GRIP_REAR_PLANTED : this.gripRear;
    const rearSlip = input.progressiveSteer
      ? baseRearSlip * (1 - this.handbrakeBlend) + (this.roadTires ? 3.1 : 0.65) * this.handbrakeBlend
      : this.gripRear;

    for (let i = 0; i < this.vehicle.wheelInfos.length; i++) {
      const w = this.vehicle.wheelInfos[i];
      w.frictionSlip = i < 2 ? frontSlip : rearSlip;
    }

    this.vehicle.setSteeringValue(this.steerCurrent, 0);
    this.vehicle.setSteeringValue(this.steerCurrent, 1);

    if (this.roadTires && this.powertrain) {
      const force = -(input.wheelTorque ?? 0) / this.powertrain.wheelRadius / 2;
      this.roadTires.handbrake = !!input.handbrake;
      for (let index = 0; index < 4; index++) {
        const front = index < 2;
        const fraction = front ? this.frontDriveRatio : input.handbrake ? 0 : 1 - this.frontDriveRatio;
        this.vehicle.applyEngineForce(force * fraction, index);
        const brake = input.brake * this.brakeForce * (front ? 1.16 : 0.84);
        this.vehicle.setBrake(!front && input.handbrake ? Math.max(brake, this.brakeForce * 1.7) : brake, index);
      }
      this.chassis.velocity.scale(-0.5 * 1.225 * this.powertrain.dragArea * absSpeed, this.roadLoadForce);
      this.chassis.applyForce(this.roadLoadForce);
    } else {
    let force = -this.throttleActual * this.engineForce * (input.driveFactor ?? 1);
    if (this.throttleActual > 0) {
      const fwdSpeed = this.forwardSpeed();
      if (fwdSpeed >= this.forwardMaxSpeed * SPEED_TAPER_START_RATIO) {
        const taper = Math.max(
          0,
          1 -
            (fwdSpeed - this.forwardMaxSpeed * SPEED_TAPER_START_RATIO) /
              (this.forwardMaxSpeed * SPEED_TAPER_RANGE_RATIO),
        );
        force *= taper;
      }

      const groundNormal = new CANNON.Vec3(0, 1, 0);
      let groundCount = 0;
      for (const w of this.vehicle.wheelInfos) {
        if (w.isInContact && w.raycastResult.hitNormalWorld) {
          groundNormal.vadd(w.raycastResult.hitNormalWorld, groundNormal);
          groundCount++;
        }
      }
      groundNormal.normalize();

      if (
        groundCount > 0 &&
        fwdSpeed < SQUAT_SPEED_GATE &&
        (!input.progressiveSteer || Math.abs(this.steerCurrent) < 0.04)
      ) {
        const totalDrive = 2 * Math.abs(force) * (1 + this.frontDriveRatio);
        const squatCounter = Math.min(ATI_SQUAT_MAX, ATI_SQUAT_FACTOR * totalDrive);
        const rightAxis = new CANNON.Vec3(1, 0, 0);
        this.chassis.quaternion.vmult(rightAxis, rightAxis);
        this.chassis.torque.x += rightAxis.x * squatCounter;
        this.chassis.torque.y += rightAxis.y * squatCounter;
        this.chassis.torque.z += rightAxis.z * squatCounter;
      }

      const fwdNow = new CANNON.Vec3(0, 0, 1);
      this.chassis.quaternion.vmult(fwdNow, fwdNow);
      const pitchUp = Math.asin(Math.max(-1, Math.min(1, fwdNow.dot(groundNormal))));
      if (pitchUp > PITCH_COUNTER_THRESHOLD) {
        const right = new CANNON.Vec3(1, 0, 0);
        this.chassis.quaternion.vmult(right, right);
        const pitchRate = -this.chassis.angularVelocity.dot(right);
        const counter = Math.min(
          groundCount < 2 ? PITCH_COUNTER_AIR_MAX : PITCH_COUNTER_MAX,
          PITCH_COUNTER_P * pitchUp + PITCH_COUNTER_D * Math.max(0, pitchRate),
        );
        this.chassis.torque.x += right.x * counter;
        this.chassis.torque.y += right.y * counter;
        this.chassis.torque.z += right.z * counter;
      }
    } else if (input.throttle < 0) {
      const reverseRatio = REVERSE_FORCE_RATIO;
      force = -this.throttleActual * this.engineForce * reverseRatio * (input.driveFactor ?? 1);
      const reverseMax = REVERSE_MAX_SPEED;
      if (this.forwardSpeed() < -reverseMax || this.chassis.velocity.length() > reverseMax) {
        force = 0;
      }
    }

    const frontForce = force * this.frontDriveRatio;
    this.vehicle.applyEngineForce(frontForce, 0);
    this.vehicle.applyEngineForce(frontForce, 1);
    const rearForce = input.progressiveSteer && input.handbrake ? 0 : force;
    this.vehicle.applyEngineForce(rearForce, 2);
    this.vehicle.applyEngineForce(rearForce, 3);

    const reversing = this.forwardSpeed() < REVERSE_DETECT_SPEED;
    const engineBrake =
      input.throttle === 0 && input.brake === 0 ? (reversing ? ENGINE_BRAKE : COAST_BRAKE) : 0;
    const brake = Math.max(input.brake * this.brakeForce, engineBrake);
    this.vehicle.setBrake(brake * BRAKE_BIAS_FRONT, 0);
    this.vehicle.setBrake(brake * BRAKE_BIAS_FRONT, 1);
    const rearBrake = Math.max(
      brake * (2 - BRAKE_BIAS_FRONT),
      input.handbrake ? this.brakeForce * 0.65 : 0,
    );
    this.vehicle.setBrake(rearBrake, 2);
    this.vehicle.setBrake(rearBrake, 3);
    }

    if (this.vehicle.wheelInfos.every((w) => !w.isInContact)) {
      const airDamp = Math.max(0, 1 - AIR_ANGULAR_DAMPING * dt);
      this.chassis.angularVelocity.scale(airDamp, this.chassis.angularVelocity);
    }

    {
      let rollWheels = 0;
      for (const w of this.vehicle.wheelInfos) {
        if (w.isInContact) rollWheels++;
      }
      if (!this.roadTires && rollWheels > 0) {
        const upNow = new CANNON.Vec3(0, 1, 0);
        this.chassis.quaternion.vmult(upNow, upNow);
        if (upNow.y < ROLL_STAB_UP_LIMIT) {
          const rightNow = new CANNON.Vec3(1, 0, 0);
          this.chassis.quaternion.vmult(rightNow, rightNow);
          const fwdNow = new CANNON.Vec3(0, 0, 1);
          this.chassis.quaternion.vmult(fwdNow, fwdNow);
          const roll = Math.asin(Math.max(-1, Math.min(1, rightNow.y)));
          const rollRate = this.chassis.angularVelocity.dot(fwdNow);
          const counter = Math.min(
            ROLL_STAB_TORQUE_MAX,
            ROLL_STAB_P * roll + ROLL_STAB_D * rollRate,
          );
          this.chassis.torque.x -= fwdNow.x * counter;
          this.chassis.torque.y -= fwdNow.y * counter;
          this.chassis.torque.z -= fwdNow.z * counter;
        }
      }
    }

    if (this.roadTires) this.world.step(dt);
    else this.world.step(this.fixedTimeStep, dt, this.maxSubSteps);

    if (this.roadTires && input.brake > 0.5 && Math.abs(this.forwardSpeed()) < 1.6) {
      // Static brake hold: the rolling tyre model approaches zero
      // asymptotically, so remove only the remaining longitudinal crawl once
      // the requested brake force can physically hold the car. Lateral and
      // vertical motion remain with the rigid-body solver.
      const forward = new CANNON.Vec3(0, 0, 1);
      this.chassis.quaternion.vmult(forward, forward);
      const crawl = this.chassis.velocity.dot(forward);
      this.chassis.velocity.vsub(forward.scale(crawl), this.chassis.velocity);
      for (let index = 0; index < this.roadTires.wheelOmega.length; index++) {
        this.roadTires.wheelOmega[index] = 0;
      }
    }

    let wheelsOnGround = 0;
    for (const w of this.vehicle.wheelInfos) {
      if (w.isInContact) wheelsOnGround++;
    }
    if (!this.roadTires && input.throttle < 0 && Math.abs(input.steering) > STEER_INPUT_DEADZONE) {
      const v = this.chassis.velocity;
      const len = v.length();
      if (len > REVERSE_TURN_MAX_SPEED) {
        v.scale(REVERSE_TURN_MAX_SPEED / len, v);
      }
    }
    if (!this.roadTires && wheelsOnGround === 0 && this.chassis.velocity.y > MAX_AIR_UPWARD_SPEED) {
      this.chassis.velocity.y = MAX_AIR_UPWARD_SPEED;
    }

    if (this.barrierHit) {
      const { normal, impact } = this.barrierHit;
      this.barrierHit = null;
      const v = this.chassis.velocity;
      const vn = v.dot(normal);
      if (impact > COLLISION_MIN_IMPACT && vn < COLLISION_NORMAL_SPEED_THRESHOLD) {
        const rebound = Math.max(COLLISION_BOUNCE * impact, COLLISION_MIN_REBOUND);
        v.vsub(normal.clone().scale(vn + rebound), v);
        v.scale(COLLISION_SPEED_RETAIN, v);
      }
    }

    const fwdSpeedAfter = this.forwardSpeed();
    if (dt > 1e-4) {
      const rawLongG = (fwdSpeedAfter - this.prevForwardSpeed) / dt / 9.81;
      this.longitudinalG += (rawLongG - this.longitudinalG) * Math.min(1, dt * 10);
      const rawLatG = (fwdSpeedAfter * this.chassis.angularVelocity.y) / 9.81;
      this.lateralG += (rawLatG - this.lateralG) * Math.min(1, dt * 10);
    }
    this.prevForwardSpeed = fwdSpeedAfter;
  }

  getState(): VehicleState {
    const forward = new CANNON.Vec3(0, 0, 1);
    this.chassis.quaternion.vmult(forward, forward);
    const up = new CANNON.Vec3(0, 1, 0);
    this.chassis.quaternion.vmult(up, up);
    const right = new CANNON.Vec3(1, 0, 0);
    this.chassis.quaternion.vmult(right, right);
    const forwardSpeed = this.chassis.velocity.dot(forward);
    const lateralSpeed = this.chassis.velocity.dot(right);
    return {
      position: this.chassis.position,
      quaternion: this.chassis.quaternion,
      forward,
      up,
      velocity: this.chassis.velocity,
      angularVelocity: this.chassis.angularVelocity,
      forwardSpeed,
      absoluteSpeed: this.chassis.velocity.length(),
      lateralSpeed,
      lateralG: this.lateralG,
      longitudinalG: this.longitudinalG,
    };
  }

  reset(position: CANNON.Vec3, quaternion: CANNON.Quaternion): void {
    this.chassis.position.copy(position);
    this.chassis.quaternion.copy(quaternion);
    this.chassis.previousPosition.copy(position);
    this.chassis.previousQuaternion.copy(quaternion);
    this.chassis.velocity.setZero();
    this.chassis.angularVelocity.setZero();
    this.chassis.aabbNeedsUpdate = true;
    this.chassis.updateAABB();
    this.chassis.wakeUp();
    this.throttleActual = 0;
    this.steerCurrent = 0;
    this.steerVel = 0;
    this.handbrakeBlend = 0;
    this.drift = false;
    this.prevForwardSpeed = 0;
    this.longitudinalG = 0;
    this.lateralG = 0;
    this.barrierHit = null;
    this.roadTires?.resetTires();
    for (let i = 0; i < this.vehicle.wheelInfos.length; i++) {
      this.vehicle.updateWheelTransform(i);
    }
  }

  getWheelTransform(index: number): CANNON.Transform {
    const wheel = this.vehicle.wheelInfos[index];
    const contact = wheel.isInContact;
    this.vehicle.updateWheelTransform(index);
    wheel.isInContact = contact;
    return wheel.worldTransform;
  }

  debugWheelStates(): Array<{
    isInContact: boolean;
    suspensionForce: number;
    sideImpulse: number;
    skidInfo: number;
    sliding: boolean;
    slipAngle: number;
  }> {
    return this.vehicle.wheelInfos.map((w, i) => ({
      isInContact: w.isInContact,
      suspensionForce: w.suspensionForce,
      sideImpulse: w.sideImpulse,
      skidInfo: w.skidInfo,
      sliding: w.sliding,
      slipAngle: this.vehicle.wheelInfos[i].steering,
    }));
  }

  getSteering(): number {
    return this.steerCurrent;
  }

  get rideHeight(): number {
    const wheel = this.vehicle.wheelInfos[0];
    return Math.abs(WHEEL_Y_OFFSET) + wheel.suspensionRestLength + wheel.radius - (-GRAVITY / 4 / wheel.suspensionStiffness);
  }

  getDrifting(): boolean {
    return this.drift;
  }

  getSlipAngle(): number {
    return this.computeSlipAngle();
  }

  private forwardSpeed(): number {
    const fwd = new CANNON.Vec3(0, 0, 1);
    this.chassis.quaternion.vmult(fwd, fwd);
    return this.chassis.velocity.dot(fwd);
  }

  dispose(): void {
    this.chassis.removeEventListener('collide', this.onCollide);
    this.vehicle.removeFromWorld(this.world);
    this.world.removeBody(this.chassis);
  }
}
