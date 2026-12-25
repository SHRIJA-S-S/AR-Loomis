import { Point2D, PaperCornerTuple, HomographyMatrix } from './types';
import { distance } from './geometry';

/**
 * Standard ISO 216 A4 dimensions in millimeters (210mm x 297mm) & 10mm content margin.
 */
export const PAPER_WIDTH_MM = 210;
export const PAPER_HEIGHT_MM = 297;
export const PAPER_MARGIN_MM = 10;

/**
 * Standard A4 aspect ratio (ISO 216: 210mm x 297mm = 1 : 1.41421356...)
 */
export const A4_ASPECT_RATIO = Math.SQRT2; // ~1.4142

export type PaperOrientation = 'portrait' | 'landscape';

/**
 * Canonical A4 corners in millimeters:
 * portrait  -> [0,0], [210,0], [210,297], [0,297]
 * landscape -> [0,0], [297,0], [297,210], [0,210]
 */
export function getPaperReferenceCornersMm(
  orientation: PaperOrientation = 'portrait'
): PaperCornerTuple {
  const w = orientation === 'landscape' ? PAPER_HEIGHT_MM : PAPER_WIDTH_MM;
  const h = orientation === 'landscape' ? PAPER_WIDTH_MM : PAPER_HEIGHT_MM;
  return [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
}

export function getPaperDimensionsMm(orientation: PaperOrientation = 'portrait'): {
  widthMm: number;
  heightMm: number;
} {
  return orientation === 'landscape'
    ? { widthMm: PAPER_HEIGHT_MM, heightMm: PAPER_WIDTH_MM }
    : { widthMm: PAPER_WIDTH_MM, heightMm: PAPER_HEIGHT_MM };
}

/**
 * Normalized reference corners for A4 paper in portrait mode.
 * [Top-Left, Top-Right, Bottom-Right, Bottom-Left]
 */
export const A4_REFERENCE_CORNERS: PaperCornerTuple = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: A4_ASPECT_RATIO },
  { x: 0, y: A4_ASPECT_RATIO },
];

/**
 * Normalized paper space corners [0, 1] x [0, 1] representing the full A4 sheet
 * (where physical A4 ratio 1:1.4142 is encoded in the paper-to-art aspect mapping).
 */
export const PAPER_NORMALIZED_CORNERS: PaperCornerTuple = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export function getPaperNormalizedCorners(): PaperCornerTuple {
  return [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
}

/**
 * Solves an 8x8 linear system Ax = b using Gaussian elimination with partial pivoting.
 */
function solve8x8(A: number[][], b: number[]): number[] | null {
  const n = 8;
  const M: number[][] = [];
  for (let i = 0; i < n; i++) {
    M[i] = [...A[i], b[i]];
  }

  for (let i = 0; i < n; i++) {
    // Pivot search
    let maxRow = i;
    let maxVal = Math.abs(M[i][i]);
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(M[k][i]) > maxVal) {
        maxVal = Math.abs(M[k][i]);
        maxRow = k;
      }
    }

    if (maxVal < 1e-12) {
      return null; // Singular matrix
    }

    // Swap pivot row
    if (maxRow !== i) {
      const temp = M[i];
      M[i] = M[maxRow];
      M[maxRow] = temp;
    }

    // Eliminate column
    for (let k = i + 1; k < n; k++) {
      const factor = M[k][i] / M[i][i];
      for (let j = i; j <= n; j++) {
        M[k][j] -= factor * M[i][j];
      }
    }
  }

  // Back-substitution
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    x[i] = sum / M[i][i];
  }

  return x;
}

/**
 * Computes 3x3 matrix inverse using adjugate matrix / Cramer's rule.
 */
export function invert3x3(m: number[][]): number[][] | null {
  const [
    [a, b, c],
    [d, e, f],
    [g, h, k],
  ] = m;

  const A = e * k - f * h;
  const B = -(d * k - f * g);
  const C = d * h - e * g;
  const D = -(b * k - c * h);
  const E = a * k - c * g;
  const F = -(a * h - b * g);
  const G = b * f - c * e;
  const H = -(a * f - c * d);
  const K = a * e - b * d;

  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;

  const invDet = 1 / det;
  const clean = (val: number) => (Math.abs(val) < 1e-12 ? 0 : val);

  return [
    [clean(A * invDet), clean(D * invDet), clean(G * invDet)],
    [clean(B * invDet), clean(E * invDet), clean(H * invDet)],
    [clean(C * invDet), clean(F * invDet), clean(K * invDet)],
  ];
}

/**
 * Applies a 3x3 homography matrix to a 2D point.
 */
export function transformPointWithMatrix(m: number[][], p: Point2D): Point2D {
  const x = p.x;
  const y = p.y;
  const w = m[2][0] * x + m[2][1] * y + m[2][2];
  if (Math.abs(w) < 1e-12) {
    return { x: 0, y: 0 };
  }
  return {
    x: (m[0][0] * x + m[0][1] * y + m[0][2]) / w,
    y: (m[1][0] * x + m[1][1] * y + m[1][2]) / w,
  };
}

/**
 * 2D similarity normalization (Hartley, 1997): translates centroid to origin
 * and scales so mean Euclidean distance from origin equals sqrt(2).
 * Returns the 3x3 normalization transform T and normalized 2D points.
 */
export function hartleyNormalizePoints(pts: PaperCornerTuple): {
  normPts: PaperCornerTuple;
  T: number[][];
  Tinv: number[][];
} {
  let mx = 0;
  let my = 0;
  for (let i = 0; i < 4; i++) {
    mx += pts[i].x;
    my += pts[i].y;
  }
  mx /= 4;
  my /= 4;

  let meanDist = 0;
  for (let i = 0; i < 4; i++) {
    const dx = pts[i].x - mx;
    const dy = pts[i].y - my;
    meanDist += Math.sqrt(dx * dx + dy * dy);
  }
  meanDist /= 4;
  const s = meanDist > 1e-9 ? Math.SQRT2 / meanDist : 1;

  const T = [
    [s, 0, -s * mx],
    [0, s, -s * my],
    [0, 0, 1],
  ];
  const invS = 1 / s;
  const Tinv = [
    [invS, 0, mx],
    [0, invS, my],
    [0, 0, 1],
  ];
  const normPts = pts.map((p) => ({
    x: (p.x - mx) * s,
    y: (p.y - my) * s,
  })) as PaperCornerTuple;

  return { normPts, T, Tinv };
}

function mul3x3(A: number[][], B: number[][]): number[][] {
  const C = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      C[i][j] = A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j];
    }
  }
  return C;
}

/**
 * Computes the 3x3 Projective Homography mapping 4 source points to 4 destination points
 * using Hartley-normalized DLT for numerical stability (< 0.5 px corner reprojection error).
 */
export function computeHomography(
  src: PaperCornerTuple,
  dst: PaperCornerTuple
): HomographyMatrix | null {
  const { normPts: sNorm, T: Ts } = hartleyNormalizePoints(src);
  const { normPts: dNorm, Tinv: TdInv } = hartleyNormalizePoints(dst);

  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const { x, y } = sNorm[i];
    const { x: u, y: v } = dNorm[i];

    // u equation
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);

    // v equation
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  const h = solve8x8(A, b);
  if (!h) return null;

  const Hnorm = [
    [h[0], h[1], h[2]],
    [h[3], h[4], h[5]],
    [h[6], h[7], 1.0],
  ];

  // Denormalize: H = Td^-1 * Hnorm * Ts
  const rawH = mul3x3(TdInv, mul3x3(Hnorm, Ts));
  const scaleNorm = Math.abs(rawH[2][2]) > 1e-9 ? rawH[2][2] : 1;
  const matrix = rawH.map((row) => row.map((v) => v / scaleNorm));

  const invMatrix = invert3x3(matrix);

  return {
    matrix,
    transformPoint(p: Point2D): Point2D {
      return transformPointWithMatrix(matrix, p);
    },
    inverseTransformPoint(p: Point2D): Point2D {
      if (!invMatrix) return p;
      return transformPointWithMatrix(invMatrix, p);
    },
  };
}

/**
 * Computes 4-corner reprojection error in destination pixel (or dp) coordinates.
 */
export function computeReprojectionErrorPx(
  srcCorners: PaperCornerTuple,
  dstCornersPx: PaperCornerTuple,
  H: HomographyMatrix
): {
  perCornerPx: [number, number, number, number];
  meanPx: number;
  maxPx: number;
} {
  const errs = srcCorners.map((s, idx) => {
    const proj = H.transformPoint(s);
    return distance(proj, dstCornersPx[idx]);
  }) as [number, number, number, number];

  const maxPx = Math.max(...errs);
  const meanPx = (errs[0] + errs[1] + errs[2] + errs[3]) / 4;
  return { perCornerPx: errs, meanPx, maxPx };
}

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
export function mapNormalizedArtToPaperMm(
  pt: Point2D,
  placement: PaperMmPlacement
): Point2D {
  const {
    orientation = 'portrait',
    scale = 1.0,
    nudgeXMm = 0,
    nudgeYMm = 0,
    artAspect = 0.75,
    isFlipped = false,
    marginMm = PAPER_MARGIN_MM,
  } = placement;

  const { widthMm, heightMm } = getPaperDimensionsMm(orientation);
  const availW = Math.max(10, widthMm - 2 * marginMm);
  const availH = Math.max(10, heightMm - 2 * marginMm);

  let fitW = availW;
  let fitH = fitW / Math.max(0.1, artAspect);
  if (fitH > availH) {
    fitH = availH;
    fitW = fitH * Math.max(0.1, artAspect);
  }

  const centerX = widthMm / 2 + nudgeXMm;
  const centerY = heightMm / 2 + nudgeYMm;
  const scaledW = fitW * scale;
  const scaledH = fitH * scale;

  const px = isFlipped ? 1 - pt.x : pt.x;
  return {
    x: centerX + (px - 0.5) * scaledW,
    y: centerY + (pt.y - 0.5) * scaledH,
  };
}

/**
 * Maps normalized artwork coordinates [0, 1] x [0, 1] directly into normalized
 * paper coordinates (u, v) in [0, 1] x [0, 1] preserving physical A4 1:1.4142 ratio.
 * Never stores screen pixels.
 */
export function mapNormalizedArtToPaperNorm(
  pt: Point2D,
  placement: PaperMmPlacement
): Point2D {
  const { widthMm, heightMm } = getPaperDimensionsMm(placement.orientation);
  const mmPt = mapNormalizedArtToPaperMm(pt, placement);
  return {
    x: mmPt.x / widthMm,
    y: mmPt.y / heightMm,
  };
}

/**
 * Computes a 3x3 homography mapping normalized paper coordinates [0, 1] x [0, 1]
 * (A4 1:1.4142 sheet) directly to destination screen/preview coordinates.
 */
export function computePaperNormToScreenHomography(
  dstCorners: PaperCornerTuple
): HomographyMatrix | null {
  return computeHomography(PAPER_NORMALIZED_CORNERS, dstCorners);
}

/**
 * Applies a flat 9-element row-major 3x3 homography matrix to a 2D point.
 */
export function applyFlatHomography(m: number[], p: Point2D): Point2D {
  const w = m[6] * p.x + m[7] * p.y + m[8];
  if (Math.abs(w) < 1e-9) {
    return { x: 0, y: 0 };
  }
  return {
    x: (m[0] * p.x + m[1] * p.y + m[2]) / w,
    y: (m[3] * p.x + m[4] * p.y + m[5]) / w,
  };
}

/**
 * Evaluates drift between calibrated reference corners and newly observed corners.
 * Threshold is defined as a fraction of the physical paper diagonal (default: 0.07 = 7% of paper diagonal).
 */
export function computeCornerDrift(
  reference: PaperCornerTuple,
  current: PaperCornerTuple,
  driftRatio: number = 0.07
): {
  maxDisplacement: number;
  averageDisplacement: number;
  perCornerDisplacement: [number, number, number, number];
  isDrifting: boolean;
  diagonalLength: number;
  threshold: number;
} {
  const perCornerDisplacement: [number, number, number, number] = [
    distance(reference[0], current[0]),
    distance(reference[1], current[1]),
    distance(reference[2], current[2]),
    distance(reference[3], current[3]),
  ];

  const maxDisplacement = Math.max(...perCornerDisplacement);
  const averageDisplacement =
    (perCornerDisplacement[0] +
      perCornerDisplacement[1] +
      perCornerDisplacement[2] +
      perCornerDisplacement[3]) /
    4;

  // Diagonal length of reference paper quad: average of (TL -> BR) and (TR -> BL)
  const diag1 = distance(reference[0], reference[2]);
  const diag2 = distance(reference[1], reference[3]);
  const diagonalLength = Math.max(1e-4, (diag1 + diag2) / 2);

  // Threshold defined strictly as a fraction of the paper diagonal
  const threshold = diagonalLength * driftRatio;
  const isDrifting = maxDisplacement > threshold;

  return {
    maxDisplacement,
    averageDisplacement,
    perCornerDisplacement,
    isDrifting,
    diagonalLength,
    threshold,
  };
}
