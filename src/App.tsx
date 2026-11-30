import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { TRACK_VERSION } from './config';
import { Game } from './game/Game';
import {
  VEHICLE_ROSTER,
  computeEffectivePhysics,
  getVehicleById,
  loadSelectedVehicleId,
  loadVehicleUpgrades,
  saveSelectedVehicleId,
  saveVehicleUpgrades,
  type VehicleUpgrades,
} from './car/vehicles';
import {
  defaults as defaultBindings,
  labelKey,
  loadBindings,
  saveBindings,
  type Action,
  type Bindings,
} from './input/bindings';
import { loadTransmissionMode, saveTransmissionMode, type TransmissionMode } from './physics/transmission';
import { powertrainFor } from './physics/powertrain-profile';
import { renderQuality } from './render/quality';
import { getLeaderboard, loadActiveTrack, replaceActiveTrack, saveActiveTrack } from './storage/db';
import { loadSettings, saveCarColor, savePlayerName, saveTrackMode, saveTrackPreset } from './storage/settings';
import { buildTrack, generateCenterlinePoints, type BuiltTrack } from './track/generator';
import { downloadBlob, exportTrackToBlob, importTrackFromFile } from './track/gltf';
import { PRESET_TRACKS, getPresetTrack } from './track/presets';
import type { LeaderboardEntry, TrackMeta, TrackMode, TrackPackage } from './types';
import { CreatorProfileCard } from './ui/CreatorProfileCard';
import { ShowroomStage, type ShowroomCameraView } from './ui/ShowroomStage';
import { fmtTime } from './utils/format';
import { randomSeed } from './utils/random';
import { buildVillageWorld } from './world/village';
import { buildProvingGroundWorld, type ProvingZone } from './world/provingGround';

type ScreenId = 'home' | 'garage' | 'proving' | 'circuit' | 'settings' | 'about' | 'driving';
type DrivingMode = 'time-trial' | 'free-roam' | 'proving-ground';

const ACTION_LABELS: Record<Action, string> = {
  accelerate: 'Accelerate', brake: 'Foot brake', left: 'Steer left', right: 'Steer right',
  handbrake: 'Handbrake', reverse: 'Reverse (automatic)', gearUp: 'Shift up', gearDown: 'Shift down',
  clutch: 'Clutch', transmission: 'Auto / manual', camera: 'Camera view',
  reset: 'Recover vehicle', pause: 'Pause', ignition: 'Ignition', horn: 'Horn', lights: 'Headlights',
};

function parseHash() {
  const hash = typeof window !== 'undefined' ? window.location.hash : '';
  const base = { screen: 'home' as ScreenId, mode: 'proving-ground' as DrivingMode, zone: 'arena' as ProvingZone };
  if (hash.startsWith('#/garage')) return { ...base, screen: 'garage' as ScreenId };
  if (hash.startsWith('#/proving-drive')) {
    const zone: ProvingZone = hash.includes('straight') ? 'straight' : hash.includes('obstacles') ? 'obstacles' : 'arena';
    return { ...base, screen: 'driving' as ScreenId, mode: 'proving-ground' as DrivingMode, zone };
  }
  if (hash.startsWith('#/proving')) return { ...base, screen: 'proving' as ScreenId };
  if (hash.startsWith('#/circuit')) return { ...base, screen: 'circuit' as ScreenId };
  if (hash.startsWith('#/controls') || hash.startsWith('#/settings')) return { ...base, screen: 'settings' as ScreenId };
  if (hash.startsWith('#/about')) return { ...base, screen: 'about' as ScreenId };
  if (hash.startsWith('#/world')) return { ...base, screen: 'driving' as ScreenId, mode: 'free-roam' as DrivingMode };
  if (hash.startsWith('#/game')) return { ...base, screen: 'driving' as ScreenId, mode: 'time-trial' as DrivingMode };
  return base;
}

const SPEC_LABEL = 'text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500';
const PANEL = 'rounded-2xl border border-white/[0.07] bg-[#0f1216]/90';
const DRIVE_OPTIONS = [
  { key: 'drivex.road.v1', label: 'Road surface', options: [['dry', 'Dry'], ['wet', 'Wet grip']] },
  { key: 'drivex.traction.v1', label: 'Traction control', options: [['on', 'On'], ['off', 'Off']] },
  { key: 'drivex.abs.v1', label: 'Anti-lock braking', options: [['on', 'On'], ['off', 'Off']] },
] as const;

export default function App() {
  const start = useMemo(parseHash, []);
  const [screen, setScreen] = useState<ScreenId>(start.screen);
  const [mode, setMode] = useState<DrivingMode>(start.mode);
  const [zone, setZone] = useState<ProvingZone>(start.zone);
  const [settings, setSettings] = useState(() => loadSettings());
  const [vehicleId, setVehicleId] = useState(() => loadSelectedVehicleId());
  const [upgrades, setUpgrades] = useState<VehicleUpgrades>(() => loadVehicleUpgrades(loadSelectedVehicleId()));
  const [transmission, setTransmission] = useState<TransmissionMode>(() => loadTransmissionMode());
  const [view, setView] = useState<ShowroomCameraView>('orbit');
  const [filter, setFilter] = useState<'all' | 'India' | 'International'>('all');
  const [bindings, setBindings] = useState<Bindings>(() => loadBindings());
  const [listening, setListening] = useState<Action | null>(null);
  const [notice, setNotice] = useState('Select a binding and press the key you want to assign.');
  const [graphics, setGraphics] = useState(() => { try { return localStorage.getItem('drivex.graphics.v1') || 'medium'; } catch { return 'medium'; } });
  const [camDistance, setCamDistance] = useState(() => { try { return localStorage.getItem('drivex.cameraDistance.v1') || 'standard'; } catch { return 'standard'; } });
  const [tod, setTod] = useState(() => { try { return localStorage.getItem('drivex.timeOfDay.v1') || 'day'; } catch { return 'day'; } });
  const [engineVol, setEngineVol] = useState(() => { try { return Math.round(Number(localStorage.getItem('drivex.engineVolume.v1') ?? 0.65) * 100); } catch { return 65; } });
  const [effectsVol, setEffectsVol] = useState(() => { try { return Math.round(Number(localStorage.getItem('drivex.effectsVolume.v1') ?? 0.65) * 100); } catch { return 65; } });
  const [trackPkg, setTrackPkg] = useState<TrackPackage | null>(null);
  const [board, setBoard] = useState<LeaderboardEntry[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [gameError, setGameError] = useState(false);
  const [driveOptions, setDriveOptions] = useState(() => Object.fromEntries(DRIVE_OPTIONS.map(({ key, options }) => {
    try { return [key, localStorage.getItem(key) ?? options[0][0]]; }
    catch { return [key, options[0][0]]; }
  })));
  const importRef = useRef<HTMLInputElement | null>(null);
  const gameHost = useRef<HTMLDivElement | null>(null);

  const spec = getVehicleById(vehicleId);
  const tuned = computeEffectivePhysics(spec, upgrades);
  const powertrain = powertrainFor(spec, upgrades.ecu);

  const notify = (msg: string) => { setToast(msg); window.setTimeout(() => setToast(null), 2600); };

  useEffect(() => {
    const onHash = () => { const n = parseHash(); setScreen(n.screen); setMode(n.mode); setZone(n.zone); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const go = (s: ScreenId, m?: DrivingMode, z?: ProvingZone) => {
    if (m) setMode(m);
    if (z) setZone(z);
    setScreen(s);
    const hash = s === 'home' ? '#/start' : s === 'garage' ? '#/garage' : s === 'proving' ? '#/proving'
      : s === 'circuit' ? '#/circuit' : s === 'settings' ? '#/controls' : s === 'about' ? '#/about'
      : m === 'free-roam' ? '#/world' : m === 'proving-ground' ? `#/proving-drive?zone=${z ?? zone}` : '#/game';
    window.location.hash = hash;
  };

  // Circuit package bootstrap
  useEffect(() => {
    let live = true;
    void (async () => {
      let pkg = await loadActiveTrack();
      if (!pkg) {
        const preset = settings.trackMode === 'preset' ? getPresetTrack(settings.trackPresetId) : null;
        const meta: TrackMeta = {
          id: crypto.randomUUID(), mode: settings.trackMode, presetId: preset?.id ?? null,
          seed: preset?.seed ?? randomSeed(), createdAt: Date.now(), version: TRACK_VERSION,
        };
        const pts = generateCenterlinePoints(meta);
        pkg = { meta, centerline: pts.map((p) => ({ x: p.x, y: p.y, z: p.z })), glb: null };
        await saveActiveTrack(pkg);
      }
      if (!live) return;
      setTrackPkg(pkg);
      setBoard(await getLeaderboard(pkg.meta.id));
    })();
    return () => { live = false; };
  }, []);

  const chooseTrack = async (trackMode: TrackMode, presetId?: string) => {
    const pid = presetId ?? settings.trackPresetId;
    saveTrackMode(trackMode);
    if (presetId) saveTrackPreset(presetId);
    setSettings((s) => ({ ...s, trackMode, trackPresetId: pid }));
    const preset = trackMode === 'preset' ? getPresetTrack(pid) : null;
    const meta: TrackMeta = {
      id: crypto.randomUUID(), mode: trackMode, presetId: preset?.id ?? null,
      seed: preset?.seed ?? randomSeed(), createdAt: Date.now(), version: TRACK_VERSION,
    };
    const pkg: TrackPackage = { meta, centerline: generateCenterlinePoints(meta).map((p) => ({ x: p.x, y: p.y, z: p.z })), glb: null };
    await replaceActiveTrack(pkg);
    setTrackPkg(pkg);
    setBoard(await getLeaderboard(meta.id));
    notify(preset ? `${preset.name} loaded` : 'New generated circuit ready');
  };

  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (Object.entries(bindings).some(([a, k]) => a !== listening && k === e.code)) {
        setNotice(`${labelKey(e.code)} is already assigned to another action.`); return;
      }
      const next = { ...bindings, [listening]: e.code };
      setBindings(next); saveBindings(next);
      setNotice(`${ACTION_LABELS[listening]} set to ${labelKey(e.code)}.`);
      setListening(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [listening, bindings]);

  // Simulation lifecycle
  useEffect(() => {
    if (screen !== 'driving') return;
    const host = gameHost.current;
    if (!host) return;
    setGameError(false);
    let live = true;
    let game: Game | null = null;
    const boot = async () => {
      const s = loadSettings();
      const id = loadSelectedVehicleId();
      const launch = (track: BuiltTrack) => {
        if (!live) return;
        try {
          game = new Game(host, track, {
            mode, provingZone: zone, vehicleId: id, playerName: s.playerName, carColor: s.carColor,
            onBack: () => go('home'),
            onRestart: () => { game?.dispose(); game = null; void boot(); },
          });
        } catch (error) {
          setGameError(true);
          console.error('DriveX could not start a session', error);
        }
      };
      if (mode === 'proving-ground') launch(buildProvingGroundWorld(zone));
      else if (mode === 'free-roam') launch(buildVillageWorld(renderQuality(graphics).vegetationDensity));
      else {
        let pkg = await loadActiveTrack();
        if (!pkg) {
          const meta: TrackMeta = { id: crypto.randomUUID(), mode: 'preset', presetId: settings.trackPresetId, seed: getPresetTrack(settings.trackPresetId).seed, createdAt: Date.now(), version: TRACK_VERSION };
          const btn = generateCenterlinePoints(meta);
          pkg = { meta, centerline: btn.map((p) => ({ x: p.x, y: p.y, z: p.z })), glb: null };
          await saveActiveTrack(pkg);
        }
        launch(buildTrack(pkg.meta, pkg.centerline.map((p) => new THREE.Vector3(p.x, p.y, p.z))));
      }
    };
    void boot();
    return () => { live = false; game?.dispose(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, mode, zone]);

  const selectVehicle = (id: string) => {
    const v = getVehicleById(id);
    setVehicleId(id); saveSelectedVehicleId(id);
    setUpgrades(loadVehicleUpgrades(id));
    saveCarColor(v.defaultColor);
    setSettings((s) => ({ ...s, carColor: v.defaultColor }));
  };
  const paint = (hex: string) => { saveCarColor(hex); setSettings((s) => ({ ...s, carColor: hex })); };
  const install = <K extends keyof VehicleUpgrades>(k: K, v: VehicleUpgrades[K]) => {
    const next = { ...upgrades, [k]: v };
    setUpgrades(next); saveVehicleUpgrades(vehicleId, next);
    notify(`${k.toUpperCase()} stage ${v} installed`);
  };

  if (screen === 'driving') {
    return (
      <div className="relative h-screen w-screen overflow-hidden bg-black">
        <div ref={gameHost} className="game-root h-full w-full" />
        {gameError && <div role="alert" className="absolute inset-0 grid place-content-center gap-4 px-6 text-white">
          <p>DriveX couldn’t start the driving session. Check that this browser supports WebGL2.</p>
          <button className="rounded bg-zinc-800 px-4 py-2" onClick={() => go('home')}>Back to main menu</button>
        </div>}
      </div>
    );
  }

  const nav: Array<{ id: ScreenId; label: string }> = [
    { id: 'home', label: 'Command centre' },
    { id: 'garage', label: 'Garage' },
    { id: 'proving', label: 'Proving ground' },
    { id: 'circuit', label: 'Circuits' },
    { id: 'settings', label: 'Settings' },
    { id: 'about', label: 'Credits' },
  ];

  return (
    <div className="min-h-screen bg-[#07090c] text-zinc-100 antialiased">
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#07090c]/92 backdrop-blur-xl">
        <div className="mx-auto flex h-[70px] max-w-[1600px] items-center justify-between gap-6 px-6 lg:px-10">
          <button onClick={() => go('home')} className="flex items-center gap-3 cursor-pointer">
            <span className="grid h-9 w-9 place-items-center rounded-md bg-gradient-to-br from-[#f24a58] to-[#a91020] text-[13px] font-black tracking-tight text-white shadow-[0_0_18px_rgba(227,38,54,0.2)]">DX</span>
            <span className="text-[19px] font-extrabold tracking-[0.16em] text-zinc-50">DRIVE<span className="text-[#e32636]">X</span></span>
            <span className="hidden border-l border-white/10 pl-3 text-[10px] font-medium uppercase tracking-[0.22em] text-zinc-500 sm:block">Automotive simulation</span>
          </button>
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
            {nav.map((n) => (
              <button key={n.id} onClick={() => go(n.id)}
                className={`relative px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] transition cursor-pointer ${screen === n.id ? 'text-zinc-50' : 'text-zinc-500 hover:text-zinc-200'}`}>
                {n.label}
                {screen === n.id && <span className="absolute inset-x-4 -bottom-[19px] h-px bg-[#d8c6a3]" />}
              </button>
            ))}
          </nav>
          <div className="flex items-center gap-4">
            <div className="hidden items-center gap-2.5 text-right sm:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#c9b489]" />
              <div>
                <div className="text-[9px] uppercase tracking-[0.2em] text-zinc-500">Current car</div>
                <div className="text-[11px] font-semibold text-zinc-200">{spec.name}</div>
              </div>
            </div>
            <button onClick={() => go('driving', 'proving-ground', 'arena')}
              className="h-10 rounded-md bg-[#e4d9c3] px-5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#0b0d10] transition hover:bg-[#f2ead9] cursor-pointer">
              Drive now
            </button>
          </div>
        </div>
        <div className="flex gap-1 overflow-x-auto border-t border-white/[0.05] px-6 py-2 lg:hidden">
          {nav.map((n) => (
            <button key={n.id} onClick={() => go(n.id)}
              className={`whitespace-nowrap rounded px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.14em] cursor-pointer ${screen === n.id ? 'bg-white/10 text-white' : 'text-zinc-500'}`}>
              {n.label}
            </button>
          ))}
        </div>
      </header>

      {/* ── COMMAND CENTRE ───────────────────────────────────────── */}
      {screen === 'home' && (
        <main className="command-centre mx-auto max-w-[1600px] px-6 pb-10 pt-8 lg:px-10">
            <section className="command-centre__intro max-w-[620px] py-4">
              <div className="mb-6 flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.24em] text-zinc-500">
                <span className="h-px w-10 bg-[#e32636]" /> DriveX · Kerala proving facility
              </div>
              <h1 className="text-[46px] font-semibold leading-[0.98] tracking-[-0.035em] text-zinc-50 sm:text-[62px] lg:text-[70px]">
                The drive,<br /><span className="text-[#ff5964]">engineered.</span>
              </h1>
              <p className="mt-6 max-w-[520px] text-[15px] leading-relaxed text-zinc-400">
                Drive Kerala roads, set a circuit time, or test your gearing and braking on a 2.4 km runway.
              </p>
              <div className="mt-9 flex flex-wrap gap-3">
                <button onClick={() => go('driving', 'proving-ground', 'arena')}
                  className="h-12 rounded-md bg-[#e32636] px-7 text-[11px] font-bold uppercase tracking-[0.16em] text-white transition hover:bg-[#ff4050] cursor-pointer">
                  Enter proving ground
                </button>
                <button onClick={() => go('garage')}
                  className="h-12 rounded-md border border-white/12 px-7 text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-200 transition hover:border-white/30 hover:bg-white/5 cursor-pointer">
                  Open garage · {VEHICLE_ROSTER.length} cars
                </button>
              </div>
              <dl className="mt-10 grid max-w-[540px] grid-cols-3 gap-6 border-t border-white/[0.07] pt-6">
                {[
                  ['Engine', `${tuned.effectiveHp} hp`],
                  ['Drivetrain', spec.drivetrain],
                  ['Gearbox', `${powertrain.ratios.length}-speed`],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className={SPEC_LABEL}>{k}</dt>
                    <dd className="mt-1 font-mono text-[19px] font-semibold tracking-tight text-zinc-100">{v}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className={`${PANEL} command-centre__showroom relative overflow-hidden`}>
              <div className="absolute left-5 top-5 z-10">
                <div className={SPEC_LABEL}>{spec.origin} · {spec.category}</div>
                <div className="mt-1 text-[17px] font-semibold tracking-tight text-zinc-50">{spec.brand} {spec.name}</div>
              </div>
              <div className="absolute right-5 top-5 z-10 flex gap-1">
                {(['orbit', 'front', 'rear', 'closeup'] as const).map((v) => (
                  <button key={v} onClick={() => setView(v)}
                    className={`rounded px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-[0.14em] transition cursor-pointer ${view === v ? 'bg-[#e4d9c3] text-[#0b0d10]' : 'bg-white/8 text-zinc-400 hover:text-white'}`}>
                    {v === 'closeup' ? 'Detail' : v}
                  </button>
                ))}
              </div>
              <ShowroomStage vehicleId={spec.id} carColor={settings.carColor} cameraView={view} className="h-[440px] w-full lg:h-[520px]" />
              <div className="flex items-center justify-between border-t border-white/[0.07] px-5 py-4">
                <div className="flex items-center gap-2">
                  {spec.palette.slice(0, 6).map((p) => (
                    <button key={p.hex} onClick={() => paint(p.hex)} title={p.name} aria-label={p.name}
                      className={`h-5 w-5 rounded-full border transition cursor-pointer ${settings.carColor.toLowerCase() === p.hex.toLowerCase() ? 'border-white scale-110' : 'border-white/25 hover:scale-105'}`}
                      style={{ background: p.hex }} />
                  ))}
                </div>
                <button onClick={() => go('garage')} className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400 hover:text-[#d8c6a3] cursor-pointer">
                  Configure vehicle →
                </button>
              </div>
            </section>
          <section className="command-centre__modes grid gap-px overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.06] md:grid-cols-3">
            {[
              { n: '01', t: 'Proving ground', d: '360 m skidpad, 2.4 km runway and an obstacle course with live 0–100 km/h, quarter-mile and stopping-distance measurement.', z: 'arena' as ProvingZone },
              { n: '02', t: 'Kerala free roam', d: 'A connected road grid with palms, roadside housing, highway furniture and recovery, built to be driven rather than looked at.', z: undefined },
              { n: '03', t: 'Circuit time trial', d: 'Curated and procedurally generated circuits with elevation, sector-aware lap timing and locally stored personal bests.', z: undefined },
            ].map((c, i) => (
              <div key={c.n} className="group bg-[#0b0e11] p-7 transition hover:bg-[#0f1317]">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] tracking-[0.2em] text-zinc-600">{c.n}</span>
                  <span className="h-1 w-1 rounded-full bg-[#c9b489] opacity-60" />
                </div>
                <h2 className="mt-6 text-[19px] font-semibold tracking-tight text-zinc-100">{c.t}</h2>
                <p className="mt-2 text-[12.5px] leading-relaxed text-zinc-500">{c.d}</p>
                <button onClick={() => i === 2 ? go('circuit') : go('driving', i === 1 ? 'free-roam' : 'proving-ground', c.z)}
                  className="mt-6 text-[10px] font-bold uppercase tracking-[0.18em] text-[#d8c6a3] transition group-hover:tracking-[0.22em] cursor-pointer">
                  {i === 0 ? 'Enter facility' : i === 1 ? 'Open roads' : 'Choose circuit'} →
                </button>
              </div>
            ))}
          </section>
          <CreatorProfileCard />
        </main>
      )}

      {/* ── GARAGE ───────────────────────────────────────────────── */}
      {screen === 'garage' && (
        <main className="mx-auto max-w-[1600px] px-6 pb-16 pt-8 lg:px-10">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <div className={SPEC_LABEL}>Showroom · engineering</div>
              <h1 className="mt-2 text-[32px] font-semibold tracking-[-0.02em] text-zinc-50">Garage &amp; vehicle configuration</h1>
            </div>
            <div className="flex gap-1 rounded-md border border-white/[0.07] p-1">
              {(['all', 'India', 'International'] as const).map((f) => (
                <button key={f} onClick={() => setFilter(f)}
                  className={`rounded px-3.5 py-2 text-[10px] font-semibold uppercase tracking-[0.14em] transition cursor-pointer ${filter === f ? 'bg-white/10 text-white' : 'text-zinc-500 hover:text-zinc-200'}`}>
                  {f === 'all' ? `All · ${VEHICLE_ROSTER.length}` : f}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-7 grid gap-6 xl:grid-cols-[1.35fr_0.65fr]">
            <section className={`${PANEL} overflow-hidden`}>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.06] px-6 py-5">
                <div>
                  <div className={SPEC_LABEL}>{spec.brand} · {spec.origin}</div>
                  <h2 className="mt-1 text-[24px] font-semibold tracking-tight text-zinc-50">{spec.name}</h2>
                  <p className="mt-1 text-[12px] text-zinc-500">{spec.category} · {spec.drivetrain} · {powertrain.ratios.length}-speed</p>
                </div>
                <div className="text-right">
                  <div className={SPEC_LABEL}>Owned</div>
                  <div className="mt-1 text-[12px] font-semibold text-[#d8c6a3]">Ready to drive</div>
                </div>
              </div>
              <ShowroomStage vehicleId={spec.id} carColor={settings.carColor} cameraView={view} className="h-[400px] w-full lg:h-[480px]" />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-3">
                <div className="garage-views flex flex-wrap gap-1">
                  {(['orbit', 'front', 'rear', 'left', 'right', 'closeup', 'elevated'] as const).map((v) => (
                    <button key={v} data-view={v} onClick={() => setView(v)}
                      className={`rounded px-3 py-1.5 text-[9px] font-bold uppercase tracking-[0.14em] transition cursor-pointer ${view === v ? 'bg-[#e4d9c3] text-[#0b0d10]' : 'text-zinc-500 hover:bg-white/8 hover:text-white'}`}>
                      {v}
                    </button>
                  ))}
                </div>
                <span className="pr-2 font-mono text-[10px] uppercase tracking-widest text-zinc-600">drag · orbit · scroll · zoom</span>
              </div>
            </section>

            <aside className="space-y-4">
              <section className={`${PANEL} p-5`}>
                <div className={SPEC_LABEL}>Specification</div>
                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4">
                  {[
                    ['Modelled peak power', `${tuned.effectiveHp} hp`], ['Modelled peak torque', `${Math.round(Math.max(...powertrain.torque.map(([, torque]) => torque)))} Nm`],
                    ['Mass', `${tuned.mass} kg`], ['Redline', `${powertrain.redline} rpm`],
                    ['Final drive', powertrain.finalDrive.toFixed(3)], ['Drive', spec.drivetrain],
                    ['Rolling radius', `${Math.round(powertrain.wheelRadius * 1000)} mm`], ['Gear ratios', powertrain.ratios.length],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className={SPEC_LABEL}>{k}</dt>
                      <dd className="mt-0.5 font-mono text-[14px] font-medium text-zinc-100">{v}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-4 border-t border-white/[0.06] pt-3 text-[11px] leading-relaxed text-zinc-500">{spec.description}</p>
              </section>

              <section className={`${PANEL} p-5`}>
                <div className="flex items-center justify-between">
                  <div className={SPEC_LABEL}>Paint finish</div>
                  <input id="garage-paint" type="color" value={settings.carColor} onChange={(e) => paint(e.target.value)}
                    aria-label="Paint colour" className="h-6 w-9 cursor-pointer rounded border border-white/15 bg-transparent" />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {spec.palette.map((p) => (
                    <button key={p.hex} onClick={() => paint(p.hex)}
                      className={`flex items-center gap-2 rounded border px-2.5 py-1.5 text-[10px] font-medium transition cursor-pointer ${settings.carColor.toLowerCase() === p.hex.toLowerCase() ? 'border-[#d8c6a3]/70 bg-[#d8c6a3]/10 text-zinc-100' : 'border-white/[0.07] text-zinc-400 hover:border-white/20'}`}>
                      <span className="h-3 w-3 rounded-full border border-white/20" style={{ background: p.hex }} />
                      {p.name}
                    </button>
                  ))}
                </div>
                <div className="mt-5">
                  <label htmlFor="garage-transmission" className={SPEC_LABEL}>Transmission</label>
                  <select id="garage-transmission" value={transmission}
                    onChange={(e) => { const m = e.target.value as TransmissionMode; setTransmission(m); saveTransmissionMode(m); }}
                    className="mt-2 h-10 w-full rounded border border-white/10 bg-[#07090c] px-3 text-[12px] font-medium text-zinc-200 focus:border-[#d8c6a3]/60 focus:outline-none">
                    <option value="auto">Automatic · adaptive</option>
                    <option value="manual">Manual · sequential + clutch</option>
                  </select>
                </div>
              </section>

              <section className={`${PANEL} p-5`}>
                <div className={SPEC_LABEL}>Performance upgrades</div>
                {([
                  ['ecu', 'ECU tune', ['Stock', 'Stage 1', 'Stage 2', 'Race']],
                  ['tires', 'Tyre compound', ['Road', 'Sport', 'Semi-slick']],
                  ['brakes', 'Brake package', ['OEM', 'Slotted', 'Ceramic']],
                  ['suspension', 'Suspension', ['Factory', 'Sport', 'Track']],
                ] as const).map(([key, label, levels]) => (
                  <div key={key} className="mt-4">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-[11px] font-medium text-zinc-300">{label}</span>
                      <span className="font-mono text-[10px] text-zinc-500">{levels[upgrades[key]]}</span>
                    </div>
                    <div className="flex gap-1">
                      {levels.map((lvl, i) => (
                        <button key={lvl} onClick={() => install(key, i as never)}
                          className={`flex-1 rounded px-1 py-1.5 text-[9px] font-semibold uppercase tracking-wide transition cursor-pointer ${upgrades[key] === i ? 'bg-[#d8c6a3] text-[#0b0d10]' : 'bg-white/[0.05] text-zinc-500 hover:bg-white/10 hover:text-zinc-200'}`}>
                          {lvl}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </section>

              <button onClick={() => go('driving', 'proving-ground', 'arena')}
                className="h-12 w-full rounded-md bg-[#e4d9c3] text-[11px] font-bold uppercase tracking-[0.16em] text-[#0b0d10] transition hover:bg-white cursor-pointer">
                Test this car →
              </button>
            </aside>
          </div>

          <div className="mt-8">
            <div className="flex items-end justify-between">
              <div className={SPEC_LABEL}>Collection</div>
              <span className="text-[10px] uppercase tracking-[0.16em] text-zinc-600">{VEHICLE_ROSTER.filter((v) => filter === 'all' || v.origin === filter).length} vehicles</span>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {VEHICLE_ROSTER.filter((v) => filter === 'all' || v.origin === filter).map((v) => (
                <button key={v.id} onClick={() => selectVehicle(v.id)}
                  className={`group rounded-xl border p-4 text-left transition cursor-pointer ${v.id === spec.id ? 'border-[#d8c6a3]/60 bg-[#d8c6a3]/[0.07]' : 'border-white/[0.07] bg-[#0b0e11] hover:border-white/20'}`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-zinc-500">{v.origin}</span>
                    <span className="h-2.5 w-2.5 rounded-full border border-white/25" style={{ background: v.defaultColor }} />
                  </div>
                  <div className="mt-2 text-[13.5px] font-semibold text-zinc-100">{v.name}</div>
                  <div className="mt-0.5 text-[10.5px] text-zinc-500">{v.category}</div>
                  <div className="mt-3 flex justify-between border-t border-white/[0.06] pt-2 font-mono text-[10px] text-zinc-500">
                    <span>{v.powerHp} hp</span><span>{v.drivetrain}</span><span>{v.topSpeedKmh} km/h</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </main>
      )}

      {/* ── PROVING GROUND ───────────────────────────────────────── */}
      {screen === 'proving' && (
        <main className="mx-auto max-w-[1600px] px-6 pb-16 pt-8 lg:px-10">
          <div className={SPEC_LABEL}>Facility · telemetry</div>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-6">
            <h1 className="text-[32px] font-semibold tracking-[-0.02em] text-zinc-50">Proving ground</h1>
            <p className="max-w-[560px] text-[12.5px] leading-relaxed text-zinc-500">
              Three connected facilities in one map. Measurements are computed from the physics state each frame:
              standing-start splits, peak speed, distance, quarter-mile trap and brake-to-stop distance.
            </p>
          </div>
          <div className="mt-7 grid gap-4 lg:grid-cols-3">
            {([
              { z: 'arena' as ProvingZone, n: 'A', t: 'Circular skidpad', s: 'Ø 360 m', rows: [['Outer diameter', '360 m'], ['Rings', '65 / 95 / 125 / 155 m'], ['Purpose', 'Steady-state balance, understeer, handbrake control']] },
              { z: 'straight' as ProvingZone, n: 'B', t: 'Maximum-speed runway', s: '2,400 m', rows: [['Length', '2,400 m · 4 lanes'], ['Gantries', '100 / 200 / 402 / 600 / 1000 / 1500 / 2000 m'], ['Purpose', 'V-max, 0–60 / 0–100 / 0–200, ¼ mile, braking']] },
              { z: 'obstacles' as ProvingZone, n: 'C', t: 'Handling course', s: '600 × 310 m', rows: [['Modules', 'Slalom, lane change, S-bends'], ['Measurement', 'Stopping distance grid'], ['Additions', 'Figure-eight, reverse parking']] },
            ]).map((f) => (
              <section key={f.z} className={`${PANEL} flex flex-col p-6`}>
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-mono text-[11px] tracking-[0.2em] text-[#c9b489]">SECTION {f.n}</div>
                    <h2 className="mt-2 text-[19px] font-semibold text-zinc-50">{f.t}</h2>
                  </div>
                  <span className="font-mono text-[11px] text-zinc-600">{f.s}</span>
                </div>
                <dl className="mt-5 space-y-3 border-t border-white/[0.06] pt-4">
                  {f.rows.map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4">
                      <dt className="text-[10px] uppercase tracking-[0.14em] text-zinc-600">{k}</dt>
                      <dd className="text-right text-[11px] text-zinc-300">{v}</dd>
                    </div>
                  ))}
                </dl>
                <button onClick={() => go('driving', 'proving-ground', f.z)}
                  className="mt-6 h-11 rounded-md border border-white/12 text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-200 transition hover:border-[#d8c6a3]/60 hover:text-[#d8c6a3] cursor-pointer">
                  Enter section {f.n}
                </button>
              </section>
            ))}
          </div>
          <section className={`${PANEL} mt-4 p-6`}>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className={SPEC_LABEL}>Vehicle under test</div>
                <div className="mt-1 text-[16px] font-semibold text-zinc-100">{spec.name}</div>
              </div>
              <div className="grid grid-cols-2 gap-x-10 gap-y-2 font-mono text-[11px] text-zinc-400 sm:grid-cols-4">
                <span>{tuned.effectiveHp} hp</span><span>{tuned.mass} kg</span>
                <span>{tuned.gripFront} / {tuned.gripRear} grip</span><span>{tuned.brakeForce} brake</span>
              </div>
              <button onClick={() => go('garage')} className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400 hover:text-[#d8c6a3] cursor-pointer">Change car →</button>
            </div>
          </section>
        </main>
      )}

      {/* ── CIRCUITS ─────────────────────────────────────────────── */}
      {screen === 'circuit' && (
        <main className="mx-auto max-w-[1600px] px-6 pb-16 pt-8 lg:px-10">
          <div className={SPEC_LABEL}>Time trial</div>
          <h1 className="mt-2 text-[32px] font-semibold tracking-[-0.02em] text-zinc-50">Circuit selection</h1>
          <div className="mt-7 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
            <section className={`${PANEL} p-6`}>
              <div className="grid gap-2 sm:grid-cols-3">
                {([['preset', 'Official circuits'], ['simple', 'Generated · flat'], ['complex', 'Generated · terrain']] as const).map(([m, label]) => (
                  <button key={m} onClick={() => void chooseTrack(m)}
                    className={`rounded-md border px-3 py-3 text-left transition cursor-pointer ${settings.trackMode === m ? 'border-[#d8c6a3]/60 bg-[#d8c6a3]/10' : 'border-white/[0.07] hover:border-white/20'}`}>
                    <div className="text-[11.5px] font-semibold text-zinc-100">{label}</div>
                    <div className="mt-0.5 text-[10px] text-zinc-500">{m === 'preset' ? 'Fixed layouts' : m === 'simple' ? 'New seed each time' : 'Elevation & ridges'}</div>
                  </button>
                ))}
              </div>
              {settings.trackMode === 'preset' ? (
                <div className="mt-4 space-y-2">
                  {PRESET_TRACKS.map((p) => (
                    <button key={p.id} onClick={() => void chooseTrack('preset', p.id)}
                      className={`flex w-full items-center justify-between rounded-md border px-4 py-3 text-left transition cursor-pointer ${settings.trackPresetId === p.id ? 'border-[#d8c6a3]/60 bg-[#d8c6a3]/10' : 'border-white/[0.07] hover:border-white/20'}`}>
                      <span>
                        <span className="block text-[12px] font-semibold text-zinc-100">{p.name}</span>
                        <span className="block text-[10.5px] text-zinc-500">{p.description}</span>
                      </span>
                      <span className="font-mono text-[10px] text-zinc-500">{p.length} m</span>
                    </button>
                  ))}
                </div>
              ) : (
                <button onClick={() => void chooseTrack(settings.trackMode)}
                  className="mt-4 h-11 w-full rounded-md border border-white/12 text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-200 hover:border-[#d8c6a3]/60 cursor-pointer">
                  Generate new layout
                </button>
              )}
              <div className="mt-4 flex flex-wrap gap-2 border-t border-white/[0.06] pt-4">
                <button onClick={async () => {
                  if (!trackPkg) return;
                  const built = buildTrack(trackPkg.meta, trackPkg.centerline.map((p) => new THREE.Vector3(p.x, p.y, p.z)));
                  downloadBlob(await exportTrackToBlob(built), `drivex-${trackPkg.meta.seed}.glb`);
                  notify('Circuit exported');
                }} className="h-9 rounded border border-white/10 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400 hover:text-white cursor-pointer">Export GLB</button>
                <button onClick={() => importRef.current?.click()} className="h-9 rounded border border-white/10 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400 hover:text-white cursor-pointer">Import GLB</button>
                <input ref={importRef} type="file" accept=".glb,.gltf" hidden onChange={async (e) => {
                  const file = e.target.files?.[0]; if (!file) return;
                  try {
                    const pkg = await importTrackFromFile(file);
                    await replaceActiveTrack(pkg); setTrackPkg(pkg); setBoard(await getLeaderboard(pkg.meta.id));
                    notify('Circuit imported');
                  } catch { notify('Could not import that file'); }
                }} />
                <button onClick={() => go('driving', 'time-trial')}
                  className="ml-auto h-9 rounded bg-[#e4d9c3] px-5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#0b0d10] hover:bg-white cursor-pointer">Start lap</button>
              </div>
            </section>
            <section className={`${PANEL} p-6`}>
              <div className={SPEC_LABEL}>Personal bests</div>
              {board.length === 0 ? (
                <p className="mt-4 text-[12px] leading-relaxed text-zinc-500">No laps recorded on this circuit. Complete a clean lap and the result will be stored locally.</p>
              ) : (
                <ol className="mt-4 space-y-2">
                  {board.slice(0, 8).map((e, i) => (
                    <li key={`${e.date}-${i}`} className="flex items-center justify-between border-b border-white/[0.05] pb-2">
                      <span className="text-[11.5px] text-zinc-300"><span className="mr-3 font-mono text-[10px] text-zinc-600">{String(i + 1).padStart(2, '0')}</span>{e.playerName}</span>
                      <span className="font-mono text-[11.5px] text-[#d8c6a3]">{fmtTime(e.lapTimeMs)}</span>
                    </li>
                  ))}
                </ol>
              )}
              <div className="mt-6 border-t border-white/[0.06] pt-4">
                <div className={SPEC_LABEL}>Controls</div>
                <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] text-zinc-400">
                  {[['Throttle', 'accelerate'], ['Brake', 'brake'], ['Steer', 'left'], ['Handbrake', 'handbrake']].map(([l, a]) => (
                    <div key={l} className="flex items-center gap-2"><kbd className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[9px] text-zinc-200">{labelKey(bindings[a as Action])}</kbd>{l}</div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        </main>
      )}

      {/* ── SETTINGS ─────────────────────────────────────────────── */}
      {screen === 'settings' && (
        <main className="mx-auto max-w-[1400px] px-6 pb-16 pt-8 lg:px-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className={SPEC_LABEL}>Configuration</div>
              <h1 className="mt-2 text-[32px] font-semibold tracking-[-0.02em] text-zinc-50">Controls, graphics &amp; audio</h1>
            </div>
            <button onClick={() => { const d = { ...defaultBindings }; setBindings(d); saveBindings(d); setNotice('Default bindings restored.'); }}
              className="h-10 rounded border border-white/12 px-4 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-300 hover:border-white/30 cursor-pointer">
              Restore defaults
            </button>
          </div>
          <div className="mt-7 grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
            <section className={`${PANEL} p-6`}>
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-semibold text-zinc-100">Keyboard bindings</h2>
                <span className="font-mono text-[10px] text-zinc-600">drivex.controls.v1</span>
              </div>
              <p role="status" aria-live="polite" className="mt-2 min-h-[32px] text-[11px] leading-relaxed text-zinc-400">{notice}</p>
              <div className="controls-grid mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
                {(Object.keys(defaultBindings) as Action[]).map((a) => (
                  <div key={a} className="binding-row flex items-center justify-between border-b border-white/[0.05] py-2.5">
                    <span className="text-[11.5px] text-zinc-300">{ACTION_LABELS[a]}</span>
                    <button onClick={() => { setListening(a); setNotice(`Press a key for ${ACTION_LABELS[a]}.`); }}
                      className={`min-w-[76px] rounded px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase transition cursor-pointer ${listening === a ? 'bg-[#e4d9c3] text-[#0b0d10]' : 'border border-white/12 bg-white/[0.04] text-zinc-200 hover:border-[#d8c6a3]/60'}`}>
                      {listening === a ? 'Press…' : labelKey(bindings[a])}
                    </button>
                  </div>
                ))}
              </div>
            </section>
            <div className="space-y-4">
              <section className={`${PANEL} p-6`}>
                <h2 className="text-[15px] font-semibold text-zinc-100">Graphics</h2>
                <label className="mt-4 block">
                  <span className={SPEC_LABEL}>Quality preset</span>
                  <select value={graphics} onChange={(e) => { setGraphics(e.target.value); try { localStorage.setItem('drivex.graphics.v1', e.target.value); } catch { /* ignore */ } }}
                    className="mt-1.5 h-10 w-full rounded border border-white/10 bg-[#07090c] px-3 text-[12px] text-zinc-200 focus:border-[#d8c6a3]/60 focus:outline-none">
                    <option value="potato">Minimum · shortest draw distance, 0.65×, no shadows</option>
                    <option value="low">Low · short draw distance, 0.85×, no shadows</option>
                    <option value="medium">Medium · 1024 shadows</option>
                    <option value="high">High · MSAA, 2048 shadows</option>
                    <option value="ultra">Ultra · 2× pixel ratio, 3072 shadows</option>
                  </select>
                </label>
                <label className="mt-3 block">
                  <span className={SPEC_LABEL}>Chase camera</span>
                  <select value={camDistance} onChange={(e) => { setCamDistance(e.target.value); try { localStorage.setItem('drivex.cameraDistance.v1', e.target.value); } catch { /* ignore */ } }}
                    className="mt-1.5 h-10 w-full rounded border border-white/10 bg-[#07090c] px-3 text-[12px] text-zinc-200 focus:border-[#d8c6a3]/60 focus:outline-none">
                    <option value="near">Near</option><option value="standard">Standard</option><option value="far">Far</option>
                  </select>
                </label>
                <label className="mt-3 block">
                  <span className={SPEC_LABEL}>Driver name</span>
                  <input value={settings.playerName} maxLength={16}
                    onChange={(e) => { const v = e.target.value; setSettings((st) => ({ ...st, playerName: v })); savePlayerName(v); }}
                    className="mt-1.5 h-10 w-full rounded border border-white/10 bg-[#07090c] px-3 text-[12px] text-zinc-200 focus:border-[#d8c6a3]/60 focus:outline-none" />
                </label>
                <label className="mt-3 block">
                  <span className={SPEC_LABEL}>Time of day</span>
                  <select value={tod} onChange={(e) => { setTod(e.target.value); try { localStorage.setItem('drivex.timeOfDay.v1', e.target.value); } catch { /* ignore */ } }}
                    className="mt-1.5 h-10 w-full rounded border border-white/10 bg-[#07090c] px-3 text-[12px] text-zinc-200 focus:border-[#d8c6a3]/60 focus:outline-none">
                    <option value="day">Tropical daylight</option><option value="sunset">Golden sunset</option><option value="night">Night</option>
                  </select>
                </label>
              </section>
              <section className={`${PANEL} p-6`}>
                <h2 className="text-[15px] font-semibold text-zinc-100">Driving assists</h2>
                {DRIVE_OPTIONS.map(({ key, label, options }) => (
                  <label key={key} className="mt-3 block">
                    <span className={SPEC_LABEL}>{label}</span>
                    <select value={driveOptions[key]} onChange={(event) => {
                      const value = event.target.value;
                      setDriveOptions((current) => ({ ...current, [key]: value }));
                      try { localStorage.setItem(key, value); } catch { /* Storage unavailable. */ }
                    }} className="mt-1.5 h-10 w-full rounded border border-white/10 bg-[#07090c] px-3 text-[12px] text-zinc-200">
                      {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                    </select>
                  </label>
                ))}
              </section>
              <section className={`${PANEL} p-6`}>
                <h2 className="text-[15px] font-semibold text-zinc-100">Audio</h2>
                {([['Engine synthesis', engineVol, setEngineVol, 'drivex.engineVolume.v1'], ['Tyre & impact', effectsVol, setEffectsVol, 'drivex.effectsVolume.v1']] as const).map(([label, val, set, key]) => (
                  <label key={label} className="mt-4 block">
                    <span className="flex justify-between"><span className={SPEC_LABEL}>{label}</span><span className="font-mono text-[10px] text-zinc-400">{val}%</span></span>
                    <input type="range" min={0} max={100} value={val} aria-label={label}
                      onChange={(e) => { const v = Number(e.target.value); set(v); try { localStorage.setItem(key, String(v / 100)); } catch { /* ignore */ } }}
                      className="mt-2 w-full accent-[#d8c6a3]" />
                  </label>
                ))}
              </section>
            </div>
          </div>
        </main>
      )}

      {/* ── CREDITS ──────────────────────────────────────────────── */}
      {screen === 'about' && (
        <main className="mx-auto max-w-[1100px] px-6 pb-16 pt-10 lg:px-10">
          <div className={SPEC_LABEL}>Project identity</div>
          <h1 className="mt-2 max-w-[720px] text-[34px] font-semibold leading-[1.08] tracking-[-0.02em] text-zinc-50">
            A browser driving simulator built on documented, licensed foundations.
          </h1>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            <section className={`${PANEL} p-6`}>
              <div className={SPEC_LABEL}>01 · Creator</div>
              <h2 className="mt-2 text-[17px] font-semibold text-zinc-50">Developed by Asif</h2>
              <p className="mt-2 text-[11.5px] leading-relaxed text-zinc-500">
                DriveX is developed by Asif Shahrukh Khan, a Kerala-based developer and maker working across browser games, interactive 3D and hardware. Existing attribution is preserved.
              </p>
              <div className="mt-4 flex flex-col gap-2 text-[11px] font-medium text-[#d8c6a3]">
                <a href="https://asif4517-git.github.io/" target="_blank" rel="noopener noreferrer" className="hover:underline">Portfolio ↗</a>
                <a href="https://www.instagram.com/asif_xrk/" target="_blank" rel="noopener noreferrer" className="hover:underline">Instagram ↗</a>
                <a href="mailto:asifsrk4517@gmail.com" className="hover:underline">asifsrk4517@gmail.com</a>
              </div>
            </section>
            <section className={`${PANEL} p-6`}>
              <div className={SPEC_LABEL}>02 · Physics foundation</div>
              <h2 className="mt-2 text-[17px] font-semibold text-zinc-50">cannon-es raycast vehicle</h2>
              <p className="mt-2 text-[11.5px] leading-relaxed text-zinc-500">
                One authoritative solver: cannon-es <span className="font-mono text-[10px]">RaycastVehicle</span> (MIT), driven by the MIT
                Racing Games architecture. Handling is tuned with speed-sensitive steering, documented grip balance and
                a progressive slip envelope. See <span className="font-mono text-[10px]">DEVELOPMENT_STATUS.md</span> for the full audit and limits.
              </p>
            </section>
            <section className={`${PANEL} p-6`}>
              <div className={SPEC_LABEL}>03 · Assets</div>
              <h2 className="mt-2 text-[17px] font-semibold text-zinc-50">Licences &amp; provenance</h2>
              <p className="mt-2 text-[11.5px] leading-relaxed text-zinc-500">
                All vehicle bodies, wheels, lights and environment geometry in this build are original procedural meshes.
                Palm Tree v2 by Yughues/Nobiax is retained as a CC0 source file for future integration; the current world renders project-authored instanced palms.
                Three.js, cannon-es and React are MIT. Full notices are kept in <span className="font-mono text-[10px]">licenses/</span> and <span className="font-mono text-[10px]">ASSET_PROVENANCE.md</span>.
              </p>
            </section>
          </div>
        </main>
      )}

      <footer className="border-t border-white/[0.06] px-6 py-6 lg:px-10">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4 text-[10px] uppercase tracking-[0.16em] text-zinc-600">
          <span>DriveX · developed by Asif Shahrukh Khan</span>
          <div className="flex flex-wrap gap-5">
            <a href="https://asif4517-git.github.io/" target="_blank" rel="noopener noreferrer" className="hover:text-zinc-300">Portfolio</a>
            <a href="https://www.instagram.com/asif_xrk/" target="_blank" rel="noopener noreferrer" className="hover:text-zinc-300">Instagram</a>
            <a href="mailto:asifsrk4517@gmail.com" className="hover:text-zinc-300">Email</a>
            <button onClick={() => go('about')} className="cursor-pointer hover:text-zinc-300">Licences</button>
          </div>
        </div>
      </footer>

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 rounded-md border border-[#d8c6a3]/30 bg-[#0f1216] px-4 py-3 text-[11px] font-medium text-[#d8c6a3] shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
