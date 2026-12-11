import { PaperDetector, PaperDetectionResult, PaperCornerTuple, ImageDataLike, HomographyMatrix } from './types';
export interface PaperDetectorOptions {
    /** Tolerance (+-0.15 = 15% tolerance around A4 portrait 1.4142 and landscape 0.7071) */
    tolerance?: number;
}
export type TrackingStatus = 'LOCKED' | 'TRACKING' | 'LOST';
/**
 * On-device A4 paper detector operating directly on image pixel buffers:
 * 1. Grayscale conversion & luminance statistics (frame_too_dark / no_contrast checks)
 * 2. 5x5 separable Gaussian blur
 * 3. Sobel/Canny gradient edge map + 2D integral-image adaptive thresholding (handles uneven shadows & light desks)
 * 4. Connected-component region extraction -> largest convex 4-corner contour (Monotone Chain + quad decimation)
 * 5. Portrait (1.4142 +- tol) & Landscape (0.7071 +- tol) A4 validation
 */
export declare class PixelPaperDetector implements PaperDetector {
    private tolerance;
    constructor(options?: PaperDetectorOptions);
    detect(image?: ImageDataLike): Promise<PaperDetectionResult>;
}
/**
 * Filter that holds calibrated homography fixed unless confident consistent updates arrive.
 * - Never moves or drops the locked homography on failed or low-confidence detections.
 * - Updates only after 3 consecutive consistent high-confidence frames.
 * - Transitions status to 'LOST' (while keeping last good homography!) after maxLostFrames.
 */
export declare class PaperTrackingFilter {
    private lastGoodCorners;
    private lastGoodHomography;
    private candidateCorners;
    private consistentFrames;
    private consecutiveLostFrames;
    private maxLostFrames;
    private minConfidence;
    constructor(options?: {
        maxLostFrames?: number;
        minConfidence?: number;
    });
    reset(): void;
    setCalibration(corners: PaperCornerTuple, homography: HomographyMatrix): void;
    processFrame(detection: PaperDetectionResult): {
        status: TrackingStatus;
        corners: PaperCornerTuple | null;
        homography: HomographyMatrix | null;
        isUpdated: boolean;
        consecutiveLostFrames: number;
        consistentFrames: number;
    };
}
