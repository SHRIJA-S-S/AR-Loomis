# Forma (AR-Loomis) Status

## RUNS
- `npm test --workspace=packages/loomis-core`: 15/15 suites, 83/83 tests pass (Hartley DLT, 4-stage coords, state machine, Any Subject 4 steps).
- `npx tsc --noEmit --project apps/mobile/tsconfig.json`: 0 errors.
- `npx expo export --platform web --clear` + `verify-app.js`: full flow + Alignment Pattern + Any Subject + Gallery `Open Study →` + UI polish pass (`0` page errors, `0` external requests; 1 TFLite XNNPACK info log).
- Visual screenshot audit (`screenshots/01`–`26`): verified Home, Capture docked CTA + still-life sample, Mode active chip contrast + guided steps, Calibrate banner/corner clearance (`A4 Land/Port`), AR Canvas 2-row HUD, black swatch outline, toast (`bottom: 350`), Gallery reopen.
- Standalone Release APK (`apps/mobile/android/app/build/outputs/apk/release/app-release.apk`, `51,222,966` B): freshly built with latest JS/UI + VisionCamera v4 + worklets (`aapt2` & merged manifest prove `targetSdkVersion='36'`, `compileSdkVersion='36'`, `arm64-v8a`).
- Diagnostics self-test (`25`): `Detector: mediapipe (bridge=ready, loadMs=1283)`, `Copy report` (17 lines <= 40, no PII/photos).

## BROKEN
- `npx expo-doctor` (prior run): 19/20 (7 SDK minor/patch bumps intentionally locked for Gradle/VisionCamera parity).
- Live VisionCamera `>= 15 fps` / `< 100 ms` & physical A4 alignment UNVERIFIED without an Android phone.

## UNVERIFIED (Needs Physical Android Phone)
- Installing & running standalone `app-release.apk` (or Dev Client `app-debug.apk` with `--dev-client --lan`).
- Real-time VisionCamera worklet FPS (`>= 15 fps`), lag (`< 100 ms`), and Reanimated quad overlay.
- Physical A4 paper (portrait & landscape, dark & light desk): Calibration->AR scale parity, 10mm alignment ticks, `LOCKED` drift alert, `TRACKING` smoothing, `LOST` occlusion.
- `Any Subject` (`Face`/`Any` switch, brush erase, Canny/contrast/3-tone) on real camera/gallery photos & physical A4.
- Android `WebView` MediaPipe latency, `expo-sqlite` + `File` persistence across restart, `Copy alignment report`.

## BLOCKED ON ME
- Install standalone APK onto Android phone (`apps\mobile\android\app\build\outputs\apk\release\app-release.apk`).
- Follow `docs/PHONE_TEST.md`, open `Settings > Diagnostics` (`Copy report`) + `AR Canvas > 🐞` (`Copy align`), and paste reports here.

## NEXT 3 TASKS
1. Install `app-release.apk` on Android phone and execute `docs/PHONE_TEST.md`.
2. Paste `Diagnostics` + `Copy alignment report` telemetry here to verify `>= 15 fps`, `< 100 ms` lag, and `< 0.5 px` fit.
3. Add consented real photos to `docs/eval/samples/` and run `node scripts/eval-real-samples.js`.
