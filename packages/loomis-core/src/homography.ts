import { Point2D, PaperCornerTuple, HomographyMatrix } from './types';
import { distance } from './geometry';

/**
 * Standard A4 aspect ratio (ISO 216: 210mm x 297mm = 1 : 1.41421356...)
 */
export const A4_ASPECT_RATIO = Math.SQRT2; // ~1.4142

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
 * Computes the 3x3 Projective Homography mapping 4 source points to 4 destination points.
 * Source points (e.g. A4 canonical plane) -> Destination points (camera view screen space).
 */
export function computeHomography(
  src: PaperCornerTuple,
  dst: PaperCornerTuple
): HomographyMatrix | null {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i];
    const { x: u, y: v } = dst[i];

    // u equation
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);

    // v equation
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  const h = solve8x8(A, b);
  if (!h) return null;

  const matrix = [
    [h[0], h[1], h[2]],
    [h[3], h[4], h[5]],
    [h[6], h[7], 1.0],
  ];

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
