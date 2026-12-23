import { FacialLandmarks } from './types';
export interface MediaPipeLandmark {
    x: number;
    y: number;
    z?: number;
}
/**
 * Canonical MediaPipe Face Mesh landmark indices
 */
export declare const MEDIAPIPE_INDICES: {
    CHIN: number;
    NOSE_BASE: number;
    NOSE_TIP: number;
    NOSE_BRIDGE: number[];
    FOREHEAD: number;
    LEFT_CHEEK: number;
    RIGHT_CHEEK: number;
    LEFT_BROW_INNER: number;
    RIGHT_BROW_INNER: number;
    LEFT_EYEBROW: number[];
    RIGHT_EYEBROW: number[];
    LEFT_EYE: number[];
    RIGHT_EYE: number[];
    LEFT_IRIS: number;
    RIGHT_IRIS: number;
    JAWLINE_CONTOUR: number[];
    OUTER_MOUTH: number[];
    INNER_MOUTH: number[];
    NOSE_CONTOUR: number[];
};
/**
 * Converts a 468 (or 478) MediaPipe Face Mesh landmark array into canonical FacialLandmarks.
 */
export declare function mapMediaPipeToFacialLandmarks(landmarks: MediaPipeLandmark[]): FacialLandmarks;
