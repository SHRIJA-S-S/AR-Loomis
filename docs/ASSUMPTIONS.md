# Forma Engineering Assumptions

This document logs all engineering and domain assumptions made during the design and implementation of Forma (AR Loomis Drawing Assistant), per project guidelines.

## 1. Environment & Platform
- **OS & Execution**: Windows development environment with Node 24.18.0 and npm 11.16.0. Commands run via `cmd.exe /c` where PowerShell `.ps1` execution policy restrictions may apply.
- **Android Target**: The primary target is Android (Expo SDK 52, React Native 0.76+), with web preview capability supported for rapid verification, testing, and screenshots when Android hardware/emulator is not attached to the host.
- **Pure Offline (Zero Network)**: No external APIs, telemetries, cloud storage, or network calls are used anywhere in the application. All computation (landmarks, Loomis geometry, edge generation, homography, SQLite database) runs strictly locally on the user's device.

## 2. Landmark Detection & On-Device Processing
- **Normalized Coordinates**: All facial landmarks and generated Loomis vector layers are normalized to `[0, 1]` relative to the input image bounding box `(width, height)`. This allows invariant scaling, responsive screen rendering, and homography warping regardless of screen density.
- **Standard 68-Point Landmark Model**: The landmark detector interface adheres to standard facial landmark topologies (jawline [0..16], eyebrows [17..26], nose bridge & base [27..35], eyes [36..47], mouth [48..67]) compatible with on-device models (e.g. MediaPipe Face Mesh / dlib 68).
- **Quality Check Heuristics**:
  - *No-face*: Detector returns 0 detected faces.
  - *Multi-face*: Detector returns > 1 faces (app requests a single subject portrait).
  - *Dark photo*: Average luminance across the face region is below a normalized threshold (< 0.20 or 50/255).
- **Mocks & Fast Path**: `LandmarkDetector` and `PaperDetector` are interfaced to allow deterministic testing and mocking with realistic fixtures while providing robust on-device implementations.

## 3. Loomis 5-Step Head Construction
Andrew Loomis's classical head construction consists of:
1. **Step 1 - Cranium Circle**: A circle representing the cranial sphere, centered at the cranium center (calculated above the brow line based on head width and eye spacing).
2. **Step 2 - Side Cuts**: The sides of the spherical cranium are cut off flat at approximately 1/6th of the head width on each side, yielding an oval/ellipse representing the temple plane.
3. **Step 3 - Center & Brow Lines**: The sagittal centerline (line of symmetry) from top of skull through nose to chin, and the brow line arc traversing perpendicular across the face.
4. **Step 4 - The Thirds**: Dividing the face into equal proportional thirds: Hairline to Brow line, Brow line to Nose base, and Nose base to Chin.
5. **Step 5 - Jaw & Cheekbones**: Connecting the zygomatic arch (cheekbone width) down through the gonial angles (jaw corners) to the menton (chin line).

## 4. Paper Detection, Homography, and AR Canvas
- **Paper Target**: Standard A4 paper format has an aspect ratio of 1 : √2 (approximately 1 : 1.4142, or 210mm × 297mm).
- **Homography Solver**: A Direct Linear Transformation (DLT) algorithm solves the 3x3 projective transformation matrix $H$ mapping target paper coordinates to live camera pixel coordinates from 4 corresponding corner points.
- **Corner Detection & Fallback**: The live camera provides automatic paper quad detection (via edge/contour tracking) and a manual 4-tap corner fallback (Top-Left, Top-Right, Bottom-Right, Bottom-Left) if lighting or background makes auto-detection ambiguous.
- **Drift Alert**: If the Euclidean distance between any calibrated corner and its newly tracked position exceeds a defined threshold (e.g. 5% of screen width), a drift alert triggers to warn the artist to realign or recalibrate.
- **Screen-Space AR**: All guidelines and overlay strokes are rendered strictly on the phone screen over the camera stream (the artist looks through the phone screen to trace or measure onto their real paper).

## 5. Storage & Privacy
- **Local SQLite**: User drawings, snapshots, and canvas settings are stored in an on-device SQLite database (`forma.db`).
- **Data Deletion**: Settings includes a one-click "Delete all my data" option that purges all database tables, clears AsyncStorage, and resets the first-run consent state.
- **Consent Banner**: On first image pick/capture, a clear one-line privacy banner confirms: *"Forma processes all photos and landmarks 100% locally on your device. No data or images are ever uploaded to a server."*

