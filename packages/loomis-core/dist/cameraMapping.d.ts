import { PaperCornerTuple, Point2D, Size } from './types';
export interface SnapshotMappingOptions {
    snapshotSize: Size;
    previewSize: Size;
    /** Optional EXIF orientation tag (1..8). When omitted (e.g., skipProcessing: true), autoRotateToMatchPreview handles landscape sensor rotation. */
    exifOrientation?: number;
    /** Rotate 90° CW automatically if snapshot orientation disagrees with portrait/landscape preview orientation. Default true. */
    autoRotateToMatchPreview?: boolean;
    /** Flip horizontally (e.g., front-facing camera mirror). Default false. */
    isMirrored?: boolean;
    /** Preview resize mode: 'cover' (CameraView default FILL) or 'contain' (FIT). Default 'cover'. */
    resizeMode?: 'cover' | 'contain';
}
export interface SnapshotMappingResult {
    corners: PaperCornerTuple;
    appliedRotationDeg: 0 | 90 | 180 | 270;
    effectiveSize: Size;
    visibleFractionX: number;
    visibleFractionY: number;
}
/**
 * Applies EXIF / sensor orientation normalization to a single normalized [0,1] snapshot point,
 * followed by aspect-fill ('cover') or aspect-fit ('contain') crop alignment to the CameraView preview bounds.
 */
export declare function mapSnapshotPointToPreview(pt: Point2D, options: SnapshotMappingOptions): {
    point: Point2D;
    appliedRotationDeg: 0 | 90 | 180 | 270;
    effectiveSize: Size;
    visibleFractionX: number;
    visibleFractionY: number;
};
export interface CoordinateStagePoint {
    snapshotPx: Point2D;
    uprightPx: Point2D;
    previewPx: Point2D;
    screenDp: Point2D;
}
export interface CoordinatePipelineResult {
    stages: CoordinateStagePoint[];
    snapshotNorm: PaperCornerTuple;
    uprightNorm: PaperCornerTuple;
    previewNorm: PaperCornerTuple;
    screenDp: PaperCornerTuple;
    appliedRotationDeg: 0 | 90 | 180 | 270;
    effectiveSize: Size;
    visibleFractionX: number;
    visibleFractionY: number;
    pixelRatio: number;
}
/**
 * Single authoritative 4-stage coordinate transform for a normalized snapshot point:
 * Stage 1: snapshot px -> Stage 2: upright px (EXIF / sensor rotation + mirror)
 * -> Stage 3: preview px (CameraView cover/contain crop) -> Stage 4: screen dp (preview dp units).
 */
export declare function transformSnapshotPointThroughPipeline(normPt: Point2D, options: SnapshotMappingOptions & {
    pixelRatio?: number;
}): CoordinateStagePoint & {
    uprightNormPt: Point2D;
    previewNormPt: Point2D;
    appliedRotationDeg: 0 | 90 | 180 | 270;
    effectiveSize: Size;
    visibleFractionX: number;
    visibleFractionY: number;
};
/**
 * Runs the full 4-corner quad through the 4-stage coordinate pipeline and preserves
 * preview-space [TL, TR, BR, BL] ordering across all stages for debug HUD logging.
 */
export declare function runCoordinatePipeline(snapshotCornersNorm: PaperCornerTuple, options: SnapshotMappingOptions & {
    pixelRatio?: number;
}): CoordinatePipelineResult;
/**
 * Prevents EXIF double-rotation when ImageManipulator has already baked a 90/270 deg EXIF tag
 * into the decoded pixel buffer (detected when raw sensor dimensions vs decoded dimensions swap orientation).
 */
export declare function resolveEffectiveExifOrientation(rawSize: Size, decodedSize: Size, rawExifOrientation?: number): number | undefined;
/**
 * Maps a detected 4-corner paper quad from snapshot coordinates to live CameraView preview coordinates,
 * and re-orders the corners cleanly into [TL, TR, BR, BL] in preview space.
 */
export declare function mapSnapshotCornersToPreview(corners: PaperCornerTuple, options: SnapshotMappingOptions): SnapshotMappingResult;
