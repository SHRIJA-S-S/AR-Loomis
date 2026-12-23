import { mapMediaPipeToFacialLandmarks, MEDIAPIPE_INDICES } from '../mediapipe';
import { buildLoomisSteps } from '../steps';

describe('MediaPipe Face Mesh landmark mapping', () => {
  it('throws error when landmark array has fewer than 468 points', () => {
    expect(() => mapMediaPipeToFacialLandmarks([])).toThrow();
    expect(() => mapMediaPipeToFacialLandmarks(new Array(400).fill({ x: 0, y: 0 }))).toThrow();
  });

  it('correctly maps 468 landmarks into canonical FacialLandmarks', () => {
    // Generate 478 mock landmarks representing a realistic face
    const raw478: { x: number; y: number; z?: number }[] = Array.from({ length: 478 }, (_, idx) => {
      // Default normalized point
      return { x: 0.5 + (idx % 10) * 0.01, y: 0.5 + Math.floor(idx / 50) * 0.03, z: 0 };
    });

    // Set specific anatomical coordinates
    raw478[MEDIAPIPE_INDICES.CHIN] = { x: 0.50, y: 0.88, z: 0 };
    raw478[MEDIAPIPE_INDICES.NOSE_BASE] = { x: 0.50, y: 0.62, z: 0 };
    raw478[MEDIAPIPE_INDICES.LEFT_BROW_INNER] = { x: 0.46, y: 0.38, z: 0 };
    raw478[MEDIAPIPE_INDICES.RIGHT_BROW_INNER] = { x: 0.54, y: 0.38, z: 0 };
    raw478[MEDIAPIPE_INDICES.LEFT_CHEEK] = { x: 0.22, y: 0.55, z: 0 };
    raw478[MEDIAPIPE_INDICES.RIGHT_CHEEK] = { x: 0.78, y: 0.55, z: 0 };
    raw478[MEDIAPIPE_INDICES.LEFT_IRIS] = { x: 0.35, y: 0.42, z: 0 };
    raw478[MEDIAPIPE_INDICES.RIGHT_IRIS] = { x: 0.65, y: 0.42, z: 0 };
    raw478[MEDIAPIPE_INDICES.FOREHEAD] = { x: 0.50, y: 0.20, z: 0 };

    const mapped = mapMediaPipeToFacialLandmarks(raw478);

    expect(mapped.chin).toEqual({ x: 0.50, y: 0.88 });
    expect(mapped.noseBase).toEqual({ x: 0.50, y: 0.62 });
    expect(mapped.browCenter).toEqual({ x: 0.50, y: 0.38 });
    expect(mapped.leftPupil).toEqual({ x: 0.35, y: 0.42 });
    expect(mapped.rightPupil).toEqual({ x: 0.65, y: 0.42 });
    expect(mapped.leftCheek).toEqual({ x: 0.22, y: 0.55 });
    expect(mapped.rightCheek).toEqual({ x: 0.78, y: 0.55 });
    expect(mapped.jawline).toHaveLength(17);
    expect(mapped.allPoints).toHaveLength(68);

    // Verify it feeds directly into buildLoomisSteps without error
    const steps = buildLoomisSteps(mapped);
    expect(steps).toHaveLength(5);
    expect(steps[0].title).toBe('1. Cranium Sphere');
    expect(steps[1].title).toBe('2. Side Plane Cuts');
    expect(steps[2].title).toBe('3. Center Line & Brow Line');
    expect(steps[3].title).toBe('4. The Rule of Thirds');
    expect(steps[4].title).toBe('5. Jaw & Cheekbones');
  });
});
