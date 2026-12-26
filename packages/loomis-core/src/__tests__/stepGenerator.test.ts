import { generateDrawingStepsFromPhoto } from '../stepGenerator';
import { FIXTURES } from '../detectors';
import { ImageDataLike } from '../types';

function makeSyntheticPortraitWithBodyAndBg(): ImageDataLike {
  const w = 96;
  const h = 128;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      // Background with horizon & room frame
      let r = y < 56 ? 215 : 180;
      let g = y < 56 ? 218 : 175;
      let b = y < 56 ? 222 : 170;
      if (Math.abs(y - 56) <= 1 || (x === 14 && y < 60)) {
        r = 70; g = 75; b = 82;
      }

      // Dark hair dome above brow
      const hairDist = Math.hypot((x - 48) / 22, (y - 34) / 20);
      if (hairDist < 1.0 && y < 48) {
        r = 38; g = 28; b = 24;
      }

      // Skin face oval
      const faceDist = Math.hypot((x - 48) / 16, (y - 52) / 22);
      if (faceDist < 1.0 && y >= 34) {
        r = 215; g = 165; b = 138;
        if (x > 52) { r -= 35; g -= 35; b -= 30; }
      }

      // Torso + shoulders + arms in lower half
      if (y >= 78 && x >= 18 && x <= 78) {
        r = 45; g = 72; b = 115;
        if (x === 32 || x === 64 || (y > 95 && x % 9 === 0)) {
          r = 22; g = 40; b = 75;
        }
      }

      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  return { data, width: w, height: h };
}

function makeFaceOnlyCloseUp(): ImageDataLike {
  const w = 96;
  const h = 128;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      // Clean studio backdrop
      let r = 235, g = 235, b = 235;
      // Large close-up hair + face filling frame up to bottom edge
      const hairDist = Math.hypot((x - 48) / 34, (y - 42) / 32);
      if (hairDist < 1.0 && y < 60) {
        r = 40; g = 32; b = 28;
      }
      const faceDist = Math.hypot((x - 48) / 28, (y - 72) / 42);
      if (faceDist < 1.0 && y >= 42) {
        r = 212; g = 162; b = 136;
      }
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  return { data, width: w, height: h };
}

describe('Step Generator (standalone, decoupled from tracker)', () => {
  test('generates all 18 steps in exact order for full portrait with body & background', () => {
    const img = makeSyntheticPortraitWithBodyAndBg();
    const res = generateDrawingStepsFromPhoto({
      image: img,
      landmarks: {
        ...FIXTURES.frontal,
        chin: { x: 0.5, y: 0.58 },
        noseBase: { x: 0.5, y: 0.45 },
        browCenter: { x: 0.5, y: 0.34 },
      },
    });

    expect(res.steps).toHaveLength(18);
    expect(res.steps[0].title).toContain('Loomis sphere and jaw');
    expect(res.steps[1].title).toContain('Center, brow, nose and lip guide lines');
    expect(res.steps[2].title).toContain('Feature blocking');
    expect(res.steps[3].title).toContain('Eyes');
    expect(res.steps[4].title).toContain('Nose');
    expect(res.steps[5].title).toContain('Lips');
    expect(res.steps[6].title).toContain('Ears, jawline, chin');
    expect(res.steps[7].title).toContain('Neck');
    expect(res.steps[8].title).toContain('Hair mass');
    expect(res.steps[9].title).toContain('Hair strands');
    expect(res.steps[10].title).toContain('Shoulders and torso');
    expect(res.steps[11].title).toContain('Arms and hands');
    expect(res.steps[12].title).toContain('Clothing folds');
    expect(res.steps[13].title).toContain('Background: scene shapes');
    expect(res.steps[14].title).toContain('Background shading');
    expect(res.steps[15].title).toContain('Outline cleanup');
    expect(res.steps[16].title).toContain('Shading blocks');
    expect(res.steps[17].title).toContain('Final detailing');

    expect(res.segmentationSummary.hasFace).toBe(true);
    expect(res.segmentationSummary.hasHair).toBe(true);
    expect(res.segmentationSummary.hasBody).toBe(true);
    expect(res.segmentationSummary.hasBackground).toBe(true);
    expect(res.steps[8].layers.length).toBeGreaterThan(0);
    expect(res.steps[10].enabled).toBe(true);
    expect(res.steps[13].enabled).toBe(true);

    // Every generated point stays normalized in [0, 1]
    for (const s of res.steps) {
      for (const l of s.layers) {
        if (l.points) {
          for (const p of l.points) {
            expect(p.x).toBeGreaterThanOrEqual(0);
            expect(p.x).toBeLessThanOrEqual(1);
            expect(p.y).toBeGreaterThanOrEqual(0);
            expect(p.y).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });

  test('auto-skips body & background steps on clean close-up face-only photo', () => {
    const img = makeFaceOnlyCloseUp();
    const res = generateDrawingStepsFromPhoto({
      image: img,
      landmarks: {
        ...FIXTURES.frontal,
        chin: { x: 0.5, y: 0.90 },
        noseBase: { x: 0.5, y: 0.70 },
        browCenter: { x: 0.5, y: 0.48 },
      },
    });

    expect(res.steps).toHaveLength(18);
    expect(res.segmentationSummary.hasBody).toBe(false);
    expect(res.segmentationSummary.hasBackground).toBe(false);
    expect(res.steps[10].enabled).toBe(false);
    expect(res.steps[11].enabled).toBe(false);
    expect(res.steps[13].enabled).toBe(false);
    expect(res.steps[0].enabled).toBe(true);
    expect(res.steps[15].enabled).toBe(true);
  });

  test('handles non-face photos cleanly by skipping Loomis/face steps', () => {
    const img = makeSyntheticPortraitWithBodyAndBg();
    const res = generateDrawingStepsFromPhoto({ image: img });
    expect(res.steps).toHaveLength(18);
    expect(res.segmentationSummary.hasFace).toBe(false);
    expect(res.steps[0].enabled).toBe(false);
    expect(res.steps[15].enabled).toBe(true);
    expect(res.steps[15].layers.length).toBeGreaterThan(0);
  });
});
