import { ImageDataLike, StepLayer, FacialLandmarks, BoundingBox } from './types';
export interface EdgeExtractionOptions {
    /** Detail level from 0.0 (minimal/simple silhouette) to 1.0 (detailed contours) */
    detail: number;
    /** Max processing resolution for real-time responsiveness (<30ms) */
    targetWidth?: number;
    targetHeight?: number;
    strokeColor?: string;
    strokeWidth?: number;
    /** Optional background masking bounding box */
    maskBounds?: BoundingBox;
}
/**
 * Canny Edge Detector with Gaussian smoothing, Sobel gradients,
 * Non-Maximum Suppression (line thinning), and Dual-Threshold Hysteresis.
 */
export declare function extractEdgeLayers(image: ImageDataLike, options: EdgeExtractionOptions): StepLayer[];
/**
 * Builds stylized facial contour layers from landmarks when pixel buffers are unavailable.
 */
export declare function buildLandmarkOutlineLayers(landmarks: FacialLandmarks, detail?: number): StepLayer[];
