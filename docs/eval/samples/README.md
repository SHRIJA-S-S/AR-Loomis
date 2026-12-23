# Real Portrait Evaluation Samples (`docs/eval/samples/`)

Place **consented real portrait photos** (`.jpg`, `.jpeg`) in this folder to evaluate Forma's on-device pipelines against authentic real-world photography instead of synthetic landmark/pixel fixtures.

## Privacy & Consent Notice
- Only add portraits for which you have explicit permission to test locally.
- Files in `docs/eval/samples/*.jpg` / `*.jpeg` are processed strictly offline.

## How to Run Evaluation on Real Samples
1. Copy `.jpg` / `.jpeg` portraits into `docs/eval/samples/`.
2. Run either:
   - Offline core geometry + Canny + YCbCr fallback check:
     ```bash
     npm test --workspace=packages/loomis-core
     ```
   - Or full offline **MediaPipe Face Landmarker + Canny + Loomis Steps 1–5** runner via Edge/Chromium headless:
     ```bash
     node scripts/eval-real-samples.js
     ```
3. Results are written to `docs/eval/evaluation_report.json` and `docs/eval/README.md`.

