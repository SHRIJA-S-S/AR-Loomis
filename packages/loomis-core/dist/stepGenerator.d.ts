import { FacialLandmarks, ImageDataLike, Step } from './types';
export interface StepGeneratorInput {
    image?: ImageDataLike;
    landmarks?: FacialLandmarks;
    /** Detail level 0..1 (default 0.6) */
    detail?: number;
    /** Primary stroke color hex (default '#D96B43') */
    strokeColor?: string;
}
export interface SegmentationSummary {
    hasFace: boolean;
    hasHair: boolean;
    hasBody: boolean;
    hasArms: boolean;
    hasBackground: boolean;
    hairCoverage: number;
    bodyCoverage: number;
    backgroundEdgeDensity: number;
}
export interface StepGeneratorResult {
    steps: Step[];
    segmentationSummary: SegmentationSummary;
}
/**
 * Generates the full 18-step drawing layer sequence from a user photo
 * (facial landmarks, hair & body segmentation, background edges, shading & detail).
 * Completely decoupled from the AR paper tracker.
 */
export declare function generateDrawingStepsFromPhoto(input: StepGeneratorInput): StepGeneratorResult;
