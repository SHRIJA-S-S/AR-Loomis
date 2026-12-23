# Forma — AR Drawing Assistant (Loomis & Any Subject)

**Forma** is an offline, on-device drawing assistant for Android (Expo SDK 58 / `58.1.1`, React Native `0.88.1`, TypeScript) supporting **Face (Andrew Loomis 5-step)** portraits and **Any Subject** tracing (N×N grid, simplified block-in shapes, Canny contours, 3-tone value map). Using live A4 paper homography calibration, guidelines lock cleanly to physical A4 paper on the artist's desk.

> **CRITICAL ARCHITECTURAL FACT**:
> **Overlay lines appear strictly on the PHONE SCREEN over the live camera view, never on the physical paper.** Mount your phone 25–35 cm directly above your desk A4 sheet and sketch on paper while referencing the phone display.

> **Privacy Guarantee**: Forma is 100% offline. Zero backend, zero analytics, zero network requests. Facial landmarks, contours, homography calculations, SQLite metadata, and saved images remain on your device.

---

## Working / Not Working / Unverified Status

| Area | Status | Notes / Evidence |
|---|---|---|
| **Core Geometry, Homography, State Machine, Any Subject** | **Working (Verified)** | `packages/loomis-core`: **15 suites, 83/83 Jest unit tests** passing (Hartley DLT `<0.5 px`, 4-stage coordinate pipeline, paper AR state machine, 4-step Any Subject pipeline). |
| **TypeScript & Web Export + Full UI Flow** | **Working (Verified in Headless Edge)** | `tsc --noEmit` exits `0`; `npx expo export --platform web --clear` + `verify-app.js` walks Splash -> Login -> Home -> Capture -> Mode -> Calibrate -> AR Canvas -> Save -> Gallery -> Open Study -> Settings -> Diagnostics -> Wipe with `0` page errors and `0` external requests. |
| **Offline MediaPipe Face Landmarker (`detectorType=mediapipe`)** | **Verified in Edge WASM / Unverified on phone** | Bundled local WASM + `face_landmarker.task` verified offline (`bridge=ready`, 0 HTTP requests). WebView latency on physical Android hardware is **UNVERIFIED**. |
| **Synthetic Portrait & Edge Evaluations** | **SYNTHETIC ONLY** | Evaluated on synthetic fixtures in `docs/eval/`. Add real consented photos to `docs/eval/samples/` and run `node scripts/eval-real-samples.js`. |
| **Standalone Release & Dev Client APKs (`targetSdkVersion=36`)** | **Built / Unverified on phone** | Standalone `app-release.apk` (`51,222,966` B, `arm64-v8a`) freshly compiled with JDK 17 + latest UI/JS + `react-native-vision-camera` v4 + `vision-camera-resize-plugin` + `react-native-worklets-core`; `aapt2` & merged manifest prove `targetSdkVersion='36'`, `compileSdkVersion='36'`. Dev Client `app-debug.apk` (`105,789,438` B) also built. Phone runtime (`>= 15 fps`, `< 100 ms` lag) is **UNVERIFIED**. |
| **Live Paper Tracking, Gripper Calibration, SQLite File Persistence** | **Unverified on physical phone** | Tested on web simulation (`Dark Desk` 97%, `Light Desk` 95%). Physical A4 sheet (portrait & landscape), `LOCKED` drift alert, `LOST` hand-occlusion, and Android `expo-sqlite` reload require a phone run (`docs/PHONE_TEST.md`). |
| **`expo-doctor` Check** | **19/20** | 7 upstream SDK 58 patch bumps remain locked intentionally to preserve verified Android Gradle / VisionCamera compatibility. |

---

## Monorepo Architecture

```
AR_Loomis/
├── package.json              # Workspaces: ["packages/*", "apps/*"]
├── STATUS.md                 # Concise live verification & blocker log (<= 40 lines)
├── docs/
│   ├── ASSUMPTIONS.md        # Optical, paper-diagonal drift & geometry assumptions
│   ├── COORDINATES.md        # 4-stage pipeline: snapshot -> upright -> preview -> dp + mm DLT
│   ├── PHONE_TEST.md         # Step-by-step physical phone alignment & telemetry checklist
│   └── eval/                 # Synthetic portrait & Canny edge evaluations + samples/
├── packages/
│   └── loomis-core/          # Pure TypeScript (Zero React, zero DOM)
│       ├── src/
│       │   ├── geometry.ts           # Skull circle fitting, rotations, jaw clamping
│       │   ├── homography.ts         # Hartley-normalized DLT solver, paper-mm transforms, drift
│       │   ├── cameraMapping.ts      # Portrait/mirror unrotation & aspect-fill crop mapping
│       │   ├── paperDetector.ts      # Multi-strategy grayscale quad detector (portrait/landscape A4)
│       │   ├── paperStateMachine.ts  # SCANNING -> CANDIDATE -> TRACKING <-> LOCKED -> LOST
│       │   ├── steps.ts              # Canonical 5-step Loomis builder
│       │   ├── anySubject.ts         # 4-step Any Subject pipeline (Grid, Shapes, Canny, 3-Tone + erase)
│       │   ├── edge.ts               # Gaussian + Canny + NMS thinning + hysteresis
│       │   ├── detectors.ts          # MediaPipe primary detector & labeled YCbCr fallback
│       │   └── quality.ts            # Exposure, contrast & face count validation
│       └── src/__tests__/            # 15 Jest suites (83 tests)
└── apps/
    └── mobile/               # Expo Router (Expo SDK 58 / React Native 0.88.1 / TypeScript)
        ├── app/
        │   ├── index.tsx, login.tsx, home.tsx
        │   ├── capture.tsx           # Face (Loomis) / Any Subject switch, consent, presets & still-life sample
        │   ├── mode.tsx              # Loomis 5-step / Edge / Combined / Any Subject studio
        │   ├── calibrate.tsx         # A4 Paper corners (portrait/landscape), 4-tap magnifier, debug panel
        │   ├── ar-canvas.tsx         # VisionCamera/Slow mode, Lock/Follow, alignment pattern, HUD & save
        │   ├── gallery.tsx           # SQLite metadata + local image files + Reopen Study
        │   ├── settings.tsx          # Offline privacy guarantees + Wipe Data
        │   ├── diagnostics.tsx       # In-app Self-Test, phone test checklist, <=40-line Copy report
        │   └── debug.tsx             # Dev-only landmark & homography inspector
        └── src/
            ├── theme/                # Centralized colors, spacing & typography tokens
            ├── components/           # HomographyPaperOverlay, PaperDebugOverlay, SvgStepOverlay, UI atoms
            └── services/             # db.ts, store.ts, faceMeshDetector.ts, paperScanner.ts, diagnosticsRunner.ts
```

---

## Quickstart & Run Instructions

### 1. Run Unit Tests & TypeScript Check
```bash
npm test --workspace=packages/loomis-core
npx tsc --noEmit --project apps/mobile/tsconfig.json
```

### 2. How to Run on Your Phone

#### Option A: Standalone Release APK (Recommended — Works Offline Without Metro)
Copy and install the freshly compiled standalone `arm64-v8a` APK (`targetSdkVersion=36`) onto your Android phone:
```bash
adb install -r apps/mobile/android/app/build/outputs/apk/release/app-release.apk
```
Or copy `apps/mobile/android/app/build/outputs/apk/release/app-release.apk` to your phone storage and tap to install.

#### Option B: Dev Client APK + Live Metro Reload (`app-debug.apk`)
1. Install the Dev Client APK:
   ```bash
   adb install -r apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
   ```
2. Start Metro on your PC (same Wi-Fi network as your phone, or `adb reverse tcp:8081 tcp:8081`):
   ```bash
   cd apps/mobile
   npx expo start --dev-client --lan
   ```
3. Launch **Forma** on your phone, connect to the Metro server, and follow [`docs/PHONE_TEST.md`](docs/PHONE_TEST.md).

#### Option C: Expo Go (`Slow mode` snapshot fallback)
```bash
cd apps/mobile
npx expo start --lan
```
Scan the QR code in Expo Go (SDK 58).

### 3. Verify Zero Network Requests
- **Web Walkthrough:** Run `node verify-app.js` against `node serve-dist.js` (`Puppeteer` intercepts every request and fails if any non-localhost network call occurs).
- **DevTools:** Open `Settings > Diagnostics` or run `npx expo start --web` and inspect the Network tab — `0` external Fetch/XHR/WebSocket calls.
