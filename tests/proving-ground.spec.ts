import { describe, expect, it } from 'vitest';
import * as CANNON from 'cannon-es';
import {
  PROVING_SPAWNS,
  buildProvingGroundWorld,
  provingGroundRecovery,
} from '../src/world/provingGround';
import { CarPhysics, CHASSIS_SPAWN_HEIGHT } from '../src/physics/vehicle';
import { PerformanceTelemetryComputer } from '../src/game/telemetry';
import {
  VEHICLE_ROSTER,
  computeEffectivePhysics,
  DEFAULT_UPGRADES,
} from '../src/car/vehicles';

const dt = 1 / 60;

describe('DriveX Proving Ground & Telemetry Suite', () => {
  it('builds all three connected sections with collidable barriers and cones', () => {
    const world = buildProvingGroundWorld('arena');
    expect(world.group.name).toBe('proving-ground-world');
    expect(world.physics.barriers.length).toBeGreaterThan(100);
    expect(world.totalLength).toBe(2400);
  });

  it('spawns safely with all 4 wheels in contact across Arena, Straight, and Obstacles', () => {
    for (const zone of ['arena', 'straight', 'obstacles'] as const) {
      const world = buildProvingGroundWorld(zone);
      const sp = PROVING_SPAWNS[zone];
      const physics = new CarPhysics();
      physics.addGround(world.physics.ground);
      for (const b of world.physics.barriers) {
        physics.addGround(b);
        physics.markBarrier(b);
      }
      const q = new CANNON.Quaternion().setFromEuler(0, sp.heading, 0);
      physics.reset(new CANNON.Vec3(sp.x, CHASSIS_SPAWN_HEIGHT, sp.z), q);

      for (let i = 0; i < 60; i++) {
        physics.update({ throttle: 0, brake: 0, steering: 0, progressiveSteer: true }, dt);
      }
      const contacts = physics.debugWheelStates().filter((w) => w.isInContact).length;
      expect(contacts).toBe(4);
      physics.dispose();
    }
  });

  it('measures real 0-60 km/h, 0-100 km/h, 1/4 mile, and braking distance on the 2.4km straight', () => {
    const world = buildProvingGroundWorld('straight');
    const sp = PROVING_SPAWNS.straight;
    const physics = new CarPhysics();
    physics.addGround(world.physics.ground);
    const q = new CANNON.Quaternion().setFromEuler(0, sp.heading, 0);
    physics.reset(new CANNON.Vec3(sp.x, CHASSIS_SPAWN_HEIGHT, sp.z), q);

    for (let i = 0; i < 30; i++) {
      physics.update({ throttle: 0, brake: 0, steering: 0, progressiveSteer: true }, dt);
    }

    const telem = new PerformanceTelemetryComputer();
    telem.armStandingStart({ x: sp.x, z: sp.z });

    // Accelerate down the 2,400m straight for 15 seconds (900 steps)
    for (let i = 0; i < 900; i++) {
      physics.update({ throttle: 1, brake: 0, steering: 0, progressiveSteer: true }, dt);
      const st = physics.getState();
      const speedKmh = Math.hypot(st.velocity.x, st.velocity.z) * 3.6;
      telem.sample({
        pos: { x: st.position.x, z: st.position.z },
        speedKmh,
        throttle: 1,
        brake: 0,
        lateralG: st.lateralG ?? 0,
        dt,
      });
    }

    // Now perform full braking to a complete stop
    for (let i = 0; i < 420; i++) {
      physics.update({ throttle: 0, brake: 1, steering: 0, progressiveSteer: true }, dt);
      const st = physics.getState();
      const speedKmh = Math.hypot(st.velocity.x, st.velocity.z) * 3.6;
      telem.sample({
        pos: { x: st.position.x, z: st.position.z },
        speedKmh,
        throttle: 0,
        brake: 1,
        lateralG: st.lateralG ?? 0,
        dt,
      });
    }

    const stEnd = physics.getState();
    const snap = telem.getSnapshot({
      speedKmh: 0,
      rpm: 900,
      gear: '1',
      transmission: 'auto',
      slipAngleDeg: 0,
      wheelsInContact: 4,
      collisionCount: 0,
      pos: { x: stEnd.position.x, z: stEnd.position.z },
      mode: 'proving-ground',
    });

    expect(snap.zeroToSixtySec).not.toBeNull();
    expect(snap.zeroToHundredSec).not.toBeNull();
    expect(snap.quarterMileSec).not.toBeNull();
    expect(snap.maxSpeedKmh).toBeGreaterThan(150);
    expect(snap.lastBrakingDistanceM).not.toBeNull();
    expect(snap.lastBrakingDistanceM!).toBeGreaterThan(20);
    expect(snap.activeZoneLabel).toContain('2.4 km Max-Speed Straight');
    physics.dispose();
  });

  it('registers real physical collisions with slalom cones in the Obstacle Course', () => {
    const world = buildProvingGroundWorld('obstacles');
    const physics = new CarPhysics();
    physics.addGround(world.physics.ground);
    for (const b of world.physics.barriers) {
      physics.addGround(b);
      physics.markBarrier(b);
    }
    let collisions = 0;
    physics.onBarrierCollide = () => {
      collisions++;
    };
    // Aim directly at first slalom cone at (280 - 1.4 = 278.6, -195)
    physics.reset(
      new CANNON.Vec3(278.6, CHASSIS_SPAWN_HEIGHT, -215),
      new CANNON.Quaternion(),
    );
    for (let i = 0; i < 150; i++) {
      physics.update({ throttle: 1, brake: 0, steering: 0, progressiveSteer: true }, dt);
    }
    expect(collisions).toBeGreaterThan(0);
    physics.dispose();
  });

  it('validates all 10 Indian and International vehicles and stage upgrades', () => {
    expect(VEHICLE_ROSTER.length).toBeGreaterThanOrEqual(15);
    for (const v of VEHICLE_ROSTER) {
      const base = computeEffectivePhysics(v, DEFAULT_UPGRADES);
      const tuned = computeEffectivePhysics(v, {
        ecu: 3,
        tires: 2,
        suspension: 2,
        brakes: 2,
      });
      expect(tuned.effectiveHp).toBeGreaterThan(base.effectiveHp);
      expect(tuned.effectiveTopSpeedKmh).toBeGreaterThan(base.effectiveTopSpeedKmh);
      expect(tuned.gripRear).toBeGreaterThan(base.gripRear);
      expect(tuned.brakeForce).toBeGreaterThan(base.brakeForce);
    }
    expect(provingGroundRecovery(-260, 500).x).toBe(-260);
  });
});
