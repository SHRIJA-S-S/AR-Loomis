import {
  mapSnapshotCornersToPreview,
  mapSnapshotPointToPreview,
  resolveEffectiveExifOrientation,
} from '../cameraMapping';
import { PaperCornerTuple } from '../types';

describe('Snapshot-to-Preview Coordinate Mapping (Item 2)', () => {
  test('auto-rotates landscape sensor snapshot (640x480) to portrait CameraView (400x700) and accounts for cover crop', () => {
    // Raw sensor is 640x480 (landscape). Center point (0.5, 0.5) should still map to (0.5, 0.5).
    const center = mapSnapshotPointToPreview(
      { x: 0.5, y: 0.5 },
      {
        snapshotSize: { width: 640, height: 480 },
        previewSize: { width: 400, height: 700 },
        autoRotateToMatchPreview: true,
        resizeMode: 'cover',
      }
    );

    expect(center.appliedRotationDeg).toBe(90);
    expect(center.effectiveSize).toEqual({ width: 480, height: 640 });
    expect(center.point.x).toBeCloseTo(0.5, 3);
    expect(center.point.y).toBeCloseTo(0.5, 3);

    // Rotated aspect ratio = 480/640 = 0.75; preview aspect ratio = 400/700 = 0.5714
    // Visible X fraction = 0.5714 / 0.75 = 0.7619; visible Y fraction = 1.0
    expect(center.visibleFractionX).toBeCloseTo((400 / 700) / (480 / 640), 3);
    expect(center.visibleFractionY).toBe(1);
  });

  test('maps 90-deg CW rotated A4 paper quad from landscape sensor into ordered portrait preview quad', () => {
    // In raw landscape sensor (width=640, height=480), top-right quadrant rotates to bottom-right in portrait 90 deg CW:
    // Specifically a raw rect [x: 0.2..0.8, y: 0.25..0.75] after 90 deg CW (ux = 1 - y, uy = x):
    // -> rotated [ux: 0.25..0.75, uy: 0.2..0.8]
    const rawCorners: PaperCornerTuple = [
      { x: 0.2, y: 0.25 },
      { x: 0.8, y: 0.25 },
      { x: 0.8, y: 0.75 },
      { x: 0.2, y: 0.75 },
    ];

    const mapped = mapSnapshotCornersToPreview(rawCorners, {
      snapshotSize: { width: 640, height: 480 },
      previewSize: { width: 480, height: 640 }, // exact 3:4 portrait match -> zero crop
      exifOrientation: 6,
      resizeMode: 'cover',
    });

    expect(mapped.appliedRotationDeg).toBe(90);
    // [TL, TR, BR, BL]
    const [tl, tr, br, bl] = mapped.corners;
    expect(tl.x).toBeCloseTo(0.25, 3);
    expect(tl.y).toBeCloseTo(0.2, 3);
    expect(tr.x).toBeCloseTo(0.75, 3);
    expect(tr.y).toBeCloseTo(0.2, 3);
    expect(br.x).toBeCloseTo(0.75, 3);
    expect(br.y).toBeCloseTo(0.8, 3);
    expect(bl.x).toBeCloseTo(0.25, 3);
    expect(bl.y).toBeCloseTo(0.8, 3);
  });

  test('supports horizontal mirror for front camera', () => {
    const res = mapSnapshotPointToPreview(
      { x: 0.2, y: 0.3 },
      {
        snapshotSize: { width: 480, height: 640 },
        previewSize: { width: 480, height: 640 },
        isMirrored: true,
        autoRotateToMatchPreview: false,
      }
    );
    expect(res.point.x).toBeCloseTo(0.8, 4);
    expect(res.point.y).toBeCloseTo(0.3, 4);
  });

  test('prevents EXIF double-rotation when ImageManipulator already baked Orientation=6 into upright pixels', () => {
    const effective = resolveEffectiveExifOrientation(
      { width: 4000, height: 3000 },
      { width: 280, height: 373 },
      6
    );
    expect(effective).toBeUndefined();

    // When pixels match raw landscape orientation, EXIF tag 6 should remain active
    const unbaked = resolveEffectiveExifOrientation(
      { width: 4000, height: 3000 },
      { width: 360, height: 270 },
      6
    );
    expect(unbaked).toBe(6);
  });
});
