"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ARTrackingStateMachine = void 0;
const homography_1 = require("./homography");
const cornerFilter_1 = require("./cornerFilter");
/**
 * Phase A Paper AR State Machine:
 * SCANNING -> CANDIDATE -> TRACKING (follows paper) <-> LOCKED (homography frozen) -> LOST.
 * Uses paper-mm coordinates (210x297 portrait or 297x210 landscape) and Hartley-normalized DLT.
 */
class ARTrackingStateMachine {
    state = 'SCANNING';
    orientation = 'portrait';
    goodCorners = null;
    goodHomography = null;
    candidateCorners = null;
    consistentCount = 0;
    lostCount = 0;
    lossStartedAtMs = null;
    lastFrameTsMs = null;
    transitions = [];
    lastReprojError = null;
    cornerFilter;
    consistentRequired;
    maxLostFrames;
    lossTimeoutMs;
    minConfidence;
    smoothingAlpha;
    outlierJumpRatio;
    lockedDriftRatio;
    constructor(options) {
        this.consistentRequired = options?.consistentFramesRequired ?? 3;
        this.maxLostFrames = options?.maxLostFrames ?? 3;
        this.lossTimeoutMs = options?.lossTimeoutMs ?? 0;
        this.minConfidence = options?.minConfidence ?? 0.72;
        this.smoothingAlpha = options?.smoothingAlpha ?? 0.35;
        this.outlierJumpRatio = options?.outlierJumpRatio ?? 0.14;
        this.lockedDriftRatio = options?.lockedDriftRatio ?? 0.07;
        this.cornerFilter = new cornerFilter_1.CornerKalmanFilter({
            mode: options?.smoothingMode ?? 'kalman',
            emaAlpha: this.smoothingAlpha,
            outlierJumpRatio: this.outlierJumpRatio,
        });
    }
    transitionTo(next, reason) {
        if (this.state === next)
            return;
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
    getState() {
        return this.state;
    }
    getOrientation() {
        return this.orientation;
    }
    getTransitions() {
        return [...this.transitions];
    }
    reset() {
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
    setCalibration(corners, orientation = 'portrait', startLocked = false, previewSize = { width: 412, height: 892 }) {
        this.orientation = orientation;
        const cloned = corners.map((c) => ({ ...c }));
        const srcMm = (0, homography_1.getPaperReferenceCornersMm)(orientation);
        const H = (0, homography_1.computeHomography)(srcMm, cloned);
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
            }));
            const srcH = (0, homography_1.computeHomography)(srcMm, dstPx);
            this.lastReprojError = srcH ? (0, homography_1.computeReprojectionErrorPx)(srcMm, dstPx, srcH) : null;
        }
        this.transitionTo(startLocked ? 'LOCKED' : 'TRACKING', startLocked ? 'calibrated_locked' : 'calibrated_tracking');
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
    lock() {
        if (this.goodCorners && this.goodHomography) {
            this.transitionTo('LOCKED', 'user_lock');
        }
    }
    /** Resume active paper tracking (TRACKING if calibrated, otherwise SCANNING). */
    followPaper() {
        this.lostCount = 0;
        this.candidateCorners = null;
        this.consistentCount = 0;
        if (this.goodCorners && this.goodHomography) {
            this.transitionTo('TRACKING', 'user_follow_paper');
        }
        else {
            this.transitionTo('SCANNING', 'user_follow_rescan');
        }
    }
    /**
     * Feeds a live paper detector result (corners in preview [0,1] space).
     */
    processFrame(detection, previewSize = { width: 412, height: 892 }, timestampMs = Date.now()) {
        const dtSec = this.lastFrameTsMs !== null
            ? Math.max(0.005, Math.min(0.2, (timestampMs - this.lastFrameTsMs) / 1000))
            : 1 / 30;
        this.lastFrameTsMs = timestampMs;
        const valid = detection.detected &&
            Boolean(detection.corners) &&
            detection.confidence >= this.minConfidence;
        const detOrient = detection.orientation === 'landscape' ? 'landscape' : 'portrait';
        // LOCKED MODE: Homography stays frozen! Only compute drift alert against frozen quad.
        if (this.state === 'LOCKED') {
            if (valid && detection.corners && this.goodCorners) {
                const drift = (0, homography_1.computeCornerDrift)(this.goodCorners, detection.corners, this.lockedDriftRatio);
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
            const timeLimitMet = this.lossTimeoutMs <= 0 || lostDurationMs > this.lossTimeoutMs;
            if (this.state === 'TRACKING' && frameLimitMet && timeLimitMet) {
                this.transitionTo('LOST', `lost_${this.lostCount}_frames_${lostDurationMs}ms`);
            }
            else if (this.state === 'CANDIDATE') {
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
                statusNote: this.state === 'LOST'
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
                const cDrift = (0, homography_1.computeCornerDrift)(this.candidateCorners, newCorners, this.outlierJumpRatio);
                if (!cDrift.isDrifting) {
                    this.consistentCount++;
                    this.candidateCorners = newCorners;
                }
                else {
                    // Outlier jump during candidate phase -> restart candidate
                    this.candidateCorners = newCorners;
                    this.consistentCount = 1;
                }
            }
            else {
                this.candidateCorners = newCorners;
                this.consistentCount = 1;
            }
            if (this.consistentCount >= this.consistentRequired) {
                this.orientation = detOrient;
                const srcMm = (0, homography_1.getPaperReferenceCornersMm)(this.orientation);
                const H = (0, homography_1.computeHomography)(srcMm, newCorners);
                if (H) {
                    this.goodCorners = newCorners.map((c) => ({ ...c }));
                    this.goodHomography = H;
                    this.cornerFilter.reset(this.goodCorners);
                    const dstPx = newCorners.map((c) => ({
                        x: c.x * previewSize.width,
                        y: c.y * previewSize.height,
                    }));
                    const hPx = (0, homography_1.computeHomography)(srcMm, dstPx);
                    this.lastReprojError = hPx ? (0, homography_1.computeReprojectionErrorPx)(srcMm, dstPx, hPx) : null;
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
            const preDrift = (0, homography_1.computeCornerDrift)(this.goodCorners, newCorners, this.outlierJumpRatio);
            const filtered = this.cornerFilter.update(newCorners, dtSec, detection.confidence);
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
            const srcMm = (0, homography_1.getPaperReferenceCornersMm)(this.orientation);
            const H = (0, homography_1.computeHomography)(srcMm, smoothed);
            if (H) {
                this.goodCorners = smoothed;
                this.goodHomography = H;
                const dstPx = smoothed.map((c) => ({
                    x: c.x * previewSize.width,
                    y: c.y * previewSize.height,
                }));
                const hPx = (0, homography_1.computeHomography)(srcMm, dstPx);
                this.lastReprojError = hPx ? (0, homography_1.computeReprojectionErrorPx)(srcMm, dstPx, hPx) : null;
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
exports.ARTrackingStateMachine = ARTrackingStateMachine;
