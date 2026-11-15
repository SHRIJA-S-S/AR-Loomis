import { ImageDataLike, Point2D, StepLayer, FacialLandmarks } from './types';

export interface EdgeExtractionOptions {
  /** Detail level from 0.0 (minimal/simple) to 1.0 (detailed) */
  detail: number;
  /** Max processing resolution for real-time responsiveness (<20ms) */
  targetWidth?: number;
  targetHeight?: number;
  strokeColor?: string;
  strokeWidth?: number;
}

/**
 * Extracts edge outlines from raw pixel data using Sobel gradient operator.
 * The `detail` slider (0.0 to 1.0) modulates the edge threshold dynamically:
 * - 0.0: Simple - only the strongest silhouette edges
 * - 0.5: Medium - principal facial features and head contour
 * - 1.0: Detailed - fine shadow lines, hair texture, and secondary contours
 */
export function extractEdgeLayers(
  image: ImageDataLike,
  options: EdgeExtractionOptions
): StepLayer[] {
  const detail = Math.max(0, Math.min(1, options.detail));
  const strokeColor = options.strokeColor || '#D96B43';
  const strokeWidth = options.strokeWidth || 0.003;

  const targetW = options.targetWidth || 120;
  const targetH = options.targetHeight || Math.round((targetW * image.height) / image.width);

  // 1. Resample to grayscale grid
  const gray = new Float32Array(targetW * targetH);
  const srcData = image.data;
  const isRGBA = srcData.length >= image.width * image.height * 4;
  const scaleX = image.width / targetW;
  const scaleY = image.height / targetH;

  for (let y = 0; y < targetH; y++) {
    const srcY = Math.min(image.height - 1, Math.floor(y * scaleY));
    const srcRowOffset = srcY * image.width;
    for (let x = 0; x < targetW; x++) {
      const srcX = Math.min(image.width - 1, Math.floor(x * scaleX));
      const idx = isRGBA ? (srcRowOffset + srcX) * 4 : srcRowOffset + srcX;
      const lum = isRGBA
        ? 0.299 * srcData[idx] + 0.587 * srcData[idx + 1] + 0.114 * srcData[idx + 2]
        : srcData[idx];
      gray[y * targetW + x] = lum;
    }
  }

  // 2. Sobel edge gradient computation
  const gradients = new Float32Array(targetW * targetH);
  let maxGrad = 1e-5;

  for (let y = 1; y < targetH - 1; y++) {
    for (let x = 1; x < targetW - 1; x++) {
      // 3x3 window
      const p00 = gray[(y - 1) * targetW + (x - 1)];
      const p01 = gray[(y - 1) * targetW + x];
      const p02 = gray[(y - 1) * targetW + (x + 1)];
      const p10 = gray[y * targetW + (x - 1)];
      const p12 = gray[y * targetW + (x + 1)];
      const p20 = gray[(y + 1) * targetW + (x - 1)];
      const p21 = gray[(y + 1) * targetW + x];
      const p22 = gray[(y + 1) * targetW + (x + 1)];

      const gx = -p00 + p02 - 2 * p10 + 2 * p12 - p20 + p22;
      const gy = -p00 - 2 * p01 - p02 + p20 + 2 * p21 + p22;

      const g = Math.sqrt(gx * gx + gy * gy);
      gradients[y * targetW + x] = g;
      if (g > maxGrad) maxGrad = g;
    }
  }

  // 3. Modulate threshold according to detail slider:
  // detail = 0 -> threshold = 0.40 * maxGrad
  // detail = 1 -> threshold = 0.08 * maxGrad
  const threshold = (0.42 - detail * 0.34) * maxGrad;

  // 4. Trace edge points into path segments
  const visited = new Uint8Array(targetW * targetH);
  const segments: Point2D[][] = [];

  for (let y = 2; y < targetH - 2; y += 2) {
    for (let x = 2; x < targetW - 2; x += 2) {
      const idx = y * targetW + x;
      if (visited[idx] || gradients[idx] < threshold) continue;

      // Trace line segment along edge
      const line: Point2D[] = [];
      let cx = x;
      let cy = y;

      while (
        cx >= 1 &&
        cx < targetW - 1 &&
        cy >= 1 &&
        cy < targetH - 1 &&
        line.length < 25
      ) {
        const cIdx = cy * targetW + cx;
        visited[cIdx] = 1;
        line.push({ x: cx / targetW, y: cy / targetH });

        // Search 8-neighborhood for maximum gradient
        let bestG = threshold;
        let nextX = -1;
        let nextY = -1;

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            const ny = cy + dy;
            const nIdx = ny * targetW + nx;
            if (!visited[nIdx] && gradients[nIdx] > bestG) {
              bestG = gradients[nIdx];
              nextX = nx;
              nextY = ny;
            }
          }
        }

        if (nextX === -1) break;
        cx = nextX;
        cy = nextY;
      }

      if (line.length >= 3) {
        segments.push(line);
      }
    }
  }

  // Convert segments to SVG path d strings
  const pathStrings: string[] = segments.map((seg) => {
    return seg
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(4)} ${p.y.toFixed(4)}`)
      .join(' ');
  });

  return pathStrings.map((d, index) => ({
    id: `edge-outline-${index}`,
    type: 'path',
    pathData: d,
    style: {
      stroke: strokeColor,
      strokeWidth,
      fill: 'none',
      opacity: Math.min(1, 0.4 + detail * 0.6),
    },
  }));
}

/**
 * Builds anatomical outline layers directly from facial landmarks,
 * parameterized by detail level.
 */
export function buildLandmarkOutlineLayers(
  landmarks: FacialLandmarks,
  detail: number,
  strokeColor = '#D96B43'
): StepLayer[] {
  const d = Math.max(0, Math.min(1, detail));
  const layers: StepLayer[] = [];

  // Helper to format points
  const toPath = (pts: Point2D[], closed = false): string => {
    if (pts.length === 0) return '';
    const s = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(4)} ${p.y.toFixed(4)}`)
      .join(' ');
    return closed ? `${s} Z` : s;
  };

  // Jawline (always present)
  layers.push({
    id: 'contour-jawline',
    type: 'path',
    pathData: toPath(landmarks.jawline),
    style: { stroke: strokeColor, strokeWidth: 0.005, fill: 'none' },
    label: 'Jaw Contour',
  });

  // Eyes (always present)
  layers.push({
    id: 'contour-left-eye',
    type: 'path',
    pathData: toPath(landmarks.leftEye, true),
    style: { stroke: strokeColor, strokeWidth: 0.004, fill: 'none' },
  });
  layers.push({
    id: 'contour-right-eye',
    type: 'path',
    pathData: toPath(landmarks.rightEye, true),
    style: { stroke: strokeColor, strokeWidth: 0.004, fill: 'none' },
  });

  // Eyebrows (medium+ detail: >= 0.2)
  if (d >= 0.2) {
    layers.push({
      id: 'contour-left-brow',
      type: 'path',
      pathData: toPath(landmarks.leftEyebrow),
      style: { stroke: strokeColor, strokeWidth: 0.004, fill: 'none' },
    });
    layers.push({
      id: 'contour-right-brow',
      type: 'path',
      pathData: toPath(landmarks.rightEyebrow),
      style: { stroke: strokeColor, strokeWidth: 0.004, fill: 'none' },
    });
  }

  // Mouth (medium+ detail: >= 0.3)
  if (d >= 0.3) {
    layers.push({
      id: 'contour-outer-mouth',
      type: 'path',
      pathData: toPath(landmarks.outerMouth, true),
      style: { stroke: strokeColor, strokeWidth: 0.004, fill: 'none' },
    });
  }

  // Nose bridge & base (high detail: >= 0.5)
  if (d >= 0.5) {
    layers.push({
      id: 'contour-nose-bridge',
      type: 'path',
      pathData: toPath(landmarks.noseBridge),
      style: { stroke: strokeColor, strokeWidth: 0.003, strokeDasharray: '0.006, 0.006', fill: 'none' },
    });
    layers.push({
      id: 'contour-nose-tip',
      type: 'path',
      pathData: toPath(landmarks.noseTip),
      style: { stroke: strokeColor, strokeWidth: 0.004, fill: 'none' },
    });
  }

  // Inner lips & pupils (maximum detail: >= 0.75)
  if (d >= 0.75) {
    layers.push({
      id: 'contour-inner-mouth',
      type: 'path',
      pathData: toPath(landmarks.innerMouth, true),
      style: { stroke: strokeColor, strokeWidth: 0.003, fill: 'none' },
    });
    layers.push({
      id: 'contour-left-pupil',
      type: 'circle',
      cx: landmarks.leftPupil.x,
      cy: landmarks.leftPupil.y,
      r: 0.008,
      style: { stroke: strokeColor, strokeWidth: 0.002, fill: strokeColor },
    });
    layers.push({
      id: 'contour-right-pupil',
      type: 'circle',
      cx: landmarks.rightPupil.x,
      cy: landmarks.rightPupil.y,
      r: 0.008,
      style: { stroke: strokeColor, strokeWidth: 0.002, fill: strokeColor },
    });
  }

  return layers;
}

