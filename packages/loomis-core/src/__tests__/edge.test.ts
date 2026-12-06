import { extractEdgeLayers, buildLandmarkOutlineLayers } from '../edge';
import { FIXTURES } from '../detectors';
import { ImageDataLike } from '../types';

describe('Canny Edge Detector & Detail Slider (Item 6)', () => {
  const createPatternImage = (w = 60, h = 60): ImageDataLike => {
    const data = new Uint8ClampedArray(w * h * 4);
    const cx = w / 2;
    const cy = h / 2;
    const r = w / 4;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const d = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
        const val = d <= r ? 240 : 20; // High contrast circle
        data[idx] = val;
        data[idx + 1] = val;
        data[idx + 2] = val;
        data[idx + 3] = 255;
      }
    }
    return { data, width: w, height: h };
  };

  test('extractEdgeLayers performs Canny detection with line thinning and detail modulation', () => {
    const img = createPatternImage(80, 80);

    const lowDetail = extractEdgeLayers(img, { detail: 0.1, targetWidth: 48 });
    const highDetail = extractEdgeLayers(img, { detail: 0.9, targetWidth: 48 });

    expect(lowDetail.length).toBeGreaterThan(0);
    expect(highDetail.length).toBeGreaterThanOrEqual(lowDetail.length);

    // Verify SVG path formatting and points array for homography warping
    for (const layer of lowDetail) {
      expect(layer.type).toBe('path');
      expect(layer.pathData).toMatch(/^M \d/);
      expect(layer.points).toBeDefined();
      expect(layer.points!.length).toBeGreaterThanOrEqual(2);
    }
  });

  test('supports optional background masking', () => {
    const img = createPatternImage(80, 80);
    // Mask enclosing only the center circle
    const masked = extractEdgeLayers(img, {
      detail: 0.5,
      targetWidth: 48,
      maskBounds: { x: 0.2, y: 0.2, width: 0.6, height: 0.6 },
    });
    expect(masked.length).toBeGreaterThan(0);
  });

  test('buildLandmarkOutlineLayers scales layer count with detail level', () => {
    const landmarks = FIXTURES.frontal;

    const minDetail = buildLandmarkOutlineLayers(landmarks, 0.1);
    expect(minDetail.find((l) => l.id === 'contour-jawline')).toBeDefined();

    const maxDetail = buildLandmarkOutlineLayers(landmarks, 0.8);
    expect(maxDetail.find((l) => l.id === 'contour-left-eyebrow')).toBeDefined();
    expect(maxDetail.find((l) => l.id === 'contour-left-eye')).toBeDefined();
    expect(maxDetail.find((l) => l.id === 'contour-mouth-outer')).toBeDefined();
    expect(maxDetail.length).toBeGreaterThan(minDetail.length);
  });
});
