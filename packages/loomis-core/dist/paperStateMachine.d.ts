import { PaperCornerTuple, PaperDetectionResult, HomographyMatrix } from './types';
import { PaperOrientation } from './homography';
import { CornerSmoothingMode } from './cornerFilter';
export type ARTrackingState = 'SCANNING' | 'CANDIDATE' | 'TRACKING' | 'LOCKED' | 'LOST';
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
export declare class ARTrackingStateMachine {
    private state;
    private orientation;
    private goodCorners;
    private goodHomography;
    private candidateCorners;
    private consistentCount;
    private lostCount;
    private lossStartedAtMs;
    private lastFrameTsMs;
    private transitions;
    private lastReprojError;
    private readonly cornerFilter;
    private readonly consistentRequired;
    private readonly maxLostFrames;
    private readonly lossTimeoutMs;
    private readonly minConfidence;
    private readonly smoothingAlpha;
    private readonly outlierJumpRatio;
    private readonly lockedDriftRatio;
    constructor(options?: ARStateMachineOptions);
    private transitionTo;
    getState(): ARTrackingState;
    getOrientation(): PaperOrientation;
    getTransitions(): StateTransitionEntry[];
    reset(): void;
    /**
     * Seeds initial calibrated paper bounds (in normalized preview coordinates [0,1])
     * and freezes in LOCKED (tripod) mode or starts in TRACKING.
     */
    setCalibration(corners: PaperCornerTuple, orientation?: PaperOrientation, startLocked?: boolean, previewSize?: {
        width: number;
        height: number;
    }): ARStateMachineOutput;
    /** Freeze homography on LOCKED (tripod mode). */
    lock(): void;
    /** Resume active paper tracking (TRACKING if calibrated, otherwise SCANNING). */
    followPaper(): void;
    /**
     * Feeds a live paper detector result (corners in preview [0,1] space).
     */
    processFrame(detection: PaperDetectionResult, previewSize?: {
        width: number;
        height: number;
    }, timestampMs?: number): ARStateMachineOutput;
}
