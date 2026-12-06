import { PixelPaperDetector, PaperTrackingFilter } from '../paperDetector';
import { DefaultPaperDetector } from '../detectors';
import { ImageDataLike, PaperCornerTuple } from '../types';
import { computeHomography, A4_REFERENCE_CORNERS, computeCornerDrift } from '../homography';

describe('PixelPaperDetector & PaperTrackingFilter', () => {
  const detector = new PixelPaperDetector();

  function createDeskWithPaper(
    deskColor: [number, number, number] = [40, 35, 30],
    paperColor: [number, number, number] = [245, 245, 245],
    paperRect = { x: 20, y: 15, w: 40, h: 56 }, // 40 x 56 ~ 1.40 A4 ratio
    options?: { shadowGradient?: boolean; darkBorderSeam?: boolean; cornerGlare?: boolean }
  ): ImageDataLike {
    const width = 96;
    const height = 108;
    const scaleX = width / 80;
    const scaleY = height / 90;
    const px = Math.round(paperRect.x * scaleX);
    const py = Math.round(paperRect.y * scaleY);
    const pw = Math.round(paperRect.w * scaleX);
    const ph = Math.round(paperRect.h * scaleY);

    const data = new Uint8ClampedArray(width * height * 4);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const inPaper = x >= px && x < px + pw && y >= py && y < py + ph;
        const isBorder =
          options?.darkBorderSeam &&
          ((x === px || x === px + pw - 1) && y >= py && y < py + ph ||
            (y === py || y === py + ph - 1) && x >= px && x < px + pw);

        let base = inPaper ? paperColor : deskColor;
        if (isBorder) {
          base = [Math.max(0, deskColor[0] - 45), Math.max(0, deskColor[1] - 45), Math.max(0, deskColor[2] - 45)];
        }

        // Apply uneven shadow gradient across desk and paper if requested
        const shadowFactor = options?.shadowGradient ? 0.65 + 0.35 * (x / width) : 1.0;

        data[idx] = Math.min(255, Math.round(base[0] * shadowFactor));
        data[idx + 1] = Math.min(255, Math.round(base[1] * shadowFactor));
        data[idx + 2] = Math.min(255, Math.round(base[2] * shadowFactor));
        data[idx + 3] = 255;

        // Add bright glare spot in top-left desk corner outside sheet
        if (options?.cornerGlare && x >= 3 && x <= 7 && y >= 3 && y <= 7) {
          data[idx] = 255;
          data[idx + 1] = 255;
          data[idx + 2] = 255;
        }
      }
    }

    return { data, width, height };
  }

  describe('A4 Aspect Ratio & Lighting Robustness (Items 3 & 6)', () => {
    it('detects white Portrait A4 paper on a dark desk with stage timings', async () => {
      const img = createDeskWithPaper([35, 32, 28], [245, 245, 245], { x: 20, y: 15, w: 40, h: 56 });
      const result = await detector.detect(img);

      expect(result.detected).toBe(true);
      expect(result.corners).toHaveLength(4);
      expect(result.orientation).toBe('portrait');
      expect(result.failureReason).toBe('none');
      expect(result.stagesMs).toBeDefined();
      expect(result.aspectRatio).toBeGreaterThanOrEqual(1.20);
      expect(result.aspectRatio).toBeLessThanOrEqual(1.63);
    });

    it('detects white Landscape A4 paper within +-15% tolerance', async () => {
      const img = createDeskWithPaper([40, 35, 30], [245, 245, 245], { x: 12, y: 25, w: 56, h: 40 });
      const result = await detector.detect(img);

      expect(result.detected).toBe(true);
      expect(result.corners).toHaveLength(4);
      expect(result.orientation).toBe('landscape');
      expect(result.aspectRatio).toBeGreaterThanOrEqual(0.60);
      expect(result.aspectRatio).toBeLessThanOrEqual(0.82);
    });

    it('detects white A4 paper on a light desk with subtle edge seam', async () => {
      // Light beige desk [212, 206, 195] vs white paper [248, 248, 248] + subtle border shadow
      const lightDeskImg = createDeskWithPaper(
        [212, 206, 195],
        [248, 248, 248],
        { x: 20, y: 15, w: 40, h: 56 },
        { darkBorderSeam: true }
      );
      const result = await detector.detect(lightDeskImg);

      expect(result.detected).toBe(true);
      expect(result.corners).toHaveLength(4);
      expect(result.failureReason).toBe('none');
      expect(result.confidence).toBeGreaterThanOrEqual(0.70);
    });

    it('handles uneven shadow gradient and stray corner glare without losing quad', async () => {
      const shadowedImg = createDeskWithPaper(
        [50, 45, 40],
        [245, 245, 245],
        { x: 20, y: 15, w: 40, h: 56 },
        { shadowGradient: true, cornerGlare: true }
      );
      const result = await detector.detect(shadowedImg);

      expect(result.detected).toBe(true);
      expect(result.corners).toHaveLength(4);
      // TL should be near x ~ 0.25 (not pulled to top-left glare at x=0.05!)
      expect(result.corners![0].x).toBeGreaterThan(0.18);
    });

    it('rejects Non-A4 square shape with explicit bad_ratio reason', async () => {
      const squareImg = createDeskWithPaper([40, 35, 30], [245, 245, 245], { x: 20, y: 25, w: 40, h: 40 });
      const result = await detector.detect(squareImg);

      expect(result.detected).toBe(false);
      expect(result.corners).toBeNull();
      expect(result.failureReason).toBe('bad_ratio');
      expect(result.failureMessage).toContain('bad ratio');
    });

    it('reports explicit "frame too dark" and "no contrast" failure reasons', async () => {
      const darkDesk: ImageDataLike = {
        width: 50,
        height: 50,
        data: new Uint8ClampedArray(50 * 50 * 4).fill(10),
      };
      const darkRes = await detector.detect(darkDesk);
      expect(darkRes.detected).toBe(false);
      expect(darkRes.failureReason).toBe('frame_too_dark');
      expect(darkRes.failureMessage).toBe('frame too dark');

      const blankDesk: ImageDataLike = {
        width: 50,
        height: 50,
        data: new Uint8ClampedArray(50 * 50 * 4).fill(120),
      };
      const contrastRes = await detector.detect(blankDesk);
      expect(contrastRes.detected).toBe(false);
      expect(contrastRes.failureReason).toBe('no_contrast');
      expect(contrastRes.failureMessage).toBe('no contrast');
    });

    it('DefaultPaperDetector provides fallback when paper is not auto-detected', async () => {
      const defaultDetector = new DefaultPaperDetector();
      const blankDesk: ImageDataLike = {
        width: 50,
        height: 50,
        data: new Uint8ClampedArray(50 * 50 * 4).fill(60),
      };

      const result = await defaultDetector.detect(blankDesk);
      expect(result.detected).toBe(true);
      expect(result.corners).toHaveLength(4);
    });
  });

  describe('Occlusion, Confident Lock & 3-Consistent-Frame Tracking Filter (Items 4 & 5)', () => {
    const initialCorners: PaperCornerTuple = [
      { x: 0.2, y: 0.2 },
      { x: 0.8, y: 0.2 },
      { x: 0.8, y: 0.8 },
      { x: 0.2, y: 0.8 },
    ];
    const initialH = computeHomography(A4_REFERENCE_CORNERS, initialCorners)!;

    it('maintains last good homography when detection fails or confidence is below threshold', () => {
      const filter = new PaperTrackingFilter({ minConfidence: 0.72 });
      filter.setCalibration(initialCorners, initialH);

      const lostResult = filter.processFrame({
        detected: false,
        corners: null,
        confidence: 0,
        aspectRatio: 1.414,
      });

      expect(lostResult.status).toBe('TRACKING');
      expect(lostResult.isUpdated).toBe(false);
      expect(lostResult.corners).toEqual(initialCorners);
      expect(lostResult.homography).toBe(initialH);

      // Low-confidence detection must NEVER move or overwrite homography
      const lowConfResult = filter.processFrame({
        detected: true,
        corners: [
          { x: 0.05, y: 0.05 },
          { x: 0.95, y: 0.05 },
          { x: 0.95, y: 0.95 },
          { x: 0.05, y: 0.95 },
        ],
        confidence: 0.45,
        aspectRatio: 1.414,
      });
      expect(lowConfResult.isUpdated).toBe(false);
      expect(lowConfResult.homography).toBe(initialH);
      expect(lowConfResult.corners).toEqual(initialCorners);
    });

    it('transitions to LOST state after 3 consecutive lost frames while preserving homography', () => {
      const filter = new PaperTrackingFilter({ maxLostFrames: 3 });
      filter.setCalibration(initialCorners, initialH);

      filter.processFrame({ detected: false, corners: null, confidence: 0, aspectRatio: 1.414 });
      filter.processFrame({ detected: false, corners: null, confidence: 0, aspectRatio: 1.414 });
      const frame3 = filter.processFrame({ detected: false, corners: null, confidence: 0, aspectRatio: 1.414 });

      expect(frame3.status).toBe('LOST');
      expect(frame3.homography).toBe(initialH);
      expect(frame3.corners).toEqual(initialCorners);
    });

    it('updates homography only after 3 consecutive consistent confident frames', () => {
      const filter = new PaperTrackingFilter();
      filter.setCalibration(initialCorners, initialH);

      const shiftedCorners: PaperCornerTuple = [
        { x: 0.22, y: 0.21 },
        { x: 0.82, y: 0.21 },
        { x: 0.82, y: 0.81 },
        { x: 0.22, y: 0.81 },
      ];

      const f1 = filter.processFrame({
        detected: true,
        corners: shiftedCorners,
        confidence: 0.9,
        aspectRatio: 1.414,
      });
      expect(f1.isUpdated).toBe(false);
      expect(f1.corners).toEqual(initialCorners);

      const f2 = filter.processFrame({
        detected: true,
        corners: shiftedCorners,
        confidence: 0.9,
        aspectRatio: 1.414,
      });
      expect(f2.isUpdated).toBe(false);

      const f3 = filter.processFrame({
        detected: true,
        corners: shiftedCorners,
        confidence: 0.9,
        aspectRatio: 1.414,
      });
      expect(f3.isUpdated).toBe(true);
      expect(f3.status).toBe('TRACKING');
      expect(f3.corners).toEqual(shiftedCorners);
      expect(f3.homography).not.toBeNull();
    });
  });

  describe('Drift Defined as Fraction of Paper Diagonal', () => {
    const baseCorners: PaperCornerTuple = [
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.9, y: 0.9 },
      { x: 0.1, y: 0.9 },
    ];

    it('computes diagonal length and sets threshold as percentage of diagonal', () => {
      const minorShift: PaperCornerTuple = [
        { x: 0.1 + 0.03, y: 0.1 },
        { x: 0.9, y: 0.1 },
        { x: 0.9, y: 0.9 },
        { x: 0.1, y: 0.9 },
      ];
      const res = computeCornerDrift(baseCorners, minorShift, 0.07);
      expect(res.diagonalLength).toBeGreaterThan(1.0);
      expect(res.threshold).toBeCloseTo(res.diagonalLength * 0.07, 2);
      expect(res.isDrifting).toBe(false);
    });

    it('flags drift when corner displacement exceeds paper diagonal threshold', () => {
      const largeShift: PaperCornerTuple = [
        { x: 0.1 + 0.10, y: 0.1 },
        { x: 0.9, y: 0.1 },
        { x: 0.9, y: 0.9 },
        { x: 0.1, y: 0.9 },
      ];
      const res = computeCornerDrift(baseCorners, largeShift, 0.07);
      expect(res.isDrifting).toBe(true);
      expect(res.maxDisplacement).toBeGreaterThan(res.threshold);
    });
  });
});
