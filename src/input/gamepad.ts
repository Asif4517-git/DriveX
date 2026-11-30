const DEADZONE = 0.14;

export function readDrivingGamepad() {
  const pad = navigator.getGamepads?.().find((device) => device?.connected && device.mapping === 'standard');
  if (!pad) return null;
  const stick = pad.axes[0] ?? 0;
  const magnitude = Math.max(0, Math.abs(stick) - DEADZONE) / (1 - DEADZONE);
  return {
    steering: -Math.sign(stick) * magnitude ** 1.25,
    throttle: pad.buttons[7]?.value ?? 0,
    brake: pad.buttons[6]?.value ?? 0,
    handbrake: pad.buttons[0]?.pressed ?? false,
    upshift: pad.buttons[5]?.pressed ?? false,
    downshift: pad.buttons[4]?.pressed ?? false,
  };
}
