import { BoundingBox, ImageDataLike, Point2D, Step, StepLayer } from './types';
export interface EraseBrushStroke {
    /** Normalized [0, 1] stroke point */
    x: number;
    y: number;
    /** Normalized radius relative to image width (e.g. 0.06) */
    radius: number;
}
export interface AnySubjectOptions {
    /** Canny edge detail (0.0 to 1.0) */
    detail?: number;
    /** Contrast multiplier (0.5 to 2.2, default 1.15) */
    contrast?: number;
    /** Center-weighted background saliency suppression (0.0 = off, 1.0 = strong clutter removal) */
    centerSaliency?: number;
    /** Manual brush erase strokes in normalized coordinates [0,1] */
    eraseStrokes?: EraseBrushStroke[];
    /** Grid divisions N for N x N reference grid (2 to 8, default 4) */
    gridDivisions?: number;
    /** Primary overlay stroke hex color */
    strokeColor?: string;
}
export interface PreprocessedSubject {
    maskedImage: ImageDataLike;
    lumaGrid: Float32Array;
    maskWeightGrid: Float32Array;
    gridW: number;
    gridH: number;
    foregroundBounds: BoundingBox;
}
/**
 * Ramer-Douglas-Peucker polyline simplification for block-in envelopes & contour shapes.
 */
export declare function douglasPeucker(points: Point2D[], epsilon: number): Point2D[];
/**
 * Applies contrast scaling, border-color distance + center-weighted saliency masking,
 * and manual brush erase strokes cleanly before contour, edge, and value map extraction.
 */
export declare function preprocessSubjectImage(image: ImageDataLike, options?: AnySubjectOptions): PreprocessedSubject;
/**
 * Generates an N x N grid layer set + foreground bounding box (Any Subject Step 1).
 */
export declare function buildGridAndBoxLayers(gridDivisions: number, bounds: BoundingBox, strokeColor: string): StepLayer[];
/**
 * Generates a 3-Tone Value Map (Shadow / Midtone / Highlight) vector representation:
 * quantized regions mapped into contour transitions + crisp tonal hatch runs (Step 4).
 */
export declare function buildThreeToneValueMapLayers(prep: PreprocessedSubject, strokeColor: string): StepLayer[];
/**
 * Generates the canonical 4 steps for Non-Face ("Any Subject") tracing:
 * 1. N x N Grid & Bounding Box
 * 2. Simple Block-in Shapes (Douglas-Peucker contour + axis envelope)
 * 3. Detailed Canny Outline (detail slider + contrast + saliency/brush mask)
 * 4. 3-Tone Value Map (Shadow / Midtone / Highlight)
 */
export declare function buildAnySubjectSteps(image: ImageDataLike, options?: AnySubjectOptions): {
    steps: Step[];
    foregroundBounds: BoundingBox;
};
