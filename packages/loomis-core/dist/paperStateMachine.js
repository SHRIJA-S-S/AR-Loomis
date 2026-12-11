"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ARTrackingStateMachine = void 0;
const homography_1 = require("./homography");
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
    transitions = [];
    lastReprojError = null;
    consistentRequired;
    maxLostFrames;
    minConfidence;
    smoothingAlpha;
    outlierJumpRatio;
    lockedDriftRatio;
    constructor(options) {
        this.consistentRequired = options?.consistentFramesRequired ?? 3;
        this.maxLostFrames = options?.maxLostFrames ?? 3;
        this.minConfidence = options?.minConfidence ?? 0.72;
        this.smoothingAlpha = options?.smoothingAlpha ?? 0.35;
        this.outlierJumpRatio = options?.outlierJumpRatio ?? 0.14;
        this.lockedDriftRatio = options?.lockedDriftRatio ?? 0.07;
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
        this.lastReprojError = null;
        this.transitionTo('SCANNING', 'reset');
    }
    /**
     * Seeds initial calibrated paper bounds (in normalized preview coordinates [0,1])
     * and freezes in LOCKED (tripod) mode or starts in TRACKING.
     */
    setCalibration(corners, orientation = 'portrait', startLocked = true, previewSize = { width: 412, height: 892 }) {
        this.orientation = orientation;
        const cloned = corners.map((c) => ({ ...c }));
        const srcMm = (0, homography_1.getPaperReferenceCornersMm)(orientation);
        const H = (0, homography_1.computeHomography)(srcMm, cloned);
        this.goodCorners = cloned;
        this.goodHomography = H;
        this.candidateCorners = null;
        this.consistentCount = this.consistentRequired;
        this.lostCount = 0;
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
    processFrame(detection, previewSize = { width: 412, height: 892 }) {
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
                statusNote: this.state === 'LOST'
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
            const jump = (0, homography_1.computeCornerDrift)(this.goodCorners, newCorners, this.outlierJumpRatio);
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
            }));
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
exports.ARTrackingStateMachine = ARTrackingStateMachine;
