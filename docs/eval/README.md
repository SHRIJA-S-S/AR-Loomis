# Forma — Geometry & Edge Evaluation Report

> **HONESTY NOTICE**: The 10-case table below exercises **SYNTHETIC** parametric landmark topologies (`makeSyntheticLandmarks`) to test Loomis geometric invariants (`buildLoomisSteps`). It does **not** use real camera photographs. For real face-landmark inference accuracy, add consented `.jpg`/`.jpeg` photos to `docs/eval/samples/` and run `node scripts/eval-real-samples.js` (or `npm test --workspace=packages/loomis-core`).

## 1. SYNTHETIC Landmark Stress Suite (10 Parametric Topologies)

| ID | Synthetic Topology | Tilt | Sphere | Midline | Thirds | Jaw Clamp | Status |
|---|---|---|---|---|---|---|---|
| `synth_01_fair_frontal` | [SYNTHETIC] Balanced Frontal Proportions | 0° | PASS | PASS | PASS | PASS | PASS_SYNTHETIC |
| `synth_02_deep_melanin_tilt` | [SYNTHETIC] +14° Roll Tilt Fixture | 14° | PASS | PASS | PASS | PASS | PASS_SYNTHETIC |
| `synth_03_glasses_square_jaw` | [SYNTHETIC] Wide Square Jaw Fixture | -3° | PASS | PASS | PASS | PASS | PASS_SYNTHETIC |
| `synth_04_heavy_beard` | [SYNTHETIC] Elongated Jaw / Beard Bounds Fixture | 2° | PASS | PASS | PASS | PASS | PASS_SYNTHETIC |
| `synth_05_long_hair_bangs` | [SYNTHETIC] Lowered Brow / High Cranium Fixture | -5° | PASS | PASS | PASS | PASS | PASS_SYNTHETIC |
| `synth_06_wide_zygomatic_tilt` | [SYNTHETIC] Wide Zygomatic Arch +6° Tilt | 6° | PASS | PASS | PASS | PASS | PASS_SYNTHETIC |
| `synth_07_lower_subnasale` | [SYNTHETIC] Longer Midface Fixture | -2° | PASS | PASS | PASS | PASS | PASS_SYNTHETIC |
| `synth_08_side_tilt_8deg` | [SYNTHETIC] Offset Centerline +8° Tilt | 8° | PASS | PASS | PASS | PASS | PASS_SYNTHETIC |
| `synth_09_leptoprosopic` | [SYNTHETIC] Narrow Leptoprosopic Face Fixture | -4° | PASS | PASS | PASS | PASS | PASS_SYNTHETIC |
| `synth_10_compact_chin` | [SYNTHETIC] Compact Chin / Large Cranium Fixture | 3° | PASS | PASS | PASS | PASS | PASS_SYNTHETIC |

## 2. Consented Real Portrait Samples (`docs/eval/samples/`)

No `.jpg`/`.jpeg` photos found in `docs/eval/samples/` during this run (`0` real photos evaluated).
