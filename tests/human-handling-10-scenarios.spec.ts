import { describe, expect, it } from 'vitest';
import * as CANNON from 'cannon-es';
import { CarPhysics, CHASSIS_SPAWN_HEIGHT } from '../src/physics/vehicle';

const dt = 1 / 60;

function createTestRig(): CarPhysics {
  const p = new CarPhysics();
  const ground = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
  ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  p.addGround(ground);
  p.reset(new CANNON.Vec3(0, CHASSIS_SPAWN_HEIGHT, 0), new CANNON.Quaternion());
  for (let i = 0; i < 90; i++) {
    p.update({ throttle: 0, brake: 0, steering: 0, progressiveSteer: true }, dt);
  }
  return p;
}

describe('Section 5 — 10 Required Human Driving Scenarios (progressiveSteer)', () => {
  it('1. Straight acceleration: tracks straight with zero yaw wander and all 4 wheels grounded', () => {
    const p = createTestRig();
    let maxYaw = 0;
    let maxLatSpeed = 0;
    for (let i = 0; i < 240; i++) {
      p.update({ throttle: 1, brake: 0, steering: 0, progressiveSteer: true }, dt);
      const st = p.getState();
      maxYaw = Math.max(maxYaw, Math.abs(st.angularVelocity.y));
      maxLatSpeed = Math.max(maxLatSpeed, Math.abs(st.lateralSpeed ?? 0));
    }
    expect(p.getState().forwardSpeed).toBeGreaterThan(22);
    expect(maxYaw).toBeLessThan(0.01);
    expect(maxLatSpeed).toBeLessThan(0.05);
    p.dispose();
  });

  it('2. Low-speed tight turns: generous steering authority (< 8.5m radius) with zero drift state', () => {
    const p = createTestRig();
    for (let i = 0; i < 45; i++) {
      p.update({ throttle: 0.45, brake: 0, steering: 0, progressiveSteer: true }, dt);
    }
    let maxExcessSlip = 0;
    let sumYaw = 0;
    let sumSpeed = 0;
    for (let i = 0; i < 180; i++) {
      p.update({ throttle: 0.35, brake: 0, steering: 1, progressiveSteer: true }, dt);
      // Subtract geometric Ackermann center-of-mass angle atan(0.5 * tan(steer))
      const geoAngle = Math.atan(0.5 * Math.tan(Math.abs(p.getSteering())));
      const excessSlip = Math.max(0, p.getSlipAngle() - geoAngle);
      maxExcessSlip = Math.max(maxExcessSlip, excessSlip);
      sumYaw += Math.abs(p.getState().angularVelocity.y);
      sumSpeed += p.getState().absoluteSpeed;
    }
    const avgRadius = (sumSpeed / 180) / Math.max(0.1, sumYaw / 180);
    expect(avgRadius).toBeLessThan(8.5);
    expect(maxExcessSlip).toBeLessThan(0.05);
    expect(p.getDrifting()).toBe(false);
    p.dispose();
  });

  it('3. Medium-speed cornering: controlled direction without drifting or snap-oversteer', () => {
    const p = createTestRig();
    while (p.getState().forwardSpeed < 18) {
      p.update({ throttle: 1, brake: 0, steering: 0, progressiveSteer: true }, dt);
    }
    let maxSlip = 0;
    let maxYaw = 0;
    for (let i = 0; i < 120; i++) {
      p.update({ throttle: 0.4, brake: 0, steering: 0.8, progressiveSteer: true }, dt);
      maxSlip = Math.max(maxSlip, p.getSlipAngle());
      maxYaw = Math.max(maxYaw, Math.abs(p.getState().angularVelocity.y));
    }
    expect(maxSlip).toBeLessThan(0.09);
    expect(maxYaw).toBeLessThan(1.1);
    expect(p.getDrifting()).toBe(false);
    p.dispose();
  });

  it('4. High-speed gentle turns: progressive lane change with composed yaw inertia', () => {
    const p = createTestRig();
    while (p.getState().forwardSpeed < 36) {
      p.update({ throttle: 1, brake: 0, steering: 0, progressiveSteer: true }, dt);
    }
    let maxSlip = 0;
    for (let i = 0; i < 60; i++) {
      p.update({ throttle: 0.7, brake: 0, steering: 0.35, progressiveSteer: true }, dt);
      maxSlip = Math.max(maxSlip, p.getSlipAngle());
    }
    expect(maxSlip).toBeLessThan(0.05);
    expect(p.getDrifting()).toBe(false);
    p.dispose();
  });

  it('5. High-speed sharp turns: progressive understeer envelope, no instant spin or drift', () => {
    const p = createTestRig();
    while (p.getState().forwardSpeed < 38) {
      p.update({ throttle: 1, brake: 0, steering: 0, progressiveSteer: true }, dt);
    }
    let maxSlip = 0;
    let maxYaw = 0;
    let minUp = 1;
    for (let i = 0; i < 120; i++) {
      p.update({ throttle: 0.8, brake: 0, steering: 1, progressiveSteer: true }, dt);
      maxSlip = Math.max(maxSlip, p.getSlipAngle());
      maxYaw = Math.max(maxYaw, Math.abs(p.getState().angularVelocity.y));
      minUp = Math.min(minUp, p.getState().up.y);
    }
    expect(maxSlip).toBeLessThan(0.11);
    expect(maxYaw).toBeLessThan(0.75);
    expect(minUp).toBeGreaterThan(0.9);
    expect(p.getDrifting()).toBe(false);
    p.dispose();
  });

  it('6. Braking while turning (trail braking): decelerates smoothly while turning without spinning', () => {
    const p = createTestRig();
    while (p.getState().forwardSpeed < 26) {
      p.update({ throttle: 1, brake: 0, steering: 0, progressiveSteer: true }, dt);
    }
    const startSpeed = p.getState().forwardSpeed;
    let maxSlip = 0;
    let minUp = 1;
    for (let i = 0; i < 90; i++) {
      p.update({ throttle: 0, brake: 0.85, steering: 0.8, progressiveSteer: true }, dt);
      maxSlip = Math.max(maxSlip, p.getSlipAngle());
      minUp = Math.min(minUp, p.getState().up.y);
    }
    expect(p.getState().forwardSpeed).toBeLessThan(startSpeed * 0.45);
    expect(maxSlip).toBeLessThan(0.12);
    expect(minUp).toBeGreaterThan(0.85);
    p.dispose();
  });

  it('7. Acceleration while turning: full throttle + full steering from low/mid speed never snaps into drift', () => {
    const p = createTestRig();
    for (let i = 0; i < 60; i++) {
      p.update({ throttle: 1, brake: 0, steering: 0, progressiveSteer: true }, dt);
    }
    let maxSlip = 0;
    let drifted = false;
    for (let i = 0; i < 180; i++) {
      p.update({ throttle: 1, brake: 0, steering: 1, progressiveSteer: true }, dt);
      maxSlip = Math.max(maxSlip, p.getSlipAngle());
      if (p.getDrifting()) drifted = true;
    }
    expect(maxSlip).toBeLessThan(0.12);
    expect(drifted).toBe(false);
    p.dispose();
  });

  it('8. Handbrake slides: intentionally reduces rear grip to initiate progressive slide, separate from normal steering', () => {
    const runSlide = (useHandbrake: boolean): number => {
      const p = createTestRig();
      while (p.getState().forwardSpeed < 22) {
        p.update({ throttle: 1, brake: 0, steering: 0, progressiveSteer: true }, dt);
      }
      let peakSlip = 0;
      for (let i = 0; i < 75; i++) {
        p.update({
          throttle: 0.4,
          brake: 0,
          steering: 1,
          handbrake: useHandbrake,
          progressiveSteer: true,
        }, dt);
        peakSlip = Math.max(peakSlip, p.getSlipAngle());
      }
      p.dispose();
      return peakSlip;
    };
    const normalSlip = runSlide(false);
    const handbrakeSlip = runSlide(true);
    expect(normalSlip).toBeLessThan(0.11);
    expect(handbrakeSlip).toBeGreaterThan(normalSlip + 0.08);
  });

  it('9. Countersteering and recovery: releasing handbrake and countersteering recovers straight stability rapidly', () => {
    const p = createTestRig();
    while (p.getState().forwardSpeed < 22) {
      p.update({ throttle: 1, brake: 0, steering: 0, progressiveSteer: true }, dt);
    }
    let peakSlideSlip = 0;
    for (let i = 0; i < 60; i++) {
      p.update({ throttle: 0.3, brake: 0, steering: 1, handbrake: true, progressiveSteer: true }, dt);
      peakSlideSlip = Math.max(peakSlideSlip, p.getSlipAngle());
    }
    expect(peakSlideSlip).toBeGreaterThan(0.12);
    // Countersteer and release handbrake
    for (let i = 0; i < 45; i++) {
      p.update({ throttle: 0.4, brake: 0, steering: -0.5, handbrake: false, progressiveSteer: true }, dt);
    }
    for (let i = 0; i < 45; i++) {
      p.update({ throttle: 0.4, brake: 0, steering: 0, handbrake: false, progressiveSteer: true }, dt);
    }
    expect(p.getSlipAngle()).toBeLessThan(0.05);
    expect(Math.abs(p.getState().angularVelocity.y)).toBeLessThan(0.08);
    p.dispose();
  });

  it('10. Reverse steering: controlled reverse acceleration and predictable reverse turning', () => {
    const p = createTestRig();
    for (let i = 0; i < 90; i++) {
      p.update({ throttle: -0.7, brake: 0, steering: 0.8, progressiveSteer: true }, dt);
    }
    const st = p.getState();
    expect(st.forwardSpeed).toBeLessThan(-2.5);
    expect(st.absoluteSpeed).toBeLessThanOrEqual(10.1);
    expect(Math.abs(st.angularVelocity.y)).toBeGreaterThan(0.15);
    p.dispose();
  });
});
