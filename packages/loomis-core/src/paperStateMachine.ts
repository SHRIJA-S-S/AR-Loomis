import {
  PaperCornerTuple,
  PaperDetectionResult,
  HomographyMatrix,
} from './types';
import {
  computeCornerDrift,
  computeHomography,
  computeReprojectionErrorPx,
  getPaperReferenceCornersMm,
  PaperOrientation,
} from './homography';
import { CornerKalmanFilter, CornerSmoothingMode } from './cornerFilter';

export type ARTrackingState =
  | 'SCANNING'
  | 'CANDIDATE'
  | 'TRACKING'
  | 'LOCKED'
  | 'LOST';

export interface StateTransitionEntry {
  ts: string;
  from: ARTrackingState;
  to: ARTrackingState;
  reason: string;
}

export interface ARStateMachineOutput {
  state: ARTrackingState;
  corners: PaperCornerTuple | null;
  homography: HomographyMatrix | null;
  orientation: PaperOrientation;
  reprojectionErrorPx: {
    perCornerPx: [number, number, number, number];
    meanPx: number;
    maxPx: number;
  } | null;
  isDrifting: boolean;
  driftDisplacement: number;
  isUpdated: boolean;
  lostDurationMs: number;
  statusNote: string;
}

export interface ARStateMachineOptions {
  /** Required consistent frames to promote CANDIDATE -> TRACKING (default 3) */
  consistentFramesRequired?: number;
  /** Consecutive lost/low-confidence frames before TRACKING -> LOST (default 3) */
  maxLostFrames?: number;
  /** Continuous loss duration (ms) before entering LOST state (default 0 for frame-count mode, 2000ms for live AR) */
  lossTimeoutMs?: number;
  /** Minimum paper detector confidence (default 0.72) */
  minConfidence?: number;
  /** EMA smoothing factor in TRACKING mode (0 < alpha <= 1, default 0.35) */
  smoothingAlpha?: number;
  /** Smoothing algorithm ('kalman' | 'ema', default 'kalman') */
  smoothingMode?: CornerSmoothingMode;
  /** Max normalized diagonal jump allowed per frame before outlier rejection (default 0.14) */
  outlierJumpRatio?: number;
  /** Drift ratio relative to paper diagonal allowed in LOCKED mode before drift alert triggers (default 0.07) */
  lockedDriftRatio?: number;
}

/**
 * Phase A Paper AR State Machine:
 * SCANNING -> CANDIDATE -> TRACKING (follows paper) <-> LOCKED (homography frozen) -> LOST.
 * Uses paper-mm coordinates (210x297 portrait or 297x210 landscape) and Hartley-normalized DLT.
 */
export class ARTrackingStateMachine {
  private state: ARTrackingState = 'SCANNING';
  private orientation: PaperOrientation = 'portrait';
  private goodCorners: PaperCornerTuple | null = null;
  private goodHomography: HomographyMatrix | null = null;
  private candidateCorners: PaperCornerTuple | null = null;
  private consistentCount = 0;
  private lostCount = 0;
  private lossStartedAtMs: number | null = null;
  private lastFrameTsMs: number | null = null;
  private transitions: StateTransitionEntry[] = [];
  private lastReprojError: {
    perCornerPx: [number, number, number, number];
    meanPx: number;
    maxPx: number;
  } | null = null;
  private readonly cornerFilter: CornerKalmanFilter;

  private readonly consistentRequired: number;
  private readonly maxLostFrames: number;
  private readonly lossTimeoutMs: number;
  private readonly minConfidence: number;
  private readonly smoothingAlpha: number;
  private readonly outlierJumpRatio: number;
  private readonly lockedDriftRatio: number;

  constructor(options?: ARStateMachineOptions) {
    this.consistentRequired = options?.consistentFramesRequired ?? 3;
    this.maxLostFrames = options?.maxLostFrames ?? 3;
    this.lossTimeoutMs = options?.lossTimeoutMs ?? 0;
    this.minConfidence = options?.minConfidence ?? 0.72;
    this.smoothingAlpha = options?.smoothingAlpha ?? 0.35;
    this.outlierJumpRatio = options?.outlierJumpRatio ?? 0.14;
    this.lockedDriftRatio = options?.lockedDriftRatio ?? 0.07;
    this.cornerFilter = new CornerKalmanFilter({
      mode: options?.smoothingMode ?? 'kalman',
      emaAlpha: this.smoothingAlpha,
      outlierJumpRatio: this.outlierJumpRatio,
    });
  }

  private transitionTo(next: ARTrackingState, reason: string): void {
    if (this.state === next) return;
    this.transitions.push({
      ts: new Date().toISOString().slice(11, 23),
      from: this.state,
      to: next,
      reason,
    });
    if (this.transitions.length > 30) {
      this.transitions.shift();
    }
    this.state = next;
  }

  getState(): ARTrackingState {
    return this.state;
  }

  getOrientation(): PaperOrientation {
    return this.orientation;
  }

  getTransitions(): StateTransitionEntry[] {
    return [...this.transitions];
  }

  reset(): void {
    this.goodCorners = null;
    this.goodHomography = null;
    this.candidateCorners = null;
    this.consistentCount = 0;
    this.lostCount = 0;
    this.lossStartedAtMs = null;
    this.lastFrameTsMs = null;
    this.lastReprojError = null;
    this.cornerFilter.reset();
    this.transitionTo('SCANNING', 'reset');
  }

  /**
   * Seeds initial calibrated paper bounds (in normalized preview coordinates [0,1])
   * and freezes in LOCKED (tripod) mode or starts in TRACKING.
   */
  setCalibration(
    corners: PaperCornerTuple,
    orientation: PaperOrientation = 'portrait',
    startLocked = false,
    previewSize: { width: number; height: number } = { width: 412, height: 892 }
  ): ARStateMachineOutput {
    this.orientation = orientation;
    const cloned = corners.map((c) => ({ ...c })) as PaperCornerTuple;
    const srcMm = getPaperReferenceCornersMm(orientation);
    const H = computeHomography(srcMm, cloned);
    this.goodCorners = cloned;
    this.goodHomography = H;
    this.cornerFilter.reset(cloned);
    this.candidateCorners = null;
    this.consistentCount = this.consistentRequired;
    this.lostCount = 0;
    this.lossStartedAtMs = null;
    if (H) {
      const dstPx = cloned.map((c) => ({
        x: c.x * previewSize.width,
        y: c.y * previewSize.height,
      })) as PaperCornerTuple;
      const srcH = computeHomography(srcMm, dstPx);
      this.lastReprojError = srcH ? computeReprojectionErrorPx(srcMm, dstPx, srcH) : null;
    }

    this.transitionTo(
      startLocked ? 'LOCKED' : 'TRACKING',
      startLocked ? 'calibrated_locked' : 'calibrated_tracking'
    );

    return {
      state: this.state,
      corners: this.goodCorners,
      homography: this.goodHomography,
      orientation: this.orientation,
      reprojectionErrorPx: this.lastReprojError,
      isDrifting: false,
      driftDisplacement: 0,
      isUpdated: true,
      lostDurationMs: 0,
      statusNote: startLocked ? 'Calibration locked (tripod mode)' : 'Following paper',
    };
  }

  /** Freeze homography on LOCKED (tripod mode). */
  lock(): void {
    if (this.goodCorners && this.goodHomography) {
      this.transitionTo('LOCKED', 'user_lock');
    }
  }

  /** Resume active paper tracking (TRACKING if calibrated, otherwise SCANNING). */
  followPaper(): void {
    this.lostCount = 0;
    this.candidateCorners = null;
    this.consistentCount = 0;
    if (this.goodCorners && this.goodHomography) {
      this.transitionTo('TRACKING', 'user_follow_paper');
    } else {
      this.transitionTo('SCANNING', 'user_follow_rescan');
    }
  }

  /**
   * Feeds a live paper detector result (corners in preview [0,1] space).
   */
  processFrame(
    detection: PaperDetectionResult,
    previewSize: { width: number; height: number } = { width: 412, height: 892 },
    timestampMs: number = Date.now()
  ): ARStateMachineOutput {
    const dtSec =
      this.lastFrameTsMs !== null
        ? Math.max(0.005, Math.min(0.2, (timestampMs - this.lastFrameTsMs) / 1000))
        : 1 / 30;
    this.lastFrameTsMs = timestampMs;

    const valid =
      detection.detected &&
      Boolean(detection.corners) &&
      detection.confidence >= this.minConfidence;

    const detOrient: PaperOrientation =
      detection.orientation === 'landscape' ? 'landscape' : 'portrait';

    // LOCKED MODE: Homography stays frozen! Only compute drift alert against frozen quad.
    if (this.state === 'LOCKED') {
      if (valid && detection.corners && this.goodCorners) {
        const drift = computeCornerDrift(
          this.goodCorners,
          detection.corners,
          this.lockedDriftRatio
        );
        return {
          state: 'LOCKED',
          corners: this.goodCorners,
          homography: this.goodHomography,
          orientation: this.orientation,
          reprojectionErrorPx: this.lastReprojError,
          isDrifting: drift.isDrifting,
          driftDisplacement: drift.maxDisplacement,
          isUpdated: false,
          lostDurationMs: 0,
          statusNote: drift.isDrifting
            ? 'Paper shifted — tap Recalibrate or Follow paper'
            : 'H frozen (tripod mode)',
        };
      }
      // Low confidence / hand occlusion in LOCKED keeps frozen homography without fake drift
      return {
        state: 'LOCKED',
        corners: this.goodCorners,
        homography: this.goodHomography,
        orientation: this.orientation,
        reprojectionErrorPx: this.lastReprojError,
        isDrifting: false,
        driftDisplacement: 0,
        isUpdated: false,
        lostDurationMs: 0,
        statusNote: 'H frozen (tripod mode)',
      };
    }

    // FAILED / LOW-CONFIDENCE FRAME (SCANNING, CANDIDATE, TRACKING, LOST)
    if (!valid || !detection.corners) {
      this.lostCount++;
      this.consistentCount = 0;
      this.candidateCorners = null;
      if (this.lossStartedAtMs === null) {
        this.lossStartedAtMs = timestampMs;
      }
      const lostDurationMs = Math.max(0, timestampMs - this.lossStartedAtMs);

      const frameLimitMet = this.lostCount >= this.maxLostFrames;
      const timeLimitMet =
        this.lossTimeoutMs <= 0 || lostDurationMs > this.lossTimeoutMs;

      if (this.state === 'TRACKING' && frameLimitMet && timeLimitMet) {
        this.transitionTo('LOST', `lost_${this.lostCount}_frames_${lostDurationMs}ms`);
      } else if (this.state === 'CANDIDATE') {
        this.transitionTo('SCANNING', 'candidate_dropped');
      }

      return {
        state: this.state,
        corners: this.goodCorners,
        homography: this.goodHomography,
        orientation: this.orientation,
        reprojectionErrorPx: this.lastReprojError,
        isDrifting: false,
        driftDisplacement: 0,
        isUpdated: false,
        lostDurationMs,
        statusNote:
          this.state === 'LOST'
            ? 'Paper lost — holding last good homography'
            : 'Holding last good H',
      };
    }

    // CONFIDENT DETECTION RECEIVED
    const newCorners = detection.corners;
    this.lostCount = 0;
    this.lossStartedAtMs = null;

    // SCANNING / LOST -> CANDIDATE (or immediate TRACKING recovery if we already had calibration)
    if (this.state === 'SCANNING' || this.state === 'LOST') {
      this.candidateCorners = newCorners;
      this.consistentCount = 1;
      this.transitionTo('CANDIDATE', 'first_confident_quad');
      return {
        state: this.state,
        corners: this.goodCorners || newCorners,
        homography: this.goodHomography,
        orientation: this.goodCorners ? this.orientation : detOrient,
        reprojectionErrorPx: this.lastReprojError,
        isDrifting: false,
        driftDisplacement: 0,
        isUpdated: false,
        lostDurationMs: 0,
        statusNote: `Candidate 1/${this.consistentRequired}`,
      };
    }

    // CANDIDATE -> accumulate consistency before promoting to TRACKING
    if (this.state === 'CANDIDATE') {
      if (this.candidateCorners) {
        const cDrift = computeCornerDrift(
          this.candidateCorners,
          newCorners,
          this.outlierJumpRatio
        );
        if (!cDrift.isDrifting) {
          this.consistentCount++;
          this.candidateCorners = newCorners;
        } else {
          // Outlier jump during candidate phase -> restart candidate
          this.candidateCorners = newCorners;
          this.consistentCount = 1;
        }
      } else {
        this.candidateCorners = newCorners;
        this.consistentCount = 1;
      }

      if (this.consistentCount >= this.consistentRequired) {
        this.orientation = detOrient;
        const srcMm = getPaperReferenceCornersMm(this.orientation);
        const H = computeHomography(srcMm, newCorners);
        if (H) {
          this.goodCorners = newCorners.map((c) => ({ ...c })) as PaperCornerTuple;
          this.goodHomography = H;
          this.cornerFilter.reset(this.goodCorners);
          const dstPx = newCorners.map((c) => ({
            x: c.x * previewSize.width,
            y: c.y * previewSize.height,
          })) as PaperCornerTuple;
          const hPx = computeHomography(srcMm, dstPx);
          this.lastReprojError = hPx ? computeReprojectionErrorPx(srcMm, dstPx, hPx) : null;
          this.transitionTo('TRACKING', 'candidate_confirmed');
          return {
            state: 'TRACKING',
            corners: this.goodCorners,
            homography: this.goodHomography,
            orientation: this.orientation,
            reprojectionErrorPx: this.lastReprojError,
            isDrifting: false,
            driftDisplacement: 0,
            isUpdated: true,
            lostDurationMs: 0,
            statusNote: 'Tracking paper',
          };
        }
      }

      return {
        state: 'CANDIDATE',
        corners: this.goodCorners || newCorners,
        homography: this.goodHomography,
        orientation: this.orientation,
        reprojectionErrorPx: this.lastReprojError,
        isDrifting: false,
        driftDisplacement: 0,
        isUpdated: false,
        lostDurationMs: 0,
        statusNote: `Candidate ${this.consistentCount}/${this.consistentRequired}`,
      };
    }

    // TRACKING MODE: Kalman/EMA corner smoothing + outlier rejection
    if (this.goodCorners) {
      const preDrift = computeCornerDrift(
        this.goodCorners,
        newCorners,
        this.outlierJumpRatio
      );
      const filtered = this.cornerFilter.update(
        newCorners,
        dtSec,
        detection.confidence
      );
      if (filtered.rejectedOutlier) {
        // Outlier rejection: hold last good corners & homography cleanly
        return {
          state: 'TRACKING',
          corners: this.goodCorners,
          homography: this.goodHomography,
          orientation: this.orientation,
          reprojectionErrorPx: this.lastReprojError,
          isDrifting: false,
          driftDisplacement: preDrift.maxDisplacement,
          isUpdated: false,
          lostDurationMs: 0,
          statusNote: 'Outlier rejected — holding smooth H',
        };
      }

      const smoothed = filtered.corners;
      this.orientation = detOrient;
      const srcMm = getPaperReferenceCornersMm(this.orientation);
      const H = computeHomography(srcMm, smoothed);
      if (H) {
        this.goodCorners = smoothed;
        this.goodHomography = H;
        const dstPx = smoothed.map((c) => ({
          x: c.x * previewSize.width,
          y: c.y * previewSize.height,
        })) as PaperCornerTuple;
        const hPx = computeHomography(srcMm, dstPx);
        this.lastReprojError = hPx ? computeReprojectionErrorPx(srcMm, dstPx, hPx) : null;
      }

      return {
        state: 'TRACKING',
        corners: this.goodCorners,
        homography: this.goodHomography,
        orientation: this.orientation,
        reprojectionErrorPx: this.lastReprojError,
        isDrifting: false,
        driftDisplacement: preDrift.maxDisplacement,
        isUpdated: true,
        lostDurationMs: 0,
        statusNote: 'Tracking paper',
      };
    }

    return {
      state: this.state,
      corners: this.goodCorners,
      homography: this.goodHomography,
      orientation: this.orientation,
      reprojectionErrorPx: this.lastReprojError,
      isDrifting: false,
      driftDisplacement: 0,
      isUpdated: false,
      lostDurationMs: 0,
      statusNote: 'Tracking paper',
    };
  }
}
