"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PaperTrackingFilter = exports.PixelPaperDetector = void 0;
const geometry_1 = require("./geometry");
const homography_1 = require("./homography");
function cross2D(o, a, b) {
    return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}
function polygonArea(pts) {
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        sum += a.x * b.y - b.x * a.y;
    }
    return Math.abs(sum) * 0.5;
}
/**
 * Andrew's Monotone Chain O(N log N) convex hull.
 */
function convexHull(points) {
    if (points.length <= 3)
        return points.slice();
    const sorted = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
    const lower = [];
    for (const p of sorted) {
        while (lower.length >= 2 && cross2D(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
            lower.pop();
        }
        lower.push(p);
    }
    const upper = [];
    for (let i = sorted.length - 1; i >= 0; i--) {
        const p = sorted[i];
        while (upper.length >= 2 && cross2D(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
            upper.pop();
        }
        upper.push(p);
    }
    lower.pop();
    upper.pop();
    return lower.concat(upper);
}
/**
 * Reduces a convex polygon down to exactly 4 corner vertices by iteratively
 * dropping the vertex forming the smallest triangle area with its neighbors.
 * Invariant to arbitrary camera rotation and keystone perspective.
 */
function simplifyHullToQuad(hull) {
    if (hull.length < 4)
        return null;
    const poly = hull.slice();
    while (poly.length > 4) {
        let minArea = Infinity;
        let minIdx = 0;
        const n = poly.length;
        for (let i = 0; i < n; i++) {
            const prev = poly[(i - 1 + n) % n];
            const curr = poly[i];
            const next = poly[(i + 1) % n];
            const triArea = Math.abs(cross2D(prev, curr, next)) * 0.5;
            if (triArea < minArea) {
                minArea = triArea;
                minIdx = i;
            }
        }
        poly.splice(minIdx, 1);
    }
    return poly;
}
/**
 * Orders 4 normalized corner points strictly into [TL, TR, BR, BL].
 */
function orderQuadCorners(pts) {
    const byY = [...pts].sort((a, b) => a.y - b.y);
    const topTwo = byY.slice(0, 2).sort((a, b) => a.x - b.x);
    const bottomTwo = byY.slice(2, 4).sort((a, b) => a.x - b.x);
    return [topTwo[0], topTwo[1], bottomTwo[1], bottomTwo[0]];
}
function isStrictlyConvexQuad(q) {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
        const a = q[i];
        const b = q[(i + 1) % 4];
        const c = q[(i + 2) % 4];
        const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
        if (Math.abs(cr) < 1e-6)
            return false;
        const s = cr > 0 ? 1 : -1;
        if (sign === 0)
            sign = s;
        else if (sign !== s)
            return false;
    }
    return true;
}
/**
 * On-device A4 paper detector operating directly on image pixel buffers:
 * 1. Grayscale conversion & luminance statistics (frame_too_dark / no_contrast checks)
 * 2. 5x5 separable Gaussian blur
 * 3. Sobel/Canny gradient edge map + 2D integral-image adaptive thresholding (handles uneven shadows & light desks)
 * 4. Connected-component region extraction -> largest convex 4-corner contour (Monotone Chain + quad decimation)
 * 5. Portrait (1.4142 +- tol) & Landscape (0.7071 +- tol) A4 validation
 */
class PixelPaperDetector {
    tolerance;
    constructor(options = {}) {
        this.tolerance = options.tolerance || 0.15;
    }
    async detect(image) {
        const tStart = Date.now();
        const zeroTimings = {
            grayscaleMs: 0,
            blurMs: 0,
            edgeThresholdMs: 0,
            contourQuadMs: 0,
            totalMs: 0,
        };
        if (!image || image.width <= 0 || image.height <= 0 || image.data.length === 0) {
            return {
                detected: false,
                corners: null,
                confidence: 0,
                aspectRatio: Math.SQRT2,
                orientation: 'none',
                failureReason: 'no_contrast',
                failureMessage: 'empty frame',
                stagesMs: zeroTimings,
            };
        }
        const { width, height, data } = image;
        const isRGBA = data.length >= width * height * 4;
        const step = isRGBA ? 4 : 1;
        // ------------------------------------------------------
        // STAGE 1: Grayscale downsample + illumination stats
        // ------------------------------------------------------
        const tGray0 = Date.now();
        const gridW = 96;
        const gridH = Math.max(48, Math.round((gridW * height) / width));
        const totalPixels = gridW * gridH;
        const gray = new Float32Array(totalPixels);
        const scaleX = width / gridW;
        const scaleY = height / gridH;
        let sumLum = 0;
        let sumSqLum = 0;
        let minLum = 255;
        let maxLum = 0;
        for (let gy = 0; gy < gridH; gy++) {
            const sy = Math.min(height - 1, Math.floor(gy * scaleY));
            const row = sy * width;
            for (let gx = 0; gx < gridW; gx++) {
                const sx = Math.min(width - 1, Math.floor(gx * scaleX));
                const idx = (row + sx) * step;
                const lum = isRGBA
                    ? 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]
                    : data[idx];
                gray[gy * gridW + gx] = lum;
                sumLum += lum;
                sumSqLum += lum * lum;
                if (lum < minLum)
                    minLum = lum;
                if (lum > maxLum)
                    maxLum = lum;
            }
        }
        const meanLuma = sumLum / totalPixels;
        const stdLuma = Math.sqrt(Math.max(0, sumSqLum / totalPixels - meanLuma * meanLuma));
        const lumRange = maxLum - minLum;
        const grayscaleMs = Date.now() - tGray0;
        const baseStats = {
            meanLuma: Number(meanLuma.toFixed(1)),
            minLuma: Number(minLum.toFixed(1)),
            maxLuma: Number(maxLum.toFixed(1)),
            stdLuma: Number(stdLuma.toFixed(1)),
            areaFraction: 0,
            strategyUsed: 'none',
        };
        if (maxLum < 45 || meanLuma < 20) {
            return {
                detected: false,
                corners: null,
                confidence: 0,
                aspectRatio: Math.SQRT2,
                orientation: 'none',
                failureReason: 'frame_too_dark',
                failureMessage: 'frame too dark',
                stagesMs: { ...zeroTimings, grayscaleMs, totalMs: Date.now() - tStart },
                stats: baseStats,
            };
        }
        if (lumRange < 12 && stdLuma < 3.5) {
            return {
                detected: false,
                corners: null,
                confidence: 0,
                aspectRatio: Math.SQRT2,
                orientation: 'none',
                failureReason: 'no_contrast',
                failureMessage: 'no contrast',
                stagesMs: { ...zeroTimings, grayscaleMs, totalMs: Date.now() - tStart },
                stats: baseStats,
            };
        }
        // ------------------------------------------------------
        // STAGE 2: 5x5 Separable Gaussian Blur [1, 4, 6, 4, 1] / 16
        // ------------------------------------------------------
        const tBlur0 = Date.now();
        const tempBlur = new Float32Array(totalPixels);
        const blurred = new Float32Array(totalPixels);
        for (let y = 0; y < gridH; y++) {
            const row = y * gridW;
            for (let x = 0; x < gridW; x++) {
                const x0 = Math.max(0, x - 2);
                const x1 = Math.max(0, x - 1);
                const x2 = x;
                const x3 = Math.min(gridW - 1, x + 1);
                const x4 = Math.min(gridW - 1, x + 2);
                tempBlur[row + x] =
                    (gray[row + x0] + 4 * gray[row + x1] + 6 * gray[row + x2] + 4 * gray[row + x3] + gray[row + x4]) /
                        16;
            }
        }
        for (let y = 0; y < gridH; y++) {
            const y0 = Math.max(0, y - 2) * gridW;
            const y1 = Math.max(0, y - 1) * gridW;
            const y2 = y * gridW;
            const y3 = Math.min(gridH - 1, y + 1) * gridW;
            const y4 = Math.min(gridH - 1, y + 2) * gridW;
            for (let x = 0; x < gridW; x++) {
                blurred[y2 + x] =
                    (tempBlur[y0 + x] + 4 * tempBlur[y1 + x] + 6 * tempBlur[y2 + x] + 4 * tempBlur[y3 + x] + tempBlur[y4 + x]) /
                        16;
            }
        }
        const blurMs = Date.now() - tBlur0;
        // ------------------------------------------------------
        // STAGE 3: Sobel gradients + Canny boundary barrier + Integral Adaptive Threshold
        // ------------------------------------------------------
        const tEdge0 = Date.now();
        const grad = new Float32Array(totalPixels);
        let maxGrad = 1e-5;
        let sumGrad = 0;
        for (let y = 1; y < gridH - 1; y++) {
            for (let x = 1; x < gridW - 1; x++) {
                const p00 = blurred[(y - 1) * gridW + (x - 1)];
                const p01 = blurred[(y - 1) * gridW + x];
                const p02 = blurred[(y - 1) * gridW + (x + 1)];
                const p10 = blurred[y * gridW + (x - 1)];
                const p12 = blurred[y * gridW + (x + 1)];
                const p20 = blurred[(y + 1) * gridW + (x - 1)];
                const p21 = blurred[(y + 1) * gridW + x];
                const p22 = blurred[(y + 1) * gridW + (x + 1)];
                const gx = -p00 + p02 - 2 * p10 + 2 * p12 - p20 + p22;
                const gy = -p00 - 2 * p01 - p02 + p20 + 2 * p21 + p22;
                const g = Math.sqrt(gx * gx + gy * gy);
                const idx = y * gridW + x;
                grad[idx] = g;
                sumGrad += g;
                if (g > maxGrad)
                    maxGrad = g;
            }
        }
        const avgGrad = sumGrad / totalPixels;
        const edgeBarrierThresh = Math.max(avgGrad * 2.2, maxGrad * 0.22);
        // Build 2D prefix sum (integral image) over blurred luminance for O(1) local mean
        const sat = new Float64Array((gridW + 1) * (gridH + 1));
        const satW = gridW + 1;
        for (let y = 0; y < gridH; y++) {
            let rowSum = 0;
            for (let x = 0; x < gridW; x++) {
                rowSum += blurred[y * gridW + x];
                sat[(y + 1) * satW + (x + 1)] = sat[y * satW + (x + 1)] + rowSum;
            }
        }
        const getLocalMean = (x, y, radius) => {
            const x1 = Math.max(0, x - radius);
            const y1 = Math.max(0, y - radius);
            const x2 = Math.min(gridW - 1, x + radius);
            const y2 = Math.min(gridH - 1, y + radius);
            const count = (x2 - x1 + 1) * (y2 - y1 + 1);
            const sum = sat[(y2 + 1) * satW + (x2 + 1)] -
                sat[y1 * satW + (x2 + 1)] -
                sat[(y2 + 1) * satW + x1] +
                sat[y1 * satW + x1];
            return sum / count;
        };
        // Otsu-like split threshold from blurred intensity distribution
        const globalMidThresh = minLum + lumRange * 0.45;
        const winRadius = Math.max(10, Math.floor(gridW * 0.22));
        // Mask 1: Standard/Shadow-tolerant bright paper mask (handles dark/medium desk & uneven shadows)
        const brightMask = new Uint8Array(totalPixels);
        // Mask 2: Subtle local elevation + gradient-edge enclosed region (handles white paper on light desk!)
        const lightDeskMask = new Uint8Array(totalPixels);
        for (let y = 1; y < gridH - 1; y++) {
            for (let x = 1; x < gridW - 1; x++) {
                const idx = y * gridW + x;
                const val = blurred[idx];
                const localM = getLocalMean(x, y, winRadius);
                const isEdge = grad[idx] > edgeBarrierThresh;
                // Brighter than surrounding desk OR bright region unaffected by gradual shadow ramp
                if (!isEdge && (val >= globalMidThresh || val >= localM + 6) && val >= meanLuma - 18) {
                    brightMask[idx] = 1;
                }
                // Light-desk / low-contrast mask: slightly brighter than local window and bounded by gradient edges
                if (!isEdge && val >= localM + 1.2 && val >= minLum + lumRange * 0.25) {
                    lightDeskMask[idx] = 1;
                }
            }
        }
        const edgeThresholdMs = Date.now() - tEdge0;
        // ------------------------------------------------------
        // STAGE 4: Largest Convex 4-Corner Contour Extraction & Validation
        // ------------------------------------------------------
        const tQuad0 = Date.now();
        let bestFailureReason = 'no_quad_found';
        let bestFailureMsg = 'no 4-corner contour';
        let lastBadRatio = 0;
        const evaluateMask = (mask, strategyName) => {
            const labels = new Int32Array(totalPixels);
            const components = [];
            let nextLabel = 1;
            const queue = new Int32Array(totalPixels);
            for (let y = 1; y < gridH - 1; y++) {
                for (let x = 1; x < gridW - 1; x++) {
                    const startIdx = y * gridW + x;
                    if (mask[startIdx] === 1 && labels[startIdx] === 0) {
                        const label = nextLabel++;
                        labels[startIdx] = label;
                        let qHead = 0;
                        let qTail = 0;
                        queue[qTail++] = startIdx;
                        const compPixels = [];
                        while (qHead < qTail) {
                            const curr = queue[qHead++];
                            compPixels.push(curr);
                            const cy = Math.floor(curr / gridW);
                            const cx = curr % gridW;
                            // 4-connected BFS
                            const neighbors = [
                                cy > 0 ? curr - gridW : -1,
                                cy < gridH - 1 ? curr + gridW : -1,
                                cx > 0 ? curr - 1 : -1,
                                cx < gridW - 1 ? curr + 1 : -1,
                            ];
                            for (const nIdx of neighbors) {
                                if (nIdx >= 0 && mask[nIdx] === 1 && labels[nIdx] === 0) {
                                    labels[nIdx] = label;
                                    queue[qTail++] = nIdx;
                                }
                            }
                        }
                        if (compPixels.length >= totalPixels * 0.04 && compPixels.length <= totalPixels * 0.90) {
                            components.push({ id: label, pixels: compPixels, area: compPixels.length });
                        }
                    }
                }
            }
            if (components.length === 0)
                return null;
            // Sort largest components first
            components.sort((a, b) => b.area - a.area);
            for (let cIdx = 0; cIdx < Math.min(3, components.length); cIdx++) {
                const comp = components[cIdx];
                const compId = comp.id;
                // Collect boundary pixels of this component
                const boundaryPts = [];
                for (const pIdx of comp.pixels) {
                    const py = Math.floor(pIdx / gridW);
                    const px = pIdx % gridW;
                    if (py === 0 ||
                        py === gridH - 1 ||
                        px === 0 ||
                        px === gridW - 1 ||
                        labels[pIdx - gridW] !== compId ||
                        labels[pIdx + gridW] !== compId ||
                        labels[pIdx - 1] !== compId ||
                        labels[pIdx + 1] !== compId) {
                        boundaryPts.push({ x: px, y: py });
                    }
                }
                if (boundaryPts.length < 4)
                    continue;
                const hull = convexHull(boundaryPts);
                if (hull.length < 4)
                    continue;
                const hullArea = polygonArea(hull);
                if (hullArea < totalPixels * 0.04) {
                    bestFailureReason = 'too_small';
                    bestFailureMsg = 'sheet too small';
                    continue;
                }
                // Convex solidity check: a real sheet fills most of its convex hull
                const solidity = comp.area / Math.max(1, hullArea);
                if (solidity < 0.65) {
                    bestFailureReason = 'not_convex';
                    bestFailureMsg = 'contour not convex';
                    continue;
                }
                const quadGrid = simplifyHullToQuad(hull);
                if (!quadGrid)
                    continue;
                const normPts = quadGrid.map((p) => ({
                    x: p.x / (gridW - 1),
                    y: p.y / (gridH - 1),
                }));
                const ordered = orderQuadCorners(normPts);
                if (!isStrictlyConvexQuad(ordered)) {
                    bestFailureReason = 'not_convex';
                    bestFailureMsg = 'not a convex quad';
                    continue;
                }
                const [tl, tr, br, bl] = ordered;
                const avgW = ((0, geometry_1.distance)(tl, tr) + (0, geometry_1.distance)(bl, br)) / 2;
                const avgH = ((0, geometry_1.distance)(tl, bl) + (0, geometry_1.distance)(tr, br)) / 2;
                if (avgW < 0.12 || avgH < 0.12) {
                    bestFailureReason = 'too_small';
                    bestFailureMsg = 'sheet too small';
                    continue;
                }
                // Measured aspect ratio adjusted to physical image pixel proportions
                const physW = avgW * width;
                const physH = avgH * height;
                const measuredRatio = physH / Math.max(1e-5, physW);
                const targetPortrait = Math.SQRT2;
                const targetLandscape = 1 / Math.SQRT2;
                const isPortrait = measuredRatio >= targetPortrait * (1 - this.tolerance) &&
                    measuredRatio <= targetPortrait * (1 + this.tolerance);
                const isLandscape = measuredRatio >= targetLandscape * (1 - this.tolerance) &&
                    measuredRatio <= targetLandscape * (1 + this.tolerance);
                if (!isPortrait && !isLandscape) {
                    bestFailureReason = 'bad_ratio';
                    lastBadRatio = measuredRatio;
                    bestFailureMsg = `bad ratio (${measuredRatio.toFixed(2)})`;
                    continue;
                }
                const targetRatio = isPortrait ? targetPortrait : targetLandscape;
                const ratioDelta = Math.abs(measuredRatio - targetRatio);
                const ratioScore = 1 - ratioDelta / (targetRatio * this.tolerance);
                const confidence = Number(Math.max(0.70, Math.min(0.99, 0.72 + ratioScore * 0.16 + (solidity - 0.65) * 0.3)).toFixed(3));
                const contourQuadMs = Date.now() - tQuad0;
                const totalMs = Date.now() - tStart;
                return {
                    detected: true,
                    corners: ordered,
                    confidence,
                    aspectRatio: measuredRatio,
                    orientation: isPortrait ? 'portrait' : 'landscape',
                    failureReason: 'none',
                    failureMessage: 'ok',
                    stagesMs: {
                        grayscaleMs,
                        blurMs,
                        edgeThresholdMs,
                        contourQuadMs,
                        totalMs,
                    },
                    stats: {
                        ...baseStats,
                        areaFraction: Number((comp.area / totalPixels).toFixed(3)),
                        strategyUsed: strategyName,
                    },
                };
            }
            return null;
        };
        // Try Strategy 1 (adaptive bright / dark-desk & uneven shadows) then Strategy 2 (light-desk edge contour)
        const brightHit = evaluateMask(brightMask, 'adaptive_bright');
        if (brightHit)
            return brightHit;
        const lightDeskHit = evaluateMask(lightDeskMask, 'edge_contour');
        if (lightDeskHit)
            return lightDeskHit;
        const contourQuadMs = Date.now() - tQuad0;
        return {
            detected: false,
            corners: null,
            confidence: 0,
            aspectRatio: lastBadRatio || Math.SQRT2,
            orientation: 'none',
            failureReason: bestFailureReason,
            failureMessage: bestFailureMsg,
            stagesMs: {
                grayscaleMs,
                blurMs,
                edgeThresholdMs,
                contourQuadMs,
                totalMs: Date.now() - tStart,
            },
            stats: baseStats,
        };
    }
}
exports.PixelPaperDetector = PixelPaperDetector;
/**
 * Filter that holds calibrated homography fixed unless confident consistent updates arrive.
 * - Never moves or drops the locked homography on failed or low-confidence detections.
 * - Updates only after 3 consecutive consistent high-confidence frames.
 * - Transitions status to 'LOST' (while keeping last good homography!) after maxLostFrames.
 */
class PaperTrackingFilter {
    lastGoodCorners = null;
    lastGoodHomography = null;
    candidateCorners = null;
    consistentFrames = 0;
    consecutiveLostFrames = 0;
    maxLostFrames = 3;
    minConfidence = 0.72;
    constructor(options) {
        if (options?.maxLostFrames !== undefined) {
            this.maxLostFrames = options.maxLostFrames;
        }
        if (options?.minConfidence !== undefined) {
            this.minConfidence = options.minConfidence;
        }
    }
    reset() {
        this.lastGoodCorners = null;
        this.lastGoodHomography = null;
        this.candidateCorners = null;
        this.consistentFrames = 0;
        this.consecutiveLostFrames = 0;
    }
    setCalibration(corners, homography) {
        this.lastGoodCorners = corners.map((c) => ({ ...c }));
        this.lastGoodHomography = homography;
        this.candidateCorners = null;
        this.consistentFrames = 3;
        this.consecutiveLostFrames = 0;
    }
    processFrame(detection) {
        // 1. Failed or low-confidence detection -> NEVER overwrite homography or corners
        if (!detection.detected || !detection.corners || detection.confidence < this.minConfidence) {
            this.consecutiveLostFrames++;
            this.consistentFrames = 0;
            this.candidateCorners = null;
            const status = this.consecutiveLostFrames >= this.maxLostFrames ? 'LOST' : 'TRACKING';
            return {
                status,
                corners: this.lastGoodCorners,
                homography: this.lastGoodHomography,
                isUpdated: false,
                consecutiveLostFrames: this.consecutiveLostFrames,
                consistentFrames: 0,
            };
        }
        // 2. Confident frame detected
        const newCorners = detection.corners;
        if (!this.candidateCorners) {
            this.candidateCorners = newCorners;
            this.consistentFrames = 1;
        }
        else {
            const drift = (0, homography_1.computeCornerDrift)(this.candidateCorners, newCorners);
            if (drift.maxDisplacement < 0.06) {
                this.consistentFrames++;
                this.candidateCorners = newCorners;
            }
            else {
                this.candidateCorners = newCorners;
                this.consistentFrames = 1;
            }
        }
        // 3. Only update homography after 3 consecutive consistent confident frames
        if (this.consistentFrames >= 3) {
            this.consecutiveLostFrames = 0;
            const computedH = (0, homography_1.computeHomography)(homography_1.A4_REFERENCE_CORNERS, this.candidateCorners);
            if (computedH) {
                this.lastGoodCorners = this.candidateCorners.map((c) => ({ ...c }));
                this.lastGoodHomography = computedH;
                return {
                    status: 'TRACKING',
                    corners: this.lastGoodCorners,
                    homography: this.lastGoodHomography,
                    isUpdated: true,
                    consecutiveLostFrames: 0,
                    consistentFrames: this.consistentFrames,
                };
            }
        }
        // Still buffering consistency frames: hold last good homography untouched
        return {
            status: this.consecutiveLostFrames >= this.maxLostFrames ? 'LOST' : 'TRACKING',
            corners: this.lastGoodCorners || newCorners,
            homography: this.lastGoodHomography,
            isUpdated: false,
            consecutiveLostFrames: this.consecutiveLostFrames,
            consistentFrames: this.consistentFrames,
        };
    }
}
exports.PaperTrackingFilter = PaperTrackingFilter;
