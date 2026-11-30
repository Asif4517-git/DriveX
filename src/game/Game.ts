import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { loadBindings } from '../input/bindings';
import { readDrivingGamepad } from '../input/gamepad';
import { Transmission, loadTransmissionMode, saveTransmissionMode } from '../physics/transmission';
import { AudioSystem } from '../audio/engine';
import { disposeSceneGeometry } from '../render/dispose';
import { renderQuality } from '../render/quality';
import { RoadEffects } from '../render/road-effects';
import { buildCar, type CarVisual } from '../car/createCar';
import {
  computeEffectivePhysics,
  getVehicleById,
  loadSelectedVehicleId,
  loadVehicleUpgrades,
} from '../car/vehicles';
import {
  DISTANCE_PENALTY_SEC_PER_M,
  FLIP_ANGLE_DEG,
  FLIP_HOLD_MS,
  OFFTRACK_HOLD_MS,
  OFFTRACK_MARGIN,
  TIME_PENALTY_MS,
  WRONG_WAY_HOLD_MS,
} from '../config';
import { CarPhysics, CHASSIS_SPAWN_HEIGHT, type VehicleInput } from '../physics/vehicle';
import { powertrainFor } from '../physics/powertrain-profile';
import { roadGrip } from '../physics/road-surface';
import {
  SKY_HORIZON,
  applyColorPipeline,
  bakeEnvironment,
  createSkyDome,
  createSunFollower,
  type SunFollower,
} from '../render/lighting';
import { addLeaderboardEntry } from '../storage/db';
import { findSafeSpawnIndex, type BuiltTrack } from '../track/generator';
import { createHUD, type HudRefs } from '../ui/hud';
import {
  createMinimapRenderer,
  createProvingGroundMinimap,
  createVillageMinimap,
  type MinimapRenderer,
} from '../ui/minimap';
import { worldRecovery } from '../world/village';
import {
  PROVING_SPAWNS,
  provingGroundRecovery,
  type ProvingZone,
} from '../world/provingGround';
import { updateLapProgress } from './lapProgress';
import { respawnDistancePenaltyM } from './penalties';
import { isWrongWay } from './wrongWay';
import { PerformanceTelemetryComputer } from './telemetry';

export interface GameOptions {
  mode?: 'time-trial' | 'free-roam' | 'proving-ground';
  provingZone?: ProvingZone;
  vehicleId?: string;
  playerName: string;
  carColor: string;
  onBack: () => void;
  onRestart: () => void;
}

const CAMERA_NAMES = ['CHASE', 'CLOSE', 'BONNET', 'BUMPER', 'COCKPIT'] as const;

export class Game {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sunFollower: SunFollower;
  private readonly sunFocus = new THREE.Vector3();
  private readonly cameraLook = new THREE.Vector3();
  private readonly onBlur = () => this.keys.clear();
  private previousFrame = performance.now();
  private accumulator = 0;
  private readonly track: BuiltTrack;
  private readonly car: CarVisual;
  private readonly physics: CarPhysics;
  private readonly roadEffects: RoadEffects | null;
  private readonly environment: THREE.WebGLRenderTarget | null;
  private readonly hud: HudRefs;
  private readonly minimap: MinimapRenderer;
  private readonly audio: AudioSystem;
  private readonly telemetry = new PerformanceTelemetryComputer();
  private readonly opts: GameOptions;
  private readonly vehicleName: string;

  private readonly keys = new Set<string>();
  private readonly bindings = loadBindings();
  private readonly transmission: Transmission;
  private readonly previousWheels = Array.from({ length: 4 }, () => new THREE.Object3D());
  private readonly wheelTarget = new THREE.Vector3();
  private readonly wheelRotationTarget = new THREE.Quaternion();
  private readonly roadStatePosition = new CANNON.Vec3();
  private readonly roadStateRotation = new CANNON.Quaternion();
  private readonly roadForward = new CANNON.Vec3();
  private readonly roadUp = new CANNON.Vec3();
  private readonly cameraRay = new CANNON.RaycastResult();
  private headlights = false;
  private readonly headlamp = new THREE.SpotLight(0xffecd1, 0, 95, 0.31, 0.55, 1.55);
  private lastInputThrottle = 0;
  private lastInputBrake = 0;
  private previousGamepadShift = 0;
  private readonly reservedCodes = new Set(Object.values(this.bindings));
  private readonly cameraRayFrom = new CANNON.Vec3();
  private readonly cameraRayTo = new CANNON.Vec3();
  private paused = false;
  private finished = false;
  private startTime = performance.now();
  private pausedAt = 0;
  private cameraMode = 0;
  private cameraDistanceFactor = 1;
  private readonly diagnostics =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).has('diagnostics');
  private collisionCount = 0;
  private timePenaltyMs = 0;
  private distancePenaltyM = 0;
  private flips = 0;
  private lastS = 0;
  private completedDistance = 0;
  private offTrackTimer = 0;
  private flipTimer = 0;
  private wrongWayTime = 0;
  private shake = 0;
  private perfSamples = 0;
  private perfTime = 0;
  private renderScale = 1;
  private readonly basePixelRatio: number;
  private readonly flashEl: HTMLDivElement;

  private readonly onKeyDown: (e: KeyboardEvent) => void;
  private readonly onKeyUp: (e: KeyboardEvent) => void;
  private readonly onResize: () => void;
  private readonly onGesture = () => this.audio.init();
  private readonly onVisibility = () => {
    this.accumulator = 0;
    this.previousFrame = performance.now();
    if (document.hidden && !this.paused && !this.finished) this.togglePause();
  };

  constructor(container: HTMLElement, track: BuiltTrack, opts: GameOptions) {
    this.container = container;
    this.track = track;
    this.opts = opts;

    const selectedId = opts.vehicleId ?? loadSelectedVehicleId();
    const spec = getVehicleById(selectedId);
    const upgrades = loadVehicleUpgrades(spec.id);
    const effectivePhysics = computeEffectivePhysics(spec, upgrades);
    const powertrain = powertrainFor(spec, upgrades.ecu);
    this.transmission = new Transmission(loadTransmissionMode(), powertrain);
    this.audio = new AudioSystem(powertrain.voice, powertrain.turbo);
    this.vehicleName = `${spec.brand.split('/')[0].trim()} ${spec.name}`;

    let graphics = 'medium';
    let timeOfDay = 'day';
    let wet = false;
    let traction = true;
    let abs = true;
    try {
      graphics = localStorage.getItem('drivex.graphics.v1') || 'medium';
      timeOfDay = localStorage.getItem('drivex.timeOfDay.v1') || 'day';
      wet = localStorage.getItem('drivex.road.v1') === 'wet';
      traction = localStorage.getItem('drivex.traction.v1') !== 'off';
      abs = localStorage.getItem('drivex.abs.v1') !== 'off';
    } catch {
      /* storage unavailable */
    }
    try {
      const distance = localStorage.getItem('drivex.cameraDistance.v1');
      this.cameraDistanceFactor =
        distance === 'near' ? 0.8 : distance === 'far' ? 1.25 : 1;
    } catch {
      /* storage unavailable */
    }

    const quality = renderQuality(graphics);
    this.renderer = new THREE.WebGLRenderer({ antialias: quality.antialias });
    this.basePixelRatio = Math.min(window.devicePixelRatio, quality.pixelRatioCap);
    this.renderScale = quality.pixelRatioCap <= 0.9 ? 0.85 : 1;
    this.renderer.setPixelRatio(this.basePixelRatio * this.renderScale);
    applyColorPipeline(this.renderer);
    this.renderer.shadowMap.enabled = quality.shadows;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.className = 'game-canvas block w-full h-full';

    const fogColor =
      timeOfDay === 'sunset'
        ? 0xfca5a5
        : timeOfDay === 'night'
          ? 0x0f172a
          : SKY_HORIZON;
    this.scene.fog = new THREE.Fog(
      fogColor,
      quality.drawDistance * 0.25,
      quality.drawDistance,
    );
    this.scene.add(createSkyDome(1800, timeOfDay));

    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, Math.max(1900, quality.drawDistance * 1.2));
    this.camera.position.set(0, 6, 20);
    this.camera.lookAt(0, 0, 0);

    const hemiIntensity =
      timeOfDay === 'night' ? 0.32 : timeOfDay === 'sunset' ? 0.55 : 0.68;
    this.scene.add(new THREE.HemisphereLight(0xbfd9ff, 0x6d7f66, hemiIntensity));
    this.environment = graphics === 'potato' ? null : bakeEnvironment(this.renderer, timeOfDay);
    if (this.environment) {
      this.scene.environment = this.environment.texture;
      this.scene.environmentIntensity = timeOfDay === 'night' ? 0.28 : 0.55;
    }

    this.sunFollower = createSunFollower(
      this.scene,
      180,
      Math.min(this.renderer.capabilities.maxTextureSize, quality.shadowSize),
    );
    if (timeOfDay === 'sunset') {
      this.sunFollower.light.color.setHex(0xffb07c);
      this.sunFollower.light.intensity = 1.65;
    } else if (timeOfDay === 'night') {
      this.sunFollower.light.color.setHex(0x64748b);
      this.sunFollower.light.intensity = 0.55;
    }

    this.scene.add(track.group);
    this.roadEffects = quality.shadows ? new RoadEffects(this.scene) : null;
    this.car = buildCar(opts.carColor, spec.id);
    this.headlights = timeOfDay === 'night';
    this.scene.add(this.car.group);
    this.headlamp.position.set(0, 0.56, spec.dims.length * 0.47);
    this.headlamp.target.position.set(0, -0.2, 28);
    if (graphics !== 'potato') this.car.group.add(this.headlamp, this.headlamp.target);
    this.applyHeadlights();
    for (const wheel of this.car.wheels) {
      this.scene.add(wheel);
    }

    this.physics = new CarPhysics(effectivePhysics, powertrain, spec.dims);
    this.physics.configureRoad(roadGrip(track, opts.mode ?? 'time-trial', wet), traction, abs);
    this.physics.addGround(track.physics.ground);
    for (const surface of track.physics.surfaces ?? []) this.physics.addGround(surface);
    for (const b of track.physics.barriers) {
      this.physics.addGround(b);
      this.physics.markBarrier(b);
    }
    this.physics.onBarrierCollide = (impact) => {
      this.collisionCount++;
      if (impact < 6) return;
      this.shake = Math.min(0.5, 0.12 + impact * 0.008);
      this.audio.impact(impact);
      this.flashEl.classList.remove('active');
      void this.flashEl.offsetWidth;
      this.flashEl.classList.add('active');
    };

    this.flashEl = document.createElement('div');
    this.flashEl.className = 'collision-flash';
    container.appendChild(this.flashEl);

    const startIdx = findSafeSpawnIndex(track, 0);
    const start = track.points[startIdx];
    const tangent = track.tangents[startIdx].clone();
    tangent.y = 0;
    tangent.normalize();
    const startQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      tangent,
    );
    this.resetPhysics(
      new CANNON.Vec3(start.x, start.y + CHASSIS_SPAWN_HEIGHT, start.z),
      new CANNON.Quaternion(startQuat.x, startQuat.y, startQuat.z, startQuat.w),
    );
    this.car.group.position.set(start.x, start.y, start.z);
    this.car.group.quaternion.copy(startQuat);
    this.camera.position.copy(
      start
        .clone()
        .sub(tangent.clone().multiplyScalar(8))
        .add(new THREE.Vector3(0, 3.2, 0)),
    );
    this.cameraLook.copy(start.clone().add(tangent.clone().multiplyScalar(4)));
    this.camera.lookAt(this.cameraLook);

    const gameMode = opts.mode ?? 'time-trial';
    this.hud = createHUD(container, gameMode, this.bindings);
    this.minimap =
      gameMode === 'proving-ground'
        ? createProvingGroundMinimap(this.hud.minimap)
        : gameMode === 'free-roam'
          ? createVillageMinimap(this.hud.minimap)
          : createMinimapRenderer(this.hud.minimap, track.points, track.roadWidth);

    this.hud.onBack(() => opts.onBack());
    this.hud.onRestart(() => opts.onRestart());
    this.hud.onResume?.(() => this.togglePause());
    this.hud.onCameraChange?.(() => {
      this.cameraMode = (this.cameraMode + 1) % CAMERA_NAMES.length;
    });
    this.hud.onTransmissionToggle?.(() => {
      this.transmission.toggle();
      saveTransmissionMode(this.transmission.mode);
    });
    this.hud.onResetTelemetry?.(() => {
      this.telemetry.resetRun();
    });
    this.hud.onTeleportZone?.((zone) => {
      this.teleportToProvingZone(zone);
    });

    if (navigator.userActivation?.hasBeenActive) this.audio.init();
    this.transmission.start();
    this.audio.event('starter');
    this.hud.setMuteIcon(this.audio.isMuted());
    this.hud.onToggleMute(() => {
      this.audio.setMuted(!this.audio.isMuted());
      this.hud.setMuteIcon(this.audio.isMuted());
    });

    this.onKeyDown = (e) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      )
        return;
      if (e.code === this.bindings.pause && !e.repeat) {
        e.preventDefault();
        this.togglePause();
        return;
      }
      if (this.paused || this.finished) return;
      if (!e.repeat && e.code === this.bindings.transmission) {
        this.transmission.toggle();
        saveTransmissionMode(this.transmission.mode);
      }
      if (!e.repeat && (e.code === this.bindings.gearUp || e.code === this.bindings.gearDown)) {
        const gear = this.transmission.gear;
        this.transmission.shift(e.code === this.bindings.gearUp ? 1 : -1, this.physics.getWheelKinematics().omega);
        if (gear !== this.transmission.gear) this.audio.event('shift');
      }
      if (!e.repeat && e.code === this.bindings.ignition) this.toggleIgnition();
      if (!e.repeat && e.code === this.bindings.horn) this.audio.event('horn');
      if (!e.repeat && e.code === this.bindings.lights) {
        this.headlights = !this.headlights;
        this.applyHeadlights();
      }
      if (!e.repeat && e.code === this.bindings.reset) this.respawn('offtrack');
      if (!e.repeat && e.code === this.bindings.camera)
        this.cameraMode = (this.cameraMode + 1) % CAMERA_NAMES.length;

      // Proving Ground quick teleport shortcuts (Digit1, Digit2, Digit3, KeyT)
      if (!e.repeat && this.opts.mode === 'proving-ground') {
        if (e.code === 'Digit1') this.teleportToProvingZone('arena');
        else if (e.code === 'Digit2') this.teleportToProvingZone('straight');
        else if (e.code === 'Digit3') this.teleportToProvingZone('obstacles');
        else if (e.code === 'KeyT') this.telemetry.resetRun();
      }

      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', this.bindings.handbrake].includes(
          e.code,
        )
      ) {
        e.preventDefault();
      }
      this.keys.add(e.code);
    };
    this.onKeyUp = (e) => {
      this.keys.delete(e.code);
    };
    this.onResize = () => this.resize();

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('keydown', this.onGesture, true);
    window.addEventListener('pointerdown', this.onGesture, true);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.resize();
    this.previousFrame = performance.now();

    this.renderer.setAnimationLoop(() => this.tick());
  }

  private togglePause(): void {
    if (this.finished) return;
    this.paused = !this.paused;
    this.keys.clear();
    this.accumulator = 0;
    if (this.paused) this.pausedAt = performance.now();
    else this.startTime += performance.now() - this.pausedAt;
    this.hud.showPause(this.paused);
    this.audio.setPaused(this.paused);
  }

  private toggleIgnition(): void {
    if (this.transmission.engineOn || this.transmission.starting) {
      this.transmission.stop();
      this.audio.event('stop');
    } else if (this.transmission.start()) {
      this.audio.event('starter');
    }
  }

  private applyHeadlights(): void {
    this.car.setHeadlights?.(this.headlights);
    this.headlamp.intensity = this.headlights ? 92 : 0;
  }

  private resetPhysics(position: CANNON.Vec3, rotation: CANNON.Quaternion): void {
    this.physics.reset(position, rotation);
    this.transmission.recover();
    this.rememberWheels();
    this.accumulator = 0;
  }

  public teleportToProvingZone(zone: ProvingZone): void {
    const sp = PROVING_SPAWNS[zone];
    if (!sp) return;
    const rot = new CANNON.Quaternion().setFromEuler(0, sp.heading, 0);
    this.resetPhysics(new CANNON.Vec3(sp.x, CHASSIS_SPAWN_HEIGHT, sp.z), rot);
    this.telemetry.armStandingStart({ x: sp.x, z: sp.z });
    this.flipTimer = 0;
    this.offTrackTimer = 0;
  }

  private resize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private computeInput(state: ReturnType<CarPhysics['getState']>): VehicleInput {
    const secondary = (code: string) => this.keys.has(code) && !this.reservedCodes.has(code);
    const pad = readDrivingGamepad();
    const padShift = pad?.upshift ? 1 : pad?.downshift ? -1 : 0;
    if (padShift && padShift !== this.previousGamepadShift) {
      const gear = this.transmission.gear;
      this.transmission.shift(padShift, this.physics.getWheelKinematics().omega);
      if (gear !== this.transmission.gear) this.audio.event('shift');
    }
    this.previousGamepadShift = padShift;
    const forward =
      this.keys.has(this.bindings.accelerate) || secondary('ArrowUp');
    const back =
      this.keys.has(this.bindings.brake) || secondary('ArrowDown');
    const left =
      this.keys.has(this.bindings.left) || secondary('ArrowLeft');
    const right =
      this.keys.has(this.bindings.right) || secondary('ArrowRight');
    let throttle = 0;
    let brake = 0;
    if (back || (pad?.brake ?? 0) > 0.05) {
      brake = back ? 1 : pad!.brake;
    } else if (this.transmission.mode === 'auto' && this.keys.has(this.bindings.reverse)) {
      if (state.forwardSpeed > 1) brake = 1;
      else throttle = -0.75;
    } else if (forward || (pad?.throttle ?? 0) > 0.05) {
      if (this.transmission.mode === 'auto' && state.forwardSpeed < -1) brake = 1;
      else throttle = forward ? 1 : pad!.throttle;
    }
    const steering = left || right ? Number(left) - Number(right) : pad?.steering ?? 0;
    return {
      throttle,
      brake,
      steering,
      handbrake: this.keys.has(this.bindings.handbrake) || pad?.handbrake,
      progressiveSteer: true,
    };
  }

  /** Dynamic resolution protects frame pacing on constrained GPUs without changing physics. */
  private updateAdaptiveResolution(dt: number): void {
    this.perfSamples += 1;
    this.perfTime += dt;
    if (this.perfTime < 2.5) return;
    const fps = this.perfSamples / this.perfTime;
    this.perfSamples = 0;
    this.perfTime = 0;
    let next = this.renderScale;
    if (fps < 28 && this.renderScale > 0.55) next = Math.max(0.55, this.renderScale - 0.15);
    else if (fps > 55 && this.renderScale < 1) next = Math.min(1, this.renderScale + 0.1);
    if (Math.abs(next - this.renderScale) > 0.01) {
      this.renderScale = next;
      this.renderer.setPixelRatio(this.basePixelRatio * next);
      this.resize();
    }
  }

  private tick(): void {
    const now = performance.now();
    const frameTime = (now - this.previousFrame) / 1000;
    this.previousFrame = now;
    const dt = Math.min(0.1, frameTime);
    this.updateAdaptiveResolution(frameTime);
    this.shake = Math.max(0, this.shake - dt * 1.2);
    let state: ReturnType<CarPhysics['getState']>;

    if (!this.paused && !this.finished) {
      state = this.physics.getState();
      const input = this.computeInput(state);
      this.lastInputThrottle = Math.abs(input.throttle);
      this.lastInputBrake = input.brake;
      const fixed = this.physics.fixedTimeStep;
      this.accumulator += dt;
      const oldGear = this.transmission.gear;
      const wasRunning = this.transmission.engineOn;
      while (this.accumulator >= fixed && !this.finished) {
        this.accumulator -= fixed;
        this.rememberWheels();
        const wheels = this.physics.getWheelKinematics();
        input.wheelTorque = this.transmission.update(
          fixed, wheels.omega, input.throttle, this.keys.has(this.bindings.clutch), state.forwardSpeed, wheels.slipping, input.brake > 0,
        );
        this.physics.update(input, fixed);
        state = this.physics.getState();
        this.updateRules(state, fixed);
        this.telemetry.sample({
          pos: state.position,
          speedKmh: Math.hypot(state.velocity.x, state.velocity.z) * 3.6,
          throttle: input.throttle,
          brake: input.brake,
          lateralG: state.lateralG ?? 0,
          dt: fixed,
        });
      }
      if (oldGear !== this.transmission.gear) this.audio.event('shift');
      if (wasRunning !== this.transmission.engineOn) this.audio.event(this.transmission.engineOn ? 'ignition' : 'stop');
      this.car.setBraking(input.brake > 0 || !!input.handbrake);
      this.car.setReversing?.(this.transmission.gear < 0);
      this.audio.update({
        speed: state.absoluteSpeed,
        throttle: Math.abs(input.throttle),
        load: this.transmission.load,
        slip: this.physics.getWheelKinematics().slip,
        shaftRpm: this.transmission.shaftRpm,
        rpm: this.transmission.rpm,
        running: this.transmission.engineOn,
        interior: this.cameraMode === 4,
      });
    } else {
      state = this.physics.getState();
    }

    const renderState = this.syncVisual(state, this.paused || this.finished ? 1 : this.accumulator / this.physics.fixedTimeStep);
    this.sunFocus.set(renderState.position.x, renderState.position.y, renderState.position.z);
    this.sunFollower.update(this.sunFocus);

    this.updateCamera(dt, renderState);
    const speedKmh = Math.hypot(state.velocity.x, state.velocity.z) * 3.6;
    const wheelState = this.physics.getWheelKinematics();
    const wheelsInContact = wheelState.contacts;
    const gearStr = this.transmission.gearLabel;
    if (!this.paused && !this.finished) {
      this.roadEffects?.update(dt, state.absoluteSpeed, wheelState.slip, this.car.wheels.slice(2), this.transmission.profile.wheelRadius);
    }

    const telemSnap = this.telemetry.getSnapshot({
      speedKmh,
      rpm: this.transmission.rpm,
      gear: gearStr,
      transmission: this.transmission.mode,
      slipAngleDeg: (this.physics.getSlipAngle() * 180) / Math.PI,
      wheelsInContact,
      collisionCount: this.collisionCount,
      pos: { x: state.position.x, z: state.position.z },
      mode: this.opts.mode ?? 'time-trial',
    });

    this.hud.update({
      speedKmh,
      gear: gearStr,
      rpm: this.transmission.rpm,
      redline: this.transmission.profile.redline,
      engine: this.transmission.starting ? 'Starting' : this.transmission.engineOn ? 'Running' : 'Off',
      traction: wheelState.traction,
      abs: wheelState.abs,
      throttle: this.paused ? 0 : this.lastInputThrottle,
      brake: this.paused ? 0 : this.lastInputBrake,
      transmission: this.transmission.mode,
      elapsedMs:
        (this.paused ? this.pausedAt : performance.now()) - this.startTime,
      timePenaltyMs: this.timePenaltyMs,
      distancePenaltyM: this.distancePenaltyM,
      drift: this.physics.getDrifting(),
      telemetry: telemSnap,
      vehicleName: this.vehicleName,
      cameraName: CAMERA_NAMES[this.cameraMode],
    });
    this.minimap.draw(
      state.position,
      Math.atan2(state.forward.x, state.forward.z),
    );

    this.renderer.render(this.scene, this.camera);
    if (this.diagnostics) {
      const index = this.nearestIndex(state.position);
      const next =
        this.track.points[(index + 20) % this.track.points.length] ??
        this.track.points[0];
      const far =
        this.track.points[(index + 38) % this.track.points.length] ??
        this.track.points[0];
      (
        window as unknown as { driveXDiagnostics: unknown }
      ).driveXDiagnostics = {
        position: {
          x: state.position.x,
          y: state.position.y,
          z: state.position.z,
        },
        forward: {
          x: state.forward.x,
          y: state.forward.y,
          z: state.forward.z,
        },
        speed: state.forwardSpeed,
        up: state.up.y,
        next: { x: next.x, z: next.z },
        far: { x: far.x, z: far.z },
        index,
        totalPoints: this.track.points.length,
        completedDistance: this.completedDistance,
        totalLength: this.track.totalLength,
        contacts: wheelsInContact,
        collisions: this.collisionCount,
        paused: this.paused,
        finished: this.finished,
        gear: this.transmission.gear,
        rpm: this.transmission.rpm,
        shaftRpm: this.transmission.shaftRpm,
        wheelRpm: wheelState.omega * 60 / (2 * Math.PI),
        engineOn: this.transmission.engineOn,
        clutch: this.transmission.clutchEngagement,
        powerWatts: this.transmission.powerWatts,
        audio: this.audio.state,
        frameMs: frameTime * 1000,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
        pixelRatio: this.renderer.getPixelRatio(),
        telemetry: telemSnap,
      };
    }
  }

  private rememberWheels(): void {
    this.previousWheels.forEach((pose, index) => {
      const wheel = this.physics.getWheelTransform(index);
      pose.position.set(wheel.position.x, wheel.position.y, wheel.position.z);
      pose.quaternion.set(wheel.quaternion.x, wheel.quaternion.y, wheel.quaternion.z, wheel.quaternion.w);
    });
  }

  private syncVisual(state: ReturnType<CarPhysics['getState']>, alpha: number): ReturnType<CarPhysics['getState']> {
    const p = this.roadStatePosition;
    const q = this.roadStateRotation;
    const body = this.physics.chassis;
    body.previousPosition.lerp(state.position, alpha, p);
    body.previousQuaternion.slerp(state.quaternion, alpha, q);
    this.roadForward.set(0, 0, 1);
    this.roadUp.set(0, 1, 0);
    q.vmult(this.roadForward, this.roadForward);
    q.vmult(this.roadUp, this.roadUp);
    const height = this.physics.rideHeight;
    // Local vehicle origin is ground level; physics origin is chassis centre.
    this.car.group.position.set(p.x - this.roadUp.x * height, p.y - this.roadUp.y * height, p.z - this.roadUp.z * height);
    this.car.group.quaternion.set(q.x, q.y, q.z, q.w);
    for (let i = 0; i < this.car.wheels.length; i++) {
      const t = this.physics.getWheelTransform(i);
      this.wheelTarget.set(t.position.x, t.position.y, t.position.z);
      this.wheelRotationTarget.set(
        t.quaternion.x,
        t.quaternion.y,
        t.quaternion.z,
        t.quaternion.w,
      );
      this.car.wheels[i].position.copy(this.previousWheels[i].position).lerp(this.wheelTarget, alpha);
      this.car.wheels[i].quaternion.copy(this.previousWheels[i].quaternion).slerp(this.wheelRotationTarget, alpha);
    }
    return { ...state, position: p, quaternion: q, up: this.roadUp, forward: this.roadForward };
  }

  private nearestIndex(pos: { x: number; y: number; z: number }): number {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < this.track.points.length; i++) {
      const p = this.track.points[i];
      const dx = pos.x - p.x;
      const dy = pos.y - p.y;
      const dz = pos.z - p.z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  private respawn(reason: 'flip' | 'offtrack' | 'wrongway'): void {
    if (this.opts.mode === 'proving-ground') {
      const p = this.physics.getState().position;
      const sp = provingGroundRecovery(p.x, p.z);
      const rotation = new CANNON.Quaternion().setFromEuler(0, sp.heading, 0);
      this.resetPhysics(
        new CANNON.Vec3(sp.x, CHASSIS_SPAWN_HEIGHT, sp.z),
        rotation,
      );
      this.telemetry.armStandingStart({ x: sp.x, z: sp.z });
      this.flipTimer = 0;
      this.offTrackTimer = 0;
      return;
    }
    if (this.opts.mode === 'free-roam') {
      const p = this.physics.getState().position;
      const spawn = worldRecovery(p.x, p.z);
      const rotation = new CANNON.Quaternion().setFromEuler(0, spawn.heading, 0);
      this.resetPhysics(
        new CANNON.Vec3(spawn.x, spawn.y + CHASSIS_SPAWN_HEIGHT, spawn.z),
        rotation,
      );
      this.flipTimer = 0;
      this.offTrackTimer = 0;
      return;
    }
    if (reason === 'flip') this.flips += 1;
    const state = this.physics.getState();
    const idx = findSafeSpawnIndex(
      this.track,
      this.nearestIndex(state.position),
    );
    const respawnS = this.track.lengths[idx];
    this.distancePenaltyM += respawnDistancePenaltyM(this.lastS, respawnS);
    this.timePenaltyMs += TIME_PENALTY_MS;

    const p = this.track.points[idx];
    const tangent = this.track.tangents[idx].clone();
    tangent.y = 0;
    tangent.normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      tangent,
    );
    this.resetPhysics(
      new CANNON.Vec3(p.x, p.y + CHASSIS_SPAWN_HEIGHT, p.z),
      new CANNON.Quaternion(quat.x, quat.y, quat.z, quat.w),
    );
    this.lastS = respawnS;
    this.offTrackTimer = 0;
    this.flipTimer = 0;
  }

  private updateRules(
    state: ReturnType<CarPhysics['getState']>,
    dt: number,
  ): void {
    const dtMs = dt * 1000;
    if (this.opts.mode === 'free-roam' || this.opts.mode === 'proving-ground') {
      const angleDeg =
        (Math.acos(Math.min(1, Math.max(-1, state.up.y))) * 180) / Math.PI;
      this.flipTimer = angleDeg > FLIP_ANGLE_DEG ? this.flipTimer + dtMs : 0;
      if (this.flipTimer > FLIP_HOLD_MS || state.position.y < -8)
        this.respawn('flip');
      return;
    }
    const pos = state.position;
    const idx = this.nearestIndex(pos);
    const p = this.track.points[idx];
    const s = this.track.lengths[idx];
    const halfWidth = this.track.halfWidths[idx];

    const dx = pos.x - p.x;
    const dz = pos.z - p.z;
    const horizontalDist = Math.hypot(dx, dz);
    if (horizontalDist > halfWidth + OFFTRACK_MARGIN) {
      this.offTrackTimer += dtMs;
    } else {
      this.offTrackTimer = 0;
    }
    if (this.offTrackTimer > OFFTRACK_HOLD_MS) {
      this.respawn('offtrack');
      return;
    }

    const angleDeg =
      (Math.acos(Math.min(1, Math.max(-1, state.up.y))) * 180) / Math.PI;
    if (angleDeg > FLIP_ANGLE_DEG) {
      this.flipTimer += dtMs;
    } else {
      this.flipTimer = 0;
    }
    if (this.flipTimer > FLIP_HOLD_MS) {
      this.respawn('flip');
      return;
    }

    if (pos.y < -8) {
      this.respawn('offtrack');
      return;
    }

    const tangent = this.track.tangents[idx];
    if (isWrongWay(state.forward, tangent, state.forwardSpeed)) {
      this.wrongWayTime += dtMs;
    } else {
      this.wrongWayTime = 0;
    }
    this.hud.showWrongWay(this.wrongWayTime > 0);
    if (this.wrongWayTime > WRONG_WAY_HOLD_MS) {
      this.wrongWayTime = 0;
      this.respawn('wrongway');
      return;
    }

    const progress = updateLapProgress(
      s,
      this.lastS,
      this.track.totalLength,
      this.completedDistance,
    );
    this.completedDistance = progress.completedDistance;
    this.lastS = s;
    if (
      progress.crossedLine &&
      this.completedDistance > this.track.totalLength * 0.7
    ) {
      this.finish();
    }
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    const elapsed = performance.now() - this.startTime;
    const lapTimeMs =
      elapsed +
      this.timePenaltyMs +
      this.distancePenaltyM * DISTANCE_PENALTY_SEC_PER_M * 1000;
    void addLeaderboardEntry({
      trackId: this.track.meta.id,
      playerName: this.opts.playerName,
      lapTimeMs,
      timePenaltyMs: this.timePenaltyMs,
      distancePenaltyM: this.distancePenaltyM,
      flips: this.flips,
      date: Date.now(),
    });
    this.hud.showResult({
      lapTimeMs,
      timePenaltyMs: this.timePenaltyMs,
      distancePenaltyM: this.distancePenaltyM,
    });
    this.audio.setPaused(true);
  }

  private updateCamera(
    dt: number,
    state: ReturnType<CarPhysics['getState']>,
  ): void {
    const pos = new THREE.Vector3(
      state.position.x,
      state.position.y,
      state.position.z,
    );
    const forward = new THREE.Vector3(
      state.forward.x,
      state.forward.y,
      state.forward.z,
    );
    forward.y = 0;
    if (forward.lengthSq() < 0.001) forward.set(0, 0, 1);
    forward.normalize();

    const speed = Math.min(1, state.absoluteSpeed / 45);
    const bonnet = this.cameraMode === 2;
    const bumper = this.cameraMode === 3;
    const cockpit = this.cameraMode === 4;
    const onboard = bonnet || bumper || cockpit;
    const distance =
      (this.cameraMode === 0 ? 7.0 + speed * 1.1 : 5.4) *
      this.cameraDistanceFactor;

    let desired: THREE.Vector3;
    if (cockpit) {
      desired = pos
        .clone()
        .sub(forward.clone().multiplyScalar(this.car.dims.length * 0.11))
        .add(new THREE.Vector3(0, 0.43, 0));
    } else if (bumper) {
      desired = pos.clone().addScaledVector(forward, this.car.dims.length * 0.53);
      desired.y -= 0.30;
    } else if (bonnet) {
      desired = pos
        .clone()
        .add(forward.clone().multiplyScalar(0.95))
        .add(new THREE.Vector3(0, 0.12, 0));
    } else {
      desired = pos
        .clone()
        .sub(forward.clone().multiplyScalar(distance))
        .add(new THREE.Vector3(0, this.cameraMode === 0 ? 2.65 : 2.15, 0));
    }

    if (!onboard) {
      this.cameraRayFrom.set(pos.x, pos.y + 0.45, pos.z);
      this.cameraRayTo.set(desired.x, desired.y, desired.z);
      if (this.physics.world.raycastClosest(this.cameraRayFrom, this.cameraRayTo, { collisionFilterMask: 1, skipBackfaces: true }, this.cameraRay)) {
        desired.copy(this.cameraRay.hitPointWorld).lerp(new THREE.Vector3(this.cameraRayFrom.x, this.cameraRayFrom.y, this.cameraRayFrom.z), 0.14);
      }
    }

    if (this.shake > 0 && !onboard) {
      desired.x += (Math.random() - 0.5) * this.shake * 0.4;
      desired.y += (Math.random() - 0.5) * this.shake * 0.4;
    }

    // Responsive camera tracking so normal turning does not lag sideways like a false drift
    const alpha = onboard ? 1 - Math.exp(-24 * dt) : 1 - Math.exp(-12.5 * dt);
    this.camera.position.lerp(desired, alpha);
    const lookTarget =
      onboard
        ? desired.clone().add(forward.clone().multiplyScalar(30))
        : pos
            .clone()
            .add(forward.clone().multiplyScalar(6 + speed * 3))
            .add(new THREE.Vector3(0, 0.5, 0));
    this.cameraLook.lerp(lookTarget, 1 - Math.exp(-16 * dt));
    this.camera.lookAt(this.cameraLook);
    const fov = (onboard ? 67 : 57) + 7 * speed;
    if (Math.abs(this.camera.fov - fov) > 0.02) {
      this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-6 * dt));
      this.camera.updateProjectionMatrix();
    }
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('keydown', this.onGesture, true);
    window.removeEventListener('pointerdown', this.onGesture, true);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.audio.dispose();
    this.physics.dispose();
    this.car.dispose();
    this.sunFollower.dispose();
    this.environment?.dispose();
    this.scene.environment = null;
    disposeSceneGeometry(this.scene);
    this.renderer.dispose();
    this.container.innerHTML = '';
  }
}
