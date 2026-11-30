# DriveX 2.0 — Research Sources

Last reviewed: 30 November 2026

This file records sources actually inspected for this local build. Values described as simulator tuning remain approximations unless a manufacturer source is cited for that exact value.

## Vehicle dynamics and drivetrain

- **X-Engineer — wheel and vehicle speed from engine speed**  
  https://x-engineer.org/calculate-wheel-vehicle-speed-engine-speed  
  Used to validate the no-slip relationship `engine RPM = wheel RPM × gear ratio × final drive` and `vehicle speed = wheel angular speed × rolling radius`. This relationship is covered by `tests/transmission.spec.ts`.
- **X-Engineer — longitudinal tire model**  
  https://x-engineer.org/tire-model-longitudinal-forces  
  Used for slip-ratio sign conventions, slip-angle interpretation, load-dependent force limits, and the combined longitudinal/lateral grip concept. DriveX uses a computationally cheaper combined impulse ellipse rather than claiming a calibrated Pacejka model.
- **X-Engineer — aerodynamic drag**  
  https://x-engineer.org/aerodynamic-drag  
  Used for the quadratic drag form `0.5 × air density × CdA × speed²`. DriveX stores an estimated drag area per archetype; these values are not wind-tunnel data.
- **X-Engineer — rolling resistance**  
  https://x-engineer.org/rolling-resistance  
  Used for the rolling-force form `Crr × normal load` and the current dry-road approximation `Crr = 0.013`.
- **cannon-es RaycastVehicle documentation**  
  https://d3x0r.github.io/cannon.js/docs/classes/RaycastVehicle.html  
  Used to retain one authoritative rigid-body solver and refresh wheel transforms after physics steps.

## Reference projects

- **RealShift source — physics**  
  https://github.com/Asif4517-git/RealShift/blob/main/src/lib/physics.ts  
  Inspected for flywheel inertia, clutch-capacity impulse coupling, stall logic, shift torque interruption, boost response, and measured wheel/engine power. DriveX already had a related clutch model; this session corrected automatic shifting under clutch slip without copying RealShift code.
- **RealShift source — audio**  
  https://github.com/Asif4517-git/RealShift/blob/main/src/lib/audio.ts  
  Inspected for firing-event frequency, engine-family voices, load layers, camera-dependent filtering, smoothing, compressor/limiter use, and procedural fallback. No RealShift recording or sample was copied into DriveX; DriveX remains fully synthesized.
- **OverDrive source — GameEngine**  
  https://github.com/Asif4517-git/OverDrive/blob/main/src/game/GameEngine.ts  
  Inspected for fixed-step timing, camera damping, speed-sensitive field of view, quality-gated bloom, input handling, and testing hooks. Its kinematic arcade driving model was deliberately not reused.

## Graphics and browser APIs

- **Three.js WebGLRenderer**  
  https://threejs.org/docs/pages/WebGLRenderer.html  
  Supports the existing WebGL2 renderer, ACES tone mapping, renderer statistics, pixel ratio control, and resource disposal.
- **Three.js InstancedMesh**  
  https://threejs.org/docs/pages/InstancedMesh.html  
  Used throughout the Kerala world and proving ground to reduce repeated-object draw calls. Bounding spheres are computed after setting instance transforms so frustum culling remains useful.
- **MDN Web Audio API**  
  https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API  
  Used for browser audio initialization and user-gesture restrictions.
- **MDN AudioParam.setTargetAtTime**  
  https://developer.mozilla.org/en-US/docs/Web/API/AudioParam/setTargetAtTime  
  Used for click-free exponential transitions in engine, intake, turbo, wind, road, and tire layers.
- **MDN PeriodicWave**  
  https://developer.mozilla.org/en-US/docs/Web/API/PeriodicWave  
  Used for the synthesized exhaust harmonic waveform. Firing frequency is based on RPM and firing events per revolution.

## Vehicle specification status

- **BMW M4 Competition official overview**  
  https://www.bmw-m.com/en/all-models/overview-m-and-m-performance/bmw-m4-coupe/2024/bmw-m4-coupe-and-m4-competition-coupe.html  
  Confirms the model family and inline-six/twin-turbo identity. The local ratio and torque anchors still require variant/year-level source reconciliation before commercial claims.
- **Porsche 911 Carrera S official technical data (2020 US model)**  
  https://newsroom.porsche.com/dam/jcr:c96d5ec7-0422-48c9-941a-216511da809c/2020_911_Carrera_S_and_911_Carrera_4S_PDK_and_manual_transmission_US_specifications.pdf  
  Used as the intended provenance for the 443 hp / 530 Nm archetype. Local geometry and performance values are simulator tuning and are not represented as an exact licensed replica.
- **Maruti Suzuki Swift official model page**  
  https://www.marutisuzuki.com/arena/swift  
  Confirms the Indian Swift model family. The current local `Swift Sport` torque curve does not match the displayed 100 hp / 152 Nm metadata and is flagged for reconciliation.

## Commercial asset sources already used

- Khronos glTF Sample Assets — Car Concept: https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept
- Poly Haven: https://polyhaven.com/ (CC0 surface sources documented in `ASSET_PROVENANCE.md`)
- OpenGameArt Palm Tree v2: https://opengameart.org/content/palm-tree-v2 (CC0)
- Kenney: https://kenney.nl/assets (evaluated only; no new asset imported)
- ambientCG: https://ambientcg.com/ (evaluated as a future CC0 source; no new asset imported)

## Research limitations

- Browser and repository research were available and used.
- No paid databases, dynamometer datasets, tire test coefficients, or manufacturer CAD were available.
- Manufacturer trademarks and recognizable vehicle designs need a legal review before commercial release.
- Simulator benchmarks are compared against public reference ranges only after exact model/year/specification provenance is recorded.
