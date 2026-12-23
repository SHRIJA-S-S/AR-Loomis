import { FaceQuality, ImageDataLike } from './types';
export declare const QUALITY_THRESHOLDS: {
    MIN_BRIGHTNESS: number;
    MIN_CONTRAST: number;
};
export declare const QUALITY_MESSAGES: {
    NO_FACE: string;
    MULTI_FACE: string;
    DARK_PHOTO: string;
    LOW_CONTRAST: string;
};
/**
 * Evaluates image brightness and contrast from raw pixel buffer (RGBA or Grayscale).
 */
export declare function analyzeImageLighting(image: ImageDataLike): {
    brightness: number;
    contrast: number;
};
/**
 * Validates face detection count and image quality conditions,
 * producing artist-friendly error messages.
 */
export declare function validateFaceQuality(faceCount: number, brightness: number, contrast: number): FaceQuality;
