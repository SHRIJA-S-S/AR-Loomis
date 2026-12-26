"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateDrawingStepsFromPhoto = generateDrawingStepsFromPhoto;
const steps_1 = require("./steps");
const edge_1 = require("./edge");
const anySubject_1 = require("./anySubject");
function analyzePhotoGrid(image, landmarks) {
    const w = Math.min(96, Math.max(24, image.width));
    const h = Math.max(24, Math.round((w * image.height) / Math.max(1, image.width)));
    const total = w * h;
    const src = image.data;
    const isRGBA = src.length >= image.width * image.height * 4;
    const sx = image.width / w;
    const sy = image.height / h;
    const rGrid = new Float32Array(total);
    const gGrid = new Float32Array(total);
    const bGrid = new Float32Array(total);
    const luma = new Float32Array(total);
    let bgR = 0, bgG = 0, bgB = 0, bgCount = 0;
    let sumL = 0, sumSqL = 0;
    for (let y = 0; y < h; y++) {
        const py = Math.min(image.height - 1, Math.floor(y * sy));
        for (let x = 0; x < w; x++) {
            const px = Math.min(image.width - 1, Math.floor(x * sx));
            const srcIdx = isRGBA ? (py * image.width + px) * 4 : py * image.width + px;
            const r = src[srcIdx];
            const g = isRGBA ? src[srcIdx + 1] : r;
            const b = isRGBA ? src[srcIdx + 2] : r;
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            const idx = y * w + x;
            rGrid[idx] = r;
            gGrid[idx] = g;
            bGrid[idx] = b;
            luma[idx] = lum;
            sumL += lum;
            sumSqL += lum * lum;
            if (x <= 1 || x >= w - 2 || y <= 1) {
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
    const bgMeanLuma = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
    const meanLuma = sumL / total;
    const stdLuma = Math.sqrt(Math.max(0, sumSqL / total - meanLuma * meanLuma));
    // Sobel gradients
    const gradMag = new Float32Array(total);
    const gradX = new Float32Array(total);
    const gradY = new Float32Array(total);
    for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
            const i = y * w + x;
            const gx = -luma[i - w - 1] + luma[i - w + 1] -
                2 * luma[i - 1] + 2 * luma[i + 1] -
                luma[i + w - 1] + luma[i + w + 1];
            const gy = -luma[i - w - 1] - 2 * luma[i - w] - luma[i - w + 1] +
                luma[i + w - 1] + 2 * luma[i + w] + luma[i + w + 1];
            gradX[i] = gx;
            gradY[i] = gy;
            gradMag[i] = Math.hypot(gx, gy);
        }
    }
    const fgMask = new Uint8Array(total);
    const hairMask = new Uint8Array(total);
    const bodyMask = new Uint8Array(total);
    const normPt = (p) => ({
        x: p.x > 1.05 ? p.x / Math.max(1, image.width) : p.x,
        y: p.y > 1.05 ? p.y / Math.max(1, image.height) : p.y,
    });
    const browY = landmarks ? normPt(landmarks.browCenter).y : 0.35;
    const chinPt = landmarks ? normPt(landmarks.chin) : { x: 0.5, y: 0.65 };
    const lCheek = landmarks ? normPt(landmarks.leftCheek) : { x: 0.35, y: 0.5 };
    const rCheek = landmarks ? normPt(landmarks.rightCheek) : { x: 0.65, y: 0.5 };
    const faceCx = (lCheek.x + rCheek.x) * 0.5;
    const faceW = Math.max(0.14, Math.abs(rCheek.x - lCheek.x));
    for (let y = 0; y < h; y++) {
        const ny = (y + 0.5) / h;
        for (let x = 0; x < w; x++) {
            const nx = (x + 0.5) / w;
            const idx = y * w + x;
            const dr = rGrid[idx] - bgR;
            const dg = gGrid[idx] - bgG;
            const db = bGrid[idx] - bgB;
            const bgDist = Math.sqrt(dr * dr + dg * dg + db * db);
            const centerDist = Math.hypot((nx - 0.5) / 0.42, (ny - 0.5) / 0.45);
            const inSubjectZone = landmarks
                ? Math.abs(nx - faceCx) <= Math.max(0.32, faceW * 1.45) && ny >= 0.05
                : centerDist < 0.92;
            const isFg = inSubjectZone && (bgDist > 26 || gradMag[idx] > 28);
            if (isFg) {
                fgMask[idx] = 1;
            }
            // Skin chroma check (YCbCr approximation)
            const cb = 128 - 0.168736 * rGrid[idx] - 0.331264 * gGrid[idx] + 0.5 * bGrid[idx];
            const cr = 128 + 0.5 * rGrid[idx] - 0.418688 * gGrid[idx] - 0.081312 * bGrid[idx];
            const isSkin = cb >= 77 && cb <= 128 && cr >= 132 && cr <= 176;
            // Hair mask: non-skin foreground around/above brow & temples
            if (landmarks &&
                isFg &&
                !isSkin &&
                ny < chinPt.y + 0.05 &&
                Math.abs(nx - faceCx) < faceW * 1.15 &&
                (ny <= browY + 0.06 || Math.abs(nx - faceCx) > faceW * 0.42)) {
                hairMask[idx] = 1;
            }
            // Body mask: foreground below chin
            if (landmarks && isFg && ny > chinPt.y + 0.02) {
                bodyMask[idx] = 1;
            }
            else if (!landmarks && isFg && ny > 0.55) {
                bodyMask[idx] = 1;
            }
        }
    }
    return {
        w,
        h,
        luma,
        gradMag,
        gradX,
        gradY,
        fgMask,
        hairMask,
        bodyMask,
        bgMeanLuma,
        meanLuma,
        stdLuma,
    };
}
function extractMaskContourPolyline(mask, w, h, epsilon = 0.022) {
    const leftPts = [];
    const rightPts = [];
    for (let y = 1; y < h - 1; y++) {
        let firstX = -1;
        let lastX = -1;
        for (let x = 1; x < w - 1; x++) {
            if (mask[y * w + x] > 0) {
                if (firstX < 0)
                    firstX = x;
                lastX = x;
            }
        }
        if (firstX >= 0 && lastX - firstX >= 3) {
            leftPts.push({ x: (firstX + 0.5) / w, y: (y + 0.5) / h });
            rightPts.push({ x: (lastX + 0.5) / w, y: (y + 0.5) / h });
        }
    }
    if (leftPts.length < 3)
        return null;
    const loop = [...rightPts, ...leftPts.reverse(), rightPts[0]];
    const simplified = (0, anySubject_1.douglasPeucker)(loop, epsilon);
    return simplified.length >= 4 ? simplified : null;
}
function extractDirectionalStrokesInMask(grid, mask, idPrefix, strokeColor, maxStrokes = 10, minGrad = 32) {
    const { w, h, gradMag, gradX, gradY } = grid;
    const layers = [];
    const stepY = Math.max(3, Math.floor(h / 16));
    const stepX = Math.max(3, Math.floor(w / 14));
    for (let y = 2; y < h - 2 && layers.length < maxStrokes; y += stepY) {
        for (let x = 2; x < w - 2 && layers.length < maxStrokes; x += stepX) {
            const idx = y * w + x;
            if (!mask[idx] || gradMag[idx] < minGrad)
                continue;
            // Trace short polyline along tangent direction (-gy, gx)
            const pts = [{ x: (x + 0.5) / w, y: (y + 0.5) / h }];
            let cx = x;
            let cy = y;
            for (let s = 0; s < 5; s++) {
                const ci = Math.round(cy) * w + Math.round(cx);
                const mag = gradMag[ci];
                if (mag < minGrad * 0.55)
                    break;
                const tx = -gradY[ci] / mag;
                const ty = gradX[ci] / mag;
                cx += tx * 2.2;
                cy += ty * 2.2;
                if (cx < 1 || cy < 1 || cx >= w - 1 || cy >= h - 1)
                    break;
                const ni = Math.round(cy) * w + Math.round(cx);
                if (!mask[ni])
                    break;
                pts.push({ x: (cx + 0.5) / w, y: (cy + 0.5) / h });
            }
            if (pts.length >= 2) {
                layers.push({
                    id: `${idPrefix}-${layers.length}`,
                    type: 'polyline',
                    points: pts,
                    style: { stroke: strokeColor, strokeWidth: 0.0038 },
                });
            }
        }
    }
    return layers;
}
function buildMaskedImage(image, grid, keepForeground) {
    const { w, h, fgMask, bgMeanLuma } = grid;
    const out = new Uint8ClampedArray(w * h * 4);
    const src = image.data;
    const isRGBA = src.length >= image.width * image.height * 4;
    const sx = image.width / w;
    const sy = image.height / h;
    const neutral = Math.round(bgMeanLuma);
    for (let y = 0; y < h; y++) {
        const py = Math.min(image.height - 1, Math.floor(y * sy));
        for (let x = 0; x < w; x++) {
            const px = Math.min(image.width - 1, Math.floor(x * sx));
            const srcIdx = isRGBA ? (py * image.width + px) * 4 : py * image.width + px;
            const gi = y * w + x;
            const keep = keepForeground ? fgMask[gi] === 1 : fgMask[gi] === 0;
            const oi = gi * 4;
            if (keep) {
                out[oi] = src[srcIdx];
                out[oi + 1] = isRGBA ? src[srcIdx + 1] : src[srcIdx];
                out[oi + 2] = isRGBA ? src[srcIdx + 2] : src[srcIdx];
            }
            else {
                out[oi] = neutral;
                out[oi + 1] = neutral;
                out[oi + 2] = neutral;
            }
            out[oi + 3] = 255;
        }
    }
    return { data: out, width: w, height: h };
}
/**
 * Generates the full 18-step drawing layer sequence from a user photo
 * (facial landmarks, hair & body segmentation, background edges, shading & detail).
 * Completely decoupled from the AR paper tracker.
 */
function generateDrawingStepsFromPhoto(input) {
    const detail = Math.max(0.1, Math.min(1, input.detail ?? 0.6));
    const strokeColor = input.strokeColor || '#D96B43';
    const secondaryColor = '#4A4A4D';
    const { image, landmarks } = input;
    // Fallback when only landmarks are provided (no pixel buffer)
    if (!image && landmarks) {
        const steps = (0, steps_1.buildDefaultFullPipelineSteps)(landmarks, { width: 1, height: 1 });
        return {
            steps,
            segmentationSummary: {
                hasFace: true,
                hasHair: true,
                hasBody: steps[10].applicable ?? false,
                hasArms: steps[11].applicable ?? false,
                hasBackground: steps[13].applicable ?? false,
                hairCoverage: 0.15,
                bodyCoverage: steps[10].applicable ? 0.18 : 0,
                backgroundEdgeDensity: 0,
            },
        };
    }
    if (!image) {
        return {
            steps: steps_1.DEFAULT_18_STEP_TEMPLATES.map((t) => ({
                id: t.id,
                title: t.title,
                instruction: t.hint,
                hint: t.hint,
                tip: t.hint,
                category: t.category,
                applicable: false,
                enabled: false,
                layers: [],
            })),
            segmentationSummary: {
                hasFace: false,
                hasHair: false,
                hasBody: false,
                hasArms: false,
                hasBackground: false,
                hairCoverage: 0,
                bodyCoverage: 0,
                backgroundEdgeDensity: 0,
            },
        };
    }
    const grid = analyzePhotoGrid(image, landmarks);
    const total = grid.w * grid.h;
    // Compute segmentation coverage metrics
    let hairCount = 0;
    let bodyCount = 0;
    let bgEdgeCount = 0;
    let bgCount = 0;
    for (let i = 0; i < total; i++) {
        if (grid.hairMask[i])
            hairCount++;
        if (grid.bodyMask[i])
            bodyCount++;
        if (!grid.fgMask[i]) {
            bgCount++;
            if (grid.gradMag[i] > 38)
                bgEdgeCount++;
        }
    }
    const hairCoverage = hairCount / total;
    const bodyCoverage = bodyCount / total;
    const backgroundEdgeDensity = bgCount > 0 ? bgEdgeCount / bgCount : 0;
    // Compute background luma variance so scenes with distinct sky/floor/wall blocks trigger background steps
    let bgSumL = 0, bgSumSqL = 0;
    for (let i = 0; i < total; i++) {
        if (!grid.fgMask[i]) {
            bgSumL += grid.luma[i];
            bgSumSqL += grid.luma[i] * grid.luma[i];
        }
    }
    const bgMean = bgCount > 0 ? bgSumL / bgCount : 0;
    const bgStd = bgCount > 0 ? Math.sqrt(Math.max(0, bgSumSqL / bgCount - bgMean * bgMean)) : 0;
    const hasFace = Boolean(landmarks);
    const hasHair = hasFace && hairCoverage >= 0.015;
    const hasBody = bodyCoverage >= 0.055;
    const hasBackground = backgroundEdgeDensity >= 0.014 || bgStd >= 12;
    // Detect lateral arms/hands presence in body mask (width span > 0.56 in lower half)
    let armSpanWidth = 0;
    for (let y = Math.floor(grid.h * 0.65); y < grid.h - 1; y++) {
        let minX = grid.w, maxX = -1;
        for (let x = 1; x < grid.w - 1; x++) {
            if (grid.bodyMask[y * grid.w + x]) {
                if (x < minX)
                    minX = x;
                if (x > maxX)
                    maxX = x;
            }
        }
        if (maxX > minX) {
            armSpanWidth = Math.max(armSpanWidth, (maxX - minX) / grid.w);
        }
    }
    const hasArms = hasBody && armSpanWidth > 0.52;
    // Start with landmark-based steps 1-8 when face is present
    const baseSteps = landmarks
        ? (0, steps_1.buildDefaultFullPipelineSteps)(landmarks, { width: image.width, height: image.height }, { hasBody, hasArms, hasBackground, hasHair })
        : steps_1.DEFAULT_18_STEP_TEMPLATES.map((t) => ({
            id: t.id,
            title: t.title,
            instruction: t.hint,
            hint: t.hint,
            tip: t.hint,
            category: t.category,
            applicable: false,
            enabled: false,
            layers: [],
        }));
    // Step 9: Hair mass from hair segmentation contour
    const hairContour = extractMaskContourPolyline(grid.hairMask, grid.w, grid.h, 0.02);
    if (hairContour) {
        baseSteps[8] = {
            ...baseSteps[8],
            applicable: hasHair,
            enabled: hasHair,
            layers: [
                {
                    id: 'gen-hair-mass',
                    type: 'polyline',
                    points: hairContour,
                    style: { stroke: strokeColor, strokeWidth: 0.0055 },
                },
            ],
        };
    }
    // Step 10: Hair strands from directional Sobel tangents inside hair mask
    const hairStrands = extractDirectionalStrokesInMask(grid, grid.hairMask, 'gen-hair-strand', strokeColor, 10, 28);
    if (hairStrands.length > 0) {
        baseSteps[9] = {
            ...baseSteps[9],
            applicable: hasHair,
            enabled: hasHair,
            layers: hairStrands,
        };
    }
    // Step 11: Shoulders and torso contour from body segmentation
    const bodyContour = extractMaskContourPolyline(grid.bodyMask, grid.w, grid.h, 0.025);
    if (bodyContour) {
        const minBx = Math.min(...bodyContour.map((p) => p.x));
        const maxBx = Math.max(...bodyContour.map((p) => p.x));
        const minBy = Math.min(...bodyContour.map((p) => p.y));
        const maxBy = Math.max(...bodyContour.map((p) => p.y));
        baseSteps[10] = {
            ...baseSteps[10],
            applicable: hasBody,
            enabled: hasBody,
            layers: [
                {
                    id: 'gen-torso-silhouette',
                    type: 'polyline',
                    points: bodyContour,
                    style: { stroke: strokeColor, strokeWidth: 0.005 },
                },
                {
                    id: 'gen-torso-plumb',
                    type: 'line',
                    points: [
                        { x: (minBx + maxBx) * 0.5, y: minBy },
                        { x: (minBx + maxBx) * 0.5, y: maxBy },
                    ],
                    style: { stroke: secondaryColor, strokeWidth: 0.0035, strokeDasharray: '0.008, 0.008' },
                },
            ],
        };
    }
    // Step 12: Arms & hands lateral edge segments when detected
    if (hasArms && bodyContour) {
        const armLayers = extractDirectionalStrokesInMask(grid, grid.bodyMask, 'gen-arm', strokeColor, 8, 36);
        baseSteps[11] = {
            ...baseSteps[11],
            applicable: true,
            enabled: true,
            layers: armLayers.length > 0 ? armLayers : baseSteps[11].layers,
        };
    }
    // Step 13: Clothing folds from interior body ridge gradients
    if (hasBody) {
        const foldLayers = extractDirectionalStrokesInMask(grid, grid.bodyMask, 'gen-fold', strokeColor, 10, 32);
        if (foldLayers.length > 0) {
            baseSteps[12] = {
                ...baseSteps[12],
                applicable: true,
                enabled: true,
                layers: foldLayers,
            };
        }
    }
    // Step 14: Background scene shapes, horizon/perspective lines & background objects
    const bgImage = buildMaskedImage(image, grid, false);
    const bgEdges = (0, edge_1.extractEdgeLayers)(bgImage, {
        detail: Math.max(0.25, detail * 0.65),
        strokeColor: secondaryColor,
    }).slice(0, 24);
    // Estimate horizon y from strongest horizontal gradient row in background
    let horizonY = 0.42;
    let bestHorizEnergy = -1;
    for (let y = Math.floor(grid.h * 0.15); y < Math.floor(grid.h * 0.8); y++) {
        let energy = 0;
        for (let x = 1; x < grid.w - 1; x++) {
            const idx = y * grid.w + x;
            if (!grid.fgMask[idx]) {
                energy += Math.abs(grid.gradY[idx]);
            }
        }
        if (energy > bestHorizEnergy) {
            bestHorizEnergy = energy;
            horizonY = (y + 0.5) / grid.h;
        }
    }
    baseSteps[13] = {
        ...baseSteps[13],
        applicable: hasBackground,
        enabled: hasBackground,
        layers: [
            {
                id: 'gen-bg-horizon',
                type: 'line',
                points: [
                    { x: 0.02, y: horizonY },
                    { x: 0.98, y: horizonY },
                ],
                style: { stroke: secondaryColor, strokeWidth: 0.0035, strokeDasharray: '0.012, 0.008' },
            },
            ...bgEdges,
        ],
    };
    // Step 15: Background shading & cast shadow contours
    const bgShadowMask = new Uint8Array(total);
    const shadowThresh = grid.meanLuma - grid.stdLuma * 0.45;
    for (let i = 0; i < total; i++) {
        if (!grid.fgMask[i] && grid.luma[i] < shadowThresh) {
            bgShadowMask[i] = 1;
        }
    }
    const bgShadowContour = extractMaskContourPolyline(bgShadowMask, grid.w, grid.h, 0.03);
    baseSteps[14] = {
        ...baseSteps[14],
        applicable: hasBackground,
        enabled: hasBackground,
        layers: bgShadowContour
            ? [
                {
                    id: 'gen-bg-cast-shadow',
                    type: 'polyline',
                    points: bgShadowContour,
                    style: { stroke: secondaryColor, strokeWidth: 0.0038 },
                },
            ]
            : baseSteps[14].layers,
    };
    // Step 16: Outline cleanup (subject foreground contour + clean Canny outline)
    const fgImage = buildMaskedImage(image, grid, true);
    const cleanSubjectEdges = (0, edge_1.extractEdgeLayers)(fgImage, {
        detail: Math.max(0.35, detail * 0.7),
        strokeColor,
    }).slice(0, 35);
    const fgOutline = extractMaskContourPolyline(grid.fgMask, grid.w, grid.h, 0.02);
    baseSteps[15] = {
        ...baseSteps[15],
        applicable: true,
        enabled: true,
        layers: [
            ...(fgOutline
                ? [
                    {
                        id: 'gen-clean-silhouette',
                        type: 'polyline',
                        points: fgOutline,
                        style: { stroke: strokeColor, strokeWidth: 0.0055 },
                    },
                ]
                : []),
            ...cleanSubjectEdges,
        ],
    };
    // Step 17: Shading blocks on the subject (core shadow clusters inside fgMask)
    const subjShadowMask = new Uint8Array(total);
    for (let i = 0; i < total; i++) {
        if (grid.fgMask[i] && grid.luma[i] < grid.meanLuma - grid.stdLuma * 0.55) {
            subjShadowMask[i] = 1;
        }
    }
    const subjShadowContour = extractMaskContourPolyline(subjShadowMask, grid.w, grid.h, 0.025);
    baseSteps[16] = {
        ...baseSteps[16],
        applicable: true,
        enabled: true,
        layers: subjShadowContour
            ? [
                {
                    id: 'gen-subject-shadow-block',
                    type: 'polyline',
                    points: subjShadowContour,
                    style: { stroke: secondaryColor, strokeWidth: 0.0045 },
                },
            ]
            : baseSteps[16].layers,
    };
    // Step 18: Final detailing (high-detail foreground accents + facial landmarks)
    const detailEdges = (0, edge_1.extractEdgeLayers)(fgImage, {
        detail: Math.min(1, detail + 0.25),
        strokeColor,
    }).slice(0, 45);
    baseSteps[17] = {
        ...baseSteps[17],
        applicable: true,
        enabled: true,
        layers: [...baseSteps[17].layers, ...detailEdges],
    };
    // If non-face photo, enable Steps 11/16/17/18 + applicable hair/body/background
    if (!hasFace) {
        baseSteps[10] = {
            ...baseSteps[10],
            applicable: true,
            enabled: true,
            layers: fgOutline
                ? [
                    {
                        id: 'gen-subject-proportions',
                        type: 'polyline',
                        points: fgOutline,
                        style: { stroke: strokeColor, strokeWidth: 0.005 },
                    },
                ]
                : baseSteps[10].layers,
        };
    }
    return {
        steps: baseSteps,
        segmentationSummary: {
            hasFace,
            hasHair,
            hasBody,
            hasArms,
            hasBackground,
            hairCoverage,
            bodyCoverage,
            backgroundEdgeDensity,
        },
    };
}
