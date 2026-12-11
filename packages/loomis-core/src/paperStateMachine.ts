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
  statusNote: string;
}

export interface ARStateMachineOptions {
  /** Required consistent frames to promote CANDIDATE -> TRACKING (default 3) */
  consistentFramesRequired?: number;
  /** Consecutive lost/low-confidence frames before TRACKING -> LOST (default 3) */
  maxLostFrames?: number;
  /** Minimum paper detector confidence (default 0.72) */
  minConfidence?: number;
  /** EMA smoothing factor in TRACKING mode (0 < alpha <= 1, default 0.35) */
  smoothingAlpha?: number;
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
  private transitions: StateTransitionEntry[] = [];
  private lastReprojError: {
    perCornerPx: [number, number, number, number];
    meanPx: number;
    maxPx: number;
  } | null = null;

  private readonly consistentRequired: number;
  private readonly maxLostFrames: number;
  private readonly minConfidence: number;
  private readonly smoothingAlpha: number;
  private readonly outlierJumpRatio: number;
  private readonly lockedDriftRatio: number;

  constructor(options?: ARStateMachineOptions) {
    this.consistentRequired = options?.consistentFramesRequired ?? 3;
    this.maxLostFrames = options?.maxLostFrames ?? 3;
    this.minConfidence = options?.minConfidence ?? 0.72;
    this.smoothingAlpha = options?.smoothingAlpha ?? 0.35;
    this.outlierJumpRatio = options?.outlierJumpRatio ?? 0.14;
    this.lockedDriftRatio = options?.lockedDriftRatio ?? 0.07;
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
    this.lastReprojError = null;
    this.transitionTo('SCANNING', 'reset');
  }

  /**
   * Seeds initial calibrated paper bounds (in normalized preview coordinates [0,1])
   * and freezes in LOCKED (tripod) mode or starts in TRACKING.
   */
  setCalibration(
    corners: PaperCornerTuple,
    orientation: PaperOrientation = 'portrait',
    startLocked = true,
    previewSize: { width: number; height: number } = { width: 412, height: 892 }
  ): ARStateMachineOutput {
    this.orientation = orientation;
    const cloned = corners.map((c) => ({ ...c })) as PaperCornerTuple;
    const srcMm = getPaperReferenceCornersMm(orientation);
    const H = computeHomography(srcMm, cloned);
    this.goodCorners = cloned;
    this.goodHomography = H;
    this.candidateCorners = null;
    this.consistentCount = this.consistentRequired;
    this.lostCount = 0;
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
    previewSize: { width: number; height: number } = { width: 412, height: 892 }
  ): ARStateMachineOutput {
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
        statusNote: 'H frozen (tripod mode)',
      };
    }

    // FAILED / LOW-CONFIDENCE FRAME (SCANNING, CANDIDATE, TRACKING, LOST)
    if (!valid || !detection.corners) {
      this.lostCount++;
      this.consistentCount = 0;
      this.candidateCorners = null;

      if (this.state === 'TRACKING' && this.lostCount >= this.maxLostFrames) {
        this.transitionTo('LOST', `lost_${this.lostCount}_frames`);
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
        statusNote:
          this.state === 'LOST'
            ? 'Paper lost — holding last good homography'
            : 'Low confidence — holding last good H',
      };
    }

    // CONFIDENT DETECTION RECEIVED
    const newCorners = detection.corners;
    this.lostCount = 0;

    // SCANNING -> CANDIDATE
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
        statusNote: `Candidate ${this.consistentCount}/${this.consistentRequired}`,
      };
    }

    // TRACKING MODE: outlier rejection + EMA smoothing
    if (this.goodCorners) {
      const jump = computeCornerDrift(
        this.goodCorners,
        newCorners,
        this.outlierJumpRatio
      );
      if (jump.isDrifting) {
        // Outlier rejection: hold last good corners & homography cleanly
        return {
          state: 'TRACKING',
          corners: this.goodCorners,
          homography: this.goodHomography,
          orientation: this.orientation,
          reprojectionErrorPx: this.lastReprojError,
          isDrifting: false,
          driftDisplacement: jump.maxDisplacement,
          isUpdated: false,
          statusNote: 'Outlier rejected — holding smooth H',
        };
      }

      // Smooth EMA update (allow orientation update only if aspect legitimately flips & stable)
      const alpha = this.smoothingAlpha;
      const smoothed = this.goodCorners.map((prevPt, idx) => ({
        x: prevPt.x * (1 - alpha) + newCorners[idx].x * alpha,
        y: prevPt.y * (1 - alpha) + newCorners[idx].y * alpha,
      })) as PaperCornerTuple;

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
        driftDisplacement: jump.maxDisplacement,
        isUpdated: true,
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
      statusNote: 'Tracking paper',
    };
  }
}
