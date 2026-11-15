import { extractEdgeLayers, buildLandmarkOutlineLayers } from '../edge';
import { FIXTURES } from '../detectors';
import { ImageDataLike } from '../types';

describe('edge outline extraction and detail slider', () => {
  // Helper to generate a test image with a high-contrast circle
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

  test('extractEdgeLayers extracts contours and responds to detail slider', () => {
    const img = createPatternImage(80, 80);

    const lowDetailLayers = extractEdgeLayers(img, { detail: 0.0, targetWidth: 40 });
    const highDetailLayers = extractEdgeLayers(img, { detail: 1.0, targetWidth: 40 });

    expect(lowDetailLayers.length).toBeGreaterThan(0);
    expect(highDetailLayers.length).toBeGreaterThanOrEqual(lowDetailLayers.length);

    // Verify SVG path formatting
    for (const layer of lowDetailLayers) {
      expect(layer.type).toBe('path');
      expect(layer.pathData).toMatch(/^M \d/);
    }
  });

  test('buildLandmarkOutlineLayers scales layer detail with slider value', () => {
    const landmarks = FIXTURES.frontal;

    // Minimum detail: jaw and eyes only
    const minDetail = buildLandmarkOutlineLayers(landmarks, 0.0);
    expect(minDetail.find((l) => l.id === 'contour-jawline')).toBeDefined();
    expect(minDetail.find((l) => l.id === 'contour-left-eye')).toBeDefined();
    expect(minDetail.find((l) => l.id === 'contour-left-pupil')).toBeUndefined();

    // Maximum detail: includes eyebrows, mouth, nose, inner mouth, pupils
    const maxDetail = buildLandmarkOutlineLayers(landmarks, 1.0);
    expect(maxDetail.find((l) => l.id === 'contour-left-brow')).toBeDefined();
    expect(maxDetail.find((l) => l.id === 'contour-outer-mouth')).toBeDefined();
    expect(maxDetail.find((l) => l.id === 'contour-nose-bridge')).toBeDefined();
    expect(maxDetail.find((l) => l.id === 'contour-left-pupil')).toBeDefined();
    expect(maxDetail.length).toBeGreaterThan(minDetail.length);
  });
});

