# Forma (AR-Loomis) Status

## RUNS
- `npm test --workspace=packages/loomis-core`: 15/15 suites, 83/83 tests pass (Hartley DLT, 4-stage coords, state machine, Any Subject 4 steps).
- `npx tsc --noEmit --project apps/mobile/tsconfig.json`: 0 errors.
- `npx expo export --platform web --clear` + `verify-app.js`: full flow + Phase A alignment + Phase C Any Subject + UI polish pass, `0` page errors, `0` external requests (`CONSOLE INFO` TFLite XNNPACK log only).
- Visual screenshot audit (`screenshots/01`–`26`): verified Home, Capture docked CTA + Any Subject sample, Mode guided 4-step & Loomis 1-5 calibration CTA, Calibrate corner handle & banner clearance (`TL/TR` + `A4 Land/Port`), AR Canvas non-wrapping HUD & toast clearance (`bottom: 350`), Gallery `Open Study →` reopen flow.
- Paper Debug HUD (`16b`, `18b`): Dark Desk 97% (8ms) & Light Desk 95% (5ms), `ReprojErr: 0.000px`.
- Diagnostics self-test (`25`): `Detector: mediapipe (bridge=ready, loadMs=611)`, `Copy report` (17 lines <= 40, no PII/photos).
- Dev Client APK (`apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`, 105,789,438 B): built prior to this UI pass (`targetSdkVersion='36'` verified earlier; rebuild needed to include today's JS/UI changes natively unless loading via Metro `--dev-client`).

## BROKEN
- `npx expo-doctor` (prior run): 19/20 (7 SDK minor/patch bumps published upstream).
- Live VisionCamera >= 15 fps / < 100 ms & physical A4 alignment UNVERIFIED without an Android phone.

## UNVERIFIED (Needs Physical Android Phone)
- Running Dev Client (`npx expo start --dev-client --lan`) or rebuilding APK with latest UI edits.
- Real-time VisionCamera worklet FPS (`>= 15 fps`), lag (`< 100 ms`), and Reanimated quad overlay.
- Physical A4 paper (portrait & landscape, dark & light desk): Calibration->AR scale parity, 10mm alignment ticks, `LOCKED` drift alert, `TRACKING` smoothing, `LOST` occlusion.
- `Any Subject` (`Face`/`Any` switch, brush erase, Canny/contrast/3-tone) on real camera/gallery photos & physical A4.
- Android `WebView` MediaPipe latency, `expo-sqlite` + `File` persistence across restart, `Copy alignment report`.

## BLOCKED ON ME
- Install Dev Client APK (`adb install -r apps\mobile\android\app\build\outputs\apk\debug\app-debug.apk`) and run `cd apps/mobile && npx expo start --dev-client --lan`.
- Follow `docs/PHONE_TEST.md`, open `Settings > Diagnostics` (`Copy report`) + `AR Canvas > 🐞` (`Copy align`), and paste reports here.

## NEXT 3 TASKS
1. Run `app-debug.apk` connected to Metro `--dev-client --lan` and execute `docs/PHONE_TEST.md`.
2. Paste `Diagnostics` + `Copy alignment report` telemetry here to verify `>= 15 fps`, `< 100 ms` lag, and `< 0.5 px` fit.
3. Evaluate `node scripts/eval-real-samples.js` on real consented portraits and tune thresholds from phone telemetry.
