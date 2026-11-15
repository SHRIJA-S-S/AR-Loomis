import {
  computeHomography,
  computeCornerDrift,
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
});

