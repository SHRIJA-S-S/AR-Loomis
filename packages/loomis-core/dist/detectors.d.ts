import { LandmarkDetector, LandmarkDetectorResult, PaperDetector, PaperDetectionResult, PaperCornerTuple, ImageDataLike, FacialLandmarks } from './types';
import { Size } from './types';
export type FixtureName = 'frontal' | 'slight_tilt' | 'wide_face';
export declare const FIXTURES: Record<FixtureName, FacialLandmarks>;
export declare const FIXTURE_SIZES: Record<FixtureName, Size>;
/**
 * Mock landmark detector for testing, previews, and automated verification.
 */
export declare class MockLandmarkDetector implements LandmarkDetector {
    private fixtureName;
    private simulatedError?;
    private simulatedBrightness?;
    constructor(fixtureName?: FixtureName, simulatedError?: 'NO_FACE' | 'MULTI_FACE' | 'DARK_PHOTO', simulatedBrightness?: number);
    setFixture(name: FixtureName): void;
    setSimulatedError(error?: 'NO_FACE' | 'MULTI_FACE' | 'DARK_PHOTO'): void;
    detect(image: ImageDataLike): Promise<LandmarkDetectorResult>;
}
import { MediaPipeLandmark } from './mediapipe';
export interface MediaPipeInferenceOutput {
    landmarks: MediaPipeLandmark[] | null;
    faceCount: number;
    runtimeAvailable: boolean;
}
export type MediaPipeProvider = (image: ImageDataLike) => Promise<MediaPipeLandmark[] | MediaPipeInferenceOutput | null>;
/**
 * MediaPipe Face Landmarker - Primary on-device facial landmark detector.
 * Maps high-density 468/478-point mesh to canonical anatomical landmarks.
 */
export declare class MediaPipeLandmarkDetector implements LandmarkDetector {
    private customLandmarksProvider?;
    constructor(customProvider?: MediaPipeProvider);
    detect(image: ImageDataLike): Promise<LandmarkDetectorResult>;
}
/**
 * Default on-device landmark detector.
 * Prioritizes MediaPipe Face Landmarker as primary, and keeps the YCbCr pixel detector
 * as a labeled fallback only when MediaPipe runtime is unavailable.
 */
export declare class DefaultLandmarkDetector implements LandmarkDetector {
    private fallbackFixture;
    private mediaPipeDetector;
    private pixelDetector;
    constructor(fallbackFixture?: FixtureName, mediaPipeProvider?: MediaPipeProvider);
    detect(image: ImageDataLike): Promise<LandmarkDetectorResult>;
}
/**
 * Mock paper detector for A4 sheets with configurable corners and drift simulation.
 */
export declare class MockPaperDetector implements PaperDetector {
    private corners;
    private confidence;
    constructor(corners?: PaperCornerTuple, confidence?: number);
    setCorners(corners: PaperCornerTuple): void;
    shiftCorner(cornerIndex: 0 | 1 | 2 | 3, dx: number, dy: number): void;
    detect(_image?: ImageDataLike): Promise<PaperDetectionResult>;
}
/**
 * Default paper detector: inspects high-contrast quadrilateral bounds or defaults to centered A4 bounds.
 */
export declare class DefaultPaperDetector implements PaperDetector {
    private pixelDetector;
    detect(image?: ImageDataLike): Promise<PaperDetectionResult>;
}
