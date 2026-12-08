import * as ImageManipulator from 'expo-image-manipulator';
import {
  decodeJpegBase64,
  PixelPaperDetector,
  mapSnapshotCornersToPreview,
  resolveEffectiveExifOrientation,
  PaperCornerTuple,
  PaperFailureReason,
  Size,
  ImageDataLike,
} from '@forma/loomis-core';

export interface FullPaperAnalysisTelemetry {
  rawSnapshotSize: Size;
  effectiveSize: Size;
  appliedRotationDeg: 0 | 90 | 180 | 270;
  previewSize: Size;
  visibleFractionX: number;
  visibleFractionY: number;
  detected: boolean;
  rawCorners: PaperCornerTuple | null;
  previewCorners: PaperCornerTuple | null;
  confidence: number;
  aspectRatio: number;
  orientation: 'portrait' | 'landscape' | 'none';
  failureReason: PaperFailureReason;
  failureMessage: string;
  stagesMs: {
    snapMs: number;
    resizeMs: number;
    decodeMs: number;
    grayscaleMs: number;
    blurMs: number;
    edgeThresholdMs: number;
    contourQuadMs: number;
    totalMs: number;
  };
  stats?: {
    meanLuma: number;
    minLuma: number;
    maxLuma: number;
    stdLuma: number;
    areaFraction: number;
    strategyUsed?: string;
  };
}

export interface PaperDebugHistoryEntry {
  index: number;
  ts: string;
  screen: string;
  detected: boolean;
  confidence: number;
  aspectRatio: number;
  orientation: 'portrait' | 'landscape' | 'none';
  rawSize: Size;
  previewSize: Size;
  rotDeg: 0 | 90 | 180 | 270;
  corners: PaperCornerTuple | null;
  failureReason: PaperFailureReason;
  failureMessage: string;
  totalMs: number;
}

const MAX_DEBUG_HISTORY = 20;
const sharedDetector = new PixelPaperDetector();
const debugHistory: PaperDebugHistoryEntry[] = [];
let debugFrameSeq = 0;

function pushDebugHistory(
  screen: string,
  res: FullPaperAnalysisTelemetry
): void {
  const entry: PaperDebugHistoryEntry = {
    index: ++debugFrameSeq,
    ts: new Date().toISOString().slice(11, 23),
    screen,
    detected: res.detected,
    confidence: res.confidence,
    aspectRatio: res.aspectRatio,
    orientation: res.orientation,
    rawSize: res.rawSnapshotSize,
    previewSize: res.previewSize,
    rotDeg: res.appliedRotationDeg,
    corners: res.previewCorners,
    failureReason: res.failureReason,
    failureMessage: res.failureMessage,
    totalMs: res.stagesMs.totalMs,
  };
  debugHistory.push(entry);
  if (debugHistory.length > MAX_DEBUG_HISTORY) {
    debugHistory.shift();
  }
}

export function getLastPaperDebugFrames(): PaperDebugHistoryEntry[] {
  return [...debugHistory];
}

export function formatPaperDebugHistoryText(): string {
  if (debugHistory.length === 0) {
    return 'Forma Paper Debug (last 20 frames): 0 frames recorded yet.';
  }
  const fmtQuad = (q: PaperCornerTuple | null): string => {
    if (!q) return 'none';
    return q
      .map((p, i) => `${['TL', 'TR', 'BR', 'BL'][i]}(${p.x.toFixed(2)},${p.y.toFixed(2)})`)
      .join(' ');
  };
  const lines = [
    `Forma Paper Debug (last ${debugHistory.length} frames, no PII/photos):`,
  ];
  for (const f of debugHistory) {
    lines.push(
      `#${f.index} ${f.ts} [${f.screen}] det=${f.detected} conf=${Math.round(f.confidence * 100)}% ${f.orientation} r=${f.aspectRatio.toFixed(2)} raw=${f.rawSize.width}x${f.rawSize.height}(rot${f.rotDeg}) prev=${Math.round(f.previewSize.width)}x${Math.round(f.previewSize.height)} ${f.totalMs}ms reason=${f.failureReason}(${f.failureMessage}) quad=[${fmtQuad(f.corners)}]`
    );
  }
  return lines.join('\n');
}

/**
 * Downscales captured photo, decodes RGBA buffer, runs PixelPaperDetector,
 * and maps coordinates cleanly through rotation & CameraView aspect-fill crop.
 */
export async function analyzeCapturedPaperPhoto(
  photo: { uri?: string; base64?: string; width?: number; height?: number; exif?: any },
  previewSize: Size,
  snapMs: number,
  screenSource = 'camera'
): Promise<FullPaperAnalysisTelemetry> {
  const tPipe0 = Date.now();
  let resizeMs = 0;
  let decodeMs = 0;

  let base64 = photo.base64 || '';
  const rawW = photo.width || 0;
  const rawH = photo.height || 0;

  // Always downscale native camera capture via ImageManipulator (handles 12MP sensors cleanly in ~20ms)
  if (photo.uri && !photo.uri.startsWith('data:')) {
    const tR0 = Date.now();
    try {
      const targetW = rawW > rawH ? 360 : 280;
      const manip = await ImageManipulator.manipulateAsync(
        photo.uri,
        [{ resize: { width: targetW } }],
        {
          compress: 0.7,
          format: ImageManipulator.SaveFormat.JPEG,
          base64: true,
        }
      );
      if (manip.base64) {
        base64 = manip.base64;
      }
    } catch {
      // Fall back to raw photo.base64 if provided
    }
    resizeMs = Date.now() - tR0;
  }

  if (!base64) {
    const emptyTelemetry: FullPaperAnalysisTelemetry = {
      rawSnapshotSize: { width: rawW, height: rawH },
      effectiveSize: { width: rawW, height: rawH },
      appliedRotationDeg: 0,
      previewSize,
      visibleFractionX: 1,
      visibleFractionY: 1,
      detected: false,
      rawCorners: null,
      previewCorners: null,
      confidence: 0,
      aspectRatio: 1.4142,
      orientation: 'none',
      failureReason: 'no_contrast',
      failureMessage: 'empty snapshot buffer',
      stagesMs: {
        snapMs,
        resizeMs,
        decodeMs: 0,
        grayscaleMs: 0,
        blurMs: 0,
        edgeThresholdMs: 0,
        contourQuadMs: 0,
        totalMs: snapMs + resizeMs,
      },
    };
    pushDebugHistory(screenSource, emptyTelemetry);
    return emptyTelemetry;
  }

  const tD0 = Date.now();
  const decoded = decodeJpegBase64(base64);
  decodeMs = Date.now() - tD0;

  const detResult = await sharedDetector.detect(decoded);
  const rawExifOrient =
    typeof photo.exif?.Orientation === 'number' ? photo.exif.Orientation : undefined;
  const effectiveExifOrient = resolveEffectiveExifOrientation(
    { width: rawW, height: rawH },
    { width: decoded.width, height: decoded.height },
    rawExifOrient
  );

  let previewCorners: PaperCornerTuple | null = null;
  let appliedRotationDeg: 0 | 90 | 180 | 270 = 0;
  let effectiveSize: Size = { width: decoded.width, height: decoded.height };
  let visibleFractionX = 1;
  let visibleFractionY = 1;

  if (detResult.detected && detResult.corners) {
    const mapped = mapSnapshotCornersToPreview(detResult.corners, {
      snapshotSize: { width: decoded.width, height: decoded.height },
      previewSize,
      exifOrientation: effectiveExifOrient,
      autoRotateToMatchPreview: true,
      resizeMode: 'cover',
    });
    previewCorners = mapped.corners;
    appliedRotationDeg = mapped.appliedRotationDeg;
    effectiveSize = mapped.effectiveSize;
    visibleFractionX = mapped.visibleFractionX;
    visibleFractionY = mapped.visibleFractionY;
  } else {
    // Still compute orientation metadata for telemetry even when detection fails
    const mappedMeta = mapSnapshotCornersToPreview(
      [
        { x: 0.2, y: 0.2 },
        { x: 0.8, y: 0.2 },
        { x: 0.8, y: 0.8 },
        { x: 0.2, y: 0.8 },
      ],
      {
        snapshotSize: { width: decoded.width, height: decoded.height },
        previewSize,
        exifOrientation: effectiveExifOrient,
        autoRotateToMatchPreview: true,
        resizeMode: 'cover',
      }
    );
    appliedRotationDeg = mappedMeta.appliedRotationDeg;
    effectiveSize = mappedMeta.effectiveSize;
    visibleFractionX = mappedMeta.visibleFractionX;
    visibleFractionY = mappedMeta.visibleFractionY;
  }

  const sMs = detResult.stagesMs || {
    grayscaleMs: 0,
    blurMs: 0,
    edgeThresholdMs: 0,
    contourQuadMs: 0,
    totalMs: 0,
  };

  const resultTelemetry: FullPaperAnalysisTelemetry = {
    rawSnapshotSize: {
      width: rawW || decoded.width,
      height: rawH || decoded.height,
    },
    effectiveSize,
    appliedRotationDeg,
    previewSize,
    visibleFractionX,
    visibleFractionY,
    detected: detResult.detected,
    rawCorners: detResult.corners,
    previewCorners,
    confidence: detResult.confidence,
    aspectRatio: detResult.aspectRatio,
    orientation: detResult.orientation || 'none',
    failureReason: detResult.failureReason || (detResult.detected ? 'none' : 'no_quad_found'),
    failureMessage: detResult.failureMessage || (detResult.detected ? 'ok' : 'no 4-corner contour'),
    stagesMs: {
      snapMs,
      resizeMs,
      decodeMs,
      grayscaleMs: sMs.grayscaleMs,
      blurMs: sMs.blurMs,
      edgeThresholdMs: sMs.edgeThresholdMs,
      contourQuadMs: sMs.contourQuadMs,
      totalMs: snapMs + (Date.now() - tPipe0),
    },
    stats: detResult.stats,
  };
  pushDebugHistory(screenSource, resultTelemetry);
  return resultTelemetry;
}

/**
 * Generates an explicit synthetic dark-desk or light-desk A4 pixel buffer and evaluates it
 * through the exact same PixelPaperDetector + coordinate mapper used in live tracking.
 */
export async function runDeskSelfTest(
  deskType: 'dark_desk' | 'light_desk',
  previewSize: Size
): Promise<FullPaperAnalysisTelemetry> {
  const width = 120;
  const height = 160;
  const data = new Uint8ClampedArray(width * height * 4);
  const desk = deskType === 'dark_desk' ? [34, 32, 30] : [212, 206, 194];
  const paper = [248, 248, 248];

  const px = 28;
  const py = 26;
  const pw = 64;
  const ph = 90; // 90/64 = 1.406 A4 portrait

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const inPaper = x >= px && x < px + pw && y >= py && y < py + ph;
      const onSeam =
        deskType === 'light_desk' &&
        (((x === px || x === px + pw - 1) && y >= py && y < py + ph) ||
          ((y === py || y === py + ph - 1) && x >= px && x < px + pw));
      const c = onSeam ? [150, 144, 134] : inPaper ? paper : desk;
      // Subtle illumination shadow across desk
      const gradFactor = 0.78 + 0.22 * (x / width);
      data[idx] = Math.min(255, Math.round(c[0] * gradFactor));
      data[idx + 1] = Math.min(255, Math.round(c[1] * gradFactor));
      data[idx + 2] = Math.min(255, Math.round(c[2] * gradFactor));
      data[idx + 3] = 255;
    }
  }

  const image: ImageDataLike = { data, width, height };
  const det = await sharedDetector.detect(image);
  const mapped =
    det.detected && det.corners
      ? mapSnapshotCornersToPreview(det.corners, {
          snapshotSize: { width, height },
          previewSize,
          autoRotateToMatchPreview: false,
          resizeMode: 'cover',
        })
      : null;

  const sMs = det.stagesMs || {
    grayscaleMs: 0,
    blurMs: 0,
    edgeThresholdMs: 0,
    contourQuadMs: 0,
    totalMs: 0,
  };

  const selfTestTelemetry: FullPaperAnalysisTelemetry = {
    rawSnapshotSize: { width, height },
    effectiveSize: { width, height },
    appliedRotationDeg: 0,
    previewSize,
    visibleFractionX: mapped ? mapped.visibleFractionX : 1,
    visibleFractionY: mapped ? mapped.visibleFractionY : 1,
    detected: det.detected,
    rawCorners: det.corners,
    previewCorners: mapped ? mapped.corners : null,
    confidence: det.confidence,
    aspectRatio: det.aspectRatio,
    orientation: det.orientation || 'none',
    failureReason: det.failureReason || 'none',
    failureMessage: det.failureMessage || 'ok',
    stagesMs: {
      snapMs: 0,
      resizeMs: 0,
      decodeMs: 0,
      grayscaleMs: sMs.grayscaleMs,
      blurMs: sMs.blurMs,
      edgeThresholdMs: sMs.edgeThresholdMs,
      contourQuadMs: sMs.contourQuadMs,
      totalMs: sMs.totalMs,
    },
    stats: det.stats,
  };
  pushDebugHistory(`self_${deskType}`, selfTestTelemetry);
  return selfTestTelemetry;
}
