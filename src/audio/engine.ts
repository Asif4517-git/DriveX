import type { EngineVoice } from '../physics/powertrain-profile';

const STORAGE_KEY = 'racing-audio-muted';
const clamp01 = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));

// Cylinder count, exhaust harmonic amplitudes, and fundamental intake resonance.
const VOICES: Record<EngineVoice, readonly [number, readonly number[], number]> = {
  i3: [3, [1, 0.38, -0.32, 0.18, 0.22], 510],
  i4: [4, [1, 0.54, 0.28, -0.10, 0.06], 750],
  i6: [6, [1, 0.33, 0.22, 0.08, 0.03], 900],
  flat6: [6, [0.72, 1, -0.28, 0.27, 0.20], 660],
  v6: [6, [0.88, 0.74, 0.44, -0.17, 0.08], 600],
  v8: [8, [1, -0.55, 0.34, 0.27, -0.25], 430],
  v10: [10, [1, 0.47, 0.36, 0.11, 0.12], 920],
  v12: [12, [1, 0.65, 0.18, -0.12, 0.04], 1080],
  electric: [0, [1, 0.22, 0.10], 2400],
};

export function engineSoundTargets(speed: number, throttle: number, rpm = 900, voice: EngineVoice = 'i4') {
  const rpmSafe = Number.isFinite(rpm) ? Math.max(0, rpm) : 0;
  const load = clamp01(Math.abs(throttle));
  const [cylinders, , resonance] = VOICES[voice];
  return {
    frequency: Math.max(16, rpmSafe / 60 * (voice === 'electric' ? 5 : cylinders / 2)),
    gain: (0.039 + load * 0.075 + clamp01(speed / 72) * 0.018) * (voice === 'electric' ? clamp01(rpmSafe / 2500) * 0.47 : 1),
    filter: resonance + rpmSafe * 0.13 + load * 930,
  };
}

export function readMutedPref(): boolean {
  try { return localStorage.getItem(STORAGE_KEY) === '1'; }
  catch { return false; }
}

function volume(key: string): number {
  try { return clamp01(Number(localStorage.getItem(key) ?? 0.65)); }
  catch { return 0.65; }
}

interface EngineSound {
  rpm: number;
  speed: number;
  load: number;
  throttle: number;
  slip: number;
  shaftRpm: number;
  running: boolean;
  interior: boolean;
}

interface VoiceLayer {
  oscillator: OscillatorNode;
  gain: GainNode;
  filter: BiquadFilterNode;
}

export class AudioSystem {
  private context: AudioContext | null = null;
  private master!: GainNode;
  private perspective!: BiquadFilterNode;
  private exhaust!: VoiceLayer;
  private intake!: VoiceLayer;
  private transmission!: VoiceLayer;
  private spool!: VoiceLayer;
  private effects!: GainNode;
  private wind!: GainNode;
  private road!: GainNode;
  private skid!: GainNode;
  private noise!: AudioBuffer;
  private paused = false;
  private muted = readMutedPref();
  private readonly engineVolume = volume('drivex.engineVolume.v1');
  private readonly effectsVolume = volume('drivex.effectsVolume.v1');
  private lastThrottle = 0;
  private lastUpdate = -1;

  constructor(private readonly voice: EngineVoice = 'i4', private readonly turbo = false) {}

  get state(): AudioContextState | 'uninitialized' { return this.context?.state ?? 'uninitialized'; }

  init(): void {
    if (this.context) {
      if (this.context.state === 'suspended') void this.context.resume().catch(() => {});
      return;
    }
    if (typeof AudioContext === 'undefined') return;
    try { this.context = new AudioContext(); }
    catch { return; }
    const ctx = this.context;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted || this.paused ? 0 : 0.82;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -15;
    compressor.ratio.value = 4;
    this.master.connect(compressor).connect(ctx.destination);
    this.perspective = ctx.createBiquadFilter();
    this.perspective.frequency.value = 14000;
    this.perspective.connect(this.master);
    this.effects = ctx.createGain();
    this.effects.gain.value = this.effectsVolume;
    this.effects.connect(this.perspective);

    this.exhaust = this.layer(ctx, 'sine');
    this.intake = this.layer(ctx, 'triangle');
    this.transmission = this.layer(ctx, 'triangle');
    this.spool = this.layer(ctx, 'sine');
    const [, harmonics] = VOICES[this.voice];
    this.exhaust.oscillator.setPeriodicWave(ctx.createPeriodicWave(
      new Float32Array(harmonics.length + 1), new Float32Array([0, ...harmonics]),
    ));

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    this.wind = this.noiseLayer(ctx, 'lowpass', 540);
    this.road = this.noiseLayer(ctx, 'bandpass', 320);
    this.skid = this.noiseLayer(ctx, 'bandpass', 1650);
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  }

  private layer(ctx: AudioContext, type: OscillatorType): VoiceLayer {
    const oscillator = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    oscillator.type = type;
    gain.gain.value = 0;
    oscillator.connect(filter).connect(gain).connect(this.perspective);
    oscillator.start();
    return { oscillator, gain, filter };
  }

  private noiseLayer(ctx: AudioContext, type: BiquadFilterType, frequency: number): GainNode {
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = this.noise;
    source.loop = true;
    filter.type = type;
    filter.frequency.value = frequency;
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(this.effects);
    source.start();
    return gain;
  }

  update(sound: EngineSound): void {
    const ctx = this.context;
    if (!ctx || ctx.state !== 'running' || ctx.currentTime - this.lastUpdate < 1 / 45) return;
    const now = ctx.currentTime;
    this.lastUpdate = now;
    const targets = engineSoundTargets(sound.speed, sound.load * 0.7 + sound.throttle * 0.3, sound.rpm, this.voice);
    const set = (param: AudioParam, value: number, time = 0.06) => param.setTargetAtTime(value, now, time);
    const engine = sound.running ? targets.gain * this.engineVolume : 0;
    const rpmFactor = clamp01(sound.rpm / 6400);
    const speed = clamp01(sound.speed / 55);
    set(this.exhaust.oscillator.frequency, targets.frequency, 0.028);
    set(this.exhaust.gain.gain, engine);
    set(this.exhaust.filter.frequency, targets.filter);
    set(this.intake.oscillator.frequency, Math.max(20, targets.frequency * 0.5));
    set(this.intake.gain.gain, engine * (0.16 + sound.throttle * 0.29));
    set(this.intake.filter.frequency, targets.filter * 1.65);
    set(this.transmission.oscillator.frequency, 95 + Math.abs(sound.shaftRpm) * 0.12);
    set(this.transmission.gain.gain, engine * speed * 0.085);
    set(this.spool.oscillator.frequency, 1660 + rpmFactor * 1800);
    set(this.spool.gain.gain, this.turbo ? engine * 0.09 * sound.load * rpmFactor : 0, 0.16);
    set(this.perspective.frequency, sound.interior ? 1500 : 14000, 0.09);
    set(this.wind.gain, 0.004 + speed ** 1.7 * 0.13, 0.18);
    set(this.road.gain, speed * 0.10, 0.15);
    set(this.skid.gain, clamp01((sound.slip - 0.12) * 1.8) * speed * 0.22);
    if (this.turbo && this.lastThrottle > 0.75 && sound.throttle < 0.12 && rpmFactor > 0.4 && sound.running) {
      this.burst(0.18, 2600, 0.12);
    }
    this.lastThrottle = sound.throttle;
  }

  event(event: 'starter' | 'ignition' | 'stop' | 'shift' | 'horn'): void {
    if (this.voice === 'electric' && event !== 'horn' && event !== 'shift') return;
    if (event === 'starter') this.tone(0.50, 43, 62, 0.09);
    if (event === 'ignition') this.tone(0.25, 52, 106, 0.08);
    if (event === 'stop') this.tone(0.24, 82, 30, 0.05);
    if (event === 'shift') this.burst(0.09, 440, 0.10);
    if (event === 'horn') this.tone(0.35, 410, 409, 0.22);
  }

  impact(speed: number): void {
    this.burst(0.22, 155 + Math.min(220, speed * 2.4), Math.min(0.42, speed * 0.027));
  }

  private tone(duration: number, from: number, to: number, level: number): void {
    const ctx = this.context;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(to, now + duration);
    osc.connect(this.envelope(ctx, duration, level));
    osc.start(now);
    osc.stop(now + duration);
  }

  private burst(duration: number, frequency: number, level: number): void {
    const ctx = this.context;
    if (!ctx || ctx.state !== 'running') return;
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    source.buffer = this.noise;
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    source.connect(filter).connect(this.envelope(ctx, duration, level));
    source.start();
    source.stop(ctx.currentTime + duration);
  }

  private envelope(ctx: AudioContext, duration: number, level: number): GainNode {
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, level), now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    gain.connect(this.effects);
    return gain;
  }

  setPaused(paused: boolean): void { this.paused = paused; this.updateMaster(); }
  setMuted(muted: boolean): void {
    this.muted = muted;
    try { localStorage.setItem(STORAGE_KEY, muted ? '1' : '0'); } catch { /* Storage unavailable. */ }
    this.updateMaster();
  }
  isMuted(): boolean { return this.muted; }

  private updateMaster(): void {
    if (this.context) this.master.gain.setTargetAtTime(this.muted || this.paused ? 0 : 0.82, this.context.currentTime, 0.05);
  }

  dispose(): void {
    if (this.context) void this.context.close().catch(() => {});
    this.context = null;
  }
}
