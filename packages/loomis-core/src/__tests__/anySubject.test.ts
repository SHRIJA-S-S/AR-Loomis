import {
  buildAnySubjectSteps,
  douglasPeucker,
  preprocessSubjectImage,
} from '../anySubject';
import { ImageDataLike, Point2D } from '../types';

function makeStillLifeImage(width = 120, height = 160): ImageDataLike {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      // Light neutral desk/wall background with slight clutter stripe near left border
      let r = 232;
      let g = 230;
      let b = 225;
      if (x >= 8 && x <= 14) {
        r = 140;
        g = 140;
        b = 140;
      }
      // Shaded vase/sphere centered at (60, 80)
      const dx = x - 60;
      const dy = y - 80;
      const d = Math.hypot(dx, dy);
      if (d <= 28) {
        const shade = Math.max(35, Math.min(240, 170 - dx * 2.2 - dy * 1.1));
        r = shade;
        g = shade - 10;
        b = shade - 20;
      }
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  return { data, width, height };
}

describe('Any Subject Pipeline (Phase C)', () => {
  test('douglasPeucker simplifies colinear/noisy curve points significantly', () => {
    const pts: Point2D[] = [];
    for (let i = 0; i <= 20; i++) {
      pts.push({ x: i / 20, y: 0.5 + (i % 2 === 0 ? 0.002 : -0.002) });
    }
    const simplified = douglasPeucker(pts, 0.01);
    expect(simplified.length).toBe(2);
    expect(simplified[0]).toEqual(pts[0]);
    expect(simplified[1]).toEqual(pts[20]);
  });

  test('generates 4 canonical Any Subject steps (Grid/BBox, Block-in, Canny, 3-Tone Value Map)', () => {
    const img = makeStillLifeImage();
    const { steps, foregroundBounds } = buildAnySubjectSteps(img, {
      detail: 0.6,
      contrast: 1.3,
      centerSaliency: 0.8,
      gridDivisions: 5,
    });

    expect(steps).toHaveLength(4);
    expect(steps[0].title).toContain('Grid');
    expect(steps[1].title).toContain('Block-in');
    expect(steps[2].title).toContain('Outline');
    expect(steps[3].title).toContain('3-Tone');

    // Step 1 contains 4 vertical + 4 horizontal lines for 5x5 grid + frame + bbox
    expect(steps[0].layers.length).toBeGreaterThanOrEqual(10);
    // Step 2 contains Douglas-Peucker contour + bbox/axis
    expect(steps[1].layers.length).toBeGreaterThanOrEqual(2);
    // Step 3 produces non-empty Canny outline
    expect(steps[2].layers.length).toBeGreaterThan(0);
    // Step 4 produces 3-tone hatching & boundaries
    expect(steps[3].layers.length).toBeGreaterThan(0);

    expect(foregroundBounds.width).toBeGreaterThan(0.1);
    expect(foregroundBounds.height).toBeGreaterThan(0.1);
  });

  test('manual brush erase strokes clear pixels cleanly', () => {
    const img = makeStillLifeImage();
    const prepNoBrush = preprocessSubjectImage(img, { centerSaliency: 0.5 });
    const prepBrushed = preprocessSubjectImage(img, {
      centerSaliency: 0.5,
      eraseStrokes: [{ x: 0.5, y: 0.5, radius: 0.45 }],
    });

    const centerIdx = Math.floor(prepBrushed.gridH / 2) * prepBrushed.gridW + Math.floor(prepBrushed.gridW / 2);
    expect(prepNoBrush.maskWeightGrid[centerIdx]).toBeGreaterThan(0.5);
    expect(prepBrushed.maskWeightGrid[centerIdx]).toBe(0);
  });
});
