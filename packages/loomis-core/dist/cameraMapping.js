"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mapSnapshotPointToPreview = mapSnapshotPointToPreview;
exports.transformSnapshotPointThroughPipeline = transformSnapshotPointThroughPipeline;
exports.runCoordinatePipeline = runCoordinatePipeline;
exports.resolveEffectiveExifOrientation = resolveEffectiveExifOrientation;
exports.mapSnapshotCornersToPreview = mapSnapshotCornersToPreview;
/**
 * Applies EXIF / sensor orientation normalization to a single normalized [0,1] snapshot point,
 * followed by aspect-fill ('cover') or aspect-fit ('contain') crop alignment to the CameraView preview bounds.
 */
function mapSnapshotPointToPreview(pt, options) {
    const { snapshotSize, previewSize, exifOrientation, autoRotateToMatchPreview = true, isMirrored = false, resizeMode = 'cover', } = options;
    const sw = Math.max(1, snapshotSize.width);
    const sh = Math.max(1, snapshotSize.height);
    const pw = Math.max(1, previewSize.width);
    const ph = Math.max(1, previewSize.height);
    let ux = pt.x;
    let uy = pt.y;
    let effW = sw;
    let effH = sh;
    let appliedRotationDeg = 0;
    if (exifOrientation && exifOrientation >= 1 && exifOrientation <= 8) {
        switch (exifOrientation) {
            case 1:
                break;
            case 2:
                ux = 1 - pt.x;
                break;
            case 3:
                ux = 1 - pt.x;
                uy = 1 - pt.y;
                appliedRotationDeg = 180;
                break;
            case 4:
                uy = 1 - pt.y;
                appliedRotationDeg = 180;
                break;
            case 5:
                ux = pt.y;
                uy = pt.x;
                effW = sh;
                effH = sw;
                appliedRotationDeg = 90;
                break;
            case 6:
                // 90 deg CW: raw top-left becomes upright top-right
                ux = 1 - pt.y;
                uy = pt.x;
                effW = sh;
                effH = sw;
                appliedRotationDeg = 90;
                break;
            case 7:
                ux = 1 - pt.y;
                uy = 1 - pt.x;
                effW = sh;
                effH = sw;
                appliedRotationDeg = 270;
                break;
            case 8:
                // 270 deg CW (90 deg CCW)
                ux = pt.y;
                uy = 1 - pt.x;
                effW = sh;
                effH = sw;
                appliedRotationDeg = 270;
                break;
        }
    }
    // Fallback for Android CameraX skipProcessing:true where EXIF orientation tag is stripped
    // and raw sensor output arrives in landscape (w > h) while CameraView preview is portrait (pw < ph)
    const effLandscape = effW > effH;
    const previewLandscape = pw > ph;
    if (autoRotateToMatchPreview && effLandscape !== previewLandscape && appliedRotationDeg === 0) {
        // Rotate 90 deg CW relative to current (ux, uy)
        const rx = 1 - uy;
        const ry = ux;
        ux = rx;
        uy = ry;
        const tmp = effW;
        effW = effH;
        effH = tmp;
        appliedRotationDeg = 90;
    }
    if (isMirrored) {
        ux = 1 - ux;
    }
    // Aspect-fill ('cover') or aspect-fit ('contain') mapping between effective snapshot and CameraView
    const imgAspect = effW / effH;
    const viewAspect = pw / ph;
    let vx = ux;
    let vy = uy;
    let visibleFractionX = 1;
    let visibleFractionY = 1;
    if (resizeMode === 'cover') {
        if (imgAspect > viewAspect) {
            // Snapshot is wider than preview -> left/right edges are cropped by CameraView
            visibleFractionX = viewAspect / imgAspect;
            const cropX = (1 - visibleFractionX) / 2;
            vx = (ux - cropX) / visibleFractionX;
        }
        else if (imgAspect < viewAspect) {
            // Snapshot is taller than preview -> top/bottom edges are cropped by CameraView
            visibleFractionY = imgAspect / viewAspect;
            const cropY = (1 - visibleFractionY) / 2;
            vy = (uy - cropY) / visibleFractionY;
        }
    }
    else {
        // 'contain' letterbox
        if (imgAspect > viewAspect) {
            const scaleY = viewAspect / imgAspect;
            vy = (1 - scaleY) / 2 + uy * scaleY;
        }
        else if (imgAspect < viewAspect) {
            const scaleX = imgAspect / viewAspect;
            vx = (1 - scaleX) / 2 + ux * scaleX;
        }
    }
    return {
        point: { x: vx, y: vy },
        appliedRotationDeg,
        effectiveSize: { width: effW, height: effH },
        visibleFractionX,
        visibleFractionY,
    };
}
/**
 * Single authoritative 4-stage coordinate transform for a normalized snapshot point:
 * Stage 1: snapshot px -> Stage 2: upright px (EXIF / sensor rotation + mirror)
 * -> Stage 3: preview px (CameraView cover/contain crop) -> Stage 4: screen dp (preview dp units).
 */
function transformSnapshotPointThroughPipeline(normPt, options) {
    const { snapshotSize, previewSize, exifOrientation, autoRotateToMatchPreview = true, isMirrored = false, resizeMode = 'cover', pixelRatio = 1, } = options;
    const sw = Math.max(1, snapshotSize.width);
    const sh = Math.max(1, snapshotSize.height);
    const pw = Math.max(1, previewSize.width);
    const ph = Math.max(1, previewSize.height);
    const pr = Math.max(0.5, pixelRatio);
    const snapshotPx = { x: normPt.x * sw, y: normPt.y * sh };
    // Reuse core rotation/mirror logic by mapping upright step cleanly
    let ux = normPt.x;
    let uy = normPt.y;
    let effW = sw;
    let effH = sh;
    let appliedRotationDeg = 0;
    if (exifOrientation && exifOrientation >= 1 && exifOrientation <= 8) {
        switch (exifOrientation) {
            case 1: break;
            case 2:
                ux = 1 - normPt.x;
                break;
            case 3:
                ux = 1 - normPt.x;
                uy = 1 - normPt.y;
                appliedRotationDeg = 180;
                break;
            case 4:
                uy = 1 - normPt.y;
                appliedRotationDeg = 180;
                break;
            case 5:
                ux = normPt.y;
                uy = normPt.x;
                effW = sh;
                effH = sw;
                appliedRotationDeg = 90;
                break;
            case 6:
                ux = 1 - normPt.y;
                uy = normPt.x;
                effW = sh;
                effH = sw;
                appliedRotationDeg = 90;
                break;
            case 7:
                ux = 1 - normPt.y;
                uy = 1 - normPt.x;
                effW = sh;
                effH = sw;
                appliedRotationDeg = 270;
                break;
            case 8:
                ux = normPt.y;
                uy = 1 - normPt.x;
                effW = sh;
                effH = sw;
                appliedRotationDeg = 270;
                break;
        }
    }
    const effLandscape = effW > effH;
    const previewLandscape = pw > ph;
    if (autoRotateToMatchPreview && effLandscape !== previewLandscape && appliedRotationDeg === 0) {
        const rx = 1 - uy;
        const ry = ux;
        ux = rx;
        uy = ry;
        const tmp = effW;
        effW = effH;
        effH = tmp;
        appliedRotationDeg = 90;
    }
    if (isMirrored) {
        ux = 1 - ux;
    }
    const uprightNormPt = { x: ux, y: uy };
    const uprightPx = { x: ux * effW, y: uy * effH };
    // Compute aspect-fill/fit to preview
    const res = mapSnapshotPointToPreview(normPt, options);
    const previewNormPt = res.point;
    const screenDp = { x: previewNormPt.x * pw, y: previewNormPt.y * ph };
    const previewPx = { x: screenDp.x * pr, y: screenDp.y * pr };
    return {
        snapshotPx,
        uprightPx,
        previewPx,
        screenDp,
        uprightNormPt,
        previewNormPt,
        appliedRotationDeg: res.appliedRotationDeg,
        effectiveSize: res.effectiveSize,
        visibleFractionX: res.visibleFractionX,
        visibleFractionY: res.visibleFractionY,
    };
}
/**
 * Runs the full 4-corner quad through the 4-stage coordinate pipeline and preserves
 * preview-space [TL, TR, BR, BL] ordering across all stages for debug HUD logging.
 */
function runCoordinatePipeline(snapshotCornersNorm, options) {
    const mappedPts = snapshotCornersNorm.map((c, idx) => ({
        idx,
        ...transformSnapshotPointThroughPipeline(c, options),
    }));
    // Order by preview coordinates into [TL, TR, BR, BL]
    const byY = [...mappedPts].sort((a, b) => a.previewNormPt.y - b.previewNormPt.y);
    const topTwo = byY.slice(0, 2).sort((a, b) => a.previewNormPt.x - b.previewNormPt.x);
    const bottomTwo = byY.slice(2, 4).sort((a, b) => a.previewNormPt.x - b.previewNormPt.x);
    const ordered = [topTwo[0], topTwo[1], bottomTwo[1], bottomTwo[0]];
    const first = ordered[0];
    return {
        stages: ordered.map(({ snapshotPx, uprightPx, previewPx, screenDp }) => ({
            snapshotPx,
            uprightPx,
            previewPx,
            screenDp,
        })),
        snapshotNorm: ordered.map((o) => snapshotCornersNorm[o.idx]),
        uprightNorm: ordered.map((o) => o.uprightNormPt),
        previewNorm: ordered.map((o) => o.previewNormPt),
        screenDp: ordered.map((o) => o.screenDp),
        appliedRotationDeg: first.appliedRotationDeg,
        effectiveSize: first.effectiveSize,
        visibleFractionX: first.visibleFractionX,
        visibleFractionY: first.visibleFractionY,
        pixelRatio: options.pixelRatio ?? 1,
    };
}
/**
 * Prevents EXIF double-rotation when ImageManipulator has already baked a 90/270 deg EXIF tag
 * into the decoded pixel buffer (detected when raw sensor dimensions vs decoded dimensions swap orientation).
 */
function resolveEffectiveExifOrientation(rawSize, decodedSize, rawExifOrientation) {
    if (!rawExifOrientation || rawExifOrientation < 1 || rawExifOrientation > 8) {
        return undefined;
    }
    const swapsAxes = rawExifOrientation >= 5 && rawExifOrientation <= 8;
    if (!swapsAxes) {
        return rawExifOrientation;
    }
    if (rawSize.width > 0 && rawSize.height > 0 && decodedSize.width > 0 && decodedSize.height > 0) {
        const rawLandscape = rawSize.width > rawSize.height;
        const decodedLandscape = decodedSize.width > decodedSize.height;
        // If orientation swapped between raw snapshot and decoded buffer, resize already baked EXIF rotation
        if (rawLandscape !== decodedLandscape) {
            return undefined;
        }
    }
    return rawExifOrientation;
}
/**
 * Maps a detected 4-corner paper quad from snapshot coordinates to live CameraView preview coordinates,
 * and re-orders the corners cleanly into [TL, TR, BR, BL] in preview space.
 */
function mapSnapshotCornersToPreview(corners, options) {
    let appliedRotationDeg = 0;
    let effectiveSize = options.snapshotSize;
    let visibleFractionX = 1;
    let visibleFractionY = 1;
    const mapped = corners.map((c) => {
        const res = mapSnapshotPointToPreview(c, options);
        appliedRotationDeg = res.appliedRotationDeg;
        effectiveSize = res.effectiveSize;
        visibleFractionX = res.visibleFractionX;
        visibleFractionY = res.visibleFractionY;
        return res.point;
    });
    // Sort mapped points geometrically in preview space: top two (smallest y) -> left-to-right; bottom two -> right-to-left
    const byY = [...mapped].sort((a, b) => a.y - b.y);
    const topTwo = byY.slice(0, 2).sort((a, b) => a.x - b.x);
    const bottomTwo = byY.slice(2, 4).sort((a, b) => a.x - b.x);
    const ordered = [
        topTwo[0], // TL
        topTwo[1], // TR
        bottomTwo[1], // BR
        bottomTwo[0], // BL
    ];
    return {
        corners: ordered,
        appliedRotationDeg,
        effectiveSize,
        visibleFractionX,
        visibleFractionY,
    };
}
