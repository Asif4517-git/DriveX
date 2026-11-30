# DriveX — Development Status and Honest Capability Summary

**Build stage:** local vertical slice
**Last audited:** 30 November 2026
**Creator:** Asif Shahrukh Khan — https://asif4517-git.github.io/ · https://www.instagram.com/asif_xrk/ · asifsrk4517@gmail.com

## Architecture

DriveX retains one authoritative movement solver: `cannon-es` `RaycastVehicle`. The engine, clutch, transmission and tire layers provide torques and contact impulses to that rigid-body simulation; the HUD, camera and audio read the same state. There is no second kinematic speed model.

The implementation remains modular across `src/physics`, `src/audio`, `src/render`, `src/world`, `src/track`, `src/input`, `src/storage`, `src/ui` and `src/game`.

## Implemented driving systems

- Fixed-step stepping with bounded substeps and a frame-time clamp.
- Engine torque curves, derived power, rotational inertia, idle, limiter, engine braking, start/stop and stall behavior.
- Progressive clutch coupling, manual/automatic shifting, neutral, reverse, shift interruption and over-rev downshift protection.
- Connected no-slip relationship between engine RPM, wheel RPM, selected ratio, final drive and road speed.
- FWD, RWD, AWD and 4X4 axle torque splits.
- Raycast suspension, speed-sensitive steering, progressive actuator response and rigid-body weight transfer.
- Per-wheel angular state, slip ratio/angle, combined longitudinal/lateral impulse limit, ABS, traction control and handbrake behavior.
- Surface grip, rolling resistance and quadratic aerodynamic drag approximations.
- Collision response, recovery and low-speed brake hold.

### Corrections in the latest pass

1. **Automatic upshift under clutch slip:** a launch could hold the engine at limiter while the slower gearbox input RPM never met the shift criterion. The shift decision now considers the faster connected clutch side while preserving next-ratio over-rev protection.
2. **Brake reversal:** the tire brake update could create opposite wheel angular velocity near rest. Braking now removes angular speed only in its current direction and clamps to zero.
3. **Residual crawl:** when requested brake force can hold the car below 1.6 m/s, the remaining longitudinal velocity and wheel angular speed are removed. Lateral and vertical motion remain with the solver.

## Vehicles and measured regression traces

The roster contains 17 data-driven simulator archetypes. Three core entries have explicit detailed powertrain profiles:

- Swift Sport: inline-four, six ratios, detailed torque curve, FWD.
- BMW M4 Competition: turbo inline-six, eight ratios, AWD.
- Porsche 911 Carrera S: turbo flat-six, eight ratios, RWD.

Flat-world 60 Hz integration regression traces:

- Swift: 0–60 km/h in 5.25 s; 0–100 km/h in 9.63 s.
- BMW M4: 0–60 km/h in 2.45 s; 0–100 km/h in 4.52 s.
- Porsche 911: 0–60 km/h in 2.83 s; 0–100 km/h in 4.88 s.

All three upshifted beyond first, retained four wheel contacts and passed the braking threshold. These figures are simulator measurements used to catch regressions. They are not claims of validated real-world performance.

Displayed mass, torque and gear-count values for these three vehicles now match the detailed runtime data. Other roster values remain simulator tuning and need exact variant/year provenance before any factual marketing use.

## Audio

The Web Audio system is generated at runtime and uses drivetrain RPM/load directly. It provides inline-three, inline-four, inline-six, flat-six, V6, V8, V10, V12 and electric profiles; exhaust periodic waves; intake, transmission and turbo layers; generated road, wind and skid noise; starter, ignition, stop, shift, turbo release, horn and impact events; smooth parameter transitions; compression; and cockpit low-pass filtering.

No sampled RealShift audio or commercial-game recordings are included. A documented human listening/mix review remains outstanding.

## Graphics, world and cameras

- WebGL2 via Three.js, ACES tone mapping, environment lighting, PBR-style procedural vehicle materials, shadows and headlights.
- Instanced vegetation, structures, road markings, barriers and proving-ground props.
- Procedural canvas surfaces; no absent external texture file is claimed as active.
- Fictional Kerala-inspired free-roam road grid, terrain district, homes, palms and highway furniture.
- Proving ground with skidpad, 2.4 km straight and obstacle/braking area.
- Circuit generation, timing, penalties and local records.
- Chase, close chase, bonnet, bumper and cockpit cameras with damping, clipping raycast for chase views and speed-sensitive field of view.

The world is a compact vertical slice, not a production open world. Vehicle exteriors are stylized procedural archetypes; there is no production cockpit interior. Photorealism is not claimed.

## Interface and persistence

- Cinematic command-center menu, 3D procedural showroom, garage, settings, circuits, credits, pause and result screens.
- Compact metallic-black/red creator card appears only on the main menu and links securely to the verified creator email, Instagram and portfolio.
- HUD includes speed, connected RPM, gear, transmission mode, shift bar, throttle/brake, assists, timer, minimap, telemetry and proving-ground zone controls.
- Narrow-screen HUD hides lower-priority map/telemetry controls to preserve the road view.
- Local persistence covers vehicle, paint, upgrades, transmission, controls, graphics, camera, audio, road/time settings and records.

## Performance scaling

Internal preset keys remain backward-compatible (`potato`, `low`, `medium`, `high`, `ultra`), while the visible labels use **Minimum, Low, Medium, High and Ultra**. The tiers change pixel ratio, antialiasing, shadows, shadow size, draw distance and vegetation density. Adaptive resolution can lower pixel ratio when sustained frame rate falls below its threshold and recover it when stable.

The stated i3-10100 / GT 710 system has not been tested by this session. No target-hardware FPS claim is made. Software-WebGL browser measurements are recorded only as smoke-test evidence.

## Verification status

Final verification for this pass completed successfully:

- `npm run typecheck` passed.
- Full Vitest run passed 98/98 tests across 17 files.
- `npm run build` passed; the single-file production output was 1,241.14 kB (341.78 kB gzip).
- Focused transmission/integration run passed 8/8 tests with the benchmark traces above.
- The Playwright production journey passed menu links/visibility, garage selection, persistent settings, engine stop/restart and audio initialization, automatic acceleration/upshift, braking, reverse, recovery, manual neutral/clutch launch, five-camera cycling through cockpit, horn, lights, pause, free-roam startup and responsive 390 px menu layout.
- Chromium 158 with SwiftShader WebGL completed with zero page, console or HTTP errors. Final screenshots are stored under `verification/final-*.png`.
- The software renderer measured 7.06 FPS, 133.4 ms median frame time, 150.1 ms p95, 208 draw calls and 55,048 triangles in the sampled free-roam scene. This is a software-rendered smoke-test measurement, not a real GPU or GT 710 benchmark.

## Licensing and commercial status

`ASSET_PROVENANCE.md` distinguishes the current procedural runtime from retained repository assets. DriveX 2.0 uses procedural vehicle/world geometry and synthesized audio. The CC0 palm source, Khronos concept GLB and Poly Haven texture files remain distributed from the existing GitHub project, but the current runtime does not load them.

Real vehicle names and recognizable design similarity require legal review or replacement with original fictional brands before sale. Dependency notices and every future model, texture, audio file and font must be checked at release time.

**Conclusion:** DriveX is a functional, test-backed browser driving-simulator vertical slice. It is not commercially ready. The main release blockers are production vehicle/interior assets, legal clearance, real hardware profiling, human handling/audio review, larger environment/gameplay scope, and full cross-browser/accessibility QA.
