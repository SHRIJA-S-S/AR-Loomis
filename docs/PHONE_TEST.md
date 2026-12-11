# Forma Phone Verification Script (`docs/PHONE_TEST.md`)

Run this checklist on a physical Android phone mounted 25–35 cm above a flat white A4 sheet (portrait and landscape) over both a dark desk and a light desk.

## 1. Phase A — Lock, State Machine & Alignment Test Pattern
1. **Calibrate → AR Canvas Parity:** Align corners in **Calibrate** (auto-scan or **Manual 4-Tap** + magnifier), then tap **Lock Calibration & Launch AR Canvas**. Confirm zero sudden scale jump or vertical shift on transition.
2. **Alignment Test Pattern (`📐`):** Tap `📐` in the top AR Canvas HUD:
   - Confirm the green outer A4 border sits flush along the real paper edges.
   - Confirm **10 mm ticks** along all 4 borders match a physical ruler/edge ticks, and the cyan center cross meets the center of the sheet.
   - Confirm the HUD readout shows **`reproj < 0.50 px`**, live **`fps`**, and **`lag (ms)`**.
3. **State Machine (`SCANNING > CANDIDATE > TRACKING <-> LOCKED > LOST`):**
   - Start in **`LOCKED`** (tripod mode): tilt or shift the paper slightly -> overlay stays frozen and **Drift Alert Banner** appears when corner displacement exceeds `7%` of paper diagonal.
   - Tap **`Follow paper`**: state switches to **`CANDIDATE` → `TRACKING`** and overlay smoothly follows gentle paper/phone motion without jittery spikes.
   - Place a hand over 1–2 corners of the A4 sheet for ~2 seconds: state switches to **`LOST`** (`Paper Lost` banner appears) while holding the last good homography steady; remove hand -> returns cleanly to `TRACKING`.
   - Tap **`Lock`** to re-freeze homography in tripod mode.
4. **Portrait & Landscape A4:** Rotate A4 sheet 90° (landscape) with phone held portrait; re-calibrate/follow and verify **Orient: landscape (`297×210 mm`)** locks without squashing the overlay.
5. **Copy Report:** Tap `🐞` → **`Copy align`** (or `📐 Align Report`) and paste the 4-stage corner coordinates, transitions, fps, lag, and reprojection error for analysis.

## 2. Phase B — Worklet Real-Time vs Slow Mode (Expo Go)
- **Dev Client APK (`Worklet RT` badge in HUD):** Verify HUD stays **`>= 15 fps`** and **`lag < 100 ms`**.
- **Expo Go (`Slow mode (Expo Go)` badge in HUD):** Verify snapshot tracking works safely without crashes; use **`Follow paper`** sparingly or stay in **`LOCKED`** (tripod mode) if `takePictureAsync` is slow.

## 3. Phase C — Non-Face ("Any Subject") Pipeline
1. Open **Capture** and pick a non-face photo (e.g., mug, shoe, still life, landscape).
   - If **Face (Loomis)** fails with `No face detected`, tap **`Switch to Any subject instead`**.
2. On **Any Subject Guide**:
   - Step through **1. Grid & Bounding Box**, **2. Simple Block-in Shapes**, **3. Detailed Outline**, and **4. 3-Tone Value Map**.
   - Test **Grid N×N** (`3×3`..`8×8`), **Edge Detail**, **Contrast**, **Saliency Clutter Mask**, and drag with **✏️ Brush Erase** over background clutter.
3. Proceed through **Calibrate → AR Canvas** and verify all 4 steps render cleanly inside A4 with a 10 mm margin, `Scale/Nudge (mm)` (`±5mm`), and **Save Drawing → Gallery → Reload**.
