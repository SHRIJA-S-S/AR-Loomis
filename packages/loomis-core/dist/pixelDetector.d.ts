import { LandmarkDetector, LandmarkDetectorResult, ImageDataLike } from './types';
/**
 * On-device face and landmark detector operating directly on raw pixel buffers.
 * Detects face presence, lighting quality, head tilt, and anthropometric landmarks
 * tailored to the actual subject's facial proportions.
 */
export declare class PixelFaceDetector implements LandmarkDetector {
    detect(image: ImageDataLike): Promise<LandmarkDetectorResult>;
    /**
     * Scans downsampled image grid to detect skin-tone clusters representing human faces.
     */
    private detectFaceBoxes;
    /**
     * Fallback for grayscale or desaturated portraits using central luminance valley/peak profiling
     */
    private detectFaceByLuminanceProfile;
    /**
     * Extracts detailed FacialLandmarks dynamically from the subject's detected face box.
     */
    private extractLandmarksFromBox;
}
