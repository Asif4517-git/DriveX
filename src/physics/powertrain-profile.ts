import type { VehicleSpec } from '../car/vehicles';
import { CAR } from '../config';

export type EngineVoice = 'i3' | 'i4' | 'i6' | 'flat6' | 'v6' | 'v8' | 'v10' | 'v12' | 'electric';

export interface PowertrainProfile {
  voice: EngineVoice;
  turbo: boolean;
  ratios: readonly number[];
  finalDrive: number;
  reverseRatio: number;
  wheelRadius: number;
  idleRpm: number;
  redline: number;
  inertia: number;
  efficiency: number;
  dragArea: number;
  torque: ReadonlyArray<readonly [rpm: number, torqueNm: number]>;
}

type Reference = Pick<PowertrainProfile, 'ratios' | 'finalDrive' | 'reverseRatio' | 'wheelRadius' | 'idleRpm' | 'redline' | 'inertia' | 'dragArea' | 'torque'>;

const references: Record<string, Reference> = {
  swift: {
    ratios: [3.615, 1.955, 1.276, 0.943, 0.795, 0.674],
    finalDrive: 3.944, reverseRatio: 3.481, wheelRadius: 0.302,
    idleRpm: 800, redline: 6300, inertia: 0.18, dragArea: 0.70,
    torque: [[800, 94], [1500, 147], [2500, 230], [3500, 230], [5500, 179], [6300, 143]],
  },
  'bmw-m4': {
    ratios: [5, 3.2, 2.143, 1.72, 1.313, 1, 0.823, 0.64],
    finalDrive: 3.154, reverseRatio: 3.478, wheelRadius: 0.333,
    idleRpm: 780, redline: 7200, inertia: 0.30, dragArea: 0.78,
    torque: [[780, 180], [1500, 300], [2750, 650], [5500, 650], [6250, 573], [7200, 475]],
  },
  'porsche-911': {
    ratios: [4.89, 3.17, 2.15, 1.56, 1.18, 0.94, 0.76, 0.61],
    finalDrive: 3.39 * 0.92, reverseRatio: 3.99, wheelRadius: 0.347,
    idleRpm: 850, redline: 7500, inertia: 0.25, dragArea: 0.67,
    torque: [[850, 164], [1600, 295], [2200, 530], [6000, 530], [6500, 520], [7500, 436]],
  },
};

const voices: Record<string, EngineVoice> = {
  swift: 'i4', baleno: 'i4', dzire: 'i3', gtr: 'v6', 'amg-gt': 'v8',
  'bmw-m4': 'i6', 'porsche-911': 'flat6', defender: 'i6', 'concept-gt': 'v8', nexon: 'electric',
};

const gearSets: Record<number, readonly number[]> = {
  1: [1],
  4: [3.45, 1.92, 1.28, 0.94],
  5: [3.62, 2.10, 1.46, 1.08, 0.86],
  6: [3.71, 2.28, 1.61, 1.19, 0.94, 0.76],
  7: [4.32, 2.67, 1.85, 1.41, 1.13, 0.92, 0.76],
  8: [4.71, 3.14, 2.11, 1.67, 1.29, 1, 0.84, 0.67],
};

export function powertrainFor(spec: VehicleSpec, ecuStage = 0): PowertrainProfile {
  const voice = voices[spec.id] ?? 'i4';
  const electric = voice === 'electric';
  const diesel = ['thar-roxx', 'fortuner', 'innova', 'defender'].includes(spec.id);
  const redline = electric ? 11500 : diesel ? 4600 : 6800;
  const peak = spec.torqueNm;
  const fallback: Reference = {
    ratios: gearSets[spec.gears] ?? gearSets[6],
    finalDrive: electric ? 9 : diesel ? 3.65 : 3.85,
    reverseRatio: electric ? 1 : 3.05,
    wheelRadius: CAR.wheelRadius,
    idleRpm: electric ? 0 : 850,
    redline,
    inertia: 0.25,
    dragArea: ['suv', 'mpv', 'boxy4x4'].includes(spec.style) ? 0.92 : 0.73,
    torque: electric
      ? [[0, peak], [4000, peak], [8000, peak * 0.51], [redline, peak * 0.28]]
      : [[850, peak * 0.52], [redline * 0.48, peak], [redline * 0.78, peak * 0.92], [redline, peak * 0.68]],
  };
  const base = references[spec.id] ?? fallback;
  return {
    ...base,
    torque: base.torque.map(([rpm, nm]) => [rpm, nm * (1 + ecuStage * 0.07)]),
    voice,
    turbo: diesel || ['swift', 'creta', 'bmw-m4', 'porsche-911', 'gtr', 'amg-gt'].includes(spec.id),
    efficiency: spec.drivetrain === 'AWD' || spec.drivetrain === '4X4' ? 0.86 : 0.9,
  };
}

export function torqueAtRpm(profile: PowertrainProfile, rpm: number): number {
  const upper = profile.torque.findIndex(([point]) => point > rpm);
  if (upper === 0) return profile.torque[0][1];
  if (upper < 0) return profile.torque[profile.torque.length - 1][1];
  const [lowRpm, lowTorque] = profile.torque[upper - 1];
  const [highRpm, highTorque] = profile.torque[upper];
  return lowTorque + (highTorque - lowTorque) * (rpm - lowRpm) / (highRpm - lowRpm);
}

export const RAD_PER_SEC_PER_RPM = 2 * Math.PI / 60;
export const wattsFromTorque = (torqueNm: number, rpm: number) => torqueNm * rpm * RAD_PER_SEC_PER_RPM;
