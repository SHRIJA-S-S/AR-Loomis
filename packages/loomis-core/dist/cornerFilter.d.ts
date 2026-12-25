import { PaperCornerTuple } from './types';
export type CornerSmoothingMode = 'kalman' | 'ema';
export interface CornerKalmanOptions {
    mode?: CornerSmoothingMode;
    /** EMA alpha when mode === 'ema' (default 0.35) */
    emaAlpha?: number;
    /** Process noise covariance for position/velocity (default 0.0025) */
    processNoise?: number;
    /** Base measurement noise variance (default 0.0004) */
    measurementNoise?: number;
    /** Velocity damping per frame to prevent overshoot when motion stops (default 0.72) */
    velocityDamping?: number;
    /** Outlier jump ratio relative to paper diagonal (default 0.18) */
    outlierJumpRatio?: number;
    /** Consecutive consistent outlier frames required to accept a fast relocation (default 3) */
    consecutiveOverrideFrames?: number;
}
/**
 * 2D constant-velocity Kalman filter for each of the 4 normalized paper corners.
 * Smooths detection jitter while preserving responsiveness during phone/paper motion
 * and supporting gyroscope prediction between detections.
 */
export declare class CornerKalmanFilter {
    private states;
    private pendingOutlier;
    private pendingOutlierCount;
    private readonly mode;
    private readonly emaAlpha;
    private readonly processNoise;
    private readonly measurementNoise;
    private readonly velocityDamping;
    private readonly outlierJumpRatio;
    private readonly consecutiveOverrideFrames;
    constructor(options?: CornerKalmanOptions);
    reset(initialCorners?: PaperCornerTuple): void;
    getCorners(): PaperCornerTuple | null;
    /**
     * Predicts corners forward over dtSec using current velocity and optional gyroscope
     * normalized motion delta (dx, dy) + in-plane roll angle dTheta around center (0.5, 0.5).
     */
    predict(dtSec: number, gyroMotion?: {
        dx: number;
        dy: number;
        dThetaRad: number;
    }): PaperCornerTuple | null;
    /**
     * Updates filter state with a newly detected 4-corner quad in normalized [0, 1] coords.
     * Rejects single-frame spikes while adapting cleanly if consecutive frames confirm rapid relocation.
     */
    update(measured: PaperCornerTuple, dtSec?: number, confidence?: number): {
        corners: PaperCornerTuple;
        accepted: boolean;
        rejectedOutlier: boolean;
    };
}
/**
 * Converts gyroscope angular velocities (rad/s) in portrait device coordinates
 * into normalized preview image translation (dx, dy) and roll rotation (dThetaRad).
 * Phone camera typical vertical FOV ~60 deg (1.047 rad), horizontal FOV ~46 deg (0.803 rad).
 */
export declare function gyroRatesToNormalizedDelta(wxRadPerSec: number, wyRadPerSec: number, wzRadPerSec: number, dtSec: number, fovXRad?: number, fovYRad?: number): {
    dx: number;
    dy: number;
    dThetaRad: number;
};
