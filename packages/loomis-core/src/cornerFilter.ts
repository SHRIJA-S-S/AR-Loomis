import { Point2D, PaperCornerTuple } from './types';
import { computeCornerDrift } from './homography';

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

interface CornerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  pPos: number;
  pVel: number;
}

/**
 * 2D constant-velocity Kalman filter for each of the 4 normalized paper corners.
 * Smooths detection jitter while preserving responsiveness during phone/paper motion
 * and supporting gyroscope prediction between detections.
 */
export class CornerKalmanFilter {
  private states: [CornerState, CornerState, CornerState, CornerState] | null = null;
  private pendingOutlier: PaperCornerTuple | null = null;
  private pendingOutlierCount = 0;

  private readonly mode: CornerSmoothingMode;
  private readonly emaAlpha: number;
  private readonly processNoise: number;
  private readonly measurementNoise: number;
  private readonly velocityDamping: number;
  private readonly outlierJumpRatio: number;
  private readonly consecutiveOverrideFrames: number;

  constructor(options?: CornerKalmanOptions) {
    this.mode = options?.mode ?? 'kalman';
    this.emaAlpha = options?.emaAlpha ?? 0.35;
    this.processNoise = options?.processNoise ?? 0.0025;
    this.measurementNoise = options?.measurementNoise ?? 0.0004;
    this.velocityDamping = options?.velocityDamping ?? 0.72;
    this.outlierJumpRatio = options?.outlierJumpRatio ?? 0.18;
    this.consecutiveOverrideFrames = options?.consecutiveOverrideFrames ?? 3;
  }

  reset(initialCorners?: PaperCornerTuple): void {
    this.pendingOutlier = null;
    this.pendingOutlierCount = 0;
    if (!initialCorners) {
      this.states = null;
      return;
    }
    this.states = initialCorners.map((c) => ({
      x: c.x,
      y: c.y,
      vx: 0,
      vy: 0,
      pPos: 0.01,
      pVel: 0.01,
    })) as [CornerState, CornerState, CornerState, CornerState];
  }

  getCorners(): PaperCornerTuple | null {
    if (!this.states) return null;
    return this.states.map((s) => ({ x: s.x, y: s.y })) as PaperCornerTuple;
  }

  /**
   * Predicts corners forward over dtSec using current velocity and optional gyroscope
   * normalized motion delta (dx, dy) + in-plane roll angle dTheta around center (0.5, 0.5).
   */
  predict(
    dtSec: number,
    gyroMotion?: { dx: number; dy: number; dThetaRad: number }
  ): PaperCornerTuple | null {
    if (!this.states) return null;
    const dt = Math.max(0.001, Math.min(0.2, dtSec));
    const cosT = gyroMotion ? Math.cos(gyroMotion.dThetaRad) : 1;
    const sinT = gyroMotion ? Math.sin(gyroMotion.dThetaRad) : 0;
    const gdx = gyroMotion ? gyroMotion.dx : 0;
    const gdy = gyroMotion ? gyroMotion.dy : 0;

    for (let i = 0; i < 4; i++) {
      const s = this.states[i];
      // Constant-velocity prediction
      let px = s.x + s.vx * dt;
      let py = s.y + s.vy * dt;

      // Apply gyroscope angular shift + roll rotation around preview center
      if (gyroMotion) {
        const cx = px - 0.5;
        const cy = py - 0.5;
        px = 0.5 + (cx * cosT - cy * sinT) + gdx;
        py = 0.5 + (cx * sinT + cy * cosT) + gdy;
      }

      s.x = px;
      s.y = py;
      s.vx *= this.velocityDamping;
      s.vy *= this.velocityDamping;
      s.pPos += s.pVel * dt * dt + this.processNoise * dt;
      s.pVel += this.processNoise;
    }

    return this.getCorners();
  }

  /**
   * Updates filter state with a newly detected 4-corner quad in normalized [0, 1] coords.
   * Rejects single-frame spikes while adapting cleanly if consecutive frames confirm rapid relocation.
   */
  update(
    measured: PaperCornerTuple,
    dtSec: number = 1 / 30,
    confidence: number = 0.9
  ): { corners: PaperCornerTuple; accepted: boolean; rejectedOutlier: boolean } {
    if (!this.states) {
      this.reset(measured);
      return {
        corners: this.getCorners()!,
        accepted: true,
        rejectedOutlier: false,
      };
    }

    const current = this.getCorners()!;
    const jump = computeCornerDrift(current, measured, this.outlierJumpRatio);

    if (jump.isDrifting) {
      if (this.pendingOutlier) {
        const consistentWithPending = !computeCornerDrift(
          this.pendingOutlier,
          measured,
          this.outlierJumpRatio
        ).isDrifting;
        if (consistentWithPending) {
          this.pendingOutlierCount++;
          this.pendingOutlier = measured.map((c) => ({ ...c })) as PaperCornerTuple;
        } else {
          this.pendingOutlier = measured.map((c) => ({ ...c })) as PaperCornerTuple;
          this.pendingOutlierCount = 1;
        }
      } else {
        this.pendingOutlier = measured.map((c) => ({ ...c })) as PaperCornerTuple;
        this.pendingOutlierCount = 1;
      }

      if (this.pendingOutlierCount < this.consecutiveOverrideFrames) {
        return {
          corners: current,
          accepted: false,
          rejectedOutlier: true,
        };
      }
      // Confirmed fast relocation across consecutive frames -> reset smoothly to new pose
      this.reset(measured);
      return {
        corners: this.getCorners()!,
        accepted: true,
        rejectedOutlier: false,
      };
    }

    this.pendingOutlier = null;
    this.pendingOutlierCount = 0;

    const dt = Math.max(0.004, Math.min(0.2, dtSec));
    const confFactor = Math.max(0.35, Math.min(1.0, confidence));

    if (this.mode === 'ema') {
      const a = this.emaAlpha * confFactor;
      for (let i = 0; i < 4; i++) {
        const s = this.states[i];
        const nx = s.x * (1 - a) + measured[i].x * a;
        const ny = s.y * (1 - a) + measured[i].y * a;
        s.vx = (nx - s.x) / dt;
        s.vy = (ny - s.y) / dt;
        s.x = nx;
        s.y = ny;
      }
      return {
        corners: this.getCorners()!,
        accepted: true,
        rejectedOutlier: false,
      };
    }

    // 2D decoupled Kalman measurement update with confidence-weighted measurement noise
    const R = this.measurementNoise / (confFactor * confFactor);
    for (let i = 0; i < 4; i++) {
      const s = this.states[i];
      // Predict step
      const predX = s.x + s.vx * dt;
      const predY = s.y + s.vy * dt;
      const predPPos = s.pPos + s.pVel * dt * dt + this.processNoise * dt;

      // Kalman gain
      const K = predPPos / (predPPos + R);
      const innovX = measured[i].x - predX;
      const innovY = measured[i].y - predY;

      s.x = predX + K * innovX;
      s.y = predY + K * innovY;
      // Update velocity gently with damping
      const instVx = innovX / dt;
      const instVy = innovY / dt;
      s.vx = s.vx * this.velocityDamping + instVx * (K * 0.45);
      s.vy = s.vy * this.velocityDamping + instVy * (K * 0.45);

      s.pPos = (1 - K) * predPPos;
      s.pVel = Math.max(1e-5, (1 - K * 0.5) * (s.pVel + this.processNoise));
    }

    return {
      corners: this.getCorners()!,
      accepted: true,
      rejectedOutlier: false,
    };
  }
}

/**
 * Converts gyroscope angular velocities (rad/s) in portrait device coordinates
 * into normalized preview image translation (dx, dy) and roll rotation (dThetaRad).
 * Phone camera typical vertical FOV ~60 deg (1.047 rad), horizontal FOV ~46 deg (0.803 rad).
 */
export function gyroRatesToNormalizedDelta(
  wxRadPerSec: number,
  wyRadPerSec: number,
  wzRadPerSec: number,
  dtSec: number,
  fovXRad: number = 0.803,
  fovYRad: number = 1.047
): { dx: number; dy: number; dThetaRad: number } {
  const dt = Math.max(0, Math.min(0.1, dtSec));
  // Small-angle projection: panning right (negative wy) moves world features left in image
  const dx = (-wyRadPerSec * dt) / Math.max(0.2, fovXRad);
  const dy = (wxRadPerSec * dt) / Math.max(0.2, fovYRad);
  const dThetaRad = -wzRadPerSec * dt;
  return { dx, dy, dThetaRad };
}
