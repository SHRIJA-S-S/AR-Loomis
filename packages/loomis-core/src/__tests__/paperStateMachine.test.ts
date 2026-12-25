import { ARTrackingStateMachine } from '../paperStateMachine';
import { CornerKalmanFilter, gyroRatesToNormalizedDelta } from '../cornerFilter';
import {
  computePaperNormToScreenHomography,
  mapNormalizedArtToPaperNorm,
  applyFlatHomography,
} from '../homography';
import { PaperCornerTuple, PaperDetectionResult } from '../types';

function makeDetection(
  corners: PaperCornerTuple,
  confidence = 0.9,
  orientation: 'portrait' | 'landscape' = 'portrait'
): PaperDetectionResult {
  return {
    detected: true,
    corners,
    confidence,
    aspectRatio: orientation === 'portrait' ? Math.SQRT2 : Math.SQRT1_2,
    orientation,
  };
}

function failedDetection(): PaperDetectionResult {
  return {
    detected: false,
    corners: null,
    confidence: 0,
    aspectRatio: Math.SQRT2,
    orientation: 'none',
    failureReason: 'no_quad_found',
    failureMessage: 'no quad',
  };
}

const PORTRAIT_QUAD: PaperCornerTuple = [
  { x: 0.2, y: 0.2 },
  { x: 0.8, y: 0.2 },
  { x: 0.82, y: 0.82 },
  { x: 0.18, y: 0.82 },
];

describe('ARTrackingStateMachine (Phase A)', () => {
  test('progresses SCANNING -> CANDIDATE -> TRACKING <-> LOCKED -> LOST cleanly', () => {
    const sm = new ARTrackingStateMachine({
      consistentFramesRequired: 3,
      maxLostFrames: 3,
      minConfidence: 0.72,
    });

    expect(sm.getState()).toBe('SCANNING');

    // Frame 1 -> CANDIDATE
    const f1 = sm.processFrame(makeDetection(PORTRAIT_QUAD, 0.9));
    expect(f1.state).toBe('CANDIDATE');

    // Frame 2 -> still CANDIDATE (2/3)
    const f2 = sm.processFrame(makeDetection(PORTRAIT_QUAD, 0.92));
    expect(f2.state).toBe('CANDIDATE');

    // Frame 3 -> promoted to TRACKING with < 0.5 px reprojection error
    const f3 = sm.processFrame(makeDetection(PORTRAIT_QUAD, 0.93));
    expect(f3.state).toBe('TRACKING');
    expect(f3.isUpdated).toBe(true);
    expect(f3.homography).not.toBeNull();
    expect(f3.reprojectionErrorPx).not.toBeNull();
    expect(f3.reprojectionErrorPx!.maxPx).toBeLessThan(0.5);

    // Toggle to LOCKED (tripod mode): H stays frozen even when noisy moved quad arrives
    sm.lock();
    expect(sm.getState()).toBe('LOCKED');

    const shiftedQuad: PaperCornerTuple = PORTRAIT_QUAD.map((c) => ({
      x: c.x + 0.1,
      y: c.y,
    })) as PaperCornerTuple;
    const lockedDrift = sm.processFrame(makeDetection(shiftedQuad, 0.95));
    expect(lockedDrift.state).toBe('LOCKED');
    expect(lockedDrift.isDrifting).toBe(true);
    expect(lockedDrift.isUpdated).toBe(false);
    // Frozen corners remain at calibrated position
    expect(lockedDrift.corners![0].x).toBeCloseTo(PORTRAIT_QUAD[0].x, 4);

    // Resume TRACKING via followPaper()
    sm.followPaper();
    expect(sm.getState()).toBe('TRACKING');

    // Outlier jump (>14% diagonal) is rejected cleanly without breaking H
    const outlierRes = sm.processFrame(
      makeDetection(
        PORTRAIT_QUAD.map((c) => ({ x: c.x + 0.25, y: c.y })) as PaperCornerTuple,
        0.95
      )
    );
    expect(outlierRes.state).toBe('TRACKING');
    expect(outlierRes.isUpdated).toBe(false);
    expect(outlierRes.corners![0].x).toBeCloseTo(PORTRAIT_QUAD[0].x, 4);

    // 3 failed frames -> LOST while holding last good H
    sm.processFrame(failedDetection());
    sm.processFrame(failedDetection());
    const lostRes = sm.processFrame(failedDetection());
    expect(lostRes.state).toBe('LOST');
    expect(lostRes.homography).not.toBeNull();
    expect(sm.getTransitions().length).toBeGreaterThanOrEqual(4);
  });

  test('supports smooth updates in TRACKING without drift banner trigger', () => {
    const sm = new ARTrackingStateMachine();
    sm.setCalibration(PORTRAIT_QUAD, 'portrait', false);
    expect(sm.getState()).toBe('TRACKING');

    const slightlyMoved: PaperCornerTuple = PORTRAIT_QUAD.map((c) => ({
      x: c.x + 0.02,
      y: c.y + 0.01,
    })) as PaperCornerTuple;
    const res = sm.processFrame(makeDetection(slightlyMoved, 0.95));
    expect(res.state).toBe('TRACKING');
    expect(res.isUpdated).toBe(true);
    expect(res.isDrifting).toBe(false);
    expect(res.corners![0].x).toBeGreaterThan(PORTRAIT_QUAD[0].x);
    expect(res.corners![0].x).toBeLessThan(slightlyMoved[0].x);
  });

  test('holds last good homography for 2000ms before entering LOST state', () => {
    const sm = new ARTrackingStateMachine({
      maxLostFrames: 3,
      lossTimeoutMs: 2000,
    });
    sm.setCalibration(PORTRAIT_QUAD, 'portrait', false);

    const t0 = 10_000;
    const d1 = sm.processFrame(failedDetection(), undefined, t0);
    expect(d1.state).toBe('TRACKING');
    expect(d1.homography).not.toBeNull();

    const d2 = sm.processFrame(failedDetection(), undefined, t0 + 900);
    expect(d2.state).toBe('TRACKING');
    expect(d2.lostDurationMs).toBe(900);

    const d3 = sm.processFrame(failedDetection(), undefined, t0 + 1950);
    expect(d3.state).toBe('TRACKING');
    expect(d3.lostDurationMs).toBe(1950);

    // > 2000ms triggers LOST while still retaining last good homography
    const d4 = sm.processFrame(failedDetection(), undefined, t0 + 2100);
    expect(d4.state).toBe('LOST');
    expect(d4.homography).not.toBeNull();
    expect(d4.lostDurationMs).toBe(2100);
  });

  test('CornerKalmanFilter smooths jitter, applies gyro delta, and recovers on consecutive shifts', () => {
    const kf = new CornerKalmanFilter({ outlierJumpRatio: 0.12, consecutiveOverrideFrames: 3 });
    kf.reset(PORTRAIT_QUAD);

    // Gyro prediction shifts corners cleanly
    const delta = gyroRatesToNormalizedDelta(0.2, -0.3, 0.05, 0.016);
    const predicted = kf.predict(0.016, delta)!;
    expect(predicted[0].x).not.toBeCloseTo(PORTRAIT_QUAD[0].x, 5);

    // 3 consecutive frames at a distant new position override outlier lock
    const relocated = PORTRAIT_QUAD.map((c) => ({ x: c.x + 0.3, y: c.y })) as PaperCornerTuple;
    expect(kf.update(relocated, 0.033, 0.95).rejectedOutlier).toBe(true);
    expect(kf.update(relocated, 0.033, 0.95).rejectedOutlier).toBe(true);
    const r3 = kf.update(relocated, 0.033, 0.95);
    expect(r3.accepted).toBe(true);
    expect(r3.corners[0].x).toBeCloseTo(relocated[0].x, 3);
  });

  test('normalized paper coordinates [0,1] map accurately through paper-to-screen homography', () => {
    const screenQuad: PaperCornerTuple = [
      { x: 80, y: 120 },
      { x: 340, y: 140 },
      { x: 360, y: 540 },
      { x: 60, y: 520 },
    ];
    const H = computePaperNormToScreenHomography(screenQuad);
    expect(H).not.toBeNull();
    const tl = H!.transformPoint({ x: 0, y: 0 });
    const br = H!.transformPoint({ x: 1, y: 1 });
    expect(tl.x).toBeCloseTo(80, 1);
    expect(tl.y).toBeCloseTo(120, 1);
    expect(br.x).toBeCloseTo(360, 1);
    expect(br.y).toBeCloseTo(540, 1);

    const paperPt = mapNormalizedArtToPaperNorm(
      { x: 0.5, y: 0.5 },
      { orientation: 'portrait', scale: 1.0, nudgeXMm: 0, nudgeYMm: 0, artAspect: 0.75 }
    );
    expect(paperPt.x).toBeCloseTo(0.5, 4);
    expect(paperPt.y).toBeCloseTo(0.5, 4);

    const flatH = [
      H!.matrix[0][0], H!.matrix[0][1], H!.matrix[0][2],
      H!.matrix[1][0], H!.matrix[1][1], H!.matrix[1][2],
      H!.matrix[2][0], H!.matrix[2][1], H!.matrix[2][2],
    ];
    const centerScreen = applyFlatHomography(flatH, paperPt);
    expect(centerScreen.x).toBeGreaterThan(150);
    expect(centerScreen.y).toBeGreaterThan(250);
  });
});
