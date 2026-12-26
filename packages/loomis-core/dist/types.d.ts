/**
 * Core type definitions for Forma - Loomis AR Drawing Assistant
 * Strictly pure TypeScript. All coordinates normalized [0, 1] unless explicit size provided.
 */
export interface Point2D {
    x: number;
    y: number;
}
export interface Size {
    width: number;
    height: number;
}
export interface BoundingBox {
    x: number;
    y: number;
    width: number;
    height: number;
}
export interface FacialLandmarks {
    /** 17 points along the jawline contour (0 to 16) */
    jawline: Point2D[];
    /** 5 points for left eyebrow (17 to 21) */
    leftEyebrow: Point2D[];
    /** 5 points for right eyebrow (22 to 26) */
    rightEyebrow: Point2D[];
    /** 4 points for nose bridge (27 to 30) */
    noseBridge: Point2D[];
    /** 5 points for nose base and nostrils (31 to 35) */
    noseTip: Point2D[];
    /** 6 points for left eye (36 to 41) */
    leftEye: Point2D[];
    /** 6 points for right eye (42 to 47) */
    rightEye: Point2D[];
    /** 12 points for outer lips (48 to 59) */
    outerMouth: Point2D[];
    /** 8 points for inner lips (60 to 67) */
    innerMouth: Point2D[];
    /** Array of all 68 points in canonical order */
    allPoints: Point2D[];
    chin: Point2D;
    browCenter: Point2D;
    noseBase: Point2D;
    leftCheek: Point2D;
    rightCheek: Point2D;
    leftPupil: Point2D;
    rightPupil: Point2D;
    foreheadEstimate?: Point2D;
}
export interface LayerStyle {
    stroke: string;
    strokeWidth: number;
    strokeDasharray?: string;
    fill?: string;
    opacity?: number;
}
export type StepLayerType = 'circle' | 'ellipse' | 'line' | 'polyline' | 'arc' | 'path';
export interface StepLayer {
    id: string;
    type: StepLayerType;
    /** Points for lines, polylines, or polygons */
    points?: Point2D[];
    /** Center X for circles/ellipses */
    cx?: number;
    /** Center Y for circles/ellipses */
    cy?: number;
    /** Radius for circle */
    r?: number;
    /** Radius X for ellipse */
    rx?: number;
    /** Radius Y for ellipse */
    ry?: number;
    /** Rotation angle in degrees (clockwise) */
    rotation?: number;
    /** Start and end angles for arcs (in radians) */
    startAngle?: number;
    endAngle?: number;
    /** SVG path d-string for complex curves */
    pathData?: string;
    /** Visual presentation style */
    style: LayerStyle;
    /** Optional label text */
    label?: string;
}
export type StepCategory = 'loomis' | 'features' | 'hair' | 'body' | 'background' | 'finish';
export interface Step {
    id: number;
    title: string;
    instruction: string;
    /** Short hint text displayed in the AR HUD */
    hint?: string;
    tip: string;
    category?: StepCategory;
    /** False when the image does not contain this region (e.g. body/background on face-only photo) */
    applicable?: boolean;
    /** User-controllable toggle; defaults to applicable ?? true */
    enabled?: boolean;
    layers: StepLayer[];
}
export interface FaceQuality {
    isValid: boolean;
    brightness: number;
    contrast: number;
    faceCount: number;
    errorCode?: 'NO_FACE' | 'MULTI_FACE' | 'DARK_PHOTO' | 'LOW_CONTRAST';
    userMessage?: string;
}
export interface DetectedFace {
    landmarks: FacialLandmarks;
    boundingBox: BoundingBox;
    tiltAngle: number;
    quality: FaceQuality;
}
export type DetectorType = 'mediapipe' | 'ycbcr_fallback' | 'mock';
export interface LandmarkDetectorResult {
    faces: DetectedFace[];
    quality: FaceQuality;
    detectorType?: DetectorType;
}
export interface ImageDataLike {
    data: Uint8ClampedArray | Uint8Array;
    width: number;
    height: number;
}
export interface LandmarkDetector {
    detect(image: ImageDataLike): Promise<LandmarkDetectorResult>;
}
export type PaperCornerTuple = [Point2D, Point2D, Point2D, Point2D];
export type PaperFailureReason = 'none' | 'frame_too_dark' | 'no_contrast' | 'no_quad_found' | 'bad_ratio' | 'too_small' | 'too_large' | 'not_convex';
export interface PaperStageTimings {
    grayscaleMs: number;
    blurMs: number;
    edgeThresholdMs: number;
    contourQuadMs: number;
    totalMs: number;
}
export interface PaperDetectionResult {
    detected: boolean;
    corners: PaperCornerTuple | null;
    confidence: number;
    aspectRatio: number;
    orientation?: 'portrait' | 'landscape' | 'none';
    failureReason?: PaperFailureReason;
    failureMessage?: string;
    stagesMs?: PaperStageTimings;
    stats?: {
        meanLuma: number;
        minLuma: number;
        maxLuma: number;
        stdLuma: number;
        areaFraction: number;
        strategyUsed?: 'adaptive_bright' | 'edge_contour' | 'none';
    };
}
export interface PaperDetector {
    detect(image?: ImageDataLike): Promise<PaperDetectionResult>;
}
export interface HomographyMatrix {
    matrix: number[][];
    transformPoint(p: Point2D): Point2D;
    inverseTransformPoint(p: Point2D): Point2D;
}
