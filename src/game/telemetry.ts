export interface PerformanceTelemetrySnapshot {
  currentSpeedKmh: number;
  maxSpeedKmh: number;
  rpm: number;
  gear: string;
  transmission: string;
  elapsedRunSec: number;
  distanceTravelledM: number;
  zeroToSixtySec: number | null;
  zeroToHundredSec: number | null;
  zeroToTwoHundredSec: number | null;
  quarterMileSec: number | null;
  quarterMileTrapKmh: number | null;
  lastBrakingDistanceM: number | null;
  lastBrakingInitialKmh: number | null;
  peakLateralG: number;
  slipAngleDeg: number;
  wheelsInContact: number;
  collisionCount: number;
  activeZoneLabel: string;
  runActive: boolean;
}

/**
 * Real-time performance telemetry computer driven strictly by actual physics steps.
 * Never invents statistics: timers start at launch from standstill (< 2 km/h -> throttle)
 * and record exact physics timestamps when thresholds are crossed.
 */
export class PerformanceTelemetryComputer {
  private maxSpeedKmh = 0;
  private elapsedRunSec = 0;
  private distanceTravelledM = 0;
  private zeroToSixtySec: number | null = null;
  private zeroToHundredSec: number | null = null;
  private zeroToTwoHundredSec: number | null = null;
  private quarterMileSec: number | null = null;
  private quarterMileTrapKmh: number | null = null;
  private lastBrakingDistanceM: number | null = null;
  private lastBrakingInitialKmh: number | null = null;
  private peakLateralG = 0;

  private runActive = false;
  private armedForLaunch = true;
  private brakingActive = false;
  private brakeStartPos: { x: number; z: number } | null = null;
  private brakeInitialKmh = 0;
  private lastPos: { x: number; z: number } | null = null;

  resetRun(): void {
    this.maxSpeedKmh = 0;
    this.elapsedRunSec = 0;
    this.distanceTravelledM = 0;
    this.zeroToSixtySec = null;
    this.zeroToHundredSec = null;
    this.zeroToTwoHundredSec = null;
    this.quarterMileSec = null;
    this.quarterMileTrapKmh = null;
    this.lastBrakingDistanceM = null;
    this.lastBrakingInitialKmh = null;
    this.peakLateralG = 0;
    this.runActive = false;
    this.armedForLaunch = true;
    this.brakingActive = false;
    this.brakeStartPos = null;
    this.brakeInitialKmh = 0;
    this.lastPos = null;
  }

  /**
   * Prepare for a fresh standing-start run (clears split timers while preserving session Vmax if desired, or resets all).
   */
  armStandingStart(pos: { x: number; z: number }): void {
    this.elapsedRunSec = 0;
    this.distanceTravelledM = 0;
    this.zeroToSixtySec = null;
    this.zeroToHundredSec = null;
    this.zeroToTwoHundredSec = null;
    this.quarterMileSec = null;
    this.quarterMileTrapKmh = null;
    this.runActive = false;
    this.armedForLaunch = true;
    this.maxSpeedKmh = 0;
    this.peakLateralG = 0;
    this.lastBrakingDistanceM = null;
    this.lastBrakingInitialKmh = null;
    this.lastPos = { x: pos.x, z: pos.z };
  }

  sample(params: {
    pos: { x: number; z: number };
    speedKmh: number;
    throttle: number;
    brake: number;
    lateralG: number;
    dt: number;
  }): void {
    const { pos, speedKmh, throttle, brake, lateralG, dt } = params;

    if (speedKmh > this.maxSpeedKmh) {
      this.maxSpeedKmh = speedKmh;
    }
    if (Math.abs(lateralG) > this.peakLateralG) {
      this.peakLateralG = Math.abs(lateralG);
    }

    if (speedKmh < 0.4 && Math.abs(throttle) < 0.02) this.armedForLaunch = true;

    // Standing-start timing starts once per stop, on throttle from rest
    if (this.armedForLaunch && !this.runActive && speedKmh < 2 && throttle > 0.2) {
      this.armedForLaunch = false;
      this.elapsedRunSec = 0;
      this.distanceTravelledM = 0;
      this.zeroToSixtySec = null;
      this.zeroToHundredSec = null;
      this.zeroToTwoHundredSec = null;
      this.quarterMileSec = null;
      this.quarterMileTrapKmh = null;
      this.runActive = true;
      this.lastPos = { x: pos.x, z: pos.z };
    }

    if (this.lastPos) {
      const stepDist = Math.hypot(pos.x - this.lastPos.x, pos.z - this.lastPos.z);
      if (stepDist < 50) {
        this.distanceTravelledM += stepDist;
      }
    }
    this.lastPos = { x: pos.x, z: pos.z };

    if (this.runActive) {
      this.elapsedRunSec += dt;

      if (this.zeroToSixtySec === null && speedKmh >= 60) {
        this.zeroToSixtySec = Number(this.elapsedRunSec.toFixed(2));
      }
      if (this.zeroToHundredSec === null && speedKmh >= 100) {
        this.zeroToHundredSec = Number(this.elapsedRunSec.toFixed(2));
      }
      if (this.zeroToTwoHundredSec === null && speedKmh >= 200) {
        this.zeroToTwoHundredSec = Number(this.elapsedRunSec.toFixed(2));
      }
      if (this.quarterMileSec === null && this.distanceTravelledM >= 402.336) {
        this.quarterMileSec = Number(this.elapsedRunSec.toFixed(2));
        this.quarterMileTrapKmh = Math.round(speedKmh);
      }
    }

    // Braking distance measurement: triggers when braking from >= 40 km/h until full stop (< 1.5 km/h)
    if (!this.brakingActive && brake > 0.3 && speedKmh >= 40) {
      this.brakingActive = true;
      this.brakeStartPos = { x: pos.x, z: pos.z };
      this.brakeInitialKmh = Math.round(speedKmh);
    } else if (this.brakingActive) {
      if (brake < 0.05 && speedKmh > 10) {
        // Driver aborted braking
        this.brakingActive = false;
        this.brakeStartPos = null;
      } else if (speedKmh < 1.5 && this.brakeStartPos) {
        const stopDist = Math.hypot(
          pos.x - this.brakeStartPos.x,
          pos.z - this.brakeStartPos.z,
        );
        this.lastBrakingDistanceM = Number(stopDist.toFixed(1));
        this.lastBrakingInitialKmh = this.brakeInitialKmh;
        this.brakingActive = false;
        this.brakeStartPos = null;
      }
    }
  }

  getSnapshot(extra: {
    speedKmh: number;
    rpm: number;
    gear: string;
    transmission: string;
    slipAngleDeg: number;
    wheelsInContact: number;
    collisionCount: number;
    pos: { x: number; z: number };
    mode: string;
  }): PerformanceTelemetrySnapshot {
    let activeZoneLabel = 'Circuit Track';
    if (extra.mode === 'free-roam') {
      activeZoneLabel = 'Kerala Road Network';
    } else if (extra.mode === 'proving-ground') {
      if (extra.pos.x < -190) {
        activeZoneLabel = 'Sec B · 2.4 km Max-Speed Straight';
      } else if (extra.pos.x > 205) {
        if (extra.pos.z > 95 && extra.pos.x < 330) {
          activeZoneLabel = 'Sec C · Braking Distance Zone';
        } else if (extra.pos.x > 410 && extra.pos.z > 60) {
          activeZoneLabel = 'Sec C · Figure-Eight Course';
        } else if (extra.pos.x > 420 && extra.pos.z < -90) {
          activeZoneLabel = 'Sec C · Precision Parking Bays';
        } else {
          activeZoneLabel = 'Sec C · Slalom & Handling Course';
        }
      } else {
        activeZoneLabel = 'Sec A · 360m Circular Skidpad Arena';
      }
    }

    return {
      currentSpeedKmh: Math.round(extra.speedKmh),
      maxSpeedKmh: Math.round(this.maxSpeedKmh),
      rpm: Math.round(extra.rpm),
      gear: extra.gear,
      transmission: extra.transmission,
      elapsedRunSec: Number(this.elapsedRunSec.toFixed(2)),
      distanceTravelledM: Math.round(this.distanceTravelledM),
      zeroToSixtySec: this.zeroToSixtySec,
      zeroToHundredSec: this.zeroToHundredSec,
      zeroToTwoHundredSec: this.zeroToTwoHundredSec,
      quarterMileSec: this.quarterMileSec,
      quarterMileTrapKmh: this.quarterMileTrapKmh,
      lastBrakingDistanceM: this.lastBrakingDistanceM,
      lastBrakingInitialKmh: this.lastBrakingInitialKmh,
      peakLateralG: Number(this.peakLateralG.toFixed(2)),
      slipAngleDeg: Number(extra.slipAngleDeg.toFixed(1)),
      wheelsInContact: extra.wheelsInContact,
      collisionCount: extra.collisionCount,
      activeZoneLabel,
      runActive: this.runActive,
    };
  }
}
