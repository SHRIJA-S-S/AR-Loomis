import { Point2D, PaperCornerTuple, HomographyMatrix } from './types';
/**
 * Standard ISO 216 A4 dimensions in millimeters (210mm x 297mm) & 10mm content margin.
 */
export declare const PAPER_WIDTH_MM = 210;
export declare const PAPER_HEIGHT_MM = 297;
export declare const PAPER_MARGIN_MM = 10;
/**
 * Standard A4 aspect ratio (ISO 216: 210mm x 297mm = 1 : 1.41421356...)
 */
export declare const A4_ASPECT_RATIO: number;
export type PaperOrientation = 'portrait' | 'landscape';
/**
 * Canonical A4 corners in millimeters:
 * portrait  -> [0,0], [210,0], [210,297], [0,297]
 * landscape -> [0,0], [297,0], [297,210], [0,210]
 */
export declare function getPaperReferenceCornersMm(orientation?: PaperOrientation): PaperCornerTuple;
export declare function getPaperDimensionsMm(orientation?: PaperOrientation): {
    widthMm: number;
    heightMm: number;
};
/**
 * Normalized reference corners for A4 paper in portrait mode.
 * [Top-Left, Top-Right, Bottom-Right, Bottom-Left]
 */
export declare const A4_REFERENCE_CORNERS: PaperCornerTuple;
/**
 * Normalized paper space corners [0, 1] x [0, 1] representing the full A4 sheet
 * (where physical A4 ratio 1:1.4142 is encoded in the paper-to-art aspect mapping).
 */
export declare const PAPER_NORMALIZED_CORNERS: PaperCornerTuple;
export declare function getPaperNormalizedCorners(): PaperCornerTuple;
/**
 * Computes 3x3 matrix inverse using adjugate matrix / Cramer's rule.
 */
export declare function invert3x3(m: number[][]): number[][] | null;
/**
 * Applies a 3x3 homography matrix to a 2D point.
 */
export declare function transformPointWithMatrix(m: number[][], p: Point2D): Point2D;
/**
 * 2D similarity normalization (Hartley, 1997): translates centroid to origin
 * and scales so mean Euclidean distance from origin equals sqrt(2).
 * Returns the 3x3 normalization transform T and normalized 2D points.
 */
export declare function hartleyNormalizePoints(pts: PaperCornerTuple): {
    normPts: PaperCornerTuple;
    T: number[][];
    Tinv: number[][];
};
/**
 * Computes the 3x3 Projective Homography mapping 4 source points to 4 destination points
 * using Hartley-normalized DLT for numerical stability (< 0.5 px corner reprojection error).
 */
export declare function computeHomography(src: PaperCornerTuple, dst: PaperCornerTuple): HomographyMatrix | null;
/**
 * Computes 4-corner reprojection error in destination pixel (or dp) coordinates.
 */
export declare function computeReprojectionErrorPx(srcCorners: PaperCornerTuple, dstCornersPx: PaperCornerTuple, H: HomographyMatrix): {
    perCornerPx: [number, number, number, number];
    meanPx: number;
    maxPx: number;
};
export interface PaperMmPlacement {
    orientation: PaperOrientation;
    /** Uniform scale around center inside the printable/drawable area (default 1.0) */
    scale?: number;
    /** X nudge in millimeters (positive moves right) */
    nudgeXMm?: number;
    /** Y nudge in millimeters (positive moves down) */
    nudgeYMm?: number;
    /** Artwork width / height aspect ratio (default 0.75 e.g. 3:4 portrait) */
    artAspect?: number;
    /** Horizontal flip inside content rect */
    isFlipped?: boolean;
    /** Drawable safe margin in millimeters (default 10mm) */
    marginMm?: number;
}
/**
 * Places normalized [0,1]x[0,1] artwork cleanly inside physical A4 paper space in millimeters
 * (210x297 portrait or 297x210 landscape) with a 10mm margin and mm-space scale & nudge.
 */
export declare function mapNormalizedArtToPaperMm(pt: Point2D, placement: PaperMmPlacement): Point2D;
/**
 * Maps normalized artwork coordinates [0, 1] x [0, 1] directly into normalized
 * paper coordinates (u, v) in [0, 1] x [0, 1] preserving physical A4 1:1.4142 ratio.
 * Never stores screen pixels.
 */
export declare function mapNormalizedArtToPaperNorm(pt: Point2D, placement: PaperMmPlacement): Point2D;
/**
 * Computes a 3x3 homography mapping normalized paper coordinates [0, 1] x [0, 1]
 * (A4 1:1.4142 sheet) directly to destination screen/preview coordinates.
 */
export declare function computePaperNormToScreenHomography(dstCorners: PaperCornerTuple): HomographyMatrix | null;
/**
 * Applies a flat 9-element row-major 3x3 homography matrix to a 2D point.
 */
export declare function applyFlatHomography(m: number[], p: Point2D): Point2D;
/**
 * Evaluates drift between calibrated reference corners and newly observed corners.
 * Threshold is defined as a fraction of the physical paper diagonal (default: 0.07 = 7% of paper diagonal).
 */
export declare function computeCornerDrift(reference: PaperCornerTuple, current: PaperCornerTuple, driftRatio?: number): {
    maxDisplacement: number;
    averageDisplacement: number;
    perCornerDisplacement: [number, number, number, number];
    isDrifting: boolean;
    diagonalLength: number;
    threshold: number;
};
