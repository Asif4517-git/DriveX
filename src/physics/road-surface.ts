import type { BuiltTrack } from '../track/generator';
import { WORLD_ROADS, WORLD_ROAD_WIDTH } from '../world/village';
import { hillRoadX } from '../world/village-district';

export function roadGrip(track: BuiltTrack, mode: 'time-trial' | 'free-roam' | 'proving-ground', wet: boolean) {
  const asphalt = wet ? 0.72 : 1;
  const grass = wet ? 0.43 : 0.60;
  if (mode === 'free-roam') {
    return (x: number, z: number) => (
      WORLD_ROADS.some((axis) => Math.min(Math.abs(axis - x), Math.abs(axis - z)) <= WORLD_ROAD_WIDTH / 2)
      || (z >= 0 && z <= 200 && Math.abs(x - hillRoadX(z)) < 7)
    ) ? asphalt : grass;
  }
  if (mode === 'proving-ground') {
    return (x: number, z: number) => (
      (Math.abs(x + 260) <= 22 && z >= -220 && z <= 2180)
      || (x >= 220 && x <= 540 && Math.abs(z) <= 300)
      || Math.hypot(x, z) <= 180
    ) ? asphalt : grass;
  }

  const cellSize = 30;
  const nearbySegments = new Map<string, number[]>();
  for (let i = 0; i < track.points.length; i++) {
    const a = track.points[i];
    const j = (i + 1) % track.points.length;
    const b = track.points[j];
    const padding = Math.max(track.halfWidths[i], track.halfWidths[j]);
    for (let x = Math.floor((Math.min(a.x, b.x) - padding) / cellSize); x <= Math.floor((Math.max(a.x, b.x) + padding) / cellSize); x++) {
      for (let z = Math.floor((Math.min(a.z, b.z) - padding) / cellSize); z <= Math.floor((Math.max(a.z, b.z) + padding) / cellSize); z++) {
        const key = `${x},${z}`;
        const segments = nearbySegments.get(key);
        if (segments) segments.push(i);
        else nearbySegments.set(key, [i]);
      }
    }
  }
  return (x: number, z: number) => {
    const segments = nearbySegments.get(`${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`);
    if (!segments) return grass;
    for (const i of segments) {
      const a = track.points[i];
      const j = (i + 1) % track.points.length;
      const b = track.points[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      const halfWidth = track.halfWidths[i] * (1 - t) + track.halfWidths[j] * t;
      if ((x - a.x - t * dx) ** 2 + (z - a.z - t * dz) ** 2 <= halfWidth ** 2) return asphalt;
    }
    return grass;
  };
}
