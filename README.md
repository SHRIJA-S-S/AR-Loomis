# Forma — Loomis AR Drawing Assistant

**Forma** is an on-device portrait drawing assistant for Android (built with Expo SDK 58 / `58.1.1`, React Native `0.88.1`, and TypeScript) based on the classical head construction method of American illustrator Andrew Loomis (1892–1959).

Forma maps facial anatomy to Loomis's 5-step structural spheres, planar side cuts, facial crosses, harmonic thirds, and jaw contours. Using live camera perspective calibration, guidelines and edge contours are locked to physical A4 paper on the artist's desk via homography.

> **CRITICAL ARCHITECTURAL FACT**:
> **Overlay lines appear strictly on the PHONE SCREEN over the live camera view, never on the physical paper.** The artist mounts their phone on a tripod or stand (25–35 cm above their desk) and sketches on real paper while referencing the phone display.

> **Privacy Guarantee**: Forma is 100% offline. Zero backend, zero telemetry, zero network requests. All facial landmarks, homography calculations, and drawings remain entirely on your device.

---

## Acceptance Criteria & Verification Status

| Feature / Criteria | Status | Verification Method |
|---|---|---|
| **Android SDK 58 + Release APK (`targetSdkVersion=36`)** | **Verified (Build & Manifest)** | `apps/mobile/android/app/build/outputs/apk/release/app-release.apk` (`48,091,037` bytes); proven via `aapt dump badging` (`targetSdkVersion:'36'`, `compileSdkVersion='36'`) & merged `AndroidManifest.xml`. Installing & launching on phone hardware is **unverified**. |
| **App launches, `expo-doctor`, TypeScript & web flow walkthrough** | **Verified (Web / Headless Edge)** | `npx expo-doctor` passed (`20/20`); `tsc --noEmit` 0 errors; `verify-app.js` walked Splash -> Login -> Home -> Capture -> Mode -> Calibrate -> AR Canvas -> Gallery -> Settings -> Wipe with 0 page/console errors and 0 external requests. |
| **loomis-core tests pass (`>=90%` geometry coverage)** | **Verified** | **13 suites, 73/73 unit tests passing** (`100%` lines `geometry.ts`, `98.78%` `homography.ts`, `91.97%` `steps.ts`, `100%` `edge.ts`, `89.77%` `paperDetector.ts`). |
| **Offline MediaPipe Face Landmarker (`detectorType=mediapipe`)** | **Verified in Edge WASM / Unverified on phone** | Verified offline WASM + `face_landmarker.task` execution on test portrait canvas (`detectorType="mediapipe"`, 478 landmarks in 114ms, 0 HTTP requests). WebView execution on physical Android phone is **unverified**. |
| **Synthetic 10-portrait diversity & Canny comparison** | **Verified (SYNTHETIC ONLY)** | Evaluated on synthetic fixtures in `docs/eval/` (clearly labeled `SYNTHETIC`). Add consented real photos to `docs/eval/samples/` and run `node scripts/eval-real-samples.js`. |
| **Paper AR detection (dark desk, light desk, shadows, A4 +/-15%)** | **Verified in logic & web / Unverified on phone camera** | `cameraMapping.ts` & `PixelPaperDetector` verified via Jest tests + Calibration/AR Canvas debug view (`97%` conf dark desk / `95%` conf light desk). Live Android `CameraView` snapshot stream is **unverified on physical hardware**. |
| **Manual 4-tap fallback + fixed homography lock** | **Verified in web UI / Unverified on touch phone** | Auto-prompts Manual 4-Tap after ~3s of auto-detect failure, includes 2.5x magnifier loupe, holds homography fixed (`isLocked=true`) and ignores `<0.72` confidence frames. |
| **SQLite + file persistence & "Delete all my data"** | **Verified on web / Unverified on Android APK** | Verified save -> Gallery card -> Wipe -> empty Gallery in `verify-app.js`; native `expo-sqlite` + Android file persistence requires real device run. |
| **Zero network requests** | **Verified (Web & MediaPipe bundle)** | Verified via Puppeteer request interception (`0` external requests during MediaPipe init + full app walkthrough). |

---

## Monorepo Architecture

```
AR_Loomis/
├── package.json              # Monorepo workspaces: ["packages/*", "apps/*"]
├── README.md                 # Single source of truth & setup guide
├── docs/
│   ├── ASSUMPTIONS.md        # Technical and domain assumptions
│   └── eval/                 # 10 diverse portrait evaluations (Item 10)
├── packages/
│   └── loomis-core/          # Pure TypeScript (Zero React, zero DOM)
│       ├── src/
│       │   ├── types.ts          # Step, StepLayer, Point2D, Landmarks, Interfaces
│       │   ├── geometry.ts       # Circle fitting, rotations, intersections, projections
│       │   ├── homography.ts     # 8-DOF DLT solver, diagonal drift calculation
│       │   ├── steps.ts          # buildLoomisSteps() (Canonical Steps 1–5)
│       │   ├── edge.ts           # Canny Edge Detector (Gaussian blur, NMS thinning, hysteresis)
│       │   ├── paperDetector.ts  # PixelPaperDetector (portrait/landscape A4) & PaperTrackingFilter
│       │   ├── quality.ts        # Face count, brightness, and contrast validation
│       │   ├── detectors.ts      # MediaPipe primary detector & YCbCr labeled fallback
│       │   └── fixtures/         # Frontal, slight_tilt, wide_face fixtures
│       └── src/__tests__/        # 12 Jest suites (68 unit tests, >=90% geometry coverage)
└── apps/
    └── mobile/               # Expo Router (Expo SDK 58 / React Native 0.88.1 / TypeScript)
        ├── app/
        │   ├── _layout.tsx       # Root provider & warm off-white palette
        │   ├── index.tsx         # Splash screen with geometric Loomis mark
        │   ├── login.tsx         # Guest-only login (offline privacy notice)
        │   ├── home.tsx          # Studio dashboard & fixture presets
        │   ├── capture.tsx       # Photo capture, crop, face quality check & consent
        │   ├── mode.tsx          # Loomis 5-step, Canny detail slider, Combined mode
        │   ├── calibrate.tsx     # A4 paper corner calibration & manual 4-tap fallback
        │   ├── ar-canvas.tsx     # Live AR canvas (CameraView, homography, keep-awake, tripod tip)
        │   ├── gallery.tsx       # Saved sketches gallery (metadata in SQLite, images on disk)
        │   └── settings.tsx      # Privacy statement & "Delete all my data" action
        ├── src/
        │   ├── components/       # HomographyPaperOverlay, SvgStepOverlay, DriftAlertBanner
        │   ├── services/         # db.ts (SQLite metadata + disk files), store.ts, faceMeshDetector.ts
        │   └── theme/            # Warm off-white (#F7F4EE), charcoal (#222224), terracotta (#D96B43)
        └── metro.config.js       # Monorepo Metro bundler configuration
```

---

## Andrew Loomis 5-Step Head Construction

1. **Step 1 — Cranium Sphere**: A ball representing the primary mass of the skull. The brow line serves as the equator, and the sphere rests at the base of the nose.
2. **Step 2 — Side Plane Cuts**: Flattening the spherical cranium at ~1/6th width on each side to establish the flat temple planes.
3. **Step 3 — Center Line & Brow Line**: The facial cross. Sagittal symmetry line (top of skull to chin) crossed by the brow line equator wrapping around the sphere.
4. **Step 4 — Harmonic Thirds**: Proportional division of the face into three equal parts: Hairline to Brow = Brow to Nose Base = Nose Base to Chin.
5. **Step 5 — Jaw & Cheekbones**: Dropping jaw planes from the zygomatic arches down through the gonial angles into the chin box, clamped to avoid neck spillover.

---

## Quickstart & Launch Instructions

### Prerequisites
- Node.js >= 18 (Tested on Node v24.18.0)
- npm >= 9 (Tested on npm 11.16.0)

### 1. Run Unit Tests & Geometry Coverage
```bash
# Run 73 unit tests across 13 test suites with coverage reporting
npm run test:coverage --workspace=packages/loomis-core
```

### 2. How to Run on Your Phone (Expo Go)
1. Ensure your phone (with **Expo Go** installed for SDK 58) and PC are on the same Wi-Fi network (or connect via USB with `adb reverse tcp:8081 tcp:8081`).
2. Start Expo from `apps/mobile`:
   ```bash
   cd apps/mobile
   npx expo start --lan
   ```
3. Scan the QR code with Expo Go on Android.
4. Or install the built `targetSdkVersion=36` arm64 release APK directly via USB (`adb devices` -> `adb install -r apps/mobile/android/app/build/outputs/apk/release/app-release.apk`).
5. Mount your phone 25–35 cm above a flat white A4 sheet (dark or light desk). Tap **`🐞`** on `Calibrate` or `AR Canvas` to inspect snapshot size/orientation, detected quad, per-stage timing, and exact failure reason (`frame too dark`, `no contrast`, `bad ratio`, `no 4-corner contour`), or use **Manual 4-Tap** with corner drag handles if lighting prevents auto-lock.

### 3. Camera Frame Architecture & Vision-Camera Plan
- Currently `calibrate.tsx` and `ar-canvas.tsx` throttle low-res `takePictureAsync` snapshots (~2–3 fps), downscale to `<= 360px` via `expo-image-manipulator`, and map landscape sensor coordinates to portrait preview (`cameraMapping.ts`) so Expo Go works with zero custom native modules.
- If `takePictureAsync` exceeds 150 ms per frame on your phone, migrate the frame loop in a Custom Dev Client / release build to **`react-native-vision-camera`** with a synchronous JSI Worklet frame processor reading Y-plane luma directly without JPEG encoding.

---

## Zero-Network Privacy Verification

To verify that Forma makes zero network requests:
1. **Network Inspector (Chrome DevTools / Flipper / Charles Proxy)**:
   - Launch app via `npx expo start --web`.
   - Open Network tab in Developer Tools.
   - Pick/capture a portrait photo, run face detection, calibrate paper, and launch AR view.
   - Filter by Fetch/XHR/WS: Verify that **zero external HTTP/WebSocket requests** are dispatched.
2. **Codebase Grep**:
   - Grep for `fetch(`, `axios`, `XMLHttpRequest`, `WebSocket`, or external telemetry SDKs: 0 occurrences found outside standard Metro hot-reloader.
