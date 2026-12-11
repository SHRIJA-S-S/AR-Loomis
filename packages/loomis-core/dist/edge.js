"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractEdgeLayers = extractEdgeLayers;
exports.buildLandmarkOutlineLayers = buildLandmarkOutlineLayers;
/**
 * Canny Edge Detector with Gaussian smoothing, Sobel gradients,
 * Non-Maximum Suppression (line thinning), and Dual-Threshold Hysteresis.
 */
function extractEdgeLayers(image, options) {
    const detail = Math.max(0, Math.min(1, options.detail));
    const strokeColor = options.strokeColor || '#D96B43';
    const strokeWidth = options.strokeWidth || 0.003;
    const targetW = options.targetWidth || 128;
    const targetH = options.targetHeight || Math.round((targetW * image.height) / image.width);
    // 1. Resample input to grayscale float grid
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
    // 2. Gaussian smoothing (5x5 separable binomial filter [1, 4, 6, 4, 1] / 16)
    const blurred = new Float32Array(targetW * targetH);
    const tempBlur = new Float32Array(targetW * targetH);
    // Horizontal blur pass
    for (let y = 0; y < targetH; y++) {
        const row = y * targetW;
        for (let x = 0; x < targetW; x++) {
            const x0 = Math.max(0, x - 2);
            const x1 = Math.max(0, x - 1);
            const x2 = x;
            const x3 = Math.min(targetW - 1, x + 1);
            const x4 = Math.min(targetW - 1, x + 2);
            tempBlur[row + x] =
                (gray[row + x0] * 1 +
                    gray[row + x1] * 4 +
                    gray[row + x2] * 6 +
                    gray[row + x3] * 4 +
                    gray[row + x4] * 1) /
                    16;
        }
    }
    // Vertical blur pass
    for (let y = 0; y < targetH; y++) {
        const y0 = Math.max(0, y - 2) * targetW;
        const y1 = Math.max(0, y - 1) * targetW;
        const y2 = y * targetW;
        const y3 = Math.min(targetH - 1, y + 1) * targetW;
        const y4 = Math.min(targetH - 1, y + 2) * targetW;
        for (let x = 0; x < targetW; x++) {
            blurred[y2 + x] =
                (tempBlur[y0 + x] * 1 +
                    tempBlur[y1 + x] * 4 +
                    tempBlur[y2 + x] * 6 +
                    tempBlur[y3 + x] * 4 +
                    tempBlur[y4 + x] * 1) /
                    16;
        }
    }
    // 3. Sobel gradient magnitude and quantized direction
    const mag = new Float32Array(targetW * targetH);
    const dir = new Uint8Array(targetW * targetH); // 0 = 0 deg, 1 = 45 deg, 2 = 90 deg, 3 = 135 deg
    let maxMag = 1e-5;
    for (let y = 1; y < targetH - 1; y++) {
        for (let x = 1; x < targetW - 1; x++) {
            const p00 = blurred[(y - 1) * targetW + (x - 1)];
            const p01 = blurred[(y - 1) * targetW + x];
            const p02 = blurred[(y - 1) * targetW + (x + 1)];
            const p10 = blurred[y * targetW + (x - 1)];
            const p12 = blurred[y * targetW + (x + 1)];
            const p20 = blurred[(y + 1) * targetW + (x - 1)];
            const p21 = blurred[(y + 1) * targetW + x];
            const p22 = blurred[(y + 1) * targetW + (x + 1)];
            const gx = -p00 + p02 - 2 * p10 + 2 * p12 - p20 + p22;
            const gy = -p00 - 2 * p01 - p02 + p20 + 2 * p21 + p22;
            const g = Math.sqrt(gx * gx + gy * gy);
            const idx = y * targetW + x;
            mag[idx] = g;
            if (g > maxMag)
                maxMag = g;
            // Determine gradient direction angle (quantized to 4 sectors)
            const angle = (Math.atan2(gy, gx) * 180) / Math.PI;
            const normAngle = (angle + 180) % 180; // 0 to 180
            if (normAngle < 22.5 || normAngle >= 157.5) {
                dir[idx] = 0; // Horizontal (0°)
            }
            else if (normAngle >= 22.5 && normAngle < 67.5) {
                dir[idx] = 1; // Diagonal / (45°)
            }
            else if (normAngle >= 67.5 && normAngle < 112.5) {
                dir[idx] = 2; // Vertical (90°)
            }
            else {
                dir[idx] = 3; // Diagonal \ (135°)
            }
        }
    }
    // Optional background masking: if maskBounds specified, suppress outside
    if (options.maskBounds) {
        const { x, y, width: mbW, height: mbH } = options.maskBounds;
        const minGX = Math.max(0, Math.floor(x * targetW));
        const maxGX = Math.min(targetW - 1, Math.ceil((x + mbW) * targetW));
        const minGY = Math.max(0, Math.floor(y * targetH));
        const maxGY = Math.min(targetH - 1, Math.ceil((y + mbH) * targetH));
        for (let gy = 0; gy < targetH; gy++) {
            for (let gx = 0; gx < targetW; gx++) {
                if (gx < minGX || gx > maxGX || gy < minGY || gy > maxGY) {
                    mag[gy * targetW + gx] = 0;
                }
            }
        }
    }
    // 4. Non-Maximum Suppression (Line Thinning)
    const suppressed = new Float32Array(targetW * targetH);
    for (let y = 1; y < targetH - 1; y++) {
        for (let x = 1; x < targetW - 1; x++) {
            const idx = y * targetW + x;
            const g = mag[idx];
            if (g <= 0)
                continue;
            const d = dir[idx];
            let n1 = 0;
            let n2 = 0;
            if (d === 0) {
                // Horizontal: check left and right
                n1 = mag[idx - 1];
                n2 = mag[idx + 1];
            }
            else if (d === 1) {
                // 45°: check top-right and bottom-left
                n1 = mag[(y - 1) * targetW + (x + 1)];
                n2 = mag[(y + 1) * targetW + (x - 1)];
            }
            else if (d === 2) {
                // Vertical: check top and bottom
                n1 = mag[(y - 1) * targetW + x];
                n2 = mag[(y + 1) * targetW + x];
            }
            else {
                // 135°: check top-left and bottom-right
                n1 = mag[(y - 1) * targetW + (x - 1)];
                n2 = mag[(y + 1) * targetW + (x + 1)];
            }
            if (g >= n1 && g >= n2) {
                suppressed[idx] = g;
            }
            else {
                suppressed[idx] = 0;
            }
        }
    }
    // 5. Dual-Threshold Hysteresis
    // detail = 0.0 -> high threshold = 0.35 * maxMag (very clean silhouette)
    // detail = 1.0 -> high threshold = 0.08 * maxMag (detailed line work)
    const highThreshold = (0.35 - detail * 0.27) * maxMag;
    const lowThreshold = highThreshold * 0.40;
    // 0: none, 1: weak, 2: strong
    const edgeType = new Uint8Array(targetW * targetH);
    for (let i = 0; i < edgeType.length; i++) {
        const val = suppressed[i];
        if (val >= highThreshold) {
            edgeType[i] = 2; // Strong
        }
        else if (val >= lowThreshold) {
            edgeType[i] = 1; // Weak
        }
    }
    // Edge tracking by hysteresis: retain weak edges connected to strong edges
    const finalEdges = new Uint8Array(targetW * targetH);
    const queue = [];
    for (let y = 1; y < targetH - 1; y++) {
        for (let x = 1; x < targetW - 1; x++) {
            const idx = y * targetW + x;
            if (edgeType[idx] === 2 && !finalEdges[idx]) {
                finalEdges[idx] = 1;
                queue.push(idx);
                while (queue.length > 0) {
                    const curr = queue.pop();
                    const cy = Math.floor(curr / targetW);
                    const cx = curr % targetW;
                    // 8-neighbor expansion
                    for (let dy = -1; dy <= 1; dy++) {
                        const ny = cy + dy;
                        if (ny < 1 || ny >= targetH - 1)
                            continue;
                        for (let dx = -1; dx <= 1; dx++) {
                            const nx = cx + dx;
                            if (nx < 1 || nx >= targetW - 1)
                                continue;
                            const nIdx = ny * targetW + nx;
                            if (!finalEdges[nIdx] && edgeType[nIdx] >= 1) {
                                finalEdges[nIdx] = 1;
                                queue.push(nIdx);
                            }
                        }
                    }
                }
            }
        }
    }
    // 6. Vectorize connected thin edges into path segments
    const visited = new Uint8Array(targetW * targetH);
    const segments = [];
    for (let y = 2; y < targetH - 2; y++) {
        for (let x = 2; x < targetW - 2; x++) {
            const idx = y * targetW + x;
            if (visited[idx] || !finalEdges[idx])
                continue;
            const seg = [];
            let cx = x;
            let cy = y;
            while (cx >= 1 &&
                cx < targetW - 1 &&
                cy >= 1 &&
                cy < targetH - 1 &&
                seg.length < 40) {
                const cIdx = cy * targetW + cx;
                visited[cIdx] = 1;
                seg.push({ x: cx / targetW, y: cy / targetH });
                // Find next connected edge pixel
                let nextX = -1;
                let nextY = -1;
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        if (dx === 0 && dy === 0)
                            continue;
                        const nx = cx + dx;
                        const ny = cy + dy;
                        const nIdx = ny * targetW + nx;
                        if (finalEdges[nIdx] && !visited[nIdx]) {
                            nextX = nx;
                            nextY = ny;
                            break;
                        }
                    }
                    if (nextX !== -1)
                        break;
                }
                if (nextX === -1)
                    break;
                cx = nextX;
                cy = nextY;
            }
            if (seg.length >= 2) {
                segments.push(seg);
            }
        }
    }
    // Convert segments to SVG StepLayers
    return segments.map((seg, i) => ({
        id: `canny-edge-${i}`,
        type: 'path',
        points: seg,
        pathData: seg
            .map((p, pIdx) => `${pIdx === 0 ? 'M' : 'L'} ${p.x.toFixed(4)} ${p.y.toFixed(4)}`)
            .join(' '),
        style: {
            stroke: strokeColor,
            strokeWidth,
            fill: 'none',
        },
    }));
}
/**
 * Builds stylized facial contour layers from landmarks when pixel buffers are unavailable.
 */
function buildLandmarkOutlineLayers(landmarks, detail = 0.5) {
    const layers = [];
    const primaryStroke = '#D96B43';
    // 1. Jawline contour (always included)
    if (landmarks.jawline && landmarks.jawline.length > 0) {
        layers.push({
            id: 'contour-jawline',
            type: 'polyline',
            points: landmarks.jawline,
            style: {
                stroke: primaryStroke,
                strokeWidth: 0.005,
                fill: 'none',
            },
            label: 'Jawline Outline',
        });
    }
    // 2. Eyebrows
    if (landmarks.leftEyebrow) {
        layers.push({
            id: 'contour-left-eyebrow',
            type: 'polyline',
            points: landmarks.leftEyebrow,
            style: {
                stroke: primaryStroke,
                strokeWidth: 0.004,
                fill: 'none',
            },
        });
    }
    if (landmarks.rightEyebrow) {
        layers.push({
            id: 'contour-right-eyebrow',
            type: 'polyline',
            points: landmarks.rightEyebrow,
            style: {
                stroke: primaryStroke,
                strokeWidth: 0.004,
                fill: 'none',
            },
        });
    }
    // 3. Eyes & Pupils (detail >= 0.25)
    if (detail >= 0.25) {
        if (landmarks.leftEye) {
            layers.push({
                id: 'contour-left-eye',
                type: 'polyline',
                points: [...landmarks.leftEye, landmarks.leftEye[0]],
                style: { stroke: primaryStroke, strokeWidth: 0.0035, fill: 'none' },
            });
        }
        if (landmarks.rightEye) {
            layers.push({
                id: 'contour-right-eye',
                type: 'polyline',
                points: [...landmarks.rightEye, landmarks.rightEye[0]],
                style: { stroke: primaryStroke, strokeWidth: 0.0035, fill: 'none' },
            });
        }
    }
    // 4. Nose bridge & tip
    if (landmarks.noseBridge && landmarks.noseTip) {
        layers.push({
            id: 'contour-nose',
            type: 'polyline',
            points: [...landmarks.noseBridge, ...landmarks.noseTip],
            style: { stroke: primaryStroke, strokeWidth: 0.0035, fill: 'none' },
        });
    }
    // 5. Lips (detail >= 0.4)
    if (detail >= 0.4 && landmarks.outerMouth) {
        layers.push({
            id: 'contour-mouth-outer',
            type: 'polyline',
            points: [...landmarks.outerMouth, landmarks.outerMouth[0]],
            style: { stroke: primaryStroke, strokeWidth: 0.0035, fill: 'none' },
        });
    }
    return layers;
}
