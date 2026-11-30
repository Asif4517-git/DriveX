import { describe, expect, it } from 'vitest';
import * as CANNON from 'cannon-es';
import { computeEffectivePhysics, DEFAULT_UPGRADES, getVehicleById } from '../src/car/vehicles';
import { powertrainFor, RAD_PER_SEC_PER_RPM, torqueAtRpm, wattsFromTorque } from '../src/physics/powertrain-profile';
import { Transmission } from '../src/physics/transmission';
import { CarPhysics, CHASSIS_SPAWN_HEIGHT } from '../src/physics/vehicle';

const dt = 1 / 60;
const swift = powertrainFor(getVehicleById('swift'));

function warmUp(box: Transmission) {
  box.recover();
  box.start();
  for (let i = 0; i < 75; i++) box.update(dt, 0, 0, false, 0);
}

describe('live drivetrain', () => {
  it('couples crank RPM to driven-wheel RPM and derives speed and power in SI', () => {
    const box = new Transmission('manual', swift);
    warmUp(box);
    box.shift(1);
    const wheelRpm = 235;
    const omega = wheelRpm * RAD_PER_SEC_PER_RPM;
    const measuredSpeed = omega * swift.wheelRadius;
    for (let i = 0; i < 150; i++) box.update(dt, omega, 0.55, false, measuredSpeed);
    expect(box.rpm).toBeCloseTo(wheelRpm * swift.ratios[0] * swift.finalDrive, 0);
    expect(measuredSpeed * 3.6).toBeCloseTo(wheelRpm * 2 * Math.PI * swift.wheelRadius * 60 / 1000, 9);
    expect(wattsFromTorque(torqueAtRpm(swift, 5500), 5500) / 1000).toBeCloseTo(103.1, 1);
  });

  it('idles in neutral, disconnects the pedal clutch, stalls under load, and restarts', () => {
    const box = new Transmission('manual', swift);
    warmUp(box);
    expect(box.rpm).toBeCloseTo(swift.idleRpm, 0);
    expect(box.update(dt, 0, 1, false, 0)).toBe(0);
    box.shift(1);
    expect(box.update(dt, 0, 1, true, 0)).toBe(0);
    for (let i = 0; i < 130; i++) box.update(dt, 0, 0, false, 0);
    expect(box.engineOn).toBe(false);
    expect(box.rpm).toBe(0);
    warmUp(box);
    box.recover();
    expect(box.engineOn).toBe(true);
    expect(box.gearLabel).toBe('N');
    box.stop();
    for (let i = 0; i < 60; i++) box.update(dt, 0, 0, false, 0);
    expect(box.rpm).toBe(0);
  });

  it('modulates shift torque and rejects an over-rev downshift', () => {
    const box = new Transmission('manual', swift);
    warmUp(box);
    box.shift(1);
    const omega = 45;
    for (let i = 0; i < 90; i++) box.update(dt, omega, 0.7, false, 14);
    box.shift(1, omega);
    expect(box.gear).toBe(2);
    const during = Math.abs(box.update(dt, omega, 0.7, false, 14));
    let after = 0;
    for (let i = 0; i < 90; i++) after = Math.abs(box.update(dt, omega, 0.7, false, 14));
    expect(during).toBeLessThan(after);
    box.shift(-1, 65);
    expect(box.gear).toBe(2);
    for (let i = 0; i < 10; i++) box.shift(1);
    expect(box.gear).toBe(6);
  });

  it('holds a gear in neutral or under wheelspin and selects reverse only at low road speed', () => {
    const box = new Transmission('auto', swift);
    warmUp(box);
    box.update(dt, 44, 1, false, 12, true);
    expect(box.gear).toBe(1);
    for (let i = 0; i < 40; i++) box.update(dt, 44, 1, false, 14);
    expect(box.gear).toBe(2);
    box.update(dt, 44, -1, false, 12);
    expect(box.gear).toBe(2);
    box.update(dt, 0, -1, false, 0);
    expect(box.gearLabel).toBe('R');
  });
});

function rig(id: string) {
  const car = getVehicleById(id);
  const power = powertrainFor(car);
  const physics = new CarPhysics(computeEffectivePhysics(car, DEFAULT_UPGRADES), power, car.dims);
  const ground = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
  ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  physics.addGround(ground);
  physics.reset(new CANNON.Vec3(0, CHASSIS_SPAWN_HEIGHT, 0), new CANNON.Quaternion());
  const box = new Transmission('auto', power);
  box.start();
  const step = (throttle: number, brake = 0, steering = 0) => {
    const before = physics.getState();
    const wheel = physics.getWheelKinematics();
    const wheelTorque = box.update(dt, wheel.omega, throttle, false, before.forwardSpeed, wheel.slipping, brake > 0);
    physics.update({ throttle, brake, steering, wheelTorque, progressiveSteer: true }, dt);
    return physics.getState();
  };
  return { physics, box, step };
}

describe('road car integration', () => {
  it.each(['swift', 'bmw-m4', 'porsche-911'])('accelerates, upshifts and brakes with four wheel contacts (%s)', (id) => {
    const { box, physics, step } = rig(id);
    for (let i = 0; i < 90; i++) step(0);
    expect(physics.getWheelKinematics().contacts).toBe(4);
    let at60 = 0;
    let at100 = 0;
    for (let i = 1; i <= 900 && at100 === 0; i++) {
      const speed = step(1).forwardSpeed * 3.6;
      if (!at60 && speed >= 60) at60 = i * dt;
      if (speed >= 100) at100 = i * dt;
    }
    if (process.env.DRIVEX_BENCHMARKS) console.log({ id, at60, at100, gear: box.gear, rpm: box.rpm, running: box.engineOn, speed: physics.getState().forwardSpeed, wheels: physics.getWheelKinematics() });
    expect(at60).toBeGreaterThan(1.3);
    expect(at100).toBeGreaterThan(at60);
    expect(box.gear).toBeGreaterThan(1);
    for (let i = 0; i < 240; i++) step(0, 1);
    expect(Math.abs(physics.getState().forwardSpeed)).toBeLessThan(0.8);
    expect(physics.getWheelKinematics().contacts).toBe(4);
    physics.dispose();
  });

  it('splits commanded torque between the configured axles and drives backwards', () => {
    for (const [id, frontFraction] of [['swift', 1], ['bmw-m4', 0.42], ['porsche-911', 0]] as const) {
      const { physics, step } = rig(id);
      for (let i = 0; i < 90; i++) step(0);
      for (let i = 0; i < 90; i++) step(-0.75);
      expect(physics.getState().forwardSpeed).toBeLessThan(-1);
      const wheels = (physics as unknown as { vehicle: CANNON.RaycastVehicle }).vehicle.wheelInfos;
      const front = wheels[0].engineForce;
      const rear = wheels[2].engineForce;
      expect(front / (front + rear)).toBeCloseTo(frontFraction, 3);
      physics.dispose();
    }
  });
});
