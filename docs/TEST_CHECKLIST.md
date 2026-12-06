# Forma (AR-Loomis) Manual QA & Flow Test Checklist

Verify every flow on physical Android hardware (or emulator with virtual camera) and check off before release.

| # | Screen / Flow | Steps to Verify | Expected Result | Desktop/Web Result | Android Hardware Result |
|---|---|---|---|---|---|
| 1 | **Splash** (`/`) | Launch app | Shows Forma geometric Loomis sphere, transitions cleanly to `/login` after ~1.8s or on tap of `Get Started`. | Verified | UNVERIFIED |
| 2 | **Login** (`/login`) | Tap `Continue as Guest` | Navigates to `/home` (`router.replace`), pressing Android back exits app rather than returning to Login. | Verified | UNVERIFIED |
| 3 | **Home** (`/home`) | View presets & gallery count | Shows active preset highlight, gallery count updates automatically via `useFocusEffect` when returning from Gallery/AR Canvas. | Verified | UNVERIFIED |
| 4 | **Capture: Consent & Permissions** (`/capture`) | First visit consent + Camera/Gallery permission deny | Displays on-device consent notice once; handles camera/library denial with friendly message + `Open Settings` when `canAskAgain=false`. | Verified (consent + picker UI) | UNVERIFIED (Android permissions modal) |
| 5 | **Capture: Portrait Analysis** (`/capture`) | Select photo via camera or gallery | Logs `[Forma FaceDetection] detectorType=mediapipe` if offline MediaPipe succeeds, or shows explicit `Fallback detector (YCbCr heuristic)` banner if MediaPipe unavailable. | Verified (`detectorType` logging & UI banner) | UNVERIFIED |
| 6 | **Capture: Error States** (`/capture`) | Test Dark Photo / No Face / Multi-Face | Displays non-crashing banner and disables `Next: Select Mode` until valid subject selected. | Verified | UNVERIFIED |
| 7 | **Mode** (`/mode`) | Switch `Loomis Steps (1-5)`, `Edge Outline`, `Combined`, Detail Slider | Preserves alignment across steps 1–5; aspect ratio matches photo; Canny detail slider adjusts edges without crash. | Verified | UNVERIFIED |
| 8 | **Calibrate** (`/calibrate`) | Frame A4 paper on desk, tap `Auto Scan`, drag corners, tap `Manual 4-Tap`, tap `Lock Calibration` | Continuous AF (`autofocus="off"`) active during calibration; 4 corners snap/drag; `Lock Calibration` computes homography & pushes `/ar-canvas` while unmounting Calibrate's camera handle cleanly. | Verified (UI + manual 4-tap + H solve) | UNVERIFIED (real camera frame scan) |
| 9 | **AR Canvas: Camera & Telemetry** (`/ar-canvas`) | Inspect HUD, toggle `AF: Lock` <-> `AF: Auto`, occlude corners, tilt paper | Lines render **strictly on phone screen** over camera preview. Screen stays awake (`expo-keep-awake`), orientation locked portrait, `animateShutter=false` + `shutterSound=false`. Telemetry shows FPS & ms breakdown. | Verified (UI + telemetry HUD + controls) | UNVERIFIED (hardware `takePictureAsync` latency & AF lock behavior) |
| 10 | **AR Canvas: Save -> Gallery** (`/ar-canvas` -> `/gallery`) | Tap `Save Drawing`, navigate back/Exit -> `Saved Gallery` | Drawing card appears in Gallery with title, timestamp, mode, image thumbnail, persists across restart. | Verified | UNVERIFIED (SQLite + APK disk persistence across cold kill) |
| 11 | **Settings: Delete All My Data** (`/settings` -> `/gallery` -> `/capture`) | Tap `Delete All My Data`, verify Gallery and Capture | Deletes disk files in `forma_drawings/`, clears SQLite + AsyncStorage, resets consent flag, resets in-memory `appState`. Gallery shows empty state; Capture shows Consent banner again. | Verified | UNVERIFIED |
| 12 | **Dev Debug Screen** (`/debug`) | Open from Home/AR Canvas in `__DEV__` | Shows landmarks overlay, detected quad vertices, warped 4x4 homography grid, 3x3 matrix readout, and detector status. | Verified | UNVERIFIED |

