import { RAD_PER_SEC_PER_RPM, torqueAtRpm, wattsFromTorque, type PowertrainProfile } from './powertrain-profile';

export type TransmissionMode = 'auto' | 'manual';
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const SHIFT_SECONDS = 0.24;

export class Transmission {
  gear: number;
  rpm = 0;
  engineOn = false;
  starting = false;
  clutchEngagement = 0;
  shaftRpm = 0;
  powerWatts = 0;
  load = 0;
  private crankingTime = 0;
  private shiftTime = 0;
  private cooldown = 0;
  private automaticShaftRpm = 0;
  private limiter = false;
  private readonly clutchCapacity: number;

  constructor(public mode: TransmissionMode, readonly profile: PowertrainProfile) {
    this.gear = mode === 'auto' ? 1 : 0;
    this.clutchCapacity = Math.max(...profile.torque.map((point) => point[1])) * 1.24;
  }

  get gearLabel(): string {
    return this.gear < 0 ? 'R' : this.gear === 0 ? 'N' : String(this.gear);
  }

  private ratio(gear = this.gear): number {
    if (gear === 0) return 0;
    return (gear < 0 ? -this.profile.reverseRatio : this.profile.ratios[gear - 1]) * this.profile.finalDrive;
  }

  private selectGear(next: number, wheelOmega: number): void {
    if (next === this.gear) return;
    const projectedRpm = wheelOmega * this.ratio(next) / RAD_PER_SEC_PER_RPM;
    if (projectedRpm > this.profile.redline * 1.04 || projectedRpm < -400) return;
    this.gear = next;
    this.clutchEngagement = 0;
    this.shiftTime = SHIFT_SECONDS;
    this.cooldown = 0.45;
  }

  shift(direction: 1 | -1, wheelOmega = 0): void {
    if (this.mode === 'manual') {
      this.selectGear(clamp(this.gear + direction, -1, this.profile.ratios.length), wheelOmega);
    }
  }

  toggle(): void {
    this.mode = this.mode === 'auto' ? 'manual' : 'auto';
  }

  start(): boolean {
    if (this.engineOn || this.starting) return false;
    this.starting = true;
    this.crankingTime = this.profile.voice === 'electric' ? 0.02 : 0.52;
    return true;
  }

  stop(): void {
    this.engineOn = false;
    this.starting = false;
  }

  recover(): void {
    this.gear = this.mode === 'auto' ? 1 : 0;
    this.shiftTime = 0;
    this.cooldown = 0;
    this.clutchEngagement = 0;
    this.shaftRpm = 0;
    if (this.engineOn) this.rpm = this.profile.idleRpm;
  }

  /** Returns signed torque in N·m for the driven wheels. No chassis velocity is integrated here. */
  update(dt: number, wheelOmega: number, throttle: number, clutch: boolean, speed: number, slipping = false, braking = false): number {
    const { idleRpm, redline, inertia, efficiency, voice } = this.profile;
    const pedal = clamp(Math.abs(throttle), 0, 1);
    const electric = voice === 'electric';
    this.shiftTime = Math.max(0, this.shiftTime - dt);
    this.cooldown = Math.max(0, this.cooldown - dt);
    const rawShaftRpm = wheelOmega * this.ratio() / RAD_PER_SEC_PER_RPM;
    this.automaticShaftRpm += (rawShaftRpm - this.automaticShaftRpm) * (1 - Math.exp(-dt * 12));

    if (this.mode === 'auto' && !clutch) {
      if (throttle < 0 && Math.abs(speed) < 1.4) this.selectGear(-1, wheelOmega);
      else if (throttle > 0 && this.gear < 1 && speed >= -1) this.selectGear(1, wheelOmega);
      else if (!slipping && this.cooldown === 0 && this.gear > 0) {
        // During a full-throttle launch the clutch can still be at its torque
        // capacity while crank speed reaches the shift point. Use the faster
        // physically connected side of the clutch for the upshift decision;
        // projected shaft RPM still guards the next ratio against over-rev.
        const shiftRpm = Math.max(this.automaticShaftRpm, this.rpm);
        if (shiftRpm > redline * (0.48 + 0.47 * pedal)
            && speed > redline * RAD_PER_SEC_PER_RPM / this.ratio() * this.profile.wheelRadius * 0.3
            && this.gear < this.profile.ratios.length) {
          this.selectGear(this.gear + 1, wheelOmega);
        } else if (this.gear > 1 && rawShaftRpm < redline * (0.18 + 0.16 * pedal)) {
          this.selectGear(this.gear - 1, wheelOmega);
        }
      }
    }

    const ratio = this.ratio();
    const shaftOmega = wheelOmega * ratio;
    this.shaftRpm = shaftOmega / RAD_PER_SEC_PER_RPM;
    this.powerWatts = 0;
    this.load = 0;

    if (this.starting) {
      this.crankingTime -= dt;
      this.rpm += (idleRpm * 0.38 - this.rpm) * (1 - Math.exp(-dt * 9));
      this.clutchEngagement = 0;
      if (this.crankingTime <= 0) {
        this.starting = false;
        this.engineOn = true;
        this.rpm = idleRpm;
        this.limiter = false;
      }
      return 0;
    }
    if (!this.engineOn) {
      this.rpm = Math.max(0, this.rpm - idleRpm * 2.3 * dt);
      this.clutchEngagement = 0;
      return 0;
    }

    const shiftEngagement = clamp(1 - this.shiftTime / SHIFT_SECONDS, 0, 1);
    if (electric) {
      this.rpm = Math.abs(this.shaftRpm);
      this.clutchEngagement = ratio !== 0 ? shiftEngagement : 0;
      this.load = pedal * this.clutchEngagement;
      const torque = torqueAtRpm(this.profile, this.rpm) * this.load * clamp((redline - this.rpm) / 500, 0, 1);
      this.powerWatts = wattsFromTorque(torque, this.rpm);
      return torque * ratio * efficiency;
    }

    if (this.rpm >= redline) this.limiter = true;
    if (this.rpm < redline - 170) this.limiter = false;
    const peakTorque = torqueAtRpm(this.profile, this.rpm);
    const drag = 11 + this.rpm * (pedal > 0.1 ? 0.003 : 0.006);
    const idleControl = clamp((idleRpm - this.rpm) * 0.33 + drag, 0, 55);
    const combustion = this.limiter ? 0 : Math.max(idleControl, peakTorque * pedal);
    const freeOmega = Math.max(0, this.rpm * RAD_PER_SEC_PER_RPM + (combustion - drag) * dt / inertia);

    // An assisted launch regulates slip below idle. With a manual clutch, the pedal
    // controls the capacity and excessive load at low crank speed can stall the engine.
    const automaticLaunch = this.mode === 'auto'
      ? Math.max(
        clamp((this.shaftRpm - idleRpm * 0.36) / (idleRpm * 0.78), 0, 1),
        pedal * clamp((this.rpm / idleRpm - 0.89) * 0.47, 0, 0.72),
      )
      : 1;
    const disconnect = ratio === 0 || clutch || (this.mode === 'auto' && braking && Math.abs(speed) < 2.5);
    const requested = disconnect ? 0 : Math.min(automaticLaunch, shiftEngagement);
    const rate = requested < this.clutchEngagement ? 24 : 7;
    this.clutchEngagement += (requested - this.clutchEngagement) * (1 - Math.exp(-rate * dt));
    if (disconnect) this.clutchEngagement = 0;

    const clutchLimit = this.clutchCapacity * Math.min(this.clutchEngagement, shiftEngagement);
    // Disc compliance includes the connected shaft and tyres. Treating the shaft
    // as fixed gives alternating full driving and braking torque on successive steps.
    // At light load and steady speed the lock can follow the shaft directly.
    const mismatch = freeOmega - shaftOmega;
    const nearLock = this.mode === 'manual' && Math.abs(mismatch) < 21 && !slipping;
    const effectiveInertia = nearLock ? inertia : 1 / (1 / inertia + ratio * ratio / 8);
    const torqueToShaft = clamp(mismatch * effectiveInertia / dt * this.clutchEngagement, -clutchLimit, clutchLimit);
    this.rpm = clamp((freeOmega - torqueToShaft * dt / inertia) / RAD_PER_SEC_PER_RPM, 0, redline * 1.16);
    if (this.mode === 'manual' && this.rpm < idleRpm * 0.53 && this.clutchEngagement > 0.35) {
      this.stop();
      this.rpm = 0;
      return 0;
    }
    this.powerWatts = wattsFromTorque(Math.max(0, combustion - drag), this.rpm);
    this.load = clamp(Math.max(0, torqueToShaft) / Math.max(1, peakTorque), 0, 1);
    return torqueToShaft * ratio * efficiency;
  }
}

const MODE_STORAGE = 'drivex.transmission.v1';

export function loadTransmissionMode(): TransmissionMode {
  try { return localStorage.getItem(MODE_STORAGE) === 'manual' ? 'manual' : 'auto'; }
  catch { return 'auto'; }
}

export function saveTransmissionMode(mode: TransmissionMode): void {
  try { localStorage.setItem(MODE_STORAGE, mode); }
  catch { /* Storage can be unavailable in a private browsing session. */ }
}
