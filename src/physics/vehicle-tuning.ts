import { CAR } from '../config';

/**
 * DriveX Vehicle Physics Tuning Constants & Multi-Vehicle Profile Definitions
 *
 * Units: distance (m), velocity (m/s), force (N), torque (N·m), angle (rad).
 */

// ── World & Solver Step ─────────────────────────────────────
export const FIXED_TIME_STEP = 1 / 60;
export const MAX_SUBSTEPS = 6;
export const GRAVITY = -9.81;

// ── Chassis & Suspension ────────────────────────────────────
export const CHASSIS_MASS = 750;
export const CHASSIS_LINEAR_DAMPING = 0.05;
export const CHASSIS_ANGULAR_DAMPING = 0.75;
export const CHASSIS_SHAPE_HEIGHT_RATIO = 0.26;
export const CHASSIS_SHAPE_LENGTH_INSET = 0.05;
export const CHASSIS_SHAPE_OFFSET_Y = -0.1;

export const SUSPENSION_STIFFNESS = 45;
export const SUSPENSION_REST_LENGTH = 0.38;
export const MAX_SUSPENSION_TRAVEL = 0.25;
export const WHEEL_FRICTION_SLIP = 3.2;
export const DAMPING_RELAXATION = 6.0;
export const FRONT_DAMPING_COMPRESSION = 14;
export const MAX_SUSPENSION_FORCE = 200000;
export const ROLL_INFLUENCE = 0.05;
export const CUSTOM_SLIDING_ROTATIONAL_SPEED = 30;

export const WHEEL_Z_RATIO = 0.37;
export const WHEEL_X_EXTRA = 0.15;
export const WHEEL_Y_OFFSET = -0.24;
export const CHASSIS_SPAWN_HEIGHT =
  Math.abs(WHEEL_Y_OFFSET) + SUSPENSION_REST_LENGTH + CAR.wheelRadius + 0.03;

// ── Powertrain & Braking ────────────────────────────────────
export const ENGINE_FORCE = 3200;
export const FRONT_DRIVE_RATIO = 0.5;
export const THROTTLE_RAMP_RATE = 5;
export const THROTTLE_RAMP_RELEASE_MULTIPLIER = 2.5;

export const BRAKE_BIAS_FRONT = 0.6;
export const BRAKE_FORCE = 55;
export const ENGINE_BRAKE = 50;
export const COAST_BRAKE = 4;
export const REVERSE_FORCE_RATIO = 0.65;
export const REVERSE_MAX_SPEED = 8;
export const REVERSE_TURN_MAX_SPEED = 10;
export const FORWARD_MAX_SPEED = 200 / 3.6;
export const SPEED_TAPER_START_RATIO = 0.85;
export const SPEED_TAPER_RANGE_RATIO = 0.13;
export const REVERSE_DETECT_SPEED = -0.5;

// ── Speed-Sensitive Steering ────────────────────────────────
export const MAX_STEER_SLOW = 0.65;
export const MAX_STEER_FAST = 0.12;
export const STEER_FALLOFF_SPEED = 45;
export const STEER_INPUT_DEADZONE = 0.05;
export const STEER_FORCE_LOSS_AT_FULL_LOCK = 0.45;

export const STEER_SLEW_VMAX = 4.2;
export const STEER_SLEW_ACCEL = 38;
export const STEER_SLEW_SPEED_POWER = 1.3;

// ── Drift & Tire Grip ───────────────────────────────────────
export const DRIFT_SLIP_ENTER = 0.35;
export const DRIFT_SLIP_EXIT = 0.15;
export const DRIFT_MIN_SPEED = 8;
export const DRIFT_EXIT_MIN_SPEED = 4;

export const GRIP_FRONT = 5;
export const GRIP_REAR = 3.5;
export const GRIP_FRONT_SLIDING = 3.8;
export const GRIP_REAR_PLANTED = 5.4;
export const GRIP_REAR_HANDBRAKE = 1.35;
export const GRIP_ROLL_START = 0.2;
export const GRIP_ROLL_END = 0.5;

export const CENTERING_SLIP_FADE = 0.9;
export const CENTERING_SLIP_FLOOR = 0.3;
export const CENTERING_STRENGTH = 4;
export const CENTERING_MIN_SPEED = 2;
export const CENTERING_MIN_LATERAL_SPEED = 0.05;
export const SLIP_FORWARD_SPEED_FLOOR = 0.5;

// ── Attitude & Rollover Protection ──────────────────────────
export const ROLL_STAB_UP_LIMIT = 0.97;
export const ROLL_STAB_TORQUE_MAX = 30000;
export const ROLL_STAB_P = 160000;
export const ROLL_STAB_D = 12000;

export const PITCH_COUNTER_MAX = 20000;
export const PITCH_COUNTER_AIR_MAX = 48000;
export const PITCH_COUNTER_THRESHOLD = 0.03;
export const PITCH_COUNTER_P = 160000;
export const PITCH_COUNTER_D = 8000;

export const ATI_SQUAT_FACTOR = 0.45;
export const ATI_SQUAT_MAX = 12000;
export const SQUAT_SPEED_GATE = 30;

export const AIR_ANGULAR_DAMPING = 1.2;
export const MAX_AIR_UPWARD_SPEED = 2.0;

// ── Barrier Collision Rebound ───────────────────────────────
export const COLLISION_BOUNCE = 0.35;
export const COLLISION_MIN_REBOUND = 0.8;
export const COLLISION_SPEED_RETAIN = 0.8;
export const COLLISION_MIN_IMPACT = 1.2;
export const COLLISION_NORMAL_SPEED_THRESHOLD = 0.5;

export const CORNERING_LATERAL_DAMPING = 3;

// ── Custom Vehicle Tuning Profile ───────────────────────────
export interface VehiclePhysicsProfile {
  mass?: number;
  engineForce?: number;
  frontDriveRatio?: number;
  maxSpeedKmh?: number;
  brakeForce?: number;
  gripFront?: number;
  gripRear?: number;
  suspensionStiffness?: number;
  maxSteerSlow?: number;
  maxSteerFast?: number;
}
