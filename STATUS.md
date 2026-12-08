# Forma (AR-Loomis) Status

## RUNS
- `npx expo-doctor` (apps/mobile): 20/20 checks passed (SDK 58.1.1, RN 0.88.1, `expo-clipboard`).
- `npm test --workspace=packages/loomis-core`: 13/13 suites, 74/74 tests pass (incl. EXIF double-rotation guard in `cameraMapping.test.ts`).
- `npx tsc --noEmit --project apps/mobile/tsconfig.json`: 0 errors.
- `npx expo export --platform web --clear` + `verify-app.js`: full flow + Diagnostics self-test, `0` page errors, `0` external requests (`screenshots/`).
- Settings > Diagnostics (`25_settings_diagnostics.png`): `Detector: mediapipe (bridge=ready, loadMs=1014)`, `decode=2ms`, `paperDetect=12ms`, SQLite/File fallback PASS, `Copy report` (17 lines <= 40, no PII/photos).
- Calibrate & AR Canvas (`16b`, `18b`): matching full-screen `412x892` preview box (`1:1`), `Copy debug` copies 20-frame history (`✓ Copied 3 debug frame(s)`), Dark Desk 97% (9ms) & Light Desk 95% (2ms).
- Release APK built before Diagnostics edit (`1a1ffd2`, 48,091,037 B): `aapt` + manifest prove `targetSdkVersion='36'`; rebuild Gradle for APK with Diagnostics screen.

## BROKEN
- None known on Jest, TypeScript, Web export/walkthrough, or Diagnostics report generation.
- Emscripten WASM prints `INFO: Created TensorFlow Lite XNNPACK delegate for CPU.` to `console.error` when MediaPipe initializes cleanly.

## UNVERIFIED (Needs Physical Android Phone)
- Physical phone launch (Expo Go SDK 58 or rebuilt release APK).
- Real `CameraView` `takePictureAsync` (avg of 10), physical sensor EXIF/orientation (`resolveEffectiveExifOrientation`), dark/light A4 desk auto-detect, `Manual 4-Tap`, autofocus lock, and `"Paper lost"` occlusion.
- On-device Android `WebView` MediaPipe inference (`detectorType=mediapipe`), `expo-sqlite` + `File` write/read self-tests, camera permissions, and persisted drawing reload after app kill.
- Clipboard copy (`expo-clipboard`) and manual checklist persistence across app restarts on Android hardware.
- Real portrait diversity eval (`docs/eval/samples/` is empty; `docs/eval/` 10-portrait suite is SYNTHETIC).

## BLOCKED ON ME
- Open Expo Go (SDK 58) on your phone -> `Settings > Diagnostics` -> tap `▶ Run self-test`, tick `Test checklist`, tap `📋 Copy report`, and paste the text here.
- Also test real A4 desk calibration in `Calibrate` / `AR Canvas`, tap `🐞` -> `📋 Copy debug`, and paste the 20-frame debug text here.
- If delivering a standalone APK including Diagnostics, rebuild `apps/mobile/android` (`gradlew.bat assembleRelease`).

## NEXT 3 TASKS
1. Run `Settings > Diagnostics` + `Copy report` and `Calibrate/AR Canvas` `Copy debug` on physical phone via Expo Go.
2. Inspect user-pasted `Diagnostics` + 20-frame `Copy debug` text to tune real phone camera rotation, crop, or paper thresholds if needed.
3. Rebuild Android release APK once phone diagnostics pass and push `master` to `origin`.
