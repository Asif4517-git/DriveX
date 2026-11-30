import { fmtTime } from '../utils/format';
import { Speedometer } from './speedometer';
import { labelKey, type Bindings } from '../input/bindings';
import type { PerformanceTelemetrySnapshot } from '../game/telemetry';
import type { ProvingZone } from '../world/provingGround';

export interface HudData {
  speedKmh: number;
  gear: string;
  rpm: number;
  redline: number;
  engine: string;
  traction: boolean;
  abs: boolean;
  throttle: number;
  brake: number;
  transmission: string;
  elapsedMs: number;
  timePenaltyMs: number;
  distancePenaltyM: number;
  drift: boolean;
  telemetry?: PerformanceTelemetrySnapshot;
  vehicleName?: string;
  cameraName?: string;
}

export interface HudResult {
  lapTimeMs: number;
  timePenaltyMs: number;
  distancePenaltyM: number;
}

export interface HudRefs {
  minimap: HTMLCanvasElement;
  update(data: HudData): void;
  showPause(paused: boolean): void;
  showWrongWay(active: boolean): void;
  showResult(result: HudResult): void;
  onBack(cb: () => void): void;
  onRestart(cb: () => void): void;
  onToggleMute(cb: () => void): void;
  onResume?(cb: () => void): void;
  onCameraChange?(cb: () => void): void;
  onTransmissionToggle?(cb: () => void): void;
  onResetTelemetry?(cb: () => void): void;
  onTeleportZone?(cb: (zone: ProvingZone) => void): void;
  setMuteIcon(muted: boolean): void;
}

export function createHUD(
  container: HTMLElement,
  mode: boolean | 'time-trial' | 'free-roam' | 'proving-ground' = false,
  bindings?: Bindings,
): HudRefs {
  const modeStr: 'time-trial' | 'free-roam' | 'proving-ground' =
    typeof mode === 'boolean' ? (mode ? 'free-roam' : 'time-trial') : mode;
  const freeRoam = modeStr === 'free-roam';
  const isProving = modeStr === 'proving-ground';

  const modeBadgeLabel = isProving
    ? 'PROVING GROUND FACILITY'
    : freeRoam
      ? 'KERALA FREE ROAM'
      : 'CIRCUIT TIME TRIAL';

  container.insertAdjacentHTML(
    'beforeend',
    `
    <div class="hud select-none pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-3 sm:p-5 font-sans text-white">
      <!-- TOP BAR: Session Status, Proving Ground Zone Selector & Action Buttons -->
      <div class="flex flex-wrap items-start justify-between gap-3">
        <!-- Left: Session / Timer Pill -->
        <div class="hud-panel hud-session pointer-events-auto flex flex-col gap-1.5 rounded-2xl border border-white/15 bg-slate-950/85 px-4 py-3 shadow-2xl backdrop-blur-md min-w-[210px]">
          <div class="flex items-center gap-2">
            <span class="inline-block h-2 w-2 rounded-full bg-amber-400 animate-pulse"></span>
            <span class="hud-caption text-[11px] font-bold tracking-[0.18em] text-amber-400 uppercase">DRIVEX / ${modeBadgeLabel}</span>
          </div>
          <div class="hud-timer flex items-baseline justify-between gap-4">
            <span class="text-xs font-semibold tracking-wider text-slate-400 uppercase">${isProving ? 'RUN TIME' : freeRoam ? 'DRIVE TIME' : 'LAP TIME'}</span>
            <strong id="hud-time" class="font-mono text-2xl sm:text-3xl font-black tracking-tight text-white">00:00.00</strong>
          </div>
          <div class="hud-small flex items-center justify-between text-xs text-slate-300" ${freeRoam || isProving ? 'hidden' : ''}>
            <span>PENALTY</span>
            <span id="hud-penalty" class="font-mono font-bold text-rose-400">+0s</span>
          </div>
          <div id="hud-zone-label" class="text-xs font-semibold text-sky-300 ${isProving ? '' : 'hidden'}">Sec A · 360m Circular Skidpad Arena</div>
          <div id="hud-wrongway" class="hud-wrongway hidden rounded-lg bg-rose-600/90 px-2.5 py-1 text-center text-xs font-black tracking-widest text-white uppercase animate-pulse">WRONG WAY</div>
          <div id="hud-drift" class="hud-drift hidden rounded-lg bg-amber-500/90 px-2.5 py-1 text-center text-xs font-black tracking-widest text-slate-950 uppercase">HANDBRAKE SLIDE / SLIP</div>
        </div>

        <!-- Center: Proving Ground Live Performance Computer (Visible in Proving Ground & expandable) -->
        <div id="hud-proving-bar" class="hud-proving pointer-events-auto ${isProving ? 'flex' : 'hidden'} flex-col gap-2 rounded-2xl border border-amber-500/30 bg-slate-950/90 px-4 py-3 shadow-2xl backdrop-blur-md">
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-2">
            <div class="flex items-center gap-2">
              <span class="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-black tracking-widest text-amber-300 uppercase">TELEMETRY COMPUTER</span>
              <span id="hud-telem-status" class="text-xs font-medium text-emerald-400">READY · LAUNCH FROM STOP</span>
            </div>
            <button id="hud-reset-telem" class="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-bold text-white hover:bg-amber-500 hover:text-slate-950 transition cursor-pointer">
              RESET STATS
            </button>
          </div>
          <div class="grid grid-cols-3 sm:grid-cols-6 gap-2 sm:gap-3 text-center">
            <div class="rounded-xl bg-white/5 px-2.5 py-1.5">
              <div class="text-[10px] font-bold tracking-wider text-slate-400 uppercase">0–60 KM/H</div>
              <div id="telem-0-60" class="font-mono text-sm sm:text-base font-black text-white">--.--s</div>
            </div>
            <div class="rounded-xl bg-white/5 px-2.5 py-1.5">
              <div class="text-[10px] font-bold tracking-wider text-slate-400 uppercase">0–100 KM/H</div>
              <div id="telem-0-100" class="font-mono text-sm sm:text-base font-black text-amber-400">--.--s</div>
            </div>
            <div class="rounded-xl bg-white/5 px-2.5 py-1.5">
              <div class="text-[10px] font-bold tracking-wider text-slate-400 uppercase">0–200 KM/H</div>
              <div id="telem-0-200" class="font-mono text-sm sm:text-base font-black text-sky-400">--.--s</div>
            </div>
            <div class="rounded-xl bg-white/5 px-2.5 py-1.5">
              <div class="text-[10px] font-bold tracking-wider text-slate-400 uppercase">1/4 MILE</div>
              <div id="telem-qmile" class="font-mono text-sm sm:text-base font-black text-emerald-400">--.--s</div>
            </div>
            <div class="rounded-xl bg-white/5 px-2.5 py-1.5">
              <div class="text-[10px] font-bold tracking-wider text-slate-400 uppercase">MAX SPEED</div>
              <div id="telem-vmax" class="font-mono text-sm sm:text-base font-black text-white">0 km/h</div>
            </div>
            <div class="rounded-xl bg-white/5 px-2.5 py-1.5">
              <div class="text-[10px] font-bold tracking-wider text-slate-400 uppercase">BRAKE DIST</div>
              <div id="telem-brake" class="font-mono text-sm sm:text-base font-black text-rose-300">--.- m</div>
            </div>
          </div>
          <!-- Zone Teleport Quick Buttons -->
          <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span class="text-[10px] font-bold tracking-wider text-slate-400 uppercase mr-1">TELEPORT SECTION:</span>
            <button data-zone="arena" class=" rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-300 hover:bg-amber-500 hover:text-slate-950 transition cursor-pointer">
              A · 360m Circular Arena
            </button>
            <button data-zone="straight" class="rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 text-xs font-bold text-sky-300 hover:bg-sky-400 hover:text-slate-950 transition cursor-pointer">
              B · 2.4km Speed Straight
            </button>
            <button data-zone="obstacles" class="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-300 hover:bg-emerald-400 hover:text-slate-950 transition cursor-pointer">
              C · Obstacle &amp; Braking Course
            </button>
          </div>
        </div>

        <!-- Right: Top Quick Controls -->
        <div class="hud-controls pointer-events-auto flex items-center gap-2">
          <button id="hud-camera-btn" class="rounded-xl border border-white/15 bg-slate-950/85 px-3.5 py-2.5 text-xs font-bold tracking-wider text-slate-200 hover:border-amber-400 hover:text-white transition shadow-xl backdrop-blur-md cursor-pointer">
            CAM: <span id="hud-cam-label">CHASE</span>
          </button>
          <button id="hud-trans-btn" class="rounded-xl border border-white/15 bg-slate-950/85 px-3.5 py-2.5 text-xs font-bold tracking-wider text-slate-200 hover:border-amber-400 hover:text-white transition shadow-xl backdrop-blur-md cursor-pointer">
            GEARBOX: <span id="hud-trans-label">AUTO</span>
          </button>
          <button id="hud-audio" class="btn hud-audio flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-slate-950/85 text-white hover:border-amber-400 transition shadow-xl backdrop-blur-md cursor-pointer" aria-label="Toggle engine sound"></button>
          <button id="hud-pause-btn" class="rounded-xl border border-white/15 bg-slate-950/85 px-3.5 py-2.5 text-xs font-bold tracking-wider text-slate-200 hover:border-amber-400 hover:text-white transition shadow-xl backdrop-blur-md cursor-pointer">
            PAUSE
          </button>
          <button id="hud-back" class="btn hud-back rounded-xl border border-rose-500/40 bg-rose-600/85 px-4 py-2.5 text-xs font-black tracking-wider text-white hover:bg-rose-500 transition shadow-xl backdrop-blur-md cursor-pointer">
            MAIN MENU
          </button>
        </div>
      </div>

      <!-- BOTTOM BAR: Minimap (Left), Controls Hint (Center), Automotive Instrument Cluster (Right) -->
      <div class="flex items-end justify-between gap-4">
        <!-- Bottom-Left: High-Contrast Radar Minimap -->
        <div class="hud-map pointer-events-auto flex flex-col gap-1.5 rounded-2xl border border-white/15 bg-slate-950/85 p-2.5 shadow-2xl backdrop-blur-md">
          <div class="flex items-center justify-between px-1">
            <span class="text-[10px] font-bold tracking-widest text-slate-400 uppercase">GPS RADAR</span>
            <span id="hud-dist-travelled" class="font-mono text-[11px] font-bold text-amber-400">0 m</span>
          </div>
          <canvas id="hud-minimap" class="hud-minimap rounded-xl border border-white/10 bg-slate-900/90" width="210" height="210" aria-label="${freeRoam ? 'Road map' : 'Circuit map'}"></canvas>
        </div>

        <!-- Bottom-Center: Clean Keybinding Hints -->
        <div class="hud-hint hidden lg:flex items-center gap-3 rounded-2xl border border-white/10 bg-slate-950/75 px-4 py-2 text-xs font-medium text-slate-300 backdrop-blur-md shadow-lg"></div>

        <!-- Bottom-Right: Prominent Automotive Speedometer, Tachometer & Gear Cluster -->
        <div class="hud-dashboard pointer-events-auto flex flex-col gap-2.5 rounded-3xl border border-white/15 bg-slate-950/90 px-6 py-4 shadow-2xl backdrop-blur-md min-w-[270px] sm:min-w-[320px]">
          <div class="flex items-center justify-between border-b border-white/10 pb-1.5">
            <span id="hud-car-title" class="hud-caption max-w-[190px] truncate text-[10px] font-bold tracking-[0.12em] text-amber-400 uppercase">VEHICLE TELEMETRY</span>
            <span id="hud-gforce" class="ml-3 shrink-0 whitespace-nowrap font-mono text-[10px] font-bold text-sky-400">0.00 G</span>
          </div>

          <div class="hud-speed-line flex items-center justify-between gap-5">
            <div>
              <div class="text-[10px] font-bold tracking-widest text-slate-400 uppercase">ROAD SPEED</div>
              <strong id="hud-speed" class="font-mono text-4xl sm:text-5xl font-black tracking-tight text-white">0 km/h</strong>
            </div>
            <div class="flex flex-col items-end">
              <small class="text-[10px] font-bold tracking-widest text-slate-400 uppercase">GEAR / MODE</small>
              <b id="hud-gear" class="mt-0.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-1.5 font-mono text-xl font-black text-amber-300">1 / AUTO</b>
            </div>
          </div>

          <div class="hud-rpm-line flex items-center justify-between text-xs font-bold text-slate-300">
            <span class="tracking-wider text-slate-400">TACHOMETER</span>
            <span class="font-mono"><b id="hud-rpm" class="text-white">0</b> / <span id="hud-redline"></span> RPM</span>
          </div>

          <div class="rpm-track h-3 w-full overflow-hidden rounded-full bg-slate-800 p-0.5">
            <i id="rpm-fill" class="block h-full rounded-full bg-gradient-to-r from-zinc-300 via-[#d8c6a3] to-[#e32636]" style="width: 0%"></i>
          </div>
          <div class="mt-2 flex items-center gap-3 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
            <span id="hud-engine"></span><span id="hud-abs">ABS</span><span id="hud-tc">TC</span>
          </div>
          <div class="mt-2 grid grid-cols-2 gap-3 text-[9px] uppercase tracking-wide text-zinc-400">
            <label>Throttle <meter id="hud-throttle" min="0" max="1" value="0" class="block w-full accent-[#d8c6a3]"></meter></label>
            <label>Brake <meter id="hud-brake" min="0" max="1" value="0" class="block w-full accent-[#e32636]"></meter></label>
          </div>
        </div>
      </div>

      <!-- PAUSE OVERLAY MODAL -->
      <div id="pause-overlay" class="hud-overlay hidden pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4">
        <div class="overlay-box w-full max-w-md rounded-3xl border border-white/15 bg-slate-900 p-8 text-center shadow-2xl">
          <div class="mx-auto mb-3 inline-flex rounded-full bg-amber-500/20 px-3 py-1 text-xs font-bold tracking-widest text-amber-400 uppercase">SESSION PAUSED</div>
          <h2 class="text-3xl font-black tracking-tight text-white">DRIVE PAUSED</h2>
          <p id="pause-hint" class="mt-1 text-sm text-slate-400">Press ESC to resume driving</p>
          <div class="mt-6 flex flex-col gap-3">
            <button id="pause-resume" class="w-full rounded-2xl bg-amber-500 py-3.5 text-sm font-black tracking-wider text-slate-950 hover:bg-amber-400 transition cursor-pointer">
              RESUME DRIVE
            </button>
            <button id="pause-restart" class="w-full rounded-2xl border border-white/15 bg-white/10 py-3.5 text-sm font-bold tracking-wider text-white hover:bg-white/20 transition cursor-pointer">
              RESTART SESSION
            </button>
            <button id="pause-back" class="w-full rounded-2xl border border-rose-500/30 bg-rose-500/15 py-3.5 text-sm font-bold tracking-wider text-rose-200 hover:bg-rose-500 hover:text-white transition cursor-pointer">
              EXIT TO MAIN MENU
            </button>
          </div>
        </div>
      </div>

      <!-- LAP COMPLETE RESULT OVERLAY MODAL -->
      <div id="result-overlay" class="hud-overlay hidden pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4">
        <div class="overlay-box w-full max-w-md rounded-3xl border border-amber-500/30 bg-slate-900 p-8 text-center shadow-2xl">
          <div class="mx-auto mb-2 inline-flex rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold tracking-widest text-emerald-400 uppercase">FINISH LINE CROSSED</div>
          <h2 class="text-3xl font-black tracking-tight text-white">LAP COMPLETE</h2>
          <p class="result-time mt-4 font-mono text-5xl font-black text-amber-400" id="result-time">00:00.00</p>
          <p id="result-penalty" class="result-penalty mt-2 text-sm text-slate-300"></p>
          <div class="overlay-actions mt-7 flex flex-col sm:flex-row gap-3">
            <button id="result-restart" class="btn flex-1 rounded-2xl bg-amber-500 py-3.5 text-sm font-black tracking-wider text-slate-950 hover:bg-amber-400 transition cursor-pointer">
              DRIVE AGAIN
            </button>
            <button id="result-back" class="btn flex-1 rounded-2xl border border-white/15 bg-white/10 py-3.5 text-sm font-bold tracking-wider text-white hover:bg-white/20 transition cursor-pointer">
              MAIN MENU
            </button>
          </div>
        </div>
      </div>
    </div>
    `,
  );

  const speedEl = container.querySelector<HTMLElement>('#hud-speed')!;
  const gearEl = container.querySelector<HTMLElement>('#hud-gear')!;
  const rpmFill = container.querySelector<HTMLElement>('#rpm-fill')!;
  const rpmEl = container.querySelector<HTMLElement>('#hud-rpm')!;
  const redlineEl = container.querySelector<HTMLElement>('#hud-redline')!;
  const engineEl = container.querySelector<HTMLElement>('#hud-engine')!;
  const absEl = container.querySelector<HTMLElement>('#hud-abs')!;
  const tractionEl = container.querySelector<HTMLElement>('#hud-tc')!;
  const throttleEl = container.querySelector<HTMLMeterElement>('#hud-throttle')!;
  const brakeEl = container.querySelector<HTMLMeterElement>('#hud-brake')!;
  const timeEl = container.querySelector<HTMLElement>('#hud-time')!;
  const penaltyEl = container.querySelector<HTMLElement>('#hud-penalty')!;
  const pauseEl = container.querySelector<HTMLElement>('#pause-overlay')!;
  const wrongWayEl = container.querySelector<HTMLElement>('#hud-wrongway')!;
  const driftEl = container.querySelector<HTMLElement>('#hud-drift')!;
  const resultEl = container.querySelector<HTMLElement>('#result-overlay')!;
  const minimap = container.querySelector<HTMLCanvasElement>('#hud-minimap')!;
  const backBtn = container.querySelector<HTMLButtonElement>('#hud-back')!;
  const audioBtn = container.querySelector<HTMLButtonElement>('#hud-audio')!;
  const pauseBtn = container.querySelector<HTMLButtonElement>('#hud-pause-btn')!;
  const cameraBtn = container.querySelector<HTMLButtonElement>('#hud-camera-btn')!;
  const transBtn = container.querySelector<HTMLButtonElement>('#hud-trans-btn')!;
  const camLabel = container.querySelector<HTMLElement>('#hud-cam-label')!;
  const transLabel = container.querySelector<HTMLElement>('#hud-trans-label')!;
  const carTitleEl = container.querySelector<HTMLElement>('#hud-car-title')!;
  const gforceEl = container.querySelector<HTMLElement>('#hud-gforce')!;
  const distTravelledEl = container.querySelector<HTMLElement>('#hud-dist-travelled')!;
  const zoneLabelEl = container.querySelector<HTMLElement>('#hud-zone-label')!;

  const telem060 = container.querySelector<HTMLElement>('#telem-0-60');
  const telem0100 = container.querySelector<HTMLElement>('#telem-0-100');
  const telem0200 = container.querySelector<HTMLElement>('#telem-0-200');
  const telemQmile = container.querySelector<HTMLElement>('#telem-qmile');
  const telemVmax = container.querySelector<HTMLElement>('#telem-vmax');
  const telemBrake = container.querySelector<HTMLElement>('#telem-brake');
  const telemStatus = container.querySelector<HTMLElement>('#hud-telem-status');
  const resetTelemBtn = container.querySelector<HTMLButtonElement>('#hud-reset-telem');

  const resultTimeEl = container.querySelector<HTMLElement>('#result-time')!;
  const resultPenaltyEl = container.querySelector<HTMLElement>('#result-penalty')!;

  const speedometer = new Speedometer();
  let lastSpeed = -1;
  if (bindings) {
    container.querySelector<HTMLElement>('#pause-hint')!.textContent =
      `Press ${labelKey(bindings.pause)} to resume`;
    container.querySelector<HTMLElement>('.hud-hint')!.textContent =
      `${labelKey(bindings.accelerate)} Accelerate · ${labelKey(bindings.left)}/${labelKey(bindings.right)} Steer · ${labelKey(bindings.brake)} Brake · ${labelKey(bindings.handbrake)} Handbrake · ${labelKey(bindings.reverse)} Reverse · ${labelKey(bindings.camera)} Camera · ${labelKey(bindings.reset)} Recover · ${labelKey(bindings.pause)} Pause`;
  }

  let backCb: (() => void) | null = null;
  let restartCb: (() => void) | null = null;
  let muteCb: (() => void) | null = null;
  let resumeCb: (() => void) | null = null;
  let camCb: (() => void) | null = null;
  let transCb: (() => void) | null = null;
  let resetTelemCb: (() => void) | null = null;
  let teleportZoneCb: ((zone: ProvingZone) => void) | null = null;

  backBtn.addEventListener('click', () => backCb?.());
  audioBtn.addEventListener('click', () => muteCb?.());
  pauseBtn.addEventListener('click', () => resumeCb?.());
  cameraBtn.addEventListener('click', () => camCb?.());
  transBtn.addEventListener('click', () => transCb?.());
  resetTelemBtn?.addEventListener('click', () => resetTelemCb?.());

  container.querySelectorAll<HTMLButtonElement>('[data-zone]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const z = btn.dataset.zone as ProvingZone;
      if (z) teleportZoneCb?.(z);
    });
  });

  container.querySelector('#pause-resume')?.addEventListener('click', () => resumeCb?.());
  container.querySelector('#pause-restart')?.addEventListener('click', () => restartCb?.());
  container.querySelector('#pause-back')?.addEventListener('click', () => backCb?.());
  container.querySelector('#result-back')!.addEventListener('click', () => backCb?.());
  container.querySelector('#result-restart')!.addEventListener('click', () => restartCb?.());

  return {
    minimap,
    update({
      speedKmh,
      gear,
      rpm,
      redline,
      engine,
      abs,
      traction,
      throttle,
      brake,
      transmission,
      elapsedMs,
      timePenaltyMs,
      distancePenaltyM,
      drift,
      telemetry,
      vehicleName,
      cameraName,
    }) {
      const displayedSpeed = speedometer.read(speedKmh);
      if (displayedSpeed !== lastSpeed) {
        speedEl.textContent = `${displayedSpeed} km/h`;
        lastSpeed = displayedSpeed;
      }
      gearEl.textContent = `${gear} / ${transmission.toUpperCase()}`;
      transLabel.textContent = transmission.toUpperCase();
      if (cameraName) camLabel.textContent = cameraName;
      if (vehicleName) carTitleEl.textContent = vehicleName.toUpperCase();

      rpmEl.textContent = `${Math.round(rpm)}`;
      redlineEl.textContent = String(redline);
      engineEl.textContent = engine;
      absEl.classList.toggle('text-amber-300', abs);
      tractionEl.classList.toggle('text-amber-300', traction);
      throttleEl.value = throttle;
      brakeEl.value = brake;
      rpmFill.style.width = `${Math.min(100, Math.max(0, (rpm / redline) * 100))}%`;
      rpmFill.classList.toggle('redline', rpm > redline * 0.9);
      timeEl.textContent = fmtTime(elapsedMs);

      const parts: string[] = [];
      if (timePenaltyMs > 0) parts.push(`+${(timePenaltyMs / 1000).toFixed(1)}s`);
      if (distancePenaltyM > 0.5) parts.push(`Distance -${distancePenaltyM.toFixed(1)}m`);
      penaltyEl.textContent = parts.length ? parts.join('  ') : '+0s';
      driftEl.classList.toggle('hidden', !drift);

      if (telemetry) {
        distTravelledEl.textContent = `${telemetry.distanceTravelledM} m`;
        gforceEl.textContent = `${telemetry.peakLateralG.toFixed(2)}G PEAK · ${telemetry.wheelsInContact}/4 WHEELS`;
        zoneLabelEl.textContent = telemetry.activeZoneLabel;

        if (telem060)
          telem060.textContent =
            telemetry.zeroToSixtySec !== null ? `${telemetry.zeroToSixtySec.toFixed(2)}s` : '--.--s';
        if (telem0100)
          telem0100.textContent =
            telemetry.zeroToHundredSec !== null
              ? `${telemetry.zeroToHundredSec.toFixed(2)}s`
              : '--.--s';
        if (telem0200)
          telem0200.textContent =
            telemetry.zeroToTwoHundredSec !== null
              ? `${telemetry.zeroToTwoHundredSec.toFixed(2)}s`
              : '--.--s';
        if (telemQmile)
          telemQmile.textContent =
            telemetry.quarterMileSec !== null
              ? `${telemetry.quarterMileSec.toFixed(2)}s`
              : '--.--s';
        if (telemVmax) telemVmax.textContent = `${telemetry.maxSpeedKmh} km/h`;
        if (telemBrake)
          telemBrake.textContent =
            telemetry.lastBrakingDistanceM !== null
              ? `${telemetry.lastBrakingDistanceM.toFixed(1)} m`
              : '--.- m';
        const activeBtn = telemetry.activeZoneLabel.includes('Sec A')
          ? 'arena'
          : telemetry.activeZoneLabel.includes('Sec B')
            ? 'straight'
            : 'obstacles';
        container.querySelectorAll<HTMLButtonElement>('[data-zone]').forEach((b) => {
          const on = b.dataset.zone === activeBtn;
          b.classList.toggle('!bg-amber-500', on);
          b.classList.toggle('!text-slate-950', on);
          b.classList.toggle('!border-amber-300', on);
        });
        if (telemStatus) {
          telemStatus.textContent = telemetry.runActive
            ? `RECORDING · ${telemetry.elapsedRunSec.toFixed(1)}s · ${telemetry.distanceTravelledM}m`
            : 'READY · STOP & FLOOR THROTTLE TO TIME';
        }
      }
    },
    showPause(paused) {
      pauseEl.classList.toggle('hidden', !paused);
    },
    showWrongWay(active) {
      wrongWayEl.classList.toggle('hidden', !active);
    },
    showResult(result) {
      resultTimeEl.textContent = fmtTime(result.lapTimeMs);
      const parts: string[] = [];
      if (result.timePenaltyMs > 0)
        parts.push(`Time penalty +${(result.timePenaltyMs / 1000).toFixed(1)}s`);
      if (result.distancePenaltyM > 0.5)
        parts.push(`Distance penalty -${result.distancePenaltyM.toFixed(1)}m`);
      resultPenaltyEl.textContent = parts.length ? parts.join('　·　') : 'No penalties';
      resultEl.classList.remove('hidden');
    },
    onBack(cb) {
      backCb = cb;
    },
    onRestart(cb) {
      restartCb = cb;
    },
    onToggleMute(cb) {
      muteCb = cb;
    },
    onResume(cb) {
      resumeCb = cb;
    },
    onCameraChange(cb) {
      camCb = cb;
    },
    onTransmissionToggle(cb) {
      transCb = cb;
    },
    onResetTelemetry(cb) {
      resetTelemCb = cb;
    },
    onTeleportZone(cb) {
      teleportZoneCb = cb;
    },
    setMuteIcon(muted) {
      audioBtn.setAttribute('aria-label', muted ? 'Unmute engine sound' : 'Mute engine sound');
      audioBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z${muted ? 'M16 9l5 6m0-6l-5 6' : 'M16 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12'}"/></svg>`;
    },
  };
}
