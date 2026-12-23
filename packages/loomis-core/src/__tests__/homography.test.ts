import {
  computeHomography,
  computeCornerDrift,
  computeReprojectionErrorPx,
  getPaperReferenceCornersMm,
  mapNormalizedArtToPaperMm,
  PAPER_WIDTH_MM,
  PAPER_HEIGHT_MM,
  PAPER_MARGIN_MM,
  A4_REFERENCE_CORNERS,
  invert3x3,
  transformPointWithMatrix,
} from '../homography';
import { PaperCornerTuple, Point2D } from '../types';

describe('homography and drift tracking', () => {
  // Typical camera perspective quad for an A4 sheet on a table
  const cameraCorners: PaperCornerTuple = [
    { x: 0.15, y: 0.20 }, // TL
    { x: 0.82, y: 0.18 }, // TR
    { x: 0.90, y: 0.85 }, // BR
    { x: 0.10, y: 0.82 }, // BL
  ];

  test('computes homography and accurately maps reference corners to camera corners', () => {
    const H = computeHomography(A4_REFERENCE_CORNERS, cameraCorners);
    expect(H).not.toBeNull();
    if (!H) return;

    for (let i = 0; i < 4; i++) {
      const mapped = H.transformPoint(A4_REFERENCE_CORNERS[i]);
      expect(mapped.x).toBeCloseTo(cameraCorners[i].x, 3);
      expect(mapped.y).toBeCloseTo(cameraCorners[i].y, 3);
    }
  });

  test('inverse homography correctly reconstructs canonical coordinates', () => {
    const H = computeHomography(A4_REFERENCE_CORNERS, cameraCorners);
    expect(H).not.toBeNull();
    if (!H) return;

    for (let i = 0; i < 4; i++) {
      const roundTrip = H.inverseTransformPoint(cameraCorners[i]);
      expect(roundTrip.x).toBeCloseTo(A4_REFERENCE_CORNERS[i].x, 3);
      expect(roundTrip.y).toBeCloseTo(A4_REFERENCE_CORNERS[i].y, 3);
    }
  });

  test('corner drift: small shift (<0.05) does NOT trigger drift alert', () => {
    // Phone shifted slightly by 0.015 (~1.5%)
    const slightlyShiftedCorners: PaperCornerTuple = cameraCorners.map((p) => ({
      x: p.x + 0.012,
      y: p.y - 0.008,
    })) as PaperCornerTuple;

    const drift = computeCornerDrift(cameraCorners, slightlyShiftedCorners);
    expect(drift.isDrifting).toBe(false);
    expect(drift.maxDisplacement).toBeLessThan(0.05);
  });

  test('corner drift: large shift (>0.05) DOES trigger drift alert', () => {
    // Phone bumped or shifted significantly (e.g. 0.08)
    const bumpedCorners: PaperCornerTuple = [
      { x: cameraCorners[0].x + 0.09, y: cameraCorners[0].y },
      cameraCorners[1],
      cameraCorners[2],
      cameraCorners[3],
    ];

    const drift = computeCornerDrift(cameraCorners, bumpedCorners);
    expect(drift.isDrifting).toBe(true);
    expect(drift.maxDisplacement).toBeGreaterThan(0.05);
  });

  test('invert3x3 handles invertible and singular matrices', () => {
    const identity = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
    const inv = invert3x3(identity);
    expect(inv).toEqual(identity);

    const singular = [
      [1, 2, 3],
      [2, 4, 6],
      [3, 6, 9],
    ];
    expect(invert3x3(singular)).toBeNull();
  });

  test('transformPointWithMatrix returns zero point on degenerate perspective w', () => {
    const degenerateMatrix = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 0],
    ];
    const pt = transformPointWithMatrix(degenerateMatrix, { x: 5, y: 5 });
    expect(pt).toEqual({ x: 0, y: 0 });
  });

  test('Hartley-normalized DLT in paper-mm space (portrait 210x297 & landscape 297x210) gives < 0.5 px reprojection error', () => {
    const dstPx: PaperCornerTuple = [
      { x: 112, y: 185 },
      { x: 642, y: 170 },
      { x: 688, y: 954 },
      { x: 84, y: 922 },
    ];
    for (const orient of ['portrait', 'landscape'] as const) {
      const srcMm = getPaperReferenceCornersMm(orient);
      const H = computeHomography(srcMm, dstPx);
      expect(H).not.toBeNull();
      const err = computeReprojectionErrorPx(srcMm, dstPx, H!);
      expect(err.maxPx).toBeLessThan(0.5);
      expect(err.meanPx).toBeLessThan(0.5);
    }
  });

  test('mapNormalizedArtToPaperMm fits overlay inside A4 with 10mm margin and applies mm scale & nudge', () => {
    const tl = mapNormalizedArtToPaperMm(
      { x: 0, y: 0 },
      { orientation: 'portrait', artAspect: PAPER_WIDTH_MM / PAPER_HEIGHT_MM, scale: 1, nudgeXMm: 0, nudgeYMm: 0 }
    );
    const br = mapNormalizedArtToPaperMm(
      { x: 1, y: 1 },
      { orientation: 'portrait', artAspect: PAPER_WIDTH_MM / PAPER_HEIGHT_MM, scale: 1, nudgeXMm: 0, nudgeYMm: 0 }
    );
    expect(tl.x).toBeGreaterThanOrEqual(PAPER_MARGIN_MM - 1e-4);
    expect(tl.y).toBeGreaterThanOrEqual(PAPER_MARGIN_MM - 1e-4);
    expect(br.x).toBeLessThanOrEqual(PAPER_WIDTH_MM - PAPER_MARGIN_MM + 1e-4);
    expect(br.y).toBeLessThanOrEqual(PAPER_HEIGHT_MM - PAPER_MARGIN_MM + 1e-4);

    // Apply +12mm X and -8mm Y nudge in paper-mm space
    const nudged = mapNormalizedArtToPaperMm(
      { x: 0.5, y: 0.5 },
      { orientation: 'portrait', scale: 1, nudgeXMm: 12, nudgeYMm: -8 }
    );
    expect(nudged.x).toBeCloseTo(PAPER_WIDTH_MM / 2 + 12, 3);
    expect(nudged.y).toBeCloseTo(PAPER_HEIGHT_MM / 2 - 8, 3);
  });
});

