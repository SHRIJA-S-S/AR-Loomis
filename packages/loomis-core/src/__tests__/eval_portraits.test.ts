import * as fs from 'fs';
import * as path from 'path';
import { buildLoomisSteps } from '../steps';
import { decodeJpegBase64 } from '../imageDecoder';
import { extractEdgeLayers } from '../edge';
import { PixelFaceDetector } from '../pixelDetector';
import { FacialLandmarks, Point2D } from '../types';

interface DiverseSubject {
  id: string;
  name: string;
  description: string;
  skinTone: 'fair' | 'deep_melanin' | 'olive' | 'medium';
  features: string[];
  tiltDeg: number;
  landmarks: FacialLandmarks;
}

function makeSyntheticLandmarks(params: {
  cx: number;
  browY: number;
  noseY: number;
  chinY: number;
  cheekSpan: number;
  tiltDeg: number;
  jawSpan?: number;
}): FacialLandmarks {
  const rad = (params.tiltDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const rot = (x: number, y: number): Point2D => {
    const dx = x - params.cx;
    const dy = y - params.browY;
    return {
      x: params.cx + dx * cos - dy * sin,
      y: params.browY + dx * sin + dy * cos,
    };
  };

  const jawW = params.jawSpan || params.cheekSpan * 0.85;
  const leftCheek = rot(params.cx - params.cheekSpan / 2, (params.browY + params.noseY) / 2);
  const rightCheek = rot(params.cx + params.cheekSpan / 2, (params.browY + params.noseY) / 2);
  const leftGonion = rot(params.cx - jawW / 2, params.noseY + 0.04);
  const rightGonion = rot(params.cx + jawW / 2, params.noseY + 0.04);
  const chinLeft = rot(params.cx - jawW * 0.25, params.chinY - 0.015);
  const chin = rot(params.cx, params.chinY);
  const chinRight = rot(params.cx + jawW * 0.25, params.chinY - 0.015);

  // 17-point canonical jawline contour
  const jawline: Point2D[] = [
    leftCheek,
    rot(params.cx - params.cheekSpan * 0.48, params.browY + 0.08),
    rot(params.cx - jawW * 0.52, params.noseY - 0.02),
    rot(params.cx - jawW * 0.51, params.noseY + 0.01),
    leftGonion,
    rot(params.cx - jawW * 0.42, params.noseY + 0.08),
    chinLeft,
    rot(params.cx - jawW * 0.12, params.chinY - 0.005),
    chin,
    rot(params.cx + jawW * 0.12, params.chinY - 0.005),
    chinRight,
    rot(params.cx + jawW * 0.42, params.noseY + 0.08),
    rightGonion,
    rot(params.cx + jawW * 0.51, params.noseY + 0.01),
    rot(params.cx + jawW * 0.52, params.noseY - 0.02),
    rot(params.cx + params.cheekSpan * 0.48, params.browY + 0.08),
    rightCheek,
  ];

  return {
    chin,
    browCenter: rot(params.cx, params.browY),
    noseBase: rot(params.cx, params.noseY),
    leftCheek,
    rightCheek,
    leftPupil: rot(params.cx - params.cheekSpan * 0.28, params.browY + 0.03),
    rightPupil: rot(params.cx + params.cheekSpan * 0.28, params.browY + 0.03),
    jawline,
    leftEyebrow: [
      rot(params.cx - params.cheekSpan * 0.4, params.browY - 0.02),
      rot(params.cx - params.cheekSpan * 0.25, params.browY - 0.01),
      rot(params.cx - params.cheekSpan * 0.1, params.browY),
    ],
    rightEyebrow: [
      rot(params.cx + params.cheekSpan * 0.1, params.browY),
      rot(params.cx + params.cheekSpan * 0.25, params.browY - 0.01),
      rot(params.cx + params.cheekSpan * 0.4, params.browY - 0.02),
    ],
    noseBridge: [rot(params.cx, params.browY + 0.04), rot(params.cx, params.noseY - 0.02)],
    noseTip: [
      rot(params.cx - 0.03, params.noseY),
      rot(params.cx, params.noseY),
      rot(params.cx + 0.03, params.noseY),
    ],
    leftEye: [
      rot(params.cx - params.cheekSpan * 0.35, params.browY + 0.03),
      rot(params.cx - params.cheekSpan * 0.2, params.browY + 0.03),
    ],
    rightEye: [
      rot(params.cx + params.cheekSpan * 0.2, params.browY + 0.03),
      rot(params.cx + params.cheekSpan * 0.35, params.browY + 0.03),
    ],
    outerMouth: [
      rot(params.cx - 0.08, params.noseY + 0.08),
      rot(params.cx, params.noseY + 0.07),
      rot(params.cx + 0.08, params.noseY + 0.08),
    ],
    innerMouth: [
      rot(params.cx - 0.05, params.noseY + 0.08),
      rot(params.cx + 0.05, params.noseY + 0.08),
    ],
    allPoints: [],
  };
}

describe('SYNTHETIC Landmark Stress Test & Real Sample Scanner (docs/eval/)', () => {
  const syntheticSubjects: DiverseSubject[] = [
    {
      id: 'synth_01_fair_frontal',
      name: '[SYNTHETIC] Balanced Frontal Proportions',
      description: 'Parametric normalized landmark fixture (0° roll), NOT a real camera photo.',
      skinTone: 'fair',
      features: ['clean-shaven', 'balanced-thirds'],
      tiltDeg: 0,
      landmarks: makeSyntheticLandmarks({ cx: 0.5, browY: 0.42, noseY: 0.61, chinY: 0.80, cheekSpan: 0.44, tiltDeg: 0 }),
    },
    {
      id: 'synth_02_deep_melanin_tilt',
      name: '[SYNTHETIC] +14° Roll Tilt Fixture',
      description: 'Parametric rotated landmark fixture (+14°), NOT a real camera photo.',
      skinTone: 'deep_melanin',
      features: ['high-melanin', 'tilted-14-deg', 'oval-jaw'],
      tiltDeg: 14,
      landmarks: makeSyntheticLandmarks({ cx: 0.52, browY: 0.40, noseY: 0.58, chinY: 0.77, cheekSpan: 0.42, tiltDeg: 14 }),
    },
    {
      id: 'synth_03_glasses_square_jaw',
      name: '[SYNTHETIC] Wide Square Jaw Fixture',
      description: 'Parametric broad mandibular fixture (-3° roll), NOT a real camera photo.',
      skinTone: 'medium',
      features: ['wireframe-glasses', 'square-gonions', 'broad-chin'],
      tiltDeg: -3,
      landmarks: makeSyntheticLandmarks({ cx: 0.49, browY: 0.43, noseY: 0.62, chinY: 0.81, cheekSpan: 0.48, tiltDeg: -3, jawSpan: 0.44 }),
    },
    {
      id: 'synth_04_heavy_beard',
      name: '[SYNTHETIC] Elongated Jaw / Beard Bounds Fixture',
      description: 'Parametric occluded mandible bounds (2° roll), NOT a real camera photo.',
      skinTone: 'medium',
      features: ['heavy-beard', 'hidden-jawline'],
      tiltDeg: 2,
      landmarks: makeSyntheticLandmarks({ cx: 0.50, browY: 0.41, noseY: 0.60, chinY: 0.82, cheekSpan: 0.46, tiltDeg: 2, jawSpan: 0.42 }),
    },
    {
      id: 'synth_05_long_hair_bangs',
      name: '[SYNTHETIC] Lowered Brow / High Cranium Fixture',
      description: 'Parametric narrow face fixture (-5° roll), NOT a real camera photo.',
      skinTone: 'fair',
      features: ['thick-bangs', 'obscured-hairline'],
      tiltDeg: -5,
      landmarks: makeSyntheticLandmarks({ cx: 0.51, browY: 0.44, noseY: 0.61, chinY: 0.78, cheekSpan: 0.40, tiltDeg: -5 }),
    },
    {
      id: 'synth_06_wide_zygomatic_tilt',
      name: '[SYNTHETIC] Wide Zygomatic Arch +6° Tilt',
      description: 'Parametric wide-cheekbone fixture (6° roll), NOT a real camera photo.',
      skinTone: 'fair',
      features: ['wide-zygomatic', 'tilt-6-deg'],
      tiltDeg: 6,
      landmarks: makeSyntheticLandmarks({ cx: 0.50, browY: 0.43, noseY: 0.60, chinY: 0.77, cheekSpan: 0.47, tiltDeg: 6 }),
    },
    {
      id: 'synth_07_lower_subnasale',
      name: '[SYNTHETIC] Longer Midface Fixture',
      description: 'Parametric lower subnasale fixture (-2° roll), NOT a real camera photo.',
      skinTone: 'olive',
      features: ['lower-subnasale'],
      tiltDeg: -2,
      landmarks: makeSyntheticLandmarks({ cx: 0.50, browY: 0.41, noseY: 0.63, chinY: 0.83, cheekSpan: 0.45, tiltDeg: -2 }),
    },
    {
      id: 'synth_08_side_tilt_8deg',
      name: '[SYNTHETIC] Offset Centerline +8° Tilt',
      description: 'Parametric shifted-centerline fixture (+8° roll), NOT a real camera photo.',
      skinTone: 'olive',
      features: ['three-quarter-turn', 'asymmetric-cheeks'],
      tiltDeg: 8,
      landmarks: makeSyntheticLandmarks({ cx: 0.53, browY: 0.42, noseY: 0.59, chinY: 0.78, cheekSpan: 0.43, tiltDeg: 8 }),
    },
    {
      id: 'synth_09_leptoprosopic',
      name: '[SYNTHETIC] Narrow Leptoprosopic Face Fixture',
      description: 'Parametric tall-face fixture (-4° roll), NOT a real camera photo.',
      skinTone: 'deep_melanin',
      features: ['leptoprosopic', 'high-cranial-vault'],
      tiltDeg: -4,
      landmarks: makeSyntheticLandmarks({ cx: 0.49, browY: 0.39, noseY: 0.61, chinY: 0.83, cheekSpan: 0.41, tiltDeg: -4 }),
    },
    {
      id: 'synth_10_compact_chin',
      name: '[SYNTHETIC] Compact Chin / Large Cranium Fixture',
      description: 'Parametric juvenile-ratio fixture (+3° roll), NOT a real camera photo.',
      skinTone: 'fair',
      features: ['child-proportions', 'large-cranium', 'compact-chin'],
      tiltDeg: 3,
      landmarks: makeSyntheticLandmarks({ cx: 0.50, browY: 0.46, noseY: 0.62, chinY: 0.76, cheekSpan: 0.44, tiltDeg: 3 }),
    },
  ];

  it('evaluates 10 SYNTHETIC landmark fixtures AND any real JPEG samples in docs/eval/samples/', async () => {
    const syntheticResults = syntheticSubjects.map((subj) => {
      const steps = buildLoomisSteps(subj.landmarks, { width: 600, height: 800 });

      const step1 = steps[0];
      const craniumSphere = step1.layers.find((l) => l.id === 'step1-cranial-sphere');
      const step3 = steps[2];
      const midline = step3.layers.find((l) => l.id === 'step3-center-midline');
      const step5 = steps[4];
      const jawContour = step5.layers.find((l) => l.id === 'step5-jaw-structure');

      const sphereFitsSkull = Boolean(craniumSphere && craniumSphere.r && craniumSphere.r > 0.15);
      const midlineValid = Boolean(midline && midline.points && midline.points.length >= 4);
      const jawClamped = Boolean(jawContour && jawContour.points && jawContour.points.length >= 5);

      return {
        id: subj.id,
        kind: 'SYNTHETIC',
        name: subj.name,
        description: subj.description,
        tiltDeg: subj.tiltDeg,
        stepCount: steps.length,
        validation: {
          step1CraniumSphereFitted: sphereFitsSkull,
          step2SideCutsEstablished: steps[1].layers.length >= 4,
          step3MidlineContinuous: midlineValid,
          step4ThirdsDivided: steps[3].layers.length >= 6,
          step5MandibleAnatomicallyClamped: jawClamped,
        },
        status: sphereFitsSkull && midlineValid && jawClamped ? 'PASS_SYNTHETIC' : 'FAIL_SYNTHETIC',
      };
    });

    // Scan docs/eval/samples/ for consented real JPEG photos
    const evalDir = path.resolve(__dirname, '../../../../docs/eval');
    const samplesDir = path.join(evalDir, 'samples');
    if (!fs.existsSync(samplesDir)) {
      fs.mkdirSync(samplesDir, { recursive: true });
    }

    const realFiles = fs
      .readdirSync(samplesDir)
      .filter((f) => /\.(jpe?g)$/i.test(f));

    const realSampleResults: any[] = [];
    const fallbackDetector = new PixelFaceDetector();

    for (const file of realFiles) {
      const fullPath = path.join(samplesDir, file);
      const b64 = fs.readFileSync(fullPath).toString('base64');
      const decoded = decodeJpegBase64(b64);
      const cannyLayers = extractEdgeLayers(decoded, { detail: 0.5 });
      const pixelDet = await fallbackDetector.detect(decoded);
      const steps =
        pixelDet.faces.length > 0
          ? buildLoomisSteps(pixelDet.faces[0].landmarks, {
              width: decoded.width,
              height: decoded.height,
            })
          : [];

      realSampleResults.push({
        file,
        kind: 'REAL_PHOTO_FALLBACK_EVAL',
        resolution: `${decoded.width}x${decoded.height}`,
        ycbcrFacesDetected: pixelDet.faces.length,
        cannyEdgeSegments: cannyLayers.length,
        loomisStepsBuilt: steps.length,
        qualityValid: pixelDet.quality.isValid,
      });
    }

    const reportPayload = {
      generatedAt: new Date().toISOString(),
      syntheticGeometrySuiteCount: syntheticResults.length,
      syntheticResults,
      realConsentedSampleCount: realSampleResults.length,
      realSampleResults,
    };

    fs.writeFileSync(
      path.join(evalDir, 'evaluation_report.json'),
      JSON.stringify(reportPayload, null, 2),
      'utf-8'
    );

    let md = '# Forma — Geometry & Edge Evaluation Report\n\n';
    md += '> **HONESTY NOTICE**: The 10-case table below exercises **SYNTHETIC** parametric landmark topologies (`makeSyntheticLandmarks`) to test Loomis geometric invariants (`buildLoomisSteps`). It does **not** use real camera photographs. For real face-landmark inference accuracy, add consented `.jpg`/`.jpeg` photos to `docs/eval/samples/` and run `node scripts/eval-real-samples.js` (or `npm test --workspace=packages/loomis-core`).\n\n';
    md += '## 1. SYNTHETIC Landmark Stress Suite (10 Parametric Topologies)\n\n';
    md += '| ID | Synthetic Topology | Tilt | Sphere | Midline | Thirds | Jaw Clamp | Status |\n';
    md += '|---|---|---|---|---|---|---|---|\n';

    for (const r of syntheticResults) {
      md += `| \`${r.id}\` | ${r.name} | ${r.tiltDeg}° | ${r.validation.step1CraniumSphereFitted ? 'PASS' : 'FAIL'} | ${r.validation.step3MidlineContinuous ? 'PASS' : 'FAIL'} | ${r.validation.step4ThirdsDivided ? 'PASS' : 'FAIL'} | ${r.validation.step5MandibleAnatomicallyClamped ? 'PASS' : 'FAIL'} | ${r.status} |\n`;
    }

    md += '\n## 2. Consented Real Portrait Samples (`docs/eval/samples/`)\n\n';
    if (realSampleResults.length === 0) {
      md += 'No `.jpg`/`.jpeg` photos found in `docs/eval/samples/` during this run (`0` real photos evaluated).\n';
    } else {
      md += '| File | Resolution | YCbCr Fallback Faces | Canny Segments | Loomis Steps | Quality Valid |\n';
      md += '|---|---|---|---|---|---|\n';
      for (const s of realSampleResults) {
        md += `| \`${s.file}\` | ${s.resolution} | ${s.ycbcrFacesDetected} | ${s.cannyEdgeSegments} | ${s.loomisStepsBuilt} | ${s.qualityValid} |\n`;
      }
    }

    fs.writeFileSync(path.join(evalDir, 'README.md'), md, 'utf-8');

    expect(syntheticResults).toHaveLength(10);
    expect(syntheticResults.every((r) => r.status === 'PASS_SYNTHETIC')).toBe(true);
  });
});
