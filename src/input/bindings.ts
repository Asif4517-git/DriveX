export const defaults = {
  accelerate: 'KeyW', brake: 'KeyS', left: 'KeyA', right: 'KeyD', handbrake: 'ShiftLeft',
  camera: 'KeyC', reset: 'KeyR', pause: 'Escape', reverse: 'KeyZ', gearUp: 'ArrowUp',
  gearDown: 'ArrowDown', clutch: 'Space', transmission: 'KeyM', ignition: 'KeyI',
  horn: 'KeyH', lights: 'KeyL',
} as const;
export type Action = keyof typeof defaults;
export type Bindings = Record<Action, string>;
const KEY = 'drivex.controls.v1';
export function loadBindings(): Bindings {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || '{}');
    const result: Bindings = { ...defaults };
    // Reject invalid, unknown or conflicting persisted bindings atomically.
    for (const action of Object.keys(defaults) as Action[]) {
      if (action in data) {
        if (typeof data[action] !== 'string' || data[action].length > 40 || !data[action]) return { ...defaults };
        result[action] = data[action];
      }
    }
    return new Set(Object.values(result)).size === Object.keys(defaults).length ? result : { ...defaults };
  } catch { return { ...defaults }; }
}
export function saveBindings(bindings: Bindings): void { try { localStorage.setItem(KEY, JSON.stringify(bindings)); } catch { /* storage unavailable */ } }
export function labelKey(code: string): string {
  return ({ Space: 'Space', Escape: 'Esc', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' } as Record<string, string>)[code]
    ?? code.replace(/^Key/, '').replace(/^Digit/, '');
}
