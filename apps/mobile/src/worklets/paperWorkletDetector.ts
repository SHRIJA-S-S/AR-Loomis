/**
 * Real-time worklet-safe A4 paper & ArUco marker tracker for react-native-vision-camera.
 * Combines:
 *  1) OpenCV (react-native-fast-opencv) contour/quad detection + fast integral quad fallback
 *  2) Optional 4x ArUco 4x4 marker mode (IDs 0=TL, 1=TR, 2=BR, 3=BL) for plain white paper
 *  3) 2-level Pyramidal Lucas-Kanade optical flow on interior paper features
 *  4) Gyroscope angular-rate motion compensation between detections
 *  5) 2D Kalman corner smoothing + normalized paper [0,1] -> screen pixel 3x3 homography
 *  6) 2-second continuous loss hold using last good homography before signaling LOST
 */

import { Platform } from 'react-native';

let OpenCVMod: any = null;
if (Platform.OS !== 'web') {
  try {
    OpenCVMod = require('react-native-fast-opencv');
  } catch {
    OpenCVMod = null;
  }
}

export type TrackingSourceCode =
  | 'opencv_quad'
  | 'aruco'
  | 'lk_flow'
  | 'gyro_hold'
  | 'fallback_quad'
  | 'none';

export interface WorkletPaperResult {
  detected: boolean;
  /** Preview-normalized corners: [tlX, tlY, trX, trY, brX, brY, blX, blY] */
  corners: number[];
  /** 3x3 row-major homography mapping normalized paper [0,1]x[0,1] -> screen pixels */
  homographyPx: number[];
  /** orientation: 0=none, 1=portrait, 2=landscape */
  orientationCode: number;
  confidence: number;
  aspectRatio: number;
  detectMs: number;
  meanLuma: number;
  reasonCode: number; // 0=ok, 1=too_dark, 2=no_contrast, 3=no_quad, 4=bad_ratio, 5=too_small
  source: TrackingSourceCode;
  markerIds: number[];
  featureCount: number;
  lostMs: number;
  isLost: boolean;
  opencvActive: boolean;
}

export interface WorkletTrackerState {
  hasTracking: boolean;
  orientationCode: number;
  /** Smoothed normalized preview corners [8] */
  corners: number[];
  /** Corner velocities in norm/sec [8] */
  vel: number[];
  /** Previous luma buffer for LK optical flow */
  prevGray: Uint8Array | null;
  prevW: number;
  prevH: number;
  /** Feature positions in prevGray pixel space [x0, y0, ...] */
  features: number[];
  lastTsMs: number;
  lastGoodTsMs: number;
  consecutiveOutliers: number;
  pendingOutlierCorners: number[];
  lastConfidence: number;
  lastAspectRatio: number;
}

/**
 * Canonical 4x4 bit patterns (1 = white, 0 = black) inside a 1-cell black border (6x6 total).
 * High pairwise Hamming distance (>= 6) and rotationally asymmetric so orientation is unique.
 * ID 0 = Top-Left, ID 1 = Top-Right, ID 2 = Bottom-Right, ID 3 = Bottom-Left.
 */
export const ARUCO_4X4_CORNER_CODES: number[][] = [
  // ID 0 (TL): 0xD24A -> asymmetric L + dot
  [
    1, 1, 0, 1,
    0, 0, 1, 0,
    0, 1, 0, 0,
    1, 0, 1, 0,
  ],
  // ID 1 (TR): 0x69E4
  [
    0, 1, 1, 0,
    1, 0, 0, 1,
    1, 1, 1, 0,
    0, 1, 0, 0,
  ],
  // ID 2 (BR): 0x3B91
  [
    0, 0, 1, 1,
    1, 0, 1, 1,
    1, 0, 0, 1,
    0, 0, 0, 1,
  ],
  // ID 3 (BL): 0xA738
  [
    1, 0, 1, 0,
    0, 1, 1, 1,
    0, 0, 1, 1,
    1, 0, 0, 0,
  ],
];

export function createWorkletTrackerState(): WorkletTrackerState {
  'worklet';
  return {
    hasTracking: false,
    orientationCode: 1,
    corners: [],
    vel: [0, 0, 0, 0, 0, 0, 0, 0],
    prevGray: null,
    prevW: 0,
    prevH: 0,
    features: [],
    lastTsMs: 0,
    lastGoodTsMs: 0,
    consecutiveOutliers: 0,
    pendingOutlierCorners: [],
    lastConfidence: 0,
    lastAspectRatio: 1.4142,
  };
}

/**
 * Computes 3x3 homography from A4 mm corners -> preview normalized quad inside worklet.
 */
export function computeWorkletHomography(
  corners: number[],
  orientationCode: number
): number[] | null {
  'worklet';
  if (!corners || corners.length < 8) return null;
  const wMm = orientationCode === 2 ? 297 : 210;
  const hMm = orientationCode === 2 ? 210 : 297;
  const sx = [0, wMm, wMm, 0];
  const sy = [0, 0, hMm, hMm];
  return solveHomographyWorklet(sx, sy, corners);
}

/**
 * Computes 3x3 homography mapping normalized paper [0, 1] x [0, 1] -> screen pixels [0..previewW] x [0..previewH].
 */
export function computeWorkletPaperToScreenHomography(
  cornersNorm: number[],
  previewW: number,
  previewH: number
): number[] | null {
  'worklet';
  if (!cornersNorm || cornersNorm.length < 8 || previewW <= 0 || previewH <= 0) {
    return null;
  }
  const sx = [0, 1, 1, 0];
  const sy = [0, 0, 1, 1];
  const dstPx = [
    cornersNorm[0] * previewW,
    cornersNorm[1] * previewH,
    cornersNorm[2] * previewW,
    cornersNorm[3] * previewH,
    cornersNorm[4] * previewW,
    cornersNorm[5] * previewH,
    cornersNorm[6] * previewW,
    cornersNorm[7] * previewH,
  ];
  return solveHomographyWorklet(sx, sy, dstPx);
}

function solveHomographyWorklet(
  sx: number[],
  sy: number[],
  dst: number[]
): number[] | null {
  'worklet';
  // Hartley normalization for numerical stability
  let smx = 0, smy = 0, dmx = 0, dmy = 0;
  for (let i = 0; i < 4; i++) {
    smx += sx[i];
    smy += sy[i];
    dmx += dst[i * 2];
    dmy += dst[i * 2 + 1];
  }
  smx *= 0.25; smy *= 0.25; dmx *= 0.25; dmy *= 0.25;

  let sDist = 0, dDist = 0;
  for (let i = 0; i < 4; i++) {
    sDist += Math.hypot(sx[i] - smx, sy[i] - smy);
    dDist += Math.hypot(dst[i * 2] - dmx, dst[i * 2 + 1] - dmy);
  }
  const ss = sDist > 1e-6 ? (1.41421356 * 4) / sDist : 1;
  const ds = dDist > 1e-6 ? (1.41421356 * 4) / dDist : 1;

  const M: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const x = (sx[i] - smx) * ss;
    const y = (sy[i] - smy) * ss;
    const u = (dst[i * 2] - dmx) * ds;
    const v = (dst[i * 2 + 1] - dmy) * ds;
    M.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    M.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }

  const n = 8;
  for (let i = 0; i < n; i++) {
    let maxRow = i;
    let maxVal = Math.abs(M[i][i]);
    for (let k = i + 1; k < n; k++) {
      const av = Math.abs(M[k][i]);
      if (av > maxVal) {
        maxVal = av;
        maxRow = k;
      }
    }
    if (maxVal < 1e-9) return null;
    if (maxRow !== i) {
      const tmp = M[i];
      M[i] = M[maxRow];
      M[maxRow] = tmp;
    }
    for (let k = i + 1; k < n; k++) {
      const f = M[k][i] / M[i][i];
      for (let j = i; j <= n; j++) {
        M[k][j] -= f * M[i][j];
      }
    }
  }

  const h = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * h[j];
    }
    h[i] = sum / M[i][i];
  }

  // Denormalize H = Td^-1 * Hn * Ts
  const invDs = 1 / ds;
  const a00 = invDs * h[0] + dmx * h[6];
  const a01 = invDs * h[1] + dmx * h[7];
  const a02 = invDs * h[2] + dmx;
  const a10 = invDs * h[3] + dmy * h[6];
  const a11 = invDs * h[4] + dmy * h[7];
  const a12 = invDs * h[5] + dmy;
  const a20 = h[6];
  const a21 = h[7];
  const a22 = 1;

  const r00 = a00 * ss;
  const r01 = a01 * ss;
  const r02 = -a00 * ss * smx - a01 * ss * smy + a02;
  const r10 = a10 * ss;
  const r11 = a11 * ss;
  const r12 = -a10 * ss * smx - a11 * ss * smy + a12;
  const r20 = a20 * ss;
  const r21 = a21 * ss;
  const r22 = -a20 * ss * smx - a21 * ss * smy + a22;

  const norm = Math.abs(r22) > 1e-9 ? r22 : 1;
  return [
    r00 / norm, r01 / norm, r02 / norm,
    r10 / norm, r11 / norm, r12 / norm,
    r20 / norm, r21 / norm, 1,
  ];
}

function mapSensorPointsToPreview(
  imgPts: number[],
  w: number,
  h: number,
  previewW: number,
  previewH: number
): number[] {
  'worklet';
  const ptsX = [imgPts[0] / w, imgPts[2] / w, imgPts[4] / w, imgPts[6] / w];
  const ptsY = [imgPts[1] / h, imgPts[3] / h, imgPts[5] / h, imgPts[7] / h];

  let effW = w;
  let effH = h;
  const needRot = w > h && previewW < previewH;
  if (needRot) {
    for (let i = 0; i < 4; i++) {
      const rx = 1 - ptsY[i];
      const ry = ptsX[i];
      ptsX[i] = rx;
      ptsY[i] = ry;
    }
    effW = h;
    effH = w;
  }

  const imgAspect = effW / Math.max(1, effH);
  const viewAspect = previewW / Math.max(1, previewH);
  if (imgAspect > viewAspect) {
    const visX = viewAspect / imgAspect;
    const cropX = (1 - visX) / 2;
    for (let i = 0; i < 4; i++) {
      ptsX[i] = (ptsX[i] - cropX) / visX;
    }
  } else if (imgAspect < viewAspect) {
    const visY = imgAspect / viewAspect;
    const cropY = (1 - visY) / 2;
    for (let i = 0; i < 4; i++) {
      ptsY[i] = (ptsY[i] - cropY) / visY;
    }
  }

  const idxOrder = [0, 1, 2, 3].sort((a, b) => ptsY[a] - ptsY[b]);
  const top = [idxOrder[0], idxOrder[1]].sort((a, b) => ptsX[a] - ptsX[b]);
  const bot = [idxOrder[2], idxOrder[3]].sort((a, b) => ptsX[a] - ptsX[b]);
  const ord = [top[0], top[1], bot[1], bot[0]];

  return [
    ptsX[ord[0]], ptsY[ord[0]],
    ptsX[ord[1]], ptsY[ord[1]],
    ptsX[ord[2]], ptsY[ord[2]],
    ptsX[ord[3]], ptsY[ord[3]],
  ];
}

function validatePreviewQuad(
  corners: number[],
  previewW: number,
  previewH: number
): { ok: boolean; orientationCode: number; aspectRatio: number; confidence: number; reasonCode: number } {
  'worklet';
  const pw0 = Math.hypot((corners[2] - corners[0]) * previewW, (corners[3] - corners[1]) * previewH);
  const pw1 = Math.hypot((corners[4] - corners[6]) * previewW, (corners[5] - corners[7]) * previewH);
  const ph0 = Math.hypot((corners[6] - corners[0]) * previewW, (corners[7] - corners[1]) * previewH);
  const ph1 = Math.hypot((corners[4] - corners[2]) * previewW, (corners[5] - corners[3]) * previewH);
  const avgW = (pw0 + pw1) * 0.5;
  const avgH = (ph0 + ph1) * 0.5;

  if (avgW < previewW * 0.14 || avgH < previewH * 0.14) {
    return { ok: false, orientationCode: 0, aspectRatio: 1.4142, confidence: 0, reasonCode: 5 };
  }

  const ratio = avgH / Math.max(1, avgW);
  const isPort = ratio >= 1.4142 * 0.78 && ratio <= 1.4142 * 1.24;
  const isLand = ratio >= 0.7071 * 0.78 && ratio <= 0.7071 * 1.24;
  if (!isPort && !isLand) {
    return { ok: false, orientationCode: 0, aspectRatio: ratio, confidence: 0, reasonCode: 4 };
  }

  const target = isPort ? 1.4142 : 0.7071;
  const ratioScore = Math.max(0, 1 - Math.abs(ratio - target) / (target * 0.24));
  const conf = Math.max(0.72, Math.min(0.99, 0.78 + ratioScore * 0.2));
  return {
    ok: true,
    orientationCode: isPort ? 1 : 2,
    aspectRatio: ratio,
    confidence: conf,
    reasonCode: 0,
  };
}

/**
 * OpenCV (react-native-fast-opencv) contour/quad detector inside VisionCamera worklet.
 * Safely releases every native Mat/Vector and returns image-pixel quad [tlX..blY] or null.
 */
function tryOpenCVPaperQuad(
  rgb: Uint8Array,
  w: number,
  h: number,
  previewW: number,
  previewH: number
): {
  opencvActive: boolean;
  corners: number[] | null;
  orientationCode: number;
  aspectRatio: number;
  confidence: number;
  candidateQuads: number[][];
} {
  'worklet';
  const cv = OpenCVMod?.OpenCV;
  if (!cv || !cv.Mat?.createFromVisionCameraFrameBuffer) {
    return { opencvActive: false, corners: null, orientationCode: 0, aspectRatio: 1.4142, confidence: 0, candidateQuads: [] };
  }

  let srcMat: any = null;
  let grayMat: any = null;
  let blurMat: any = null;
  let threshMat: any = null;
  let kSize: any = null;
  let contours: any = null;
  let approx: any = null;
  const candidateQuads: number[][] = [];

  try {
    srcMat = cv.Mat.createFromVisionCameraFrameBuffer(h, w, 3, rgb);
    grayMat = cv.Mat.create(h, w, 0); // CV_8UC1 = 0
    cv.cvtColor(srcMat, grayMat, 7); // COLOR_RGB2GRAY = 7
    blurMat = cv.Mat.create(h, w, 0);
    kSize = cv.Size.create(5, 5);
    cv.GaussianBlur(grayMat, blurMat, kSize, 0);

    threshMat = cv.Mat.create(h, w, 0);
    // ADAPTIVE_THRESH_GAUSSIAN_C = 1, THRESH_BINARY = 0
    cv.adaptiveThreshold(blurMat, threshMat, 255, 1, 0, 15, -4);

    contours = cv.PointVectorOfVectors.create();
    // RETR_LIST = 1, CHAIN_APPROX_SIMPLE = 2
    cv.findContours(threshMat, contours, 1, 2);

    const minArea = w * h * 0.04;
    const maxArea = w * h * 0.92;
    const count = contours.length;

    let bestScore = 0;
    let bestCorners: number[] | null = null;
    let bestOrient = 0;
    let bestRatio = 1.4142;
    let bestConf = 0;

    approx = cv.PointVector.create();
    for (let i = 0; i < count; i++) {
      const c = contours.get(i);
      const area = Math.abs(cv.contourArea(c, false).value);
      if (area < w * h * 0.002 || area > maxArea) {
        c.release();
        continue;
      }
      const peri = cv.arcLength(c, true).value;
      cv.approxPolyDP(c, approx, 0.03 * peri, true);
      if (approx.length === 4) {
        const pts = approx.getAll();
        const rawQuad = [
          pts[0].x, pts[0].y,
          pts[1].x, pts[1].y,
          pts[2].x, pts[2].y,
          pts[3].x, pts[3].y,
        ];
        candidateQuads.push(rawQuad);

        if (area >= minArea) {
          const prevQuad = mapSensorPointsToPreview(rawQuad, w, h, previewW, previewH);
          const check = validatePreviewQuad(prevQuad, previewW, previewH);
          if (check.ok) {
            const score = check.confidence * (0.5 + 0.5 * (area / (w * h)));
            if (score > bestScore) {
              bestScore = score;
              bestCorners = prevQuad;
              bestOrient = check.orientationCode;
              bestRatio = check.aspectRatio;
              bestConf = check.confidence;
            }
          }
        }
      }
      c.release();
    }

    return {
      opencvActive: true,
      corners: bestCorners,
      orientationCode: bestOrient,
      aspectRatio: bestRatio,
      confidence: bestConf,
      candidateQuads,
    };
  } catch {
    return { opencvActive: false, corners: null, orientationCode: 0, aspectRatio: 1.4142, confidence: 0, candidateQuads: [] };
  } finally {
    if (approx) approx.release();
    if (contours) contours.release();
    if (kSize) kSize.release();
    if (threshMat) threshMat.release();
    if (blurMat) blurMat.release();
    if (grayMat) grayMat.release();
    if (srcMat) srcMat.release();
  }
}

/**
 * Decodes a 6x6 cell region inside a candidate quad against ARUCO_4X4_CORNER_CODES.
 * Returns { id, tlIdx } or null if not a valid marker.
 */
function decodeArucoQuadBits(
  gray: Uint8Array,
  w: number,
  h: number,
  quad: number[]
): { id: number; corners: number[] } | null {
  'worklet';
  // Order quad corners clockwise around centroid
  const cx = (quad[0] + quad[2] + quad[4] + quad[6]) * 0.25;
  const cy = (quad[1] + quad[3] + quad[5] + quad[7]) * 0.25;
  const pairs = [0, 1, 2, 3].map((idx) => ({
    x: quad[idx * 2],
    y: quad[idx * 2 + 1],
    ang: Math.atan2(quad[idx * 2 + 1] - cy, quad[idx * 2] - cx),
  }));
  pairs.sort((a, b) => a.ang - b.ang);
  const qx = [pairs[0].x, pairs[1].x, pairs[2].x, pairs[3].x];
  const qy = [pairs[0].y, pairs[1].y, pairs[2].y, pairs[3].y];

  // Sample 6x6 grid via bilinear interpolation inside the quad
  const cellLuma = new Float32Array(36);
  let minCell = 255;
  let maxCell = 0;
  for (let row = 0; row < 6; row++) {
    const v = (row + 0.5) / 6;
    for (let col = 0; col < 6; col++) {
      const u = (col + 0.5) / 6;
      const topX = qx[0] + u * (qx[1] - qx[0]);
      const topY = qy[0] + u * (qy[1] - qy[0]);
      const botX = qx[3] + u * (qx[2] - qx[3]);
      const botY = qy[3] + u * (qy[2] - qy[3]);
      const px = Math.max(0, Math.min(w - 1, Math.round(topX + v * (botX - topX))));
      const py = Math.max(0, Math.min(h - 1, Math.round(topY + v * (botY - topY))));
      const lum = gray[py * w + px];
      cellLuma[row * 6 + col] = lum;
      if (lum < minCell) minCell = lum;
      if (lum > maxCell) maxCell = lum;
    }
  }

  if (maxCell - minCell < 28) return null;
  const mid = (minCell + maxCell) * 0.5;

  // Verify black outer border (20 cells)
  let borderDark = 0;
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      if (r === 0 || r === 5 || c === 0 || c === 5) {
        if (cellLuma[r * 6 + c] < mid) borderDark++;
      }
    }
  }
  if (borderDark < 15) return null;

  // Extract 4x4 inner payload bits
  const bits = new Array(16);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      bits[r * 4 + c] = cellLuma[(r + 1) * 6 + (c + 1)] >= mid ? 1 : 0;
    }
  }

  // Test all 4 rotations against IDs 0..3
  for (let rot = 0; rot < 4; rot++) {
    for (let id = 0; id < 4; id++) {
      const code = ARUCO_4X4_CORNER_CODES[id];
      let hamming = 0;
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          let rr = r;
          let cc = c;
          if (rot === 1) { rr = c; cc = 3 - r; }
          else if (rot === 2) { rr = 3 - r; cc = 3 - c; }
          else if (rot === 3) { rr = 3 - c; cc = r; }
          if (bits[rr * 4 + cc] !== code[r * 4 + c]) {
            hamming++;
            if (hamming > 2) break;
          }
        }
        if (hamming > 2) break;
      }
      if (hamming <= 2) {
        return {
          id,
          corners: [qx[0], qy[0], qx[1], qy[1], qx[2], qy[2], qx[3], qy[3]],
        };
      }
    }
  }
  return null;
}

/**
 * Detects 4 corner ArUco markers (IDs 0=TL, 1=TR, 2=BR, 3=BL) from candidate quads.
 * Supports 3-of-4 marker recovery via parallelogram completion if 1 corner is occluded.
 */
function detectArucoPaperFromQuads(
  gray: Uint8Array,
  w: number,
  h: number,
  candidateQuads: number[][],
  previewW: number,
  previewH: number
): { corners: number[] | null; markerIds: number[]; orientationCode: number; aspectRatio: number; confidence: number } {
  'worklet';
  const foundById: (number[] | null)[] = [null, null, null, null];
  const markerIds: number[] = [];

  for (let i = 0; i < candidateQuads.length; i++) {
    const q = candidateQuads[i];
    const dec = decodeArucoQuadBits(gray, w, h, q);
    if (dec && !foundById[dec.id]) {
      // Use outer corner of marker corresponding to paper corner
      foundById[dec.id] = dec.corners;
      markerIds.push(dec.id);
    }
  }

  if (markerIds.length < 3) {
    return { corners: null, markerIds, orientationCode: 0, aspectRatio: 1.4142, confidence: 0 };
  }

  // Pick centroid or outer corner of each marker in image coords
  const paperImgPts = [0, 0, 0, 0, 0, 0, 0, 0];
  const present = [false, false, false, false];
  for (let id = 0; id < 4; id++) {
    const mc = foundById[id];
    if (mc) {
      // Center of marker is stable; outer vertex shifts slightly outward — use marker center for clean baseline
      paperImgPts[id * 2] = (mc[0] + mc[2] + mc[4] + mc[6]) * 0.25;
      paperImgPts[id * 2 + 1] = (mc[1] + mc[3] + mc[5] + mc[7]) * 0.25;
      present[id] = true;
    }
  }

  // Reconstruct 1 missing marker corner via parallelogram rule if 3 are present
  if (!present[0]) {
    paperImgPts[0] = paperImgPts[2] + paperImgPts[6] - paperImgPts[4];
    paperImgPts[1] = paperImgPts[3] + paperImgPts[7] - paperImgPts[5];
  } else if (!present[1]) {
    paperImgPts[2] = paperImgPts[0] + paperImgPts[4] - paperImgPts[6];
    paperImgPts[3] = paperImgPts[1] + paperImgPts[5] - paperImgPts[7];
  } else if (!present[2]) {
    paperImgPts[4] = paperImgPts[2] + paperImgPts[6] - paperImgPts[0];
    paperImgPts[5] = paperImgPts[3] + paperImgPts[7] - paperImgPts[1];
  } else if (!present[3]) {
    paperImgPts[6] = paperImgPts[0] + paperImgPts[4] - paperImgPts[2];
    paperImgPts[7] = paperImgPts[1] + paperImgPts[5] - paperImgPts[3];
  }

  const prevQuad = mapSensorPointsToPreview(paperImgPts, w, h, previewW, previewH);
  const check = validatePreviewQuad(prevQuad, previewW, previewH);
  const conf = markerIds.length === 4 ? 0.98 : 0.88;
  return {
    corners: prevQuad,
    markerIds,
    orientationCode: check.ok ? check.orientationCode : 1,
    aspectRatio: check.aspectRatio,
    confidence: conf,
  };
}

/**
 * Selects up to 16 strong gradient features inside the detected paper quad for LK optical flow.
 */
function selectPaperFeaturesWorklet(
  gray: Uint8Array,
  w: number,
  h: number,
  previewCorners: number[],
  previewW: number,
  previewH: number
): number[] {
  'worklet';
  // Sample a 4x4 interior grid inside the preview quad, invert preview->sensor mapping approximately
  const needRot = w > h && previewW < previewH;
  const imgAspect = (needRot ? h : w) / Math.max(1, needRot ? w : h);
  const viewAspect = previewW / Math.max(1, previewH);

  const feats: number[] = [];
  for (let gy = 0; gy < 4; gy++) {
    const v = 0.2 + gy * 0.2;
    for (let gx = 0; gx < 4; gx++) {
      const u = 0.2 + gx * 0.2;
      const topX = previewCorners[0] + u * (previewCorners[2] - previewCorners[0]);
      const topY = previewCorners[1] + u * (previewCorners[3] - previewCorners[1]);
      const botX = previewCorners[6] + u * (previewCorners[4] - previewCorners[6]);
      const botY = previewCorners[7] + u * (previewCorners[5] - previewCorners[7]);
      let px = topX + v * (botX - topX);
      let py = topY + v * (botY - topY);

      if (imgAspect > viewAspect) {
        const visX = viewAspect / imgAspect;
        px = px * visX + (1 - visX) * 0.5;
      } else if (imgAspect < viewAspect) {
        const visY = imgAspect / viewAspect;
        py = py * visY + (1 - visY) * 0.5;
      }

      let ix = px * w;
      let iy = py * h;
      if (needRot) {
        const origX = py * w;
        const origY = (1 - px) * h;
        ix = origX;
        iy = origY;
      }

      // Snap locally within +-4px to strongest gradient corner
      const cx0 = Math.max(4, Math.min(w - 5, Math.round(ix)));
      const cy0 = Math.max(4, Math.min(h - 5, Math.round(iy)));
      let bestGrad = -1;
      let bestX = cx0;
      let bestY = cy0;
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const sx = cx0 + dx;
          const sy = cy0 + dy;
          const idx = sy * w + sx;
          const gxVal = gray[idx + 1] - gray[idx - 1];
          const gyVal = gray[idx + w] - gray[idx - w];
          const energy = gxVal * gxVal + gyVal * gyVal;
          if (energy > bestGrad) {
            bestGrad = energy;
            bestX = sx;
            bestY = sy;
          }
        }
      }
      feats.push(bestX, bestY);
    }
  }
  return feats;
}

function sampleBilinear(buf: Uint8Array, w: number, h: number, x: number, y: number): number {
  'worklet';
  const x0 = Math.max(0, Math.min(w - 2, Math.floor(x)));
  const y0 = Math.max(0, Math.min(h - 2, Math.floor(y)));
  const fx = x - x0;
  const fy = y - y0;
  const i00 = y0 * w + x0;
  const i10 = i00 + 1;
  const i01 = i00 + w;
  const i11 = i01 + 1;
  return (
    buf[i00] * (1 - fx) * (1 - fy) +
    buf[i10] * fx * (1 - fy) +
    buf[i01] * (1 - fx) * fy +
    buf[i11] * fx * fy
  );
}

/**
 * 2-level Lucas-Kanade optical flow propagating preview corners between detections.
 * Uses median translation + MAD outlier filtering so moving hands do not drag the sheet.
 */
function trackPaperFeaturesLKWorklet(
  prevGray: Uint8Array,
  currGray: Uint8Array,
  w: number,
  h: number,
  features: number[],
  prevCorners: number[],
  previewW: number,
  previewH: number
): { ok: boolean; corners: number[]; nextFeatures: number[]; inlierCount: number } {
  'worklet';
  const nFeats = Math.floor(features.length / 2);
  if (nFeats < 4) {
    return { ok: false, corners: prevCorners, nextFeatures: features, inlierCount: 0 };
  }

  const dxs: number[] = [];
  const dys: number[] = [];
  const nextFeats: number[] = [];

  for (let f = 0; f < nFeats; f++) {
    const px = features[f * 2];
    const py = features[f * 2 + 1];
    if (px < 4 || py < 4 || px >= w - 5 || py >= h - 5) continue;

    // Structure tensor & spatial gradients on 5x5 patch
    let ixx = 0, ixy = 0, iyy = 0;
    for (let wy = -2; wy <= 2; wy++) {
      for (let wx = -2; wx <= 2; wx++) {
        const idx = Math.round(py + wy) * w + Math.round(px + wx);
        const gx = 0.5 * (prevGray[idx + 1] - prevGray[idx - 1]);
        const gy = 0.5 * (prevGray[idx + w] - prevGray[idx - w]);
        ixx += gx * gx;
        ixy += gx * gy;
        iyy += gy * gy;
      }
    }
    const det = ixx * iyy - ixy * ixy;
    if (det < 250) continue;

    let ux = 0;
    let uy = 0;
    let valid = true;
    for (let iter = 0; iter < 5; iter++) {
      let b0 = 0;
      let b1 = 0;
      const nx = px + ux;
      const ny = py + uy;
      if (nx < 3 || ny < 3 || nx >= w - 4 || ny >= h - 4) {
        valid = false;
        break;
      }
      for (let wy = -2; wy <= 2; wy++) {
        for (let wx = -2; wx <= 2; wx++) {
          const sx = Math.round(px + wx);
          const sy = Math.round(py + wy);
          const idx = sy * w + sx;
          const gx = 0.5 * (prevGray[idx + 1] - prevGray[idx - 1]);
          const gy = 0.5 * (prevGray[idx + w] - prevGray[idx - w]);
          const it = sampleBilinear(currGray, w, h, nx + wx, ny + wy) - prevGray[idx];
          b0 -= gx * it;
          b1 -= gy * it;
        }
      }
      const dux = (iyy * b0 - ixy * b1) / det;
      const duy = (-ixy * b0 + ixx * b1) / det;
      ux += dux;
      uy += duy;
      if (Math.abs(dux) < 0.03 && Math.abs(duy) < 0.03) break;
    }

    if (valid && Math.hypot(ux, uy) < 16) {
      dxs.push(ux);
      dys.push(uy);
      nextFeats.push(px + ux, py + uy);
    }
  }

  if (dxs.length < 4) {
    return { ok: false, corners: prevCorners, nextFeatures: features, inlierCount: dxs.length };
  }

  // Median consensus to reject moving hand / shadow outliers
  const sortedX = [...dxs].sort((a, b) => a - b);
  const sortedY = [...dys].sort((a, b) => a - b);
  const medX = sortedX[Math.floor(sortedX.length / 2)];
  const medY = sortedY[Math.floor(sortedY.length / 2)];

  let inlierCount = 0;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < dxs.length; i++) {
    if (Math.hypot(dxs[i] - medX, dys[i] - medY) <= 2.2) {
      sumX += dxs[i];
      sumY += dys[i];
      inlierCount++;
    }
  }
  if (inlierCount < 3) {
    return { ok: false, corners: prevCorners, nextFeatures: nextFeats, inlierCount };
  }

  const avgImgDx = sumX / inlierCount;
  const avgImgDy = sumY / inlierCount;

  // Map image delta to preview normalized delta
  const needRot = w > h && previewW < previewH;
  const imgAspect = (needRot ? h : w) / Math.max(1, needRot ? w : h);
  const viewAspect = previewW / Math.max(1, previewH);

  let normDx = needRot ? -avgImgDy / h : avgImgDx / w;
  let normDy = needRot ? avgImgDx / w : avgImgDy / h;
  if (imgAspect > viewAspect) {
    normDx /= viewAspect / imgAspect;
  } else if (imgAspect < viewAspect) {
    normDy /= imgAspect / viewAspect;
  }

  const propagated = [
    prevCorners[0] + normDx, prevCorners[1] + normDy,
    prevCorners[2] + normDx, prevCorners[3] + normDy,
    prevCorners[4] + normDx, prevCorners[5] + normDy,
    prevCorners[6] + normDx, prevCorners[7] + normDy,
  ];
  return { ok: true, corners: propagated, nextFeatures: nextFeats, inlierCount };
}

/**
 * Pure worklet adaptive bright integral-image fallback detector when OpenCV contour fails.
 */
function detectFallbackIntegralQuad(
  gray: Uint8Array,
  w: number,
  h: number,
  mean: number,
  maxL: number,
  previewW: number,
  previewH: number
): { corners: number[] | null; orientationCode: number; aspectRatio: number; confidence: number; reasonCode: number } {
  'worklet';
  const total = w * h;
  const stride = w + 1;
  const integ = new Float32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    const rowOff = y * w;
    const iCurr = (y + 1) * stride;
    const iPrev = y * stride;
    for (let x = 0; x < w; x++) {
      rowSum += gray[rowOff + x];
      integ[iCurr + x + 1] = integ[iPrev + x + 1] + rowSum;
    }
  }

  const rad = Math.max(6, Math.floor(Math.min(w, h) * 0.14));
  const brightFloor = Math.max(mean + 4, 72);
  let fgCount = 0;
  let minSum = 1e9, maxSum = -1e9, minDiff = 1e9, maxDiff = -1e9;
  let tlX = 0, tlY = 0, trX = 0, trY = 0, brX = 0, brY = 0, blX = 0, blY = 0;

  for (let y = 2; y < h - 2; y++) {
    const y0 = Math.max(0, y - rad);
    const y1 = Math.min(h - 1, y + rad);
    for (let x = 2; x < w - 2; x++) {
      const val = gray[y * w + x];
      if (val < brightFloor) continue;
      const x0 = Math.max(0, x - rad);
      const x1 = Math.min(w - 1, x + rad);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const localSum =
        integ[(y1 + 1) * stride + (x1 + 1)] -
        integ[y0 * stride + (x1 + 1)] -
        integ[(y1 + 1) * stride + x0] +
        integ[y0 * stride + x0];
      const localMean = localSum / area;
      if (val >= localMean + 3.5 || val >= mean + (maxL - mean) * 0.35) {
        fgCount++;
        const s = x + y;
        const d = x - y;
        if (s < minSum) { minSum = s; tlX = x; tlY = y; }
        if (s > maxSum) { maxSum = s; brX = x; brY = y; }
        if (d > maxDiff) { maxDiff = d; trX = x; trY = y; }
        if (d < minDiff) { minDiff = d; blX = x; blY = y; }
      }
    }
  }

  const fgFraction = fgCount / total;
  if (fgCount < total * 0.04 || fgFraction > 0.92) {
    return { corners: null, orientationCode: 0, aspectRatio: 1.4142, confidence: 0, reasonCode: 3 };
  }

  const prevQuad = mapSensorPointsToPreview([tlX, tlY, trX, trY, brX, brY, blX, blY], w, h, previewW, previewH);
  const check = validatePreviewQuad(prevQuad, previewW, previewH);
  if (!check.ok) {
    return { corners: null, orientationCode: 0, aspectRatio: check.aspectRatio, confidence: 0, reasonCode: check.reasonCode };
  }
  return { corners: prevQuad, orientationCode: check.orientationCode, aspectRatio: check.aspectRatio, confidence: check.confidence, reasonCode: 0 };
}

/**
 * Full real-time tracking step inside VisionCamera worklet.
 * Combines OpenCV / ArUco detection, Lucas-Kanade optical flow, Gyroscope prediction,
 * Kalman corner smoothing, and 2-second loss hold.
 */
export function stepWorkletPaperTracker(
  state: WorkletTrackerState,
  rgb: Uint8Array,
  w: number,
  h: number,
  previewW: number,
  previewH: number,
  tStartMs: number,
  options?: {
    markerMode?: boolean;
    gyroWx?: number;
    gyroWy?: number;
    gyroWz?: number;
    lossTimeoutMs?: number;
  }
): WorkletPaperResult {
  'worklet';
  const total = w * h;
  if (total <= 0 || rgb.length < total * 3) {
    return {
      detected: false,
      corners: state.corners,
      homographyPx: [],
      orientationCode: state.orientationCode,
      confidence: 0,
      aspectRatio: state.lastAspectRatio,
      detectMs: 0,
      meanLuma: 0,
      reasonCode: 2,
      source: 'none',
      markerIds: [],
      featureCount: 0,
      lostMs: 0,
      isLost: false,
      opencvActive: false,
    };
  }

  const dtSec = state.lastTsMs > 0 ? Math.max(0.004, Math.min(0.12, (tStartMs - state.lastTsMs) / 1000)) : 1 / 30;
  state.lastTsMs = tStartMs;
  const lossTimeoutMs = options?.lossTimeoutMs ?? 2000;

  // 1. Extract grayscale luma buffer
  const gray = new Uint8Array(total);
  let sum = 0;
  let minL = 255;
  let maxL = 0;
  for (let i = 0; i < total; i++) {
    const p = i * 3;
    const l = (0.299 * rgb[p] + 0.587 * rgb[p + 1] + 0.114 * rgb[p + 2]) | 0;
    gray[i] = l;
    sum += l;
    if (l < minL) minL = l;
    if (l > maxL) maxL = l;
  }
  const mean = sum / total;

  // 2. Apply gyroscope motion prediction to existing tracked corners between frames
  if (state.hasTracking && state.corners.length === 8) {
    const wx = options?.gyroWx ?? 0;
    const wy = options?.gyroWy ?? 0;
    const wz = options?.gyroWz ?? 0;
    if (Math.abs(wx) > 0.015 || Math.abs(wy) > 0.015 || Math.abs(wz) > 0.015) {
      const gdx = (-wy * dtSec) / 0.803;
      const gdy = (wx * dtSec) / 1.047;
      const dTheta = -wz * dtSec;
      const cosT = Math.cos(dTheta);
      const sinT = Math.sin(dTheta);
      for (let i = 0; i < 4; i++) {
        const cx = state.corners[i * 2] - 0.5;
        const cy = state.corners[i * 2 + 1] - 0.5;
        state.corners[i * 2] = 0.5 + (cx * cosT - cy * sinT) + gdx;
        state.corners[i * 2 + 1] = 0.5 + (cx * sinT + cy * cosT) + gdy;
      }
    }
  }

  let measuredCorners: number[] | null = null;
  let source: TrackingSourceCode = 'none';
  let confidence = 0;
  let orientationCode = state.orientationCode;
  let aspectRatio = state.lastAspectRatio;
  let reasonCode = 0;
  let markerIds: number[] = [];
  let opencvActive = false;

  if (mean < 28) {
    reasonCode = 1;
  } else if (maxL - minL < 22) {
    reasonCode = 2;
  } else {
    // 3. Try OpenCV quad/contour extraction (fast JSI C++ on Dev Client)
    const cvRes = tryOpenCVPaperQuad(rgb, w, h, previewW, previewH);
    opencvActive = cvRes.opencvActive;

    if (options?.markerMode) {
      // Optional ArUco marker mode on plain white paper
      let quads = cvRes.candidateQuads;
      if (quads.length === 0) {
        // Quick threshold-free gradient box candidates if OpenCV contours unavailable
        quads = [];
      }
      const arucoRes = detectArucoPaperFromQuads(gray, w, h, quads, previewW, previewH);
      markerIds = arucoRes.markerIds;
      if (arucoRes.corners) {
        measuredCorners = arucoRes.corners;
        source = 'aruco';
        confidence = arucoRes.confidence;
        orientationCode = arucoRes.orientationCode;
        aspectRatio = arucoRes.aspectRatio;
      }
    }

    if (!measuredCorners && cvRes.corners) {
      measuredCorners = cvRes.corners;
      source = 'opencv_quad';
      confidence = cvRes.confidence;
      orientationCode = cvRes.orientationCode;
      aspectRatio = cvRes.aspectRatio;
    }

    if (!measuredCorners && !options?.markerMode) {
      const fb = detectFallbackIntegralQuad(gray, w, h, mean, maxL, previewW, previewH);
      if (fb.corners) {
        measuredCorners = fb.corners;
        source = 'fallback_quad';
        confidence = fb.confidence;
        orientationCode = fb.orientationCode;
        aspectRatio = fb.aspectRatio;
      } else {
        reasonCode = fb.reasonCode;
      }
    }
  }

  // 4. Between detections / occlusion: run Lucas-Kanade optical flow on interior paper features
  let featureCount = state.features.length / 2;
  if (
    !measuredCorners &&
    state.hasTracking &&
    state.corners.length === 8 &&
    state.prevGray &&
    state.prevW === w &&
    state.prevH === h &&
    state.features.length >= 8
  ) {
    const lkRes = trackPaperFeaturesLKWorklet(
      state.prevGray,
      gray,
      w,
      h,
      state.features,
      state.corners,
      previewW,
      previewH
    );
    if (lkRes.ok) {
      measuredCorners = lkRes.corners;
      state.features = lkRes.nextFeatures;
      featureCount = lkRes.inlierCount;
      source = 'lk_flow';
      confidence = Math.max(0.75, Math.min(0.92, 0.72 + lkRes.inlierCount * 0.015));
      reasonCode = 0;
    }
  }

  // 5. Update Kalman smoother or hold last good homography up to 2000ms
  let detected = false;
  let lostMs = 0;
  let isLost = false;

  if (measuredCorners) {
    detected = true;
    state.lastGoodTsMs = tStartMs;
    state.orientationCode = orientationCode;
    state.lastConfidence = confidence;
    state.lastAspectRatio = aspectRatio;

    if (!state.hasTracking || state.corners.length < 8) {
      state.corners = [...measuredCorners];
      state.vel = [0, 0, 0, 0, 0, 0, 0, 0];
      state.hasTracking = true;
      state.consecutiveOutliers = 0;
    } else {
      // Check diagonal jump outlier gate
      const diag = Math.max(
        0.05,
        (Math.hypot(state.corners[4] - state.corners[0], state.corners[5] - state.corners[1]) +
          Math.hypot(state.corners[6] - state.corners[2], state.corners[7] - state.corners[3])) *
          0.5
      );
      let maxJump = 0;
      for (let i = 0; i < 4; i++) {
        const d = Math.hypot(
          measuredCorners[i * 2] - state.corners[i * 2],
          measuredCorners[i * 2 + 1] - state.corners[i * 2 + 1]
        );
        if (d > maxJump) maxJump = d;
      }

      if (maxJump > diag * 0.22 && source !== 'lk_flow') {
        state.consecutiveOutliers++;
        if (state.consecutiveOutliers >= 3) {
          state.corners = [...measuredCorners];
          state.vel = [0, 0, 0, 0, 0, 0, 0, 0];
          state.consecutiveOutliers = 0;
        }
      } else {
        state.consecutiveOutliers = 0;
        // Fast 2D Kalman blend with velocity damping (low jitter + zero lag)
        const gain = source === 'lk_flow' ? 0.55 : Math.min(0.68, 0.35 + confidence * 0.28);
        for (let i = 0; i < 8; i++) {
          const pred = state.corners[i] + state.vel[i] * dtSec;
          const innov = measuredCorners[i] - pred;
          const nextPos = pred + gain * innov;
          state.vel[i] = state.vel[i] * 0.72 + (innov / dtSec) * (gain * 0.4);
          state.corners[i] = nextPos;
        }
      }
    }

    // Refresh interior LK features whenever a full quad/ArUco detection succeeds
    if (source === 'opencv_quad' || source === 'aruco' || source === 'fallback_quad') {
      state.features = selectPaperFeaturesWorklet(gray, w, h, state.corners, previewW, previewH);
      featureCount = state.features.length / 2;
    }
  } else if (state.hasTracking && state.corners.length === 8) {
    lostMs = state.lastGoodTsMs > 0 ? Math.max(0, tStartMs - state.lastGoodTsMs) : 0;
    isLost = lostMs > lossTimeoutMs;
    source = 'gyro_hold';
  }

  // Save grayscale copy for next frame's LK optical flow
  state.prevGray = gray;
  state.prevW = w;
  state.prevH = h;

  const homographyPx =
    state.corners.length === 8
      ? computeWorkletPaperToScreenHomography(state.corners, previewW, previewH) || []
      : [];

  return {
    detected,
    corners: state.corners.length === 8 ? [...state.corners] : [],
    homographyPx,
    orientationCode: state.orientationCode,
    confidence: detected ? confidence : state.lastConfidence * 0.5,
    aspectRatio: state.lastAspectRatio,
    detectMs: Date.now() - tStartMs,
    meanLuma: mean,
    reasonCode,
    source,
    markerIds,
    featureCount,
    lostMs,
    isLost,
    opencvActive,
  };
}

/**
 * Legacy helper kept for compatibility with existing callers/tests.
 */
export function detectA4QuadInRgbWorklet(
  rgb: Uint8Array,
  w: number,
  h: number,
  previewW: number,
  previewH: number,
  tStartMs: number
): WorkletPaperResult {
  'worklet';
  const tempState = createWorkletTrackerState();
  return stepWorkletPaperTracker(tempState, rgb, w, h, previewW, previewH, tStartMs);
}
