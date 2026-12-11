# Forma (AR-Loomis) Status

## RUNS
- `npm run build && npm test --workspace=packages/loomis-core`: 15/15 suites, 83/83 tests pass (90.32% line coverage; Hartley DLT < 0.5px reproj, 4-stage coordinate pipeline, AR state machine, Any Subject 4 steps).
- `npx tsc --noEmit --project apps/mobile/tsconfig.json`: 0 errors.
- `npx expo export --platform web --clear` + `verify-app.js`: full flow + Phase A Alignment Pattern (`18c`) + Phase C Any Subject (`26`) + Diagnostics (`25`), `0` page errors, `0` external requests.
- Paper Debug HUD (`16b`, `18b`): 4-stage coords (`SnapPx->UpPx->PrevPx->ScrDp`), `ReprojErr: 0.000px`, Dark Desk 97% (18ms) & Light Desk 95% (9ms).
- Diagnostics self-test (`25`): `Detector: mediapipe (bridge=ready, loadMs=1311)`, `Copy report` (17 lines <= 40, no PII/photos).
- Dev Client APK (`apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`, 105,789,438 B): built with JDK 17 + VisionCamera v4 + resize-plugin + worklets-core + dev-client; `aapt` & manifest prove `targetSdkVersion='36'`.

## BROKEN
- `npx expo-doctor`: 19/20 (7 Expo SDK 58 minor/patch bumps published upstream since lock).
- Live VisionCamera >= 15 fps / < 100 ms target & physical A4 alignment UNTESTED until run on phone.

## UNVERIFIED (Needs Physical Android Phone)
- Installing & running Dev Client APK (`app-debug.apk`) or Expo Go (`Slow mode`).
- Real-time VisionCamera worklet FPS (`>= 15 fps`), lag (`< 100 ms`), and Reanimated quad overlay.
- Real A4 sheet (portrait & landscape, dark & light desk): Calibration->AR scale parity, 10mm alignment ticks, `LOCKED` drift alert, `TRACKING` smoothing/outlier rejection, and `LOST` hand-occlusion.
- Non-face `Any Subject` (`Face`/`Any` switch, brush erase, Canny/contrast/3-tone) on real camera/gallery photos & physical A4.
- Android `WebView` MediaPipe inference, `expo-sqlite` + `File` persistence across restart, `Copy alignment report`.

## BLOCKED ON ME
- Install Dev Client APK (`adb install -r apps\mobile\android\app\build\outputs\apk\debug\app-debug.apk`) or copy APK to phone, then start Metro (`cd apps/mobile && npx expo start --dev-client --lan`).
- Follow `docs/PHONE_TEST.md`, open `Settings > Diagnostics` (`Copy report`) + `AR Canvas > 🐞` (`Copy align`), and paste reports here.

## NEXT 3 TASKS
1. Install `app-debug.apk` on Android phone and run `docs/PHONE_TEST.md` (Portrait + Landscape A4, Dark + Light desk).
2. Paste `Diagnostics` + `Copy alignment report` telemetry here to verify `>= 15 fps`, `< 100 ms` lag, and `< 0.5 px` corner fit.
3. Run `node scripts/eval-real-samples.js` with consented portraits and tune Any Subject / VisionCamera thresholds from phone logs.
