"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.douglasPeucker = douglasPeucker;
exports.preprocessSubjectImage = preprocessSubjectImage;
exports.buildGridAndBoxLayers = buildGridAndBoxLayers;
exports.buildThreeToneValueMapLayers = buildThreeToneValueMapLayers;
exports.buildAnySubjectSteps = buildAnySubjectSteps;
const edge_1 = require("./edge");
/**
 * Computes perpendicular Euclidean distance from point p to line segment ab.
 */
function pointToSegmentDist(p, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-12) {
        return Math.hypot(p.x - a.x, p.y - a.y);
    }
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
/**
 * Ramer-Douglas-Peucker polyline simplification for block-in envelopes & contour shapes.
 */
function douglasPeucker(points, epsilon) {
    if (points.length <= 2)
        return points;
    let maxDist = 0;
    let splitIdx = 0;
    const first = points[0];
    const last = points[points.length - 1];
    for (let i = 1; i < points.length - 1; i++) {
        const d = pointToSegmentDist(points[i], first, last);
        if (d > maxDist) {
            maxDist = d;
            splitIdx = i;
        }
    }
    if (maxDist > epsilon) {
        const left = douglasPeucker(points.slice(0, splitIdx + 1), epsilon);
        const right = douglasPeucker(points.slice(splitIdx), epsilon);
        return [...left.slice(0, -1), ...right];
    }
    return [first, last];
}
/**
 * Applies contrast scaling, border-color distance + center-weighted saliency masking,
 * and manual brush erase strokes cleanly before contour, edge, and value map extraction.
 */
function preprocessSubjectImage(image, options) {
    const contrast = Math.max(0.5, Math.min(2.2, options?.contrast ?? 1.15));
    const saliencyStrength = Math.max(0, Math.min(1, options?.centerSaliency ?? 0.65));
    const strokes = options?.eraseStrokes || [];
    const gridW = Math.min(image.width, 96);
    const gridH = Math.max(16, Math.round((gridW * image.height) / Math.max(1, image.width)));
    const lumaGrid = new Float32Array(gridW * gridH);
    const maskWeightGrid = new Float32Array(gridW * gridH);
    const maskedData = new Uint8ClampedArray(gridW * gridH * 4);
    const srcData = image.data;
    const isRGBA = srcData.length >= image.width * image.height * 4;
    const sx = image.width / gridW;
    const sy = image.height / gridH;
    // Estimate border background color (mean RGB along 2px perimeter)
    let bgR = 0;
    let bgG = 0;
    let bgB = 0;
    let bgCount = 0;
    const samplePixel = (gx, gy) => {
        const px = Math.min(image.width - 1, Math.floor(gx * sx));
        const py = Math.min(image.height - 1, Math.floor(gy * sy));
        const idx = isRGBA ? (py * image.width + px) * 4 : py * image.width + px;
        if (isRGBA) {
            return [srcData[idx], srcData[idx + 1], srcData[idx + 2]];
        }
        const v = srcData[idx];
        return [v, v, v];
    };
    for (let y = 0; y < gridH; y++) {
        for (let x = 0; x < gridW; x++) {
            if (x <= 1 || y <= 1 || x >= gridW - 2 || y >= gridH - 2) {
                const [r, g, b] = samplePixel(x, y);
                bgR += r;
                bgG += g;
                bgB += b;
                bgCount++;
            }
        }
    }
    bgR /= Math.max(1, bgCount);
    bgG /= Math.max(1, bgCount);
    bgB /= Math.max(1, bgCount);
    let minX = gridW;
    let maxX = 0;
    let minY = gridH;
    let maxY = 0;
    let fgPixels = 0;
    for (let y = 0; y < gridH; y++) {
        const ny = (y + 0.5) / gridH;
        for (let x = 0; x < gridW; x++) {
            const nx = (x + 0.5) / gridW;
            const [r0, g0, b0] = samplePixel(x, y);
            // Contrast stretch centered around mid-gray (128)
            const adj = (v) => Math.max(0, Math.min(255, 128 + (v - 128) * contrast));
            const r = adj(r0);
            const g = adj(g0);
            const b = adj(b0);
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            // Center-weighted elliptical saliency + border color difference
            const dxC = (nx - 0.5) / 0.42;
            const dyC = (ny - 0.5) / 0.44;
            const radialDistSq = dxC * dxC + dyC * dyC;
            const centerPrior = Math.exp(-0.65 * radialDistSq);
            const bgDiff = Math.sqrt((r0 - bgR) * (r0 - bgR) + (g0 - bgG) * (g0 - bgG) + (b0 - bgB) * (b0 - bgB)) /
                255;
            let saliencyWeight = 1 - saliencyStrength + saliencyStrength * Math.min(1, centerPrior * 0.65 + bgDiff * 1.45);
            saliencyWeight = Math.max(0, Math.min(1, saliencyWeight));
            // Apply manual brush erase strokes cleanly
            for (let s = 0; s < strokes.length; s++) {
                const st = strokes[s];
                const dist = Math.hypot(nx - st.x, ny - st.y);
                if (dist <= st.radius) {
                    saliencyWeight = 0;
                    break;
                }
            }
            const cellIdx = y * gridW + x;
            maskWeightGrid[cellIdx] = saliencyWeight;
            // Blend suppressed background clutter toward neutral white (248) so Canny ignores background clutter
            const keep = saliencyWeight >= 0.34 ? 1 : saliencyWeight * 0.6;
            const blend = (ch) => Math.round(ch * keep + 248 * (1 - keep));
            const br = blend(r);
            const bgc = blend(g);
            const bb = blend(b);
            lumaGrid[cellIdx] = 0.299 * br + 0.587 * bgc + 0.114 * bb;
            const outIdx = cellIdx * 4;
            maskedData[outIdx] = br;
            maskedData[outIdx + 1] = bgc;
            maskedData[outIdx + 2] = bb;
            maskedData[outIdx + 3] = 255;
            if (saliencyWeight >= 0.48) {
                fgPixels++;
                if (x < minX)
                    minX = x;
                if (x > maxX)
                    maxX = x;
                if (y < minY)
                    minY = y;
                if (y > maxY)
                    maxY = y;
            }
        }
    }
    let foregroundBounds = { x: 0.12, y: 0.12, width: 0.76, height: 0.76 };
    if (fgPixels > gridW * gridH * 0.04 && maxX > minX && maxY > minY) {
        foregroundBounds = {
            x: Math.max(0.02, minX / gridW),
            y: Math.max(0.02, minY / gridH),
            width: Math.min(0.96, (maxX - minX + 1) / gridW),
            height: Math.min(0.96, (maxY - minY + 1) / gridH),
        };
    }
    return {
        maskedImage: { data: maskedData, width: gridW, height: gridH },
        lumaGrid,
        maskWeightGrid,
        gridW,
        gridH,
        foregroundBounds,
    };
}
/**
 * Extracts a simplified foreground silhouette contour using row scan extrema + Douglas-Peucker.
 */
function buildBlockInShapeLayers(prep, strokeColor) {
    const { maskWeightGrid, gridW, gridH, foregroundBounds } = prep;
    const layers = [];
    const leftPts = [];
    const rightPts = [];
    for (let y = 1; y < gridH - 1; y += 2) {
        let firstX = -1;
        let lastX = -1;
        for (let x = 1; x < gridW - 1; x++) {
            if (maskWeightGrid[y * gridW + x] >= 0.48) {
                if (firstX < 0)
                    firstX = x;
                lastX = x;
            }
        }
        if (firstX >= 0 && lastX - firstX >= 3) {
            leftPts.push({ x: (firstX + 0.5) / gridW, y: (y + 0.5) / gridH });
            rightPts.push({ x: (lastX + 0.5) / gridW, y: (y + 0.5) / gridH });
        }
    }
    if (leftPts.length >= 3 && rightPts.length >= 3) {
        const loop = [...rightPts, ...leftPts.reverse(), rightPts[0]];
        const simplified = douglasPeucker(loop, 0.028);
        if (simplified.length >= 4) {
            layers.push({
                id: 'any-blockin-contour',
                type: 'polyline',
                points: simplified,
                style: { stroke: strokeColor, strokeWidth: 0.008, opacity: 0.95 },
            });
        }
    }
    // Secondary axis / center envelope lines inside salient bounding box
    const { x, y, width, height } = foregroundBounds;
    layers.push({
        id: 'any-blockin-bbox',
        type: 'polyline',
        points: [
            { x, y },
            { x: x + width, y },
            { x: x + width, y: y + height },
            { x, y: y + height },
            { x, y },
        ],
        style: { stroke: '#4A4A4D', strokeWidth: 0.004, strokeDasharray: '6, 4', opacity: 0.7 },
    });
    layers.push({
        id: 'any-blockin-axis-v',
        type: 'line',
        points: [
            { x: x + width / 2, y },
            { x: x + width / 2, y: y + height },
        ],
        style: { stroke: '#4A4A4D', strokeWidth: 0.0035, strokeDasharray: '4, 4', opacity: 0.6 },
    });
    return layers;
}
/**
 * Generates an N x N grid layer set + foreground bounding box (Any Subject Step 1).
 */
function buildGridAndBoxLayers(gridDivisions, bounds, strokeColor) {
    const N = Math.max(2, Math.min(8, Math.round(gridDivisions)));
    const layers = [];
    for (let i = 1; i < N; i++) {
        const pos = i / N;
        layers.push({
            id: `grid-v-${i}`,
            type: 'line',
            points: [
                { x: pos, y: 0 },
                { x: pos, y: 1 },
            ],
            style: { stroke: '#6B7280', strokeWidth: 0.003, strokeDasharray: '4, 4', opacity: 0.55 },
        });
        layers.push({
            id: `grid-h-${i}`,
            type: 'line',
            points: [
                { x: 0, y: pos },
                { x: 1, y: pos },
            ],
            style: { stroke: '#6B7280', strokeWidth: 0.003, strokeDasharray: '4, 4', opacity: 0.55 },
        });
    }
    // Outer border frame
    layers.push({
        id: 'grid-frame',
        type: 'polyline',
        points: [
            { x: 0, y: 0 },
            { x: 1, y: 0 },
            { x: 1, y: 1 },
            { x: 0, y: 1 },
            { x: 0, y: 0 },
        ],
        style: { stroke: '#4B5563', strokeWidth: 0.004, opacity: 0.6 },
    });
    // Foreground salient bounding box
    layers.push({
        id: 'subject-bbox',
        type: 'polyline',
        points: [
            { x: bounds.x, y: bounds.y },
            { x: bounds.x + bounds.width, y: bounds.y },
            { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
            { x: bounds.x, y: bounds.y + bounds.height },
            { x: bounds.x, y: bounds.y },
        ],
        style: { stroke: strokeColor, strokeWidth: 0.008, opacity: 0.95 },
    });
    return layers;
}
/**
 * Generates a 3-Tone Value Map (Shadow / Midtone / Highlight) vector representation:
 * quantized regions mapped into contour transitions + crisp tonal hatch runs (Step 4).
 */
function buildThreeToneValueMapLayers(prep, strokeColor) {
    const { lumaGrid, maskWeightGrid, gridW, gridH } = prep;
    const layers = [];
    // Quantize active foreground pixels into Shadow (0), Midtone (1), Highlight (2)
    // Exclude near-white canvas/background (>210 luma or low mask weight) so empty space stays Highlight
    const tones = new Uint8Array(gridW * gridH);
    const activeVals = [];
    for (let i = 0; i < lumaGrid.length; i++) {
        if (maskWeightGrid[i] >= 0.48 && lumaGrid[i] <= 210) {
            activeVals.push(lumaGrid[i]);
        }
    }
    activeVals.sort((a, b) => a - b);
    const tShadow = activeVals.length >= 6 ? Math.min(125, activeVals[Math.floor(activeVals.length * 0.35)]) : 95;
    const tMid = activeVals.length >= 6
        ? Math.min(198, Math.max(tShadow + 32, activeVals[Math.floor(activeVals.length * 0.72)]))
        : 168;
    for (let i = 0; i < tones.length; i++) {
        if (maskWeightGrid[i] < 0.48 || lumaGrid[i] > 210) {
            tones[i] = 2; // masked background or highlight -> Highlight
        }
        else if (lumaGrid[i] <= tShadow) {
            tones[i] = 0; // Shadow
        }
        else if (lumaGrid[i] <= tMid) {
            tones[i] = 1; // Midtone
        }
        else {
            tones[i] = 2; // Highlight
        }
    }
    // Emit Shadow hatching runs (dense horizontal runs, dark stroke) and Midtone hatching (spaced)
    for (let y = 1; y < gridH - 1; y += 3) {
        const ny = (y + 0.5) / gridH;
        let x = 0;
        while (x < gridW) {
            const tone = tones[y * gridW + x];
            if (tone === 0 || (tone === 1 && y % 6 === 1)) {
                const startX = x;
                while (x < gridW && tones[y * gridW + x] === tone) {
                    x++;
                }
                if (x - startX >= 3) {
                    layers.push({
                        id: `tone-${tone}-${y}-${startX}`,
                        type: 'line',
                        points: [
                            { x: startX / gridW, y: ny },
                            { x: x / gridW, y: ny },
                        ],
                        style: {
                            stroke: tone === 0 ? strokeColor : '#6B7280',
                            strokeWidth: tone === 0 ? 0.0055 : 0.003,
                            opacity: tone === 0 ? 0.88 : 0.5,
                        },
                    });
                }
            }
            else {
                x++;
            }
        }
    }
    // Also trace tone-boundary contour segments so value zones read crisply when warped to paper
    for (let y = 1; y < gridH - 1; y += 2) {
        for (let x = 1; x < gridW - 1; x++) {
            const t = tones[y * gridW + x];
            if (t !== tones[y * gridW + x + 1]) {
                const nx = (x + 1) / gridW;
                layers.push({
                    id: `tbound-${x}-${y}`,
                    type: 'line',
                    points: [
                        { x: nx, y: y / gridH },
                        { x: nx, y: (y + 2) / gridH },
                    ],
                    style: { stroke: strokeColor, strokeWidth: 0.0035, opacity: 0.75 },
                });
            }
        }
    }
    return layers.slice(0, 420);
}
/**
 * Generates the canonical 4 steps for Non-Face ("Any Subject") tracing:
 * 1. N x N Grid & Bounding Box
 * 2. Simple Block-in Shapes (Douglas-Peucker contour + axis envelope)
 * 3. Detailed Canny Outline (detail slider + contrast + saliency/brush mask)
 * 4. 3-Tone Value Map (Shadow / Midtone / Highlight)
 */
function buildAnySubjectSteps(image, options) {
    const detail = Math.max(0, Math.min(1, options?.detail ?? 0.55));
    const strokeColor = options?.strokeColor || '#D96B43';
    const gridDivisions = options?.gridDivisions ?? 4;
    const prep = preprocessSubjectImage(image, options);
    const step1Layers = buildGridAndBoxLayers(gridDivisions, prep.foregroundBounds, strokeColor);
    const step2Layers = buildBlockInShapeLayers(prep, strokeColor);
    const step3Layers = (0, edge_1.extractEdgeLayers)(prep.maskedImage, {
        detail,
        strokeColor,
        strokeWidth: 0.0045,
    });
    const step4Layers = buildThreeToneValueMapLayers(prep, strokeColor);
    const steps = [
        {
            id: 1,
            title: '1. Grid & Bounding Box',
            instruction: `Draw a light ${gridDivisions}x${gridDivisions} reference grid and place the subject's main bounding box inside A4.`,
            tip: 'Use the grid intersections to judge overall height-to-width proportions before adding curves.',
            layers: step1Layers,
        },
        {
            id: 2,
            title: '2. Simple Block-in Shapes',
            instruction: 'Block in the outer silhouette with straight envelope lines and center axis.',
            tip: 'Keep curves straight and angular first using the simplified contour.',
            layers: step2Layers,
        },
        {
            id: 3,
            title: '3. Detailed Outline',
            instruction: 'Refine anatomical or object contours along your cleaned Canny edges.',
            tip: 'Adjust Detail, Contrast, or Saliency/Brush Erase to isolate the main subject.',
            layers: step3Layers,
        },
        {
            id: 4,
            title: '4. 3-Tone Value Map',
            instruction: 'Group light and shadow into 3 clear values: Shadow (hatched), Midtone, and Highlight.',
            tip: 'Squint at your subject and block in the dark shadow shapes cleanly first.',
            layers: step4Layers,
        },
    ];
    return { steps, foregroundBounds: prep.foregroundBounds };
}
