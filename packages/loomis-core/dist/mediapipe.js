"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MEDIAPIPE_INDICES = void 0;
exports.mapMediaPipeToFacialLandmarks = mapMediaPipeToFacialLandmarks;
const geometry_1 = require("./geometry");
/**
 * Canonical MediaPipe Face Mesh landmark indices
 */
exports.MEDIAPIPE_INDICES = {
    CHIN: 152,
    NOSE_BASE: 2,
    NOSE_TIP: 1,
    NOSE_BRIDGE: [168, 6, 197, 195],
    FOREHEAD: 10,
    LEFT_CHEEK: 234,
    RIGHT_CHEEK: 454,
    LEFT_BROW_INNER: 107,
    RIGHT_BROW_INNER: 336,
    LEFT_EYEBROW: [70, 63, 105, 66, 107],
    RIGHT_EYEBROW: [336, 296, 334, 293, 300],
    LEFT_EYE: [33, 160, 158, 133, 153, 144],
    RIGHT_EYE: [362, 385, 387, 263, 373, 380],
    LEFT_IRIS: 468,
    RIGHT_IRIS: 473,
    JAWLINE_CONTOUR: [
        234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 454,
    ],
    OUTER_MOUTH: [61, 40, 37, 0, 267, 270, 291, 321, 314, 17, 84, 91],
    INNER_MOUTH: [78, 95, 88, 178, 87, 14, 317, 402],
    NOSE_CONTOUR: [98, 97, 2, 326, 327],
};
function pt(lm) {
    return { x: lm.x, y: lm.y };
}
function computeCenter(points) {
    if (points.length === 0)
        return { x: 0.5, y: 0.5 };
    let sumX = 0;
    let sumY = 0;
    for (const p of points) {
        sumX += p.x;
        sumY += p.y;
    }
    return { x: sumX / points.length, y: sumY / points.length };
}
/**
 * Converts a 468 (or 478) MediaPipe Face Mesh landmark array into canonical FacialLandmarks.
 */
function mapMediaPipeToFacialLandmarks(landmarks) {
    if (!landmarks || landmarks.length < 468) {
        throw new Error(`Invalid MediaPipe landmark count: expected >= 468, got ${landmarks ? landmarks.length : 0}`);
    }
    // Key anatomical points
    const chin = pt(landmarks[exports.MEDIAPIPE_INDICES.CHIN]);
    const noseBase = pt(landmarks[exports.MEDIAPIPE_INDICES.NOSE_BASE]);
    const browCenter = (0, geometry_1.midpoint)(pt(landmarks[exports.MEDIAPIPE_INDICES.LEFT_BROW_INNER]), pt(landmarks[exports.MEDIAPIPE_INDICES.RIGHT_BROW_INNER]));
    const leftCheek = pt(landmarks[exports.MEDIAPIPE_INDICES.LEFT_CHEEK]);
    const rightCheek = pt(landmarks[exports.MEDIAPIPE_INDICES.RIGHT_CHEEK]);
    const foreheadEstimate = pt(landmarks[exports.MEDIAPIPE_INDICES.FOREHEAD]);
    // Pupils: use iris landmarks if present (478 model), otherwise eye center
    const leftEyePts = exports.MEDIAPIPE_INDICES.LEFT_EYE.map((i) => pt(landmarks[i]));
    const rightEyePts = exports.MEDIAPIPE_INDICES.RIGHT_EYE.map((i) => pt(landmarks[i]));
    const leftPupil = landmarks.length > exports.MEDIAPIPE_INDICES.LEFT_IRIS
        ? pt(landmarks[exports.MEDIAPIPE_INDICES.LEFT_IRIS])
        : computeCenter(leftEyePts);
    const rightPupil = landmarks.length > exports.MEDIAPIPE_INDICES.RIGHT_IRIS
        ? pt(landmarks[exports.MEDIAPIPE_INDICES.RIGHT_IRIS])
        : computeCenter(rightEyePts);
    // Eyebrows
    const leftEyebrow = exports.MEDIAPIPE_INDICES.LEFT_EYEBROW.map((i) => pt(landmarks[i]));
    const rightEyebrow = exports.MEDIAPIPE_INDICES.RIGHT_EYEBROW.map((i) => pt(landmarks[i]));
    // Nose
    const noseBridge = exports.MEDIAPIPE_INDICES.NOSE_BRIDGE.map((i) => pt(landmarks[i]));
    const noseTip = exports.MEDIAPIPE_INDICES.NOSE_CONTOUR.map((i) => pt(landmarks[i]));
    // Mouth
    const outerMouth = exports.MEDIAPIPE_INDICES.OUTER_MOUTH.map((i) => pt(landmarks[i]));
    const innerMouth = exports.MEDIAPIPE_INDICES.INNER_MOUTH.map((i) => pt(landmarks[i]));
    // Jawline (select 17 points from the jawline contour)
    const jawlineContour = exports.MEDIAPIPE_INDICES.JAWLINE_CONTOUR.map((i) => pt(landmarks[i]));
    const jawline = [];
    const contourLen = jawlineContour.length;
    for (let k = 0; k < 17; k++) {
        const idx = Math.min(contourLen - 1, Math.round((k * (contourLen - 1)) / 16));
        jawline.push(jawlineContour[idx]);
    }
    // Aggregate all 68 canonical points
    const allPoints = [
        ...jawline, // 0..16 (17 pts)
        ...leftEyebrow, // 17..21 (5 pts)
        ...rightEyebrow, // 22..26 (5 pts)
        ...noseBridge, // 27..30 (4 pts)
        ...noseTip, // 31..35 (5 pts)
        ...leftEyePts, // 36..41 (6 pts)
        ...rightEyePts, // 42..47 (6 pts)
        ...outerMouth, // 48..59 (12 pts)
        ...innerMouth, // 60..67 (8 pts)
    ];
    return {
        chin,
        browCenter,
        noseBase,
        leftCheek,
        rightCheek,
        leftPupil,
        rightPupil,
        foreheadEstimate,
        jawline,
        leftEyebrow,
        rightEyebrow,
        noseBridge,
        noseTip,
        leftEye: leftEyePts,
        rightEye: rightEyePts,
        outerMouth,
        innerMouth,
        allPoints,
    };
}
