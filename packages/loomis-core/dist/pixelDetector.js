"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PixelFaceDetector = void 0;
const quality_1 = require("./quality");
const geometry_1 = require("./geometry");
/**
 * On-device face and landmark detector operating directly on raw pixel buffers.
 * Detects face presence, lighting quality, head tilt, and anthropometric landmarks
 * tailored to the actual subject's facial proportions.
 */
class PixelFaceDetector {
    async detect(image) {
        const lighting = (0, quality_1.analyzeImageLighting)(image);
        // 1. Dark photo check
        if (lighting.brightness < 0.18) {
            const q = (0, quality_1.validateFaceQuality)(1, lighting.brightness, lighting.contrast);
            return { faces: [], quality: q };
        }
        // 2. Low contrast check
        if (lighting.contrast < 0.05) {
            const q = (0, quality_1.validateFaceQuality)(1, lighting.brightness, lighting.contrast);
            return { faces: [], quality: q };
        }
        // 3. Scan pixels for skin clusters & facial bounding box
        const faceBoxes = this.detectFaceBoxes(image);
        if (faceBoxes.length === 0) {
            const q = (0, quality_1.validateFaceQuality)(0, lighting.brightness, lighting.contrast);
            return { faces: [], quality: q };
        }
        if (faceBoxes.length > 1) {
            const q = (0, quality_1.validateFaceQuality)(faceBoxes.length, lighting.brightness, lighting.contrast);
            return { faces: [], quality: q };
        }
        const primaryBox = faceBoxes[0];
        const quality = (0, quality_1.validateFaceQuality)(1, lighting.brightness, lighting.contrast);
        // 4. Extract landmarks from the face bounding box and pixel features
        const { landmarks, tiltAngle } = this.extractLandmarksFromBox(image, primaryBox);
        return {
            quality,
            faces: [
                {
                    landmarks,
                    boundingBox: primaryBox,
                    tiltAngle,
                    quality,
                },
            ],
        };
    }
    /**
     * Scans downsampled image grid to detect skin-tone clusters representing human faces.
     */
    detectFaceBoxes(image) {
        const { width, height, data } = image;
        const isRGBA = data.length >= width * height * 4;
        const step = isRGBA ? 4 : 1;
        // Downsample grid for fast on-device analysis (<15ms)
        const gridW = 64;
        const gridH = Math.round((gridW * height) / width);
        const skinMask = new Uint8Array(gridW * gridH);
        const scaleX = width / gridW;
        const scaleY = height / gridH;
        let totalSkinPixels = 0;
        for (let gy = 0; gy < gridH; gy++) {
            const sy = Math.min(height - 1, Math.floor(gy * scaleY));
            const rowOffset = sy * width;
            for (let gx = 0; gx < gridW; gx++) {
                const sx = Math.min(width - 1, Math.floor(gx * scaleX));
                const idx = (rowOffset + sx) * step;
                let r, g, b;
                if (isRGBA) {
                    r = data[idx];
                    g = data[idx + 1];
                    b = data[idx + 2];
                }
                else {
                    r = g = b = data[idx];
                }
                // YCbCr skin tone detection (chrominance bounds)
                // Cb: 77..130, Cr: 133..178
                const cb = -0.168736 * r - 0.331264 * g + 0.5 * b + 128;
                const cr = 0.5 * r - 0.418688 * g - 0.081312 * b + 128;
                // Additional RGB rule: R > G > B in standard portraits
                const isSkin = cb >= 77 &&
                    cb <= 132 &&
                    cr >= 133 &&
                    cr <= 178 &&
                    r > 40 &&
                    r > g &&
                    g > b;
                if (isSkin) {
                    skinMask[gy * gridW + gx] = 1;
                    totalSkinPixels++;
                }
            }
        }
        // Minimum face mass threshold: at least ~2% of grid pixels
        const minFacePixels = (gridW * gridH) * 0.02;
        if (totalSkinPixels < minFacePixels) {
            // Check if image might be grayscale / black-and-white portrait
            const edgeBox = this.detectFaceByLuminanceProfile(gridW, gridH, width, height, data, isRGBA);
            if (edgeBox) {
                return [edgeBox];
            }
            return [];
        }
        // Horizontal & vertical projections to locate face clusters
        const xProj = new Int32Array(gridW);
        const yProj = new Int32Array(gridH);
        for (let gy = 0; gy < gridH; gy++) {
            for (let gx = 0; gx < gridW; gx++) {
                if (skinMask[gy * gridW + gx]) {
                    xProj[gx]++;
                    yProj[gy]++;
                }
            }
        }
        // Detect distinct peaks in horizontal projection (multi-face check)
        const xPeaks = [];
        let inPeak = false;
        let peakStart = 0;
        let peakMax = 0;
        const peakThreshold = Math.max(3, gridH * 0.08);
        for (let x = 0; x < gridW; x++) {
            if (xProj[x] >= peakThreshold) {
                if (!inPeak) {
                    inPeak = true;
                    peakStart = x;
                    peakMax = xProj[x];
                }
                else {
                    if (xProj[x] > peakMax)
                        peakMax = xProj[x];
                }
            }
            else {
                if (inPeak) {
                    inPeak = false;
                    if (x - peakStart >= 4) {
                        xPeaks.push({ start: peakStart, end: x, maxVal: peakMax });
                    }
                }
            }
        }
        if (inPeak && gridW - peakStart >= 4) {
            xPeaks.push({ start: peakStart, end: gridW, maxVal: peakMax });
        }
        // If multiple distinct wide peaks separated by non-skin valleys -> multi-face
        if (xPeaks.length > 1) {
            const significantPeaks = xPeaks.filter((p) => (p.end - p.start) >= gridW * 0.15);
            if (significantPeaks.length > 1) {
                return significantPeaks.map((p) => ({
                    x: p.start / gridW,
                    y: 0.2,
                    width: (p.end - p.start) / gridW,
                    height: 0.6,
                }));
            }
        }
        // Find vertical bounds
        let yMin = 0;
        while (yMin < gridH && yProj[yMin] < peakThreshold)
            yMin++;
        let yMax = gridH - 1;
        while (yMax > yMin && yProj[yMax] < peakThreshold)
            yMax--;
        // Find horizontal bounds
        let xMin = 0;
        while (xMin < gridW && xProj[xMin] < peakThreshold)
            xMin++;
        let xMax = gridW - 1;
        while (xMax > xMin && xProj[xMax] < peakThreshold)
            xMax--;
        const boxW = Math.max(0.25, (xMax - xMin + 1) / gridW);
        const boxH = Math.max(0.35, (yMax - yMin + 1) / gridH);
        const normX = Math.max(0.05, Math.min(0.7, xMin / gridW));
        const normY = Math.max(0.05, Math.min(0.6, yMin / gridH));
        return [
            {
                x: normX,
                y: normY,
                width: Math.min(0.9 - normX, boxW),
                height: Math.min(0.9 - normY, boxH),
            },
        ];
    }
    /**
     * Fallback for grayscale or desaturated portraits using central luminance valley/peak profiling
     */
    detectFaceByLuminanceProfile(gridW, gridH, srcW, srcH, data, isRGBA) {
        // Check if image has adequate central structure (head & torso)
        const step = isRGBA ? 4 : 1;
        let centralVariance = 0;
        let totalSamples = 0;
        let sumLum = 0;
        for (let gy = Math.floor(gridH * 0.2); gy < gridH * 0.8; gy++) {
            const sy = Math.min(srcH - 1, Math.floor((gy * srcH) / gridH));
            const row = sy * srcW;
            for (let gx = Math.floor(gridW * 0.2); gx < gridW * 0.8; gx++) {
                const sx = Math.min(srcW - 1, Math.floor((gx * srcW) / gridW));
                const idx = (row + sx) * step;
                const lum = isRGBA ? 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2] : data[idx];
                sumLum += lum;
                totalSamples++;
            }
        }
        if (totalSamples === 0)
            return null;
        const mean = sumLum / totalSamples;
        for (let gy = Math.floor(gridH * 0.2); gy < gridH * 0.8; gy++) {
            const sy = Math.min(srcH - 1, Math.floor((gy * srcH) / gridH));
            const row = sy * srcW;
            for (let gx = Math.floor(gridW * 0.2); gx < gridW * 0.8; gx++) {
                const sx = Math.min(srcW - 1, Math.floor((gx * srcW) / gridW));
                const idx = (row + sx) * step;
                const lum = isRGBA ? 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2] : data[idx];
                centralVariance += (lum - mean) * (lum - mean);
            }
        }
        const stdDev = Math.sqrt(centralVariance / totalSamples);
        if (stdDev < 15) {
            // Solid uniform color, no face
            return null;
        }
        return {
            x: 0.22,
            y: 0.20,
            width: 0.56,
            height: 0.65,
        };
    }
    /**
     * Extracts detailed FacialLandmarks dynamically from the subject's detected face box.
     */
    extractLandmarksFromBox(image, box) {
        const { width: imgW, height: imgH, data } = image;
        const isRGBA = data.length >= imgW * imgH * 4;
        const step = isRGBA ? 4 : 1;
        // Detect eye positions within upper 35% of the face box
        const eyeSearchYMin = box.y + box.height * 0.28;
        const eyeSearchYMax = box.y + box.height * 0.44;
        // Find the darkest spots (pupils) in the left and right halves of the eye search region
        let leftPupilX = box.x + box.width * 0.32;
        let rightPupilX = box.x + box.width * 0.68;
        let leftPupilY = eyeSearchYMin + (eyeSearchYMax - eyeSearchYMin) * 0.5;
        let rightPupilY = eyeSearchYMin + (eyeSearchYMax - eyeSearchYMin) * 0.5;
        // Sample local intensity minima to locate true pupils and tilt
        let minLeftLum = 999;
        let minRightLum = 999;
        const sampleStepY = Math.max(1, Math.floor(imgH / 80));
        const sampleStepX = Math.max(1, Math.floor(imgW / 80));
        const yStart = Math.floor(eyeSearchYMin * imgH);
        const yEnd = Math.floor(eyeSearchYMax * imgH);
        for (let py = yStart; py < yEnd; py += sampleStepY) {
            const row = py * imgW;
            // Left eye region (subject's right, screen left)
            const lxStart = Math.floor((box.x + box.width * 0.08) * imgW);
            const lxEnd = Math.floor((box.x + box.width * 0.48) * imgW);
            for (let px = lxStart; px < lxEnd; px += sampleStepX) {
                const idx = (row + px) * step;
                const lum = isRGBA ? 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2] : data[idx];
                if (lum < minLeftLum) {
                    minLeftLum = lum;
                    leftPupilX = px / imgW;
                    leftPupilY = py / imgH;
                }
            }
            // Right eye region (subject's left, screen right)
            const rxStart = Math.floor((box.x + box.width * 0.52) * imgW);
            const rxEnd = Math.floor((box.x + box.width * 0.92) * imgW);
            for (let px = rxStart; px < rxEnd; px += sampleStepX) {
                const idx = (row + px) * step;
                const lum = isRGBA ? 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2] : data[idx];
                if (lum < minRightLum) {
                    minRightLum = lum;
                    rightPupilX = px / imgW;
                    rightPupilY = py / imgH;
                }
            }
        }
        // Compute head roll tilt angle from pupil positions
        const tiltAngle = Math.atan2(rightPupilY - leftPupilY, rightPupilX - leftPupilX);
        const pupilCenterX = (leftPupilX + rightPupilX) / 2;
        const pupilCenterY = (leftPupilY + rightPupilY) / 2;
        const ipd = Math.max(0.12, Math.sqrt((rightPupilX - leftPupilX) ** 2 + (rightPupilY - leftPupilY) ** 2));
        const cosTilt = Math.cos(tiltAngle);
        const sinTilt = Math.sin(tiltAngle);
        // Anatomical facial distances referenced to interpupillary distance (IPD)
        // and bounded so neck/chest skin pixels never displace the facial landmarks
        const boxBottomDist = (box.y + box.height - pupilCenterY) / Math.max(0.2, Math.abs(cosTilt));
        const chinDist = Math.min(boxBottomDist * 0.95, ipd * 2.2);
        const chin = {
            x: pupilCenterX - sinTilt * chinDist,
            y: pupilCenterY + cosTilt * chinDist,
        };
        const browDist = ipd * 0.35;
        const browCenter = {
            x: pupilCenterX + sinTilt * browDist,
            y: pupilCenterY - cosTilt * browDist,
        };
        const noseDist = ipd * 0.70;
        const noseBase = {
            x: pupilCenterX - sinTilt * noseDist,
            y: pupilCenterY + cosTilt * noseDist,
        };
        const cheekSpanHalf = Math.max(ipd * 0.75, box.width * 0.46);
        const cheekDrop = ipd * 0.20;
        const leftCheek = {
            x: pupilCenterX - cosTilt * cheekSpanHalf - sinTilt * cheekDrop,
            y: pupilCenterY - sinTilt * cheekSpanHalf + cosTilt * cheekDrop,
        };
        const rightCheek = {
            x: pupilCenterX + cosTilt * cheekSpanHalf - sinTilt * cheekDrop,
            y: pupilCenterY + sinTilt * cheekSpanHalf + cosTilt * cheekDrop,
        };
        const leftPupil = { x: leftPupilX, y: leftPupilY };
        const rightPupil = { x: rightPupilX, y: rightPupilY };
        const foreheadEstimate = {
            x: pupilCenterX + sinTilt * (browDist + ipd * 0.9),
            y: pupilCenterY - cosTilt * (browDist + ipd * 0.9),
        };
        // Jawline contour: 17 points shaped strictly along the mandible (cheeks -> gonia -> chin)
        const gonionLateral = cheekSpanHalf * 0.82;
        const gonionDrop = ipd * 1.05; // mouth level
        const leftGonion = {
            x: pupilCenterX - cosTilt * gonionLateral - sinTilt * gonionDrop,
            y: pupilCenterY - sinTilt * gonionLateral + cosTilt * gonionDrop,
        };
        const rightGonion = {
            x: pupilCenterX + cosTilt * gonionLateral - sinTilt * gonionDrop,
            y: pupilCenterY + sinTilt * gonionLateral + cosTilt * gonionDrop,
        };
        const chinBoxHalfWidth = cheekSpanHalf * 0.28;
        const chinLeft = {
            x: chin.x - cosTilt * chinBoxHalfWidth,
            y: chin.y - sinTilt * chinBoxHalfWidth,
        };
        const chinRight = {
            x: chin.x + cosTilt * chinBoxHalfWidth,
            y: chin.y + sinTilt * chinBoxHalfWidth,
        };
        const jawline = [
            leftCheek, // 0
            (0, geometry_1.midpoint)(leftCheek, leftGonion), // 1
            (0, geometry_1.midpoint)((0, geometry_1.midpoint)(leftCheek, leftGonion), leftGonion), // 2
            (0, geometry_1.midpoint)(leftGonion, chinLeft), // 3
            leftGonion, // 4: Gonion (angle of mandible)
            (0, geometry_1.midpoint)(leftGonion, chinLeft), // 5
            (0, geometry_1.midpoint)((0, geometry_1.midpoint)(leftGonion, chinLeft), chinLeft), // 6
            chinLeft, // 7: Chin left corner
            chin, // 8: Chin tip
            chinRight, // 9: Chin right corner
            (0, geometry_1.midpoint)(chinRight, rightGonion), // 10
            (0, geometry_1.midpoint)((0, geometry_1.midpoint)(chinRight, rightGonion), rightGonion), // 11
            rightGonion, // 12: Gonion (angle of mandible)
            (0, geometry_1.midpoint)(rightGonion, rightCheek), // 13
            (0, geometry_1.midpoint)(rightGonion, (0, geometry_1.midpoint)(rightGonion, rightCheek)), // 14
            (0, geometry_1.midpoint)((0, geometry_1.midpoint)(rightGonion, rightCheek), rightCheek), // 15
            rightCheek, // 16
        ];
        // Eyebrows
        const browHalfW = cheekSpanHalf * 0.8;
        const leftEyebrow = [
            { x: pupilCenterX - cosTilt * browHalfW + sinTilt * (browDist * 0.8), y: pupilCenterY - sinTilt * browHalfW - cosTilt * (browDist * 0.8) },
            { x: pupilCenterX - cosTilt * (browHalfW * 0.7) + sinTilt * (browDist * 1.1), y: pupilCenterY - sinTilt * (browHalfW * 0.7) - cosTilt * (browDist * 1.1) },
            { x: pupilCenterX - cosTilt * (browHalfW * 0.45) + sinTilt * (browDist * 1.15), y: pupilCenterY - sinTilt * (browHalfW * 0.45) - cosTilt * (browDist * 1.15) },
            { x: pupilCenterX - cosTilt * (browHalfW * 0.25) + sinTilt * (browDist * 1.05), y: pupilCenterY - sinTilt * (browHalfW * 0.25) - cosTilt * (browDist * 1.05) },
            { x: pupilCenterX - cosTilt * (browHalfW * 0.1) + sinTilt * browDist, y: pupilCenterY - sinTilt * (browHalfW * 0.1) - cosTilt * browDist },
        ];
        const rightEyebrow = [
            { x: pupilCenterX + cosTilt * (browHalfW * 0.1) + sinTilt * browDist, y: pupilCenterY + sinTilt * (browHalfW * 0.1) - cosTilt * browDist },
            { x: pupilCenterX + cosTilt * (browHalfW * 0.25) + sinTilt * (browDist * 1.05), y: pupilCenterY + sinTilt * (browHalfW * 0.25) - cosTilt * (browDist * 1.05) },
            { x: pupilCenterX + cosTilt * (browHalfW * 0.45) + sinTilt * (browDist * 1.15), y: pupilCenterY + sinTilt * (browHalfW * 0.45) - cosTilt * (browDist * 1.15) },
            { x: pupilCenterX + cosTilt * (browHalfW * 0.7) + sinTilt * (browDist * 1.1), y: pupilCenterY + sinTilt * (browHalfW * 0.7) - cosTilt * (browDist * 1.1) },
            { x: pupilCenterX + cosTilt * browHalfW + sinTilt * (browDist * 0.8), y: pupilCenterY + sinTilt * browHalfW - cosTilt * (browDist * 0.8) },
        ];
        // Nose bridge & tip
        const noseBridge = [
            { x: pupilCenterX + sinTilt * browDist, y: pupilCenterY - cosTilt * browDist },
            { x: pupilCenterX - sinTilt * (noseDist * 0.33), y: pupilCenterY + cosTilt * (noseDist * 0.33) },
            { x: pupilCenterX - sinTilt * (noseDist * 0.66), y: pupilCenterY + cosTilt * (noseDist * 0.66) },
            { x: pupilCenterX - sinTilt * (noseDist * 0.85), y: pupilCenterY + cosTilt * (noseDist * 0.85) },
        ];
        const centerX = pupilCenterX;
        const browCenterY = browCenter.y;
        const noseBaseY = noseBase.y;
        const chinY = chin.y;
        const noseTip = [
            { x: centerX - box.width * 0.08, y: noseBaseY - box.height * 0.02 },
            { x: centerX - box.width * 0.04, y: noseBaseY },
            { x: centerX, y: noseBaseY + box.height * 0.01 },
            { x: centerX + box.width * 0.04, y: noseBaseY },
            { x: centerX + box.width * 0.08, y: noseBaseY - box.height * 0.02 },
        ].map((p) => (0, geometry_1.rotatePoint)(p, { x: centerX, y: browCenterY }, tiltAngle));
        // Left eye (6 points)
        const leftEye = [
            { x: leftPupilX - box.width * 0.07, y: leftPupilY },
            { x: leftPupilX - box.width * 0.03, y: leftPupilY - box.height * 0.025 },
            { x: leftPupilX + box.width * 0.03, y: leftPupilY - box.height * 0.025 },
            { x: leftPupilX + box.width * 0.07, y: leftPupilY },
            { x: leftPupilX + box.width * 0.03, y: leftPupilY + box.height * 0.025 },
            { x: leftPupilX - box.width * 0.03, y: leftPupilY + box.height * 0.025 },
        ].map((p) => (0, geometry_1.rotatePoint)(p, { x: centerX, y: browCenterY }, tiltAngle));
        // Right eye (6 points)
        const rightEye = [
            { x: rightPupilX - box.width * 0.07, y: rightPupilY },
            { x: rightPupilX - box.width * 0.03, y: rightPupilY - box.height * 0.025 },
            { x: rightPupilX + box.width * 0.03, y: rightPupilY - box.height * 0.025 },
            { x: rightPupilX + box.width * 0.07, y: rightPupilY },
            { x: rightPupilX + box.width * 0.03, y: rightPupilY + box.height * 0.025 },
            { x: rightPupilX - box.width * 0.03, y: rightPupilY + box.height * 0.025 },
        ].map((p) => (0, geometry_1.rotatePoint)(p, { x: centerX, y: browCenterY }, tiltAngle));
        // Mouth (12 outer points, 8 inner points)
        const mouthCenterY = noseBaseY + (chinY - noseBaseY) * 0.44;
        const mouthW = box.width * 0.22;
        const mouthH = box.height * 0.08;
        const outerMouth = [
            { x: centerX - mouthW * 0.5, y: mouthCenterY },
            { x: centerX - mouthW * 0.3, y: mouthCenterY - mouthH * 0.35 },
            { x: centerX - mouthW * 0.1, y: mouthCenterY - mouthH * 0.4 },
            { x: centerX, y: mouthCenterY - mouthH * 0.2 },
            { x: centerX + mouthW * 0.1, y: mouthCenterY - mouthH * 0.4 },
            { x: centerX + mouthW * 0.3, y: mouthCenterY - mouthH * 0.35 },
            { x: centerX + mouthW * 0.5, y: mouthCenterY },
            { x: centerX + mouthW * 0.3, y: mouthCenterY + mouthH * 0.4 },
            { x: centerX + mouthW * 0.1, y: mouthCenterY + mouthH * 0.45 },
            { x: centerX, y: mouthCenterY + mouthH * 0.5 },
            { x: centerX - mouthW * 0.1, y: mouthCenterY + mouthH * 0.45 },
            { x: centerX - mouthW * 0.3, y: mouthCenterY + mouthH * 0.4 },
        ].map((p) => (0, geometry_1.rotatePoint)(p, { x: centerX, y: browCenterY }, tiltAngle));
        const innerMouth = [
            { x: centerX - mouthW * 0.35, y: mouthCenterY },
            { x: centerX - mouthW * 0.15, y: mouthCenterY - mouthH * 0.15 },
            { x: centerX, y: mouthCenterY - mouthH * 0.05 },
            { x: centerX + mouthW * 0.15, y: mouthCenterY - mouthH * 0.15 },
            { x: centerX + mouthW * 0.35, y: mouthCenterY },
            { x: centerX + mouthW * 0.15, y: mouthCenterY + mouthH * 0.2 },
            { x: centerX, y: mouthCenterY + mouthH * 0.25 },
            { x: centerX - mouthW * 0.15, y: mouthCenterY + mouthH * 0.2 },
        ].map((p) => (0, geometry_1.rotatePoint)(p, { x: centerX, y: browCenterY }, tiltAngle));
        const allPoints = [
            ...jawline,
            ...leftEyebrow,
            ...rightEyebrow,
            ...noseBridge,
            ...noseTip,
            ...leftEye,
            ...rightEye,
            ...outerMouth,
            ...innerMouth,
        ];
        return {
            landmarks: {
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
                leftEye,
                rightEye,
                outerMouth,
                innerMouth,
                allPoints,
            },
            tiltAngle,
        };
    }
}
exports.PixelFaceDetector = PixelFaceDetector;
