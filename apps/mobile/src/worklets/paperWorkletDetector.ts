/**
 * Pure worklet-safe A4 paper quad detector for react-native-vision-camera frame processors.
 * Operates on resized low-resolution (~160px) RGB/BGR Uint8Array buffers in < 8ms
 * and maps coordinates cleanly through rotation and cover aspect-fill into preview space.
 */

export interface WorkletPaperResult {
  detected: boolean;
  /** Preview-normalized corners: [tlX, tlY, trX, trY, brX, brY, blX, blY] */
  corners: number[];
  /** orientation: 0=none, 1=portrait, 2=landscape */
  orientationCode: number;
  confidence: number;
  aspectRatio: number;
  detectMs: number;
  meanLuma: number;
  reasonCode: number; // 0=ok, 1=too_dark, 2=no_contrast, 3=no_quad, 4=bad_ratio, 5=too_small
}

/**
 * Computes 3x3 homography from A4 mm corners -> preview normalized quad inside worklet.
 * Returns flat 9-element row-major matrix [m00..m22] or null if singular.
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

  // Solve 8x8 system for normalized paper-mm -> preview
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const x = sx[i];
    const y = sy[i];
    const u = corners[i * 2];
    const v = corners[i * 2 + 1];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  // Gaussian elimination with partial pivoting
  const n = 8;
  const M: number[][] = [];
  for (let i = 0; i < n; i++) {
    M.push([...A[i], b[i]]);
  }
  for (let i = 0; i < n; i++) {
    let maxRow = i;
    let maxVal = Math.abs(M[i][i]);
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(M[k][i]) > maxVal) {
        maxVal = Math.abs(M[k][i]);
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
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

/**
 * Worklet A4 paper corner detector operating directly on resized RGB Uint8Array frames (~160px).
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
  const total = w * h;
  if (total <= 0 || rgb.length < total * 3) {
    return {
      detected: false,
      corners: [],
      orientationCode: 0,
      confidence: 0,
      aspectRatio: 1.414,
      detectMs: 0,
      meanLuma: 0,
      reasonCode: 2,
    };
  }

  // 1. Grayscale downsample + basic luma statistics
  const gray = new Float32Array(total);
  let sum = 0;
  let minL = 255;
  let maxL = 0;
  for (let i = 0; i < total; i++) {
    const p = i * 3;
    const l = 0.299 * rgb[p] + 0.587 * rgb[p + 1] + 0.114 * rgb[p + 2];
    gray[i] = l;
    sum += l;
    if (l < minL) minL = l;
    if (l > maxL) maxL = l;
  }
  const mean = sum / total;
  if (mean < 28) {
    return {
      detected: false,
      corners: [],
      orientationCode: 0,
      confidence: 0,
      aspectRatio: 1.414,
      detectMs: Date.now() - tStartMs,
      meanLuma: mean,
      reasonCode: 1,
    };
  }
  if (maxL - minL < 22) {
    return {
      detected: false,
      corners: [],
      orientationCode: 0,
      confidence: 0,
      aspectRatio: 1.414,
      detectMs: Date.now() - tStartMs,
      meanLuma: mean,
      reasonCode: 2,
    };
  }

  // 2. Compute 2D integral image for fast local adaptive white-paper mask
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
  // Find extreme quadrilateral vertices directly from locally-bright pixels
  let minSum = 1e9;
  let maxSum = -1e9;
  let minDiff = 1e9;
  let maxDiff = -1e9;
  let tlX = 0, tlY = 0;
  let trX = 0, trY = 0;
  let brX = 0, brY = 0;
  let blX = 0, blY = 0;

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
    return {
      detected: false,
      corners: [],
      orientationCode: 0,
      confidence: 0,
      aspectRatio: 1.414,
      detectMs: Date.now() - tStartMs,
      meanLuma: mean,
      reasonCode: 3,
    };
  }

  // 3. Transform normalized corners through sensor->portrait rotation and CameraView cover crop
  const ptsX = [tlX / w, trX / w, brX / w, blX / w];
  const ptsY = [tlY / h, trY / h, brY / h, blY / h];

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

  // Order cleanly into [TL, TR, BR, BL] in preview space
  const idxOrder = [0, 1, 2, 3].sort((a, b) => ptsY[a] - ptsY[b]);
  const top = [idxOrder[0], idxOrder[1]].sort((a, b) => ptsX[a] - ptsX[b]);
  const bot = [idxOrder[2], idxOrder[3]].sort((a, b) => ptsX[a] - ptsX[b]);
  const orderedIdx = [top[0], top[1], bot[1], bot[0]];

  const outCorners = [
    ptsX[orderedIdx[0]], ptsY[orderedIdx[0]],
    ptsX[orderedIdx[1]], ptsY[orderedIdx[1]],
    ptsX[orderedIdx[2]], ptsY[orderedIdx[2]],
    ptsX[orderedIdx[3]], ptsY[orderedIdx[3]],
  ];

  const pw0 = Math.hypot((outCorners[2] - outCorners[0]) * previewW, (outCorners[3] - outCorners[1]) * previewH);
  const pw1 = Math.hypot((outCorners[4] - outCorners[6]) * previewW, (outCorners[5] - outCorners[7]) * previewH);
  const ph0 = Math.hypot((outCorners[6] - outCorners[0]) * previewW, (outCorners[7] - outCorners[1]) * previewH);
  const ph1 = Math.hypot((outCorners[4] - outCorners[2]) * previewW, (outCorners[5] - outCorners[3]) * previewH);
  const avgW = (pw0 + pw1) / 2;
  const avgH = (ph0 + ph1) / 2;

  if (avgW < previewW * 0.14 || avgH < previewH * 0.14) {
    return {
      detected: false,
      corners: [],
      orientationCode: 0,
      confidence: 0,
      aspectRatio: 1.414,
      detectMs: Date.now() - tStartMs,
      meanLuma: mean,
      reasonCode: 5,
    };
  }

  const ratio = avgH / Math.max(1, avgW);
  const isPort = ratio >= 1.4142 * 0.85 && ratio <= 1.4142 * 1.15;
  const isLand = ratio >= 0.7071 * 0.85 && ratio <= 0.7071 * 1.15;
  if (!isPort && !isLand) {
    return {
      detected: false,
      corners: [],
      orientationCode: 0,
      confidence: 0,
      aspectRatio: ratio,
      detectMs: Date.now() - tStartMs,
      meanLuma: mean,
      reasonCode: 4,
    };
  }

  const target = isPort ? 1.4142 : 0.7071;
  const ratioScore = 1 - Math.abs(ratio - target) / (target * 0.15);
  const conf = Math.max(0.72, Math.min(0.98, 0.76 + ratioScore * 0.2));

  return {
    detected: true,
    corners: outCorners,
    orientationCode: isPort ? 1 : 2,
    confidence: conf,
    aspectRatio: ratio,
    detectMs: Date.now() - tStartMs,
    meanLuma: mean,
    reasonCode: 0,
  };
}
