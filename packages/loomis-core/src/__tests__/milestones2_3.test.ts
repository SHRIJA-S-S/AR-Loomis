import {
  PixelPaperDetector,
  DefaultPaperDetector,
  computeHomography,
  computeCornerDrift,
  A4_REFERENCE_CORNERS,
  A4_ASPECT_RATIO,
  PaperCornerTuple,
  ImageDataLike,
  extractEdgeLayers,
  buildLandmarkOutlineLayers,
  FIXTURES,
} from '../index';

describe('Milestones 2 & 3: Camera Tracking, Paper Detection, Homography & AR Trace', () => {
  describe('On-Device Paper Detection & Perspective', () => {
    it('detects physical A4 sheet against darker desk surface', async () => {
      const width = 120;
      const height = 120;
      const data = new Uint8Array(width * height * 4);

      // Dark desk: RGB (40, 38, 35)
      for (let i = 0; i < data.length; i += 4) {
        data[i] = 40;
        data[i + 1] = 38;
        data[i + 2] = 35;
        data[i + 3] = 255;
      }

      // Bright white A4 sheet: width ~50px, height ~70px (aspect ratio ~1.4)
      const paperLeft = 35;
      const paperTop = 25;
      const paperW = 50;
      const paperH = 70; // 70 / 50 = 1.40 ~ sqrt(2)

      for (let y = paperTop; y < paperTop + paperH; y++) {
        for (let x = paperLeft; x < paperLeft + paperW; x++) {
          const idx = (y * width + x) * 4;
          data[idx] = 245;     // R
          data[idx + 1] = 245; // G
          data[idx + 2] = 248; // B
          data[idx + 3] = 255;
        }
      }

      const detector = new PixelPaperDetector();
      const res = await detector.detect({ data, width, height });

      expect(res.detected).toBe(true);
      expect(res.corners).not.toBeNull();
      expect(res.confidence).toBeGreaterThan(0.7);
      expect(Math.abs(res.aspectRatio - Math.SQRT2)).toBeLessThan(0.3);

      const [tl, tr, br, bl] = res.corners!;
      expect(tl.x).toBeLessThan(tr.x);
      expect(bl.x).toBeLessThan(br.x);
      expect(tl.y).toBeLessThan(bl.y);
      expect(tr.y).toBeLessThan(br.y);
    });

    it('rejects uniform or low-contrast backgrounds without false positive', async () => {
      const width = 80;
      const height = 80;
      const data = new Uint8Array(width * height * 4).fill(128); // flat grey
      const detector = new PixelPaperDetector();
      const res = await detector.detect({ data, width, height });
      expect(res.detected).toBe(false);
      expect(res.corners).toBeNull();
    });

    it('DefaultPaperDetector provides centered A4 quad fallback', async () => {
      const detector = new DefaultPaperDetector();
      const res = await detector.detect();
      expect(res.detected).toBe(true);
      expect(res.corners).toHaveLength(4);
      expect(res.aspectRatio).toBeCloseTo(1.4142, 2);
    });
  });

  describe('Homography 8-DOF Perspective Warping', () => {
    it('computes exact homography mapping A4 normalized reference to screen quad', () => {
      const screenQuad: PaperCornerTuple = [
        { x: 0.1, y: 0.15 },
        { x: 0.9, y: 0.12 },
        { x: 0.85, y: 0.85 },
        { x: 0.15, y: 0.88 },
      ];

      const H = computeHomography(A4_REFERENCE_CORNERS, screenQuad);
      expect(H).not.toBeNull();

      // Test transformation of reference corners
      for (let i = 0; i < 4; i++) {
        const src = A4_REFERENCE_CORNERS[i];
        const dst = screenQuad[i];
        const transformed = H!.transformPoint(src);
        expect(transformed.x).toBeCloseTo(dst.x, 2);
        expect(transformed.y).toBeCloseTo(dst.y, 2);

        // Inverse transform should map back
        const roundTrip = H!.inverseTransformPoint(transformed);
        expect(roundTrip.x).toBeCloseTo(src.x, 2);
        expect(roundTrip.y).toBeCloseTo(src.y, 2);
      }
    });
  });

  describe('Tracking & Drift Detection (<5% smooth lock vs >5% alert)', () => {
    const baseCorners: PaperCornerTuple = [
      { x: 0.15, y: 0.20 },
      { x: 0.85, y: 0.20 },
      { x: 0.85, y: 0.80 },
      { x: 0.15, y: 0.80 },
    ];

    it('identifies small camera jitter (<5% displacement) as locked tracking', () => {
      // 1.8% displacement (jitter)
      const shiftedCorners: PaperCornerTuple = [
        { x: 0.15 + 0.018, y: 0.20 + 0.012 },
        { x: 0.85 + 0.015, y: 0.20 + 0.014 },
        { x: 0.85 + 0.016, y: 0.80 + 0.010 },
        { x: 0.15 + 0.014, y: 0.80 + 0.012 },
      ];

      const drift = computeCornerDrift(baseCorners, shiftedCorners, 0.07);
      expect(drift.isDrifting).toBe(false);
      expect(drift.maxDisplacement).toBeLessThan(drift.threshold);
      expect(drift.maxDisplacement).toBeGreaterThan(0.01);
    });

    it('fires drift alert when paper moves beyond diagonal threshold', () => {
      // 8.5% shift on one corner
      const shiftedCorners: PaperCornerTuple = [
        { x: 0.15 + 0.085, y: 0.20 },
        { x: 0.85, y: 0.20 },
        { x: 0.85, y: 0.80 },
        { x: 0.15, y: 0.80 },
      ];

      const drift = computeCornerDrift(baseCorners, shiftedCorners, 0.07);
      expect(drift.isDrifting).toBe(true);
      expect(drift.maxDisplacement).toBeGreaterThanOrEqual(drift.threshold);
      expect(drift.perCornerDisplacement[0]).toBeGreaterThanOrEqual(0.08);
    });
  });

  describe('AR Trace Detail & Outline Generation', () => {
    it('generates adjustable edge outline contours for tracing', () => {
      // Generate synthetic face contour image
      const width = 64;
      const height = 64;
      const data = new Uint8Array(width * height * 4).fill(255);
      // Draw dark circle in center
      for (let y = 16; y < 48; y++) {
        for (let x = 16; x < 48; x++) {
          const dx = x - 32;
          const dy = y - 32;
          if (dx * dx + dy * dy < 196) {
            const idx = (y * width + x) * 4;
            data[idx] = 30;
            data[idx + 1] = 30;
            data[idx + 2] = 30;
          }
        }
      }

      const img: ImageDataLike = { data, width, height };

      const simpleLayers = extractEdgeLayers(img, { detail: 0.25 });
      const detailedLayers = extractEdgeLayers(img, { detail: 0.85 });

      expect(simpleLayers.length).toBeGreaterThan(0);
      expect(detailedLayers.length).toBeGreaterThan(0);
      // Higher detail extracts more granular contours or paths
      expect(detailedLayers.length).toBeGreaterThanOrEqual(simpleLayers.length);
      // Every layer has point geometry for homography perspective warping
      expect(detailedLayers[0].points || detailedLayers[0].pathData).toBeDefined();
    });

    it('builds landmark outline layers with coordinate points for AR projection', () => {
      const layers = buildLandmarkOutlineLayers(FIXTURES.frontal, 0.5);
      expect(layers.length).toBeGreaterThan(0);
      // Verify points exist on layers
      const hasPoints = layers.some((l) => l.points && l.points.length > 0);
      expect(hasPoints).toBe(true);
    });
  });
});
