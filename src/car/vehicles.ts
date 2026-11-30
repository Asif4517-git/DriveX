import type { VehiclePhysicsProfile } from '../physics/vehicle-tuning';
import { powertrainFor, wattsFromTorque } from '../physics/powertrain-profile';

export type BodyStyle =
  | 'hatch'
  | 'sedan'
  | 'suv'
  | 'mpv'
  | 'boxy4x4'
  | 'coupe'
  | 'supercar'
  | 'classic';

export interface VehicleSpec {
  id: string;
  name: string;
  brand: string;
  origin: 'India' | 'International';
  category: string;
  style: BodyStyle;
  tagline: string;
  description: string;
  drivetrain: 'FWD' | 'RWD' | 'AWD' | '4X4';
  powerHp: number;
  torqueNm: number;
  massKg: number;
  topSpeedKmh: number;
  zeroToHundred: number;
  gears: number;
  defaultColor: string;
  palette: Array<{ name: string; hex: string }>;
  physics: Required<VehiclePhysicsProfile>;
  dims: { width: number; height: number; length: number; wheelbase: number; clearance: number };
  glb?: string;
}

export interface VehicleUpgrades {
  ecu: 0 | 1 | 2 | 3;
  tires: 0 | 1 | 2;
  brakes: 0 | 1 | 2;
  suspension: 0 | 1 | 2;
}

export const DEFAULT_UPGRADES: VehicleUpgrades = {
  ecu: 0,
  tires: 0,
  brakes: 0,
  suspension: 0,
};

const P = (
  mass: number,
  engineForce: number,
  front: number,
  maxSpeedKmh: number,
  brake: number,
  gripF: number,
  gripR: number,
  stiff = 45,
): Required<VehiclePhysicsProfile> => ({
  mass,
  engineForce,
  frontDriveRatio: front,
  maxSpeedKmh,
  brakeForce: brake,
  gripFront: gripF,
  gripRear: gripR,
  suspensionStiffness: stiff,
  maxSteerSlow: 0.65,
  maxSteerFast: 0.12,
});

const IND = [
  { name: 'Pearl White', hex: '#e8ecf1' },
  { name: 'Graphite Grey', hex: '#4b5563' },
  { name: 'Fire Red', hex: '#b91c1c' },
  { name: 'Midnight Blue', hex: '#1e3a5f' },
  { name: 'Silver', hex: '#a8b1bd' },
];
const INTL = [
  { name: 'Sapphire Blue', hex: '#1d4ed8' },
  { name: 'Alpine White', hex: '#f2f4f7' },
  { name: 'Racing Green', hex: '#14532d' },
  { name: 'Carbon Black', hex: '#111418' },
  { name: 'Signal Red', hex: '#c81e1e' },
];

export const VEHICLE_ROSTER: VehicleSpec[] = [
  {
    id: 'concept-gt', name: 'Concept GT Coupé', brand: 'Darmstadt', origin: 'International',
    category: 'AWD Grand Tourer Prototype', style: 'coupe',
    tagline: 'Original procedural grand tourer used as the visual reference car.',
    description: 'Original procedural concept geometry with metallic paint, glass, lights and physics-driven wheels. Balanced AWD chassis with a neutral-to-mild-understeer setup.',
    drivetrain: 'AWD', powerHp: 420, torqueNm: 540, massKg: 750, topSpeedKmh: 225, zeroToHundred: 3.6, gears: 5,
    defaultColor: '#b91c1c', palette: [{ name: 'Monza Red', hex: '#b91c1c' }, ...INTL],
    physics: P(750, 3200, 0.5, 225, 58, 5.0, 5.4, 46),
    dims: { width: 1.76, height: 1.2, length: 3.72, wheelbase: 2.66, clearance: 0.02 },
  },
  {
    id: 'swift', name: 'Swift Sport', brand: 'Maruti Suzuki', origin: 'India',
    category: 'Hot Hatchback', style: 'hatch',
    tagline: 'Light, eager and genuinely agile through Kerala backroads.',
    description: 'Lightweight front-drive hatch with quick low-speed steering authority and strong front grip. Lift-off produces mild, predictable rotation rather than a snap.',
    drivetrain: 'FWD', powerHp: 138, torqueNm: 230, massKg: 970, topSpeedKmh: 190, zeroToHundred: 9.6, gears: 6,
    defaultColor: '#b91c1c', palette: IND,
    physics: P(970, 2650, 0.9, 190, 53, 4.9, 5.5, 43),
    dims: { width: 1.67, height: 1.29, length: 3.4, wheelbase: 2.35, clearance: 0.05 },
  },
  {
    id: 'baleno', name: 'Baleno Alpha', brand: 'Maruti Suzuki', origin: 'India',
    category: 'Premium Hatchback', style: 'hatch',
    tagline: 'Wide-track hatch with a calm, planted highway ride.',
    description: 'Longer wheelbase and softer springs than the Swift. Stable at speed, with gentle understeer when pushed and predictable braking.',
    drivetrain: 'FWD', powerHp: 90, torqueNm: 113, massKg: 700, topSpeedKmh: 185, zeroToHundred: 6.8, gears: 5,
    defaultColor: '#1e3a5f', palette: IND,
    physics: P(700, 2550, 0.88, 185, 53, 4.8, 5.45, 42),
    dims: { width: 1.71, height: 1.31, length: 3.54, wheelbase: 2.45, clearance: 0.05 },
  },
  {
    id: 'dzire', name: 'Dzire ZXi', brand: 'Maruti Suzuki', origin: 'India',
    category: 'Compact Sedan', style: 'sedan',
    tagline: 'Three-box composure for city and highway duty.',
    description: 'Softly sprung compact sedan. Grip is modest but balanced; the rear stays planted under braking and the car resists sudden yaw.',
    drivetrain: 'FWD', powerHp: 90, torqueNm: 113, massKg: 720, topSpeedKmh: 185, zeroToHundred: 6.9, gears: 5,
    defaultColor: '#a8b1bd', palette: IND,
    physics: P(720, 2500, 0.9, 185, 52, 4.7, 5.35, 41),
    dims: { width: 1.69, height: 1.31, length: 3.63, wheelbase: 2.45, clearance: 0.05 },
  },
  {
    id: 'i20', name: 'i20 Asta', brand: 'Hyundai', origin: 'India',
    category: 'Premium Hatchback', style: 'hatch',
    tagline: 'Refined, stable and reassuringly neutral.',
    description: 'A heavier, more filtered hatchback. Slower steering response is deliberate: direction changes settle before the next input, with strong rear stability.',
    drivetrain: 'FWD', powerHp: 120, torqueNm: 172, massKg: 740, topSpeedKmh: 195, zeroToHundred: 6.3, gears: 6,
    defaultColor: '#4b5563', palette: IND,
    physics: P(740, 2700, 0.88, 195, 55, 4.9, 5.55, 44),
    dims: { width: 1.72, height: 1.33, length: 3.58, wheelbase: 2.45, clearance: 0.05 },
  },
  {
    id: 'creta', name: 'Creta SX', brand: 'Hyundai', origin: 'India',
    category: 'Compact SUV', style: 'suv',
    tagline: 'High-riding comfort with a firmly planted rear axle.',
    description: 'Taller body and higher centre of gravity, yet tuned for stable touring: moderate steering lock, progressive roll and no highway twitchiness.',
    drivetrain: 'FWD', powerHp: 160, torqueNm: 253, massKg: 810, topSpeedKmh: 200, zeroToHundred: 5.9, gears: 6,
    defaultColor: '#e8ecf1', palette: IND,
    physics: P(810, 3000, 0.8, 200, 57, 4.85, 5.6, 46),
    dims: { width: 1.77, height: 1.43, length: 3.7, wheelbase: 2.5, clearance: 0.11 },
  },
  {
    id: 'nexon', name: 'Nexon EV', brand: 'Tata Motors', origin: 'India',
    category: 'Electric Compact SUV', style: 'suv',
    tagline: 'Instant torque, low centre of gravity, composed cornering.',
    description: 'Battery pack low in the floor gives a low CoG and stable yaw behaviour. Immediate torque is tamed by a gentle traction ramp.',
    drivetrain: 'FWD', powerHp: 145, torqueNm: 215, massKg: 840, topSpeedKmh: 185, zeroToHundred: 5.4, gears: 1,
    defaultColor: '#0f766e', palette: IND,
    physics: P(840, 2950, 0.82, 185, 56, 5.0, 5.6, 46),
    dims: { width: 1.75, height: 1.42, length: 3.62, wheelbase: 2.45, clearance: 0.11 },
  },
  {
    id: 'thar-roxx', name: 'Thar Roxx 4x4', brand: 'Mahindra', origin: 'India',
    category: 'Off-Road 4x4', style: 'boxy4x4',
    tagline: 'Tall, torquey and deliberately more truck-like to drive.',
    description: 'Body-on-frame 4x4 with a high CoG and long travel suspension. Slower steering, notable body roll and a rear axle that grips firmly in a straight line.',
    drivetrain: '4X4', powerHp: 175, torqueNm: 370, massKg: 940, topSpeedKmh: 175, zeroToHundred: 6.5, gears: 6,
    defaultColor: '#4b5563', palette: IND,
    physics: P(940, 3300, 0.5, 175, 54, 4.6, 5.35, 40),
    dims: { width: 1.81, height: 1.58, length: 3.74, wheelbase: 2.6, clearance: 0.19 },
  },
  {
    id: 'fortuner', name: 'Fortuner Legender', brand: 'Toyota', origin: 'India',
    category: 'Full-Size SUV', style: 'suv',
    tagline: 'Heavyweight highway stability with real torque.',
    description: 'Long wheelbase, high mass and strong straight-line grip. Requires earlier braking and smoother steering, rewarding precision over aggression.',
    drivetrain: '4X4', powerHp: 201, torqueNm: 500, massKg: 980, topSpeedKmh: 195, zeroToHundred: 5.8, gears: 6,
    defaultColor: '#e8ecf1', palette: IND,
    physics: P(980, 3500, 0.5, 195, 60, 4.7, 5.5, 47),
    dims: { width: 1.84, height: 1.52, length: 3.92, wheelbase: 2.74, clearance: 0.16 },
  },
  {
    id: 'innova', name: 'Innova Crysta', brand: 'Toyota', origin: 'India',
    category: 'MPV Tourer', style: 'mpv',
    tagline: 'Kerala highway workhorse with a long, settled gait.',
    description: 'Long-wheelbase rear-drive MPV. Slow, progressive steering and excellent straight-line damping; body roll is contained but present.',
    drivetrain: 'RWD', powerHp: 172, torqueNm: 360, massKg: 940, topSpeedKmh: 190, zeroToHundred: 6.6, gears: 6,
    defaultColor: '#a8b1bd', palette: IND,
    physics: P(940, 3200, 0.32, 190, 57, 4.7, 5.55, 43),
    dims: { width: 1.82, height: 1.52, length: 3.98, wheelbase: 2.78, clearance: 0.13 },
  },
  {
    id: 'city', name: 'City ZX', brand: 'Honda', origin: 'India',
    category: 'Executive Sedan', style: 'sedan',
    tagline: 'Crisp sedan steering with genuine highway composure.',
    description: 'Naturally aspirated sedan with linear power delivery. Mild front-biased balance and strong resistance to unexpected yaw.',
    drivetrain: 'FWD', powerHp: 120, torqueNm: 145, massKg: 780, topSpeedKmh: 200, zeroToHundred: 6.2, gears: 6,
    defaultColor: '#111418', palette: IND,
    physics: P(780, 2750, 0.9, 200, 56, 4.9, 5.55, 45),
    dims: { width: 1.74, height: 1.34, length: 3.8, wheelbase: 2.6, clearance: 0.06 },
  },
  {
    id: 'bmw-m4', name: 'M4 Competition', brand: 'BMW', origin: 'International',
    category: 'Performance Coupé', style: 'coupe',
    tagline: 'Twin-turbo straight-six with a long-legged, stable chassis.',
    description: 'Rear-biased AWD performance coupé. Nearly neutral cornering with a controlled rear axle; stability assistance is deliberately subtle so the car still rotates under intent.',
    drivetrain: 'AWD', powerHp: 503, torqueNm: 650, massKg: 1725, topSpeedKmh: 250, zeroToHundred: 4.5, gears: 8,
    defaultColor: '#1d4ed8', palette: INTL,
    physics: P(1725, 3650, 0.42, 250, 63, 5.15, 5.65, 49),
    dims: { width: 1.88, height: 1.25, length: 3.9, wheelbase: 2.78, clearance: 0.03 },
  },
  {
    id: 'porsche-911', name: '911 Carrera S', brand: 'Porsche', origin: 'International',
    category: 'Rear-Engine Sports Car', style: 'supercar',
    tagline: 'Rear-engine traction and remarkable braking stability.',
    description: 'Rear-weight bias gives exceptional traction off the line and under braking. The nose is light, so steering must be fed in smoothly.',
    drivetrain: 'RWD', powerHp: 443, torqueNm: 530, massKg: 1553, topSpeedKmh: 245, zeroToHundred: 4.9, gears: 8,
    defaultColor: '#c81e1e', palette: INTL,
    physics: P(1553, 3500, 0.15, 245, 64, 5.05, 5.8, 49),
    dims: { width: 1.85, height: 1.22, length: 3.78, wheelbase: 2.66, clearance: 0.03 },
  },
  {
    id: 'gtr', name: 'GT-R Premium', brand: 'Nissan', origin: 'International',
    category: 'All-Wheel-Drive Supercar', style: 'supercar',
    tagline: 'Mechanical all-wheel grip and enormous corner exit traction.',
    description: 'Heavy but hugely capable AWD supercar. Tracks straight with minimal correction and pulls out of corners without wheelspin drama.',
    drivetrain: 'AWD', powerHp: 565, torqueNm: 632, massKg: 930, topSpeedKmh: 255, zeroToHundred: 3.2, gears: 6,
    defaultColor: '#4b5563', palette: INTL,
    physics: P(930, 3900, 0.5, 255, 66, 5.2, 5.7, 50),
    dims: { width: 1.9, height: 1.26, length: 3.94, wheelbase: 2.68, clearance: 0.03 },
  },
  {
    id: 'amg-gt', name: 'AMG GT Roadster', brand: 'Mercedes-AMG', origin: 'International',
    category: 'RWD Performance Roadster', style: 'coupe',
    tagline: 'Long bonnet, rear drive and a deliberately alive rear axle.',
    description: 'Tyre grip is high but the rear is more talkative than a 911. Smooth inputs deliver rapid, stable progress; abrupt throttle mid-corner is not rewarded.',
    drivetrain: 'RWD', powerHp: 470, torqueNm: 630, massKg: 820, topSpeedKmh: 240, zeroToHundred: 3.6, gears: 7,
    defaultColor: '#111418', palette: INTL,
    physics: P(820, 3600, 0.2, 240, 62, 5.05, 5.45, 48),
    dims: { width: 1.86, height: 1.24, length: 3.86, wheelbase: 2.78, clearance: 0.03 },
  },
  {
    id: 'defender', name: 'Defender 110', brand: 'Land Rover', origin: 'International',
    category: 'Expedition 4x4', style: 'boxy4x4',
    tagline: 'Expedition-capable 4x4 that drives like a proper utility vehicle.',
    description: 'Heavy 4x4 with slow steering and high roll centres. It will not be hurried: but it is stable, immensely torquey and unbothered by rough terrain.',
    drivetrain: '4X4', powerHp: 296, torqueNm: 650, massKg: 980, topSpeedKmh: 185, zeroToHundred: 6.8, gears: 8,
    defaultColor: '#14532d', palette: INTL,
    physics: P(980, 3450, 0.55, 185, 58, 4.65, 5.45, 41),
    dims: { width: 1.9, height: 1.62, length: 4.1, wheelbase: 2.84, clearance: 0.2 },
  },
  {
    id: 'ambassador', name: 'Ambassador Mark IV', brand: 'Hindustan Motors', origin: 'India',
    category: 'Classic Indian Sedan', style: 'classic',
    tagline: 'The King of Indian Roads, preserved and driveable.',
    description: 'Soft, roly-poly rear-drive classic. Long steering ratio low grip and excellent straight-line manners make it a calm, characterful drive.',
    drivetrain: 'RWD', powerHp: 75, torqueNm: 135, massKg: 860, topSpeedKmh: 160, zeroToHundred: 10.5, gears: 4,
    defaultColor: '#e8ecf1', palette: [
      { name: 'Ambassador White', hex: '#e8ecf1' },
      { name: 'Taxi Yellow', hex: '#d9a514' },
      { name: 'Diplomat Black', hex: '#16181a' },
      { name: 'Heritage Green', hex: '#2f4f3e' },
    ],
    physics: P(860, 2350, 0.1, 160, 47, 4.5, 5.25, 36),
    dims: { width: 1.68, height: 1.42, length: 3.86, wheelbase: 2.64, clearance: 0.11 },
  },
];

export function getVehicleById(id?: string | null): VehicleSpec {
  return VEHICLE_ROSTER.find((v) => v.id === id) ?? VEHICLE_ROSTER[0];
}

const KEY_SELECTED = 'drivex.selectedVehicle.v2';
const KEY_UPGRADES = 'drivex.upgrades.v2';

export function loadSelectedVehicleId(): string {
  try {
    const id = localStorage.getItem(KEY_SELECTED);
    if (id && VEHICLE_ROSTER.some((v) => v.id === id)) return id;
  } catch {
    /* ignore */
  }
  return VEHICLE_ROSTER[0].id;
}

export function saveSelectedVehicleId(id: string): void {
  try {
    localStorage.setItem(KEY_SELECTED, id);
  } catch {
    /* ignore */
  }
}

export function loadVehicleUpgrades(id: string): VehicleUpgrades {
  try {
    const all = JSON.parse(localStorage.getItem(KEY_UPGRADES) || '{}');
    const u = all[id];
    if (u && typeof u === 'object') {
      const pick = (v: unknown, max: number) =>
        typeof v === 'number' && v >= 0 && v <= max ? v : 0;
      return {
        ecu: pick(u.ecu, 3) as VehicleUpgrades['ecu'],
        tires: pick(u.tires, 2) as VehicleUpgrades['tires'],
        brakes: pick(u.brakes, 2) as VehicleUpgrades['brakes'],
        suspension: pick(u.suspension, 2) as VehicleUpgrades['suspension'],
      };
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_UPGRADES };
}

export function saveVehicleUpgrades(id: string, u: VehicleUpgrades): void {
  try {
    const all = JSON.parse(localStorage.getItem(KEY_UPGRADES) || '{}');
    all[id] = u;
    localStorage.setItem(KEY_UPGRADES, JSON.stringify(all));
  } catch {
    /* ignore */
  }
}

export function computeEffectivePhysics(
  spec: VehicleSpec,
  u: VehicleUpgrades,
): Required<VehiclePhysicsProfile> & { effectiveHp: number; effectiveTopSpeedKmh: number } {
  const power = 1 + u.ecu * 0.07;
  const tires = 1 + u.tires * 0.06;
  const powertrain = powertrainFor(spec, u.ecu);
  const peakPower = Math.max(...powertrain.torque.map(([rpm, torque]) => wattsFromTorque(torque, rpm)));
  return {
    mass: Math.round(spec.physics.mass * (1 - u.suspension * 0.012)),
    engineForce: Math.round(spec.physics.engineForce * power),
    frontDriveRatio: spec.drivetrain === 'FWD' ? 1 : spec.drivetrain === 'RWD' ? 0 : spec.physics.frontDriveRatio,
    maxSpeedKmh: Math.round(spec.physics.maxSpeedKmh + u.ecu * 8),
    brakeForce: Math.round(spec.physics.brakeForce * (1 + u.brakes * 0.08)),
    gripFront: Number((spec.physics.gripFront * tires).toFixed(2)),
    gripRear: Number((spec.physics.gripRear * tires).toFixed(2)),
    suspensionStiffness: spec.physics.suspensionStiffness + u.suspension * 3,
    maxSteerSlow: spec.physics.maxSteerSlow,
    maxSteerFast: spec.physics.maxSteerFast,
    effectiveHp: Math.round(peakPower / 745.7),
    effectiveTopSpeedKmh: Math.round(spec.topSpeedKmh + u.ecu * 8),
  };
}
