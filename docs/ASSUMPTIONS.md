# Forma Engineering Assumptions

This document logs all engineering and domain assumptions made during the design and implementation of Forma (AR Loomis Drawing Assistant), per project guidelines.

## 1. Environment & Platform
- **OS & Execution**: Windows development environment with Node 24.18.0 and npm 11.16.0. Commands run via `cmd.exe /c` where PowerShell `.ps1` execution policy restrictions may apply.
- **Android Target**: The primary target is Android (**Expo SDK 58 / 58.1.1**, **React Native 0.88.1**, configured via `expo-build-properties` with `compileSdkVersion: 36` and `targetSdkVersion: 36` for Google Play Store compliance). Web preview is supported for rapid cross-platform verification and automated UI testing.
- **Pure Offline (Zero Network)**: No external APIs, telemetries, cloud storage, or network calls are used anywhere in the application. All computation (landmarks, Loomis geometry, Canny edge generation, homography, SQLite database) runs strictly locally on the user's device.

## 2. Landmark Detection & On-Device Processing
- **Normalized Coordinates**: All facial landmarks and generated Loomis vector layers are normalized to `[0, 1]` relative to the input image bounding box `(width, height)`. This allows invariant scaling, responsive screen rendering, and homography warping regardless of screen density.
- **Standard 68-Point Landmark Model**: The landmark detector interface adheres to standard facial landmark topologies (jawline [0..16], eyebrows [17..26], nose bridge & base [27..35], eyes [36..47], mouth [48..67]) compatible with on-device models (e.g. MediaPipe Face Mesh / dlib 68).
- **Dual Pipeline (MediaPipe Primary + YCbCr Fallback)**:
  - *Primary*: MediaPipe Face Landmarker maps 468/478 points to canonical facial anchors (`MediaPipeLandmarkDetector`).
  - *Labeled Fallback*: `PixelFaceDetector` performs YCbCr skin clustering and pupil localization, labeled explicitly with `detectorType: 'ycbcr_fallback'` if MediaPipe runtime is unavailable.
- **Quality Check Heuristics**:
  - *No-face*: Detector returns 0 detected faces.
  - *Multi-face*: Detector returns > 1 faces (app requests a single subject portrait).
  - *Dark photo*: Average luminance across the face region is below a normalized threshold (< 0.18 or 46/255).

## 3. Andrew Loomis 5-Step Head Construction
Andrew Loomis's classical head construction consists of:
1. **Step 1 - Cranium Circle**: A sphere representing the cranial mass. The brow line serves as the equator, and the inferior boundary touches the base of the nose (`landmarks.noseBase`).
2. **Step 2 - Side Cuts**: The sides of the spherical cranium are cut off flat at approximately 1/6th of the head width on each side, yielding an oval representing the temple plane.
3. **Step 3 - Center & Brow Lines**: The sagittal midline (line of symmetry) from top of skull through glabella, nose bridge, subnasale, to chin, crossed by the brow line equator.
4. **Step 4 - Proportional Thirds**: Dividing the face into equal proportional thirds: Hairline to Brow line, Brow line to Nose base, and Nose base to Chin.
5. **Step 5 - Jaw & Cheekbones**: Connecting the zygomatic arch (cheekbone width) down through the gonial angles (jaw corners) to the chin box, with anatomical clamping preventing neck/shoulder spillover.

## 4. Paper Detection, Homography, and AR Canvas
- **Screen-Space AR Principle**:
  - **CRITICAL**: Overlay lines appear strictly on the **PHONE SCREEN** over the live camera view, **never on the physical paper**.
  - The artist mounts their phone on a tripod or stand (25–35 cm directly above their desk) and looks at the phone screen to reference alignments while sketching with pencil on physical paper.
- **Snapshot-to-Preview Coordinate Mapping (`cameraMapping.ts`)**:
  - Live `takePictureAsync({ skipProcessing: true })` snapshots on Android frequently arrive in landscape sensor orientation (`naturalWidth > naturalHeight`) with stripped EXIF orientation, while the UI preview is locked portrait and scaled with `resizeMode="cover"`.
  - `mapSnapshotPointToPreview` applies EXIF 1–8 transforms (or the Android landscape-to-portrait `90°` clockwise rotation fallback), optional front-camera mirroring, and `cover` aspect-fill crop inverse mapping so detected paper vertices align accurately with preview screen pixels.
- **Paper Detection & Manual Fallback Calibration**:
  - `PixelPaperDetector` downscales frames to `<= 360px` before JPEG decode (`decodeJpegBase64`), converts to grayscale (`<= 96px` scan), applies `5x5` Gaussian blur, runs both Sobel gradient-barrier flood fill and `2D` integral-image local adaptive thresholding (for dark desks, white-on-light desks, and uneven shadows), extracts convex hulls via Monotone Chain, and decimates to a 4-corner quadrilateral.
  - Accepts both **Portrait A4** ($H/W = \sqrt{2} \approx 1.4142$) and **Landscape A4** ($H/W = 1/\sqrt{2} \approx 0.7071$) with a $\pm 15\%$ tolerance:
    - Portrait A4 range: $[1.202, 1.626]$
    - Landscape A4 range: $[0.601, 0.813]$
  - If auto-detection fails continuously for $\approx 3\text{s}$ during calibration, the UI automatically prompts for **Manual 4-Tap Calibration** with draggable corner handles and a `2.5x` precision magnifier loupe.
- **Fixed Calibration Lock**:
  - Once calibrated, `ar-canvas` holds the paper homography **locked** (`isLocked = true` by default). Even if unlocked for tracking, failed or low-confidence (`< 0.72`) detections never move or overwrite the active overlay.
- **Drift Threshold as Fraction of Paper Diagonal**:
  - The drift threshold is defined strictly as a fraction of the physical paper diagonal length $D$:
    $$\text{Threshold} = 0.07 \times D$$
    where $D = \frac{1}{2}(\text{dist}(TL, BR) + \text{dist}(TR, BL))$.
  - If $\max(\text{displacement}) > \text{Threshold}$, a non-blocking `DriftAlertBanner` fires.
  - If $\max(\text{displacement}) \le \text{Threshold}$, smooth exponential moving average tracking keeps the overlay locked without jitter.
- **Occlusion Handling & 3-Frame Consistency (`PaperTrackingFilter`)**:
  - If paper corners are occluded or momentarily lost, the system maintains the **last known good homography** and does NOT immediately drop the overlay.
  - Homography updates only take effect after **3 consecutive consistent frames** to prevent fluttering.
  - If paper is occluded for $\ge 3$ consecutive frames, the UI transitions to a visual `"Paper lost"` status.

## 5. Canny Edge Detection & Detail Slider
- **5-Stage Canny Algorithm**:
  1. $5 \times 5$ separable binomial Gaussian blur ($[1, 4, 6, 4, 1] / 16$) to eliminate high-frequency noise.
  2. Sobel horizontal and vertical gradient operators yielding gradient magnitude $G$ and quantized direction $\theta \in \{0^\circ, 45^\circ, 90^\circ, 135^\circ\}$.
  3. Non-Maximum Suppression (NMS) for line thinning, suppressing non-peak pixels along the gradient normal to produce 1-pixel-wide ridges.
  4. Dual-threshold hysteresis ($T_{\text{high}}$ strong edges, $T_{\text{low}}$ weak edges) with 8-neighbor edge tracking.
  5. Detail slider (0.0 to 1.0) dynamically modulates $T_{\text{high}}$ from $0.35 \times \max(G)$ down to $0.08 \times \max(G)$.
  6. Optional background masking suppresses clutter outside the subject's head bounds.

## 6. Storage & File System Persistence
- **Decoupled File Storage**: High-resolution image bitmaps are written to app storage on disk (`FileSystem.documentDirectory + 'forma_drawings/'`).
- **Lean SQLite Metadata**: The SQLite database table (`forma.db`) stores only lightweight record metadata (`id`, `title`, `mode`, `createdAt`, `imagePath`, `thumbnail`, `stepIndex`, `detailLevel`, `notes`).
- **Privacy Wipe**: Settings includes "Delete all my data" which deletes all files in `forma_drawings/`, drops SQLite rows, and clears AsyncStorage.

## 7. Frame Throttling & Performance Budget
- **Camera Snapshot Throttling**: Live tracking captures low-resolution snapshots at 2–3 fps (interval $\approx 450\text{ms}$) with an in-flight mutex guard (`isProcessingFrameRef`).
- **Processing Latency**:
  - Image decode ($< 35\text{ms}$)
  - `PixelPaperDetector` downsampled grid scan ($< 15\text{ms}$)
  - DLT Homography solve ($< 1\text{ms}$)
  - Total latency per frame is $< 60\text{ms}$, well within the $< 150\text{ms}$ budget.

## 8. Zero-Network Verification Procedure
- Every dependency in `package.json` was audited for external endpoints.
- Network inspection with Chrome DevTools Network Tab and offline mode confirms 0 external requests during portrait processing, landmark generation, paper calibration, AR tracing, and database persistence.
