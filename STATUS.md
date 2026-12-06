# Forma (AR-Loomis) Status

## RUNS
- `npx expo-doctor` (apps/mobile): 20/20 checks passed (SDK 58.1.1, RN 0.88.1).
- `npm run test:coverage --workspace=packages/loomis-core`: 13/13 suites, 73/73 tests pass (100% geometry, 98.78% homography, 91.97% steps, 89.77% paperDetector).
- `npx tsc --noEmit --project apps/mobile/tsconfig.json`: 0 errors.
- `npx expo export --platform web --clear` + `verify-app.js`: Splash->Login->Home->Capture->Mode->Calibrate->AR Canvas->Gallery->Settings->Wipe, 0 errors, 0 external requests.
- Paper AR Debug View (`16b_calibrate_debug_dark.png`, `16c_calibrate_debug_light.png`, `18b_ar_canvas_debug.png`): Dark Desk 97% conf (10-17ms) & Light Desk 95% conf (4-8ms).
- Offline MediaPipe WASM in Edge: `detectorType="mediapipe"`, 478 landmarks in 114ms, 5 Loomis steps, 0 HTTP requests.
- Release APK (`apps/mobile/android/app/build/outputs/apk/release/app-release.apk`, 48,091,037 B): `aapt dump badging` & merged manifest prove `targetSdkVersion='36'`.

## BROKEN
- None observed in Jest, TypeScript, Web export/walkthrough, or APK build.
- Production web export shows `__DEV__` guard on `/debug` (must use `expo start` dev mode to open `/debug` UI).
- Unity AndroidPlayer SDK tops out at `android-36`, so Expo 58's `minCompileSdk=37` AAR metadata check was overridden in Gradle while preserving `targetSdkVersion=36`.

## UNVERIFIED (Needs Physical Android Device)
- Live phone run via Expo Go SDK 58 or `app-release.apk`.
- Physical `CameraView` `takePictureAsync` latency, `cameraMapping.ts` sensor rotation/crop, real A4 quad detection on dark/light desks, autofocus lock, and Paper Lost state.
- Physical touch responsiveness of Manual 4-Tap handles + 2.5x magnifier loupe.
- Native WebView MediaPipe inference (`detectorType=mediapipe`), Android permission prompts, `expo-keep-awake`, SQLite+disk persistence across cold restart, and Maestro smoke flow.
- Real portrait photo evaluation (`docs/eval/` 10-portrait suite is SYNTHETIC; `docs/eval/samples/` is empty).

## BLOCKED ON ME
- Connect Android phone via USB (`adb devices`) and install `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`, or scan QR in Expo Go (SDK 58).
- Open `🐞` Debug View in Calibrate / AR Canvas over real A4 paper (dark & light desk) and report failure reason or ms/frame.
- Optionally place consented test portraits in `docs/eval/samples/` and run `node scripts/eval-real-samples.js`.

## NEXT 3 TASKS
1. Run on Android hardware and inspect `🐞` Paper Debug View + `Manual 4-Tap` + `H Locked` over real white A4 paper (dark & light desk).
2. Verify MediaPipe WebView `detectorType=mediapipe`, permission flows, save->restart->gallery, and `Delete all my data` on device.
3. Benchmark on-device `takePictureAsync` time; switch to `react-native-vision-camera` JSI frame processor in dev build if >150ms.
