import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { decodeJpegBase64, Size } from '@forma/loomis-core';
import { getMediaPipeBridgeStatus, runOfflineMediaPipe } from './mediapipeBridge';
import { runFileStorageSelfTest, runSqliteSelfTest } from './db';
import {
  analyzeCapturedPaperPhoto,
  FullPaperAnalysisTelemetry,
  runDeskSelfTest,
} from './paperFrameAnalyzer';

export const DIAGNOSTIC_PROBE_JPEG_B64 =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2MBERISGBUYLxoaL2NCOEJjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY//AABEIACAAIAMBEQACEQEDEQH/xAGiAAABBQEBAQEBAQAAAAAAAAAAAQIDBAUGBwgJCgsQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+gEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoLEQACAQIEBAMEBwUEBAABAncAAQIDEQQFITEGEkFRB2FxEyIygQgUQpGhscEJIzNS8BVictEKFiQ04SXxFxgZGiYnKCkqNTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqCg4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2dri4+Tl5ufo6ery8/T19vf4+fr/2gAMAwEAAhEDEQA/AOkoAKACgAoAKACgAoAKACgAoAKACgAoAKACgAoA/wD/2Q==';

export interface ChecklistState {
  autoDetectWorks: boolean;
  manual4TapWorks: boolean;
  overlayStaysOnPaper: boolean;
  handOcclusionPaperLost: boolean;
  saveAndReloadWorks: boolean;
}

export const DEFAULT_CHECKLIST: ChecklistState = {
  autoDetectWorks: false,
  manual4TapWorks: false,
  overlayStaysOnPaper: false,
  handOcclusionPaperLost: false,
  saveAndReloadWorks: false,
};

export interface DiagnosticsReport {
  timestampIso: string;
  platform: string;
  appVersion: string;
  detectorType: 'mediapipe' | 'ycbcr_fallback';
  mediaPipeBridgeStatus: string;
  mediaPipeLoadMs: number | null;
  mediaPipeError: string | null;
  cameraPermission: string;
  takePictureSampleCount: number;
  takePictureAvgMs: number | null;
  takePictureMinMs: number | null;
  takePictureMaxMs: number | null;
  takePictureNote: string;
  decodeMs: number;
  paperDetectMs: number;
  totalPipeMs: number;
  snapshotSize: Size;
  snapshotOrientation: string;
  appliedRotationDeg: number;
  previewSize: Size;
  paperSource: 'live_camera' | 'synthetic_fallback';
  paperDetected: boolean;
  paperConfidence: number;
  paperAspectRatio: number;
  paperFailureReason: string;
  paperFailureMessage: string;
  sqliteTest: string;
  fileTest: string;
}

export interface CameraSnapSample {
  uri?: string;
  base64?: string;
  width?: number;
  height?: number;
  exif?: any;
}

export interface SelfTestHooks {
  cameraPermissionState: string;
  previewSize: Size;
  takeSnapshot?: () => Promise<CameraSnapSample | null>;
  onProgress?: (msg: string) => void;
}

export async function executeDiagnosticsSelfTest(
  hooks: SelfTestHooks
): Promise<DiagnosticsReport> {
  const onProgress = hooks.onProgress || (() => {});

  // 1. Offline MediaPipe probe (no external network, no personal photo)
  onProgress('Probing offline MediaPipe detector...');
  const mpOut = await runOfflineMediaPipe(DIAGNOSTIC_PROBE_JPEG_B64);
  const mpBridge = getMediaPipeBridgeStatus();
  const detectorType: 'mediapipe' | 'ycbcr_fallback' = mpOut.runtimeAvailable
    ? 'mediapipe'
    : 'ycbcr_fallback';

  // 2. takePictureAsync (avg of 10) if live camera hook is ready
  const snapDurations: number[] = [];
  let lastPhoto: CameraSnapSample | null = null;
  let takePictureNote = 'camera unavailable or permission denied';

  if (hooks.takeSnapshot) {
    for (let i = 0; i < 10; i++) {
      onProgress(`Measuring takePictureAsync (${i + 1}/10)...`);
      const t0 = Date.now();
      try {
        const snap = await hooks.takeSnapshot();
        const dt = Date.now() - t0;
        if (snap) {
          snapDurations.push(dt);
          lastPhoto = snap;
        }
      } catch (err: any) {
        takePictureNote = `error: ${err?.message || 'snap failed'}`;
        break;
      }
    }
  }

  let takePictureAvgMs: number | null = null;
  let takePictureMinMs: number | null = null;
  let takePictureMaxMs: number | null = null;
  if (snapDurations.length > 0) {
    const sum = snapDurations.reduce((a, b) => a + b, 0);
    takePictureAvgMs = Math.round(sum / snapDurations.length);
    takePictureMinMs = Math.min(...snapDurations);
    takePictureMaxMs = Math.max(...snapDurations);
    takePictureNote = `ok (${snapDurations.length}/10 frames)`;
  }

  // 3. Decode + Paper detection benchmark
  onProgress('Running decode + paper detector benchmark...');
  let telemetry: FullPaperAnalysisTelemetry;
  let decodeMs = 0;
  let paperDetectMs = 0;
  let paperSource: 'live_camera' | 'synthetic_fallback' = 'synthetic_fallback';

  if (lastPhoto && (lastPhoto.uri || lastPhoto.base64)) {
    paperSource = 'live_camera';
    telemetry = await analyzeCapturedPaperPhoto(
      lastPhoto,
      hooks.previewSize,
      takePictureAvgMs || 0,
      'diagnostics'
    );
    decodeMs = telemetry.stagesMs.decodeMs;
    paperDetectMs =
      telemetry.stagesMs.grayscaleMs +
      telemetry.stagesMs.blurMs +
      telemetry.stagesMs.edgeThresholdMs +
      telemetry.stagesMs.contourQuadMs;
  } else {
    const tDec0 = Date.now();
    decodeJpegBase64(DIAGNOSTIC_PROBE_JPEG_B64);
    const probeDecMs = Date.now() - tDec0;
    telemetry = await runDeskSelfTest('dark_desk', hooks.previewSize);
    decodeMs = probeDecMs;
    paperDetectMs = telemetry.stagesMs.totalMs;
  }

  // 4. SQLite write/read self-test
  onProgress('Testing SQLite write/read...');
  const sqlRes = await runSqliteSelfTest();

  // 5. App storage File write/read self-test
  onProgress('Testing app storage file write/read...');
  const fileRes = await runFileStorageSelfTest();

  const osVer = Platform.Version ? String(Platform.Version) : '';
  const platformStr = `${Platform.OS}${osVer ? `/${osVer}` : ''}`;

  return {
    timestampIso: new Date().toISOString(),
    platform: platformStr,
    appVersion: Constants.expoConfig?.version || '1.0.0',
    detectorType,
    mediaPipeBridgeStatus: mpBridge.status,
    mediaPipeLoadMs: mpBridge.loadTimeMs,
    mediaPipeError: mpBridge.error,
    cameraPermission: hooks.cameraPermissionState,
    takePictureSampleCount: snapDurations.length,
    takePictureAvgMs,
    takePictureMinMs,
    takePictureMaxMs,
    takePictureNote,
    decodeMs,
    paperDetectMs,
    totalPipeMs: telemetry.stagesMs.totalMs,
    snapshotSize: telemetry.rawSnapshotSize,
    snapshotOrientation: telemetry.orientation,
    appliedRotationDeg: telemetry.appliedRotationDeg,
    previewSize: telemetry.previewSize,
    paperSource,
    paperDetected: telemetry.detected,
    paperConfidence: telemetry.confidence,
    paperAspectRatio: telemetry.aspectRatio,
    paperFailureReason: telemetry.failureReason,
    paperFailureMessage: telemetry.failureMessage,
    sqliteTest: `${sqlRes.detail} (${sqlRes.ms}ms)`,
    fileTest: `${fileRes.detail} (${fileRes.ms}ms)`,
  };
}

/**
 * Formats diagnostics report + checklist strictly within <= 40 plain-text lines.
 * Contains zero photos, zero base64, zero file paths, and zero personal data.
 */
export function formatDiagnosticsReport(
  report: DiagnosticsReport | null,
  checklist: ChecklistState
): string {
  const mark = (v: boolean) => (v ? '[x]' : '[ ]');
  const lines: string[] = [
    'AR LOOMIS ART DIAGNOSTICS REPORT (no photos / no PII)',
    `Time: ${report ? report.timestampIso : 'not run'} | Platform: ${report ? report.platform : Platform.OS} | Ver: ${report ? report.appVersion : '1.0.0'}`,
  ];

  if (report) {
    lines.push(
      `Detector: ${report.detectorType} (bridge=${report.mediaPipeBridgeStatus}, loadMs=${report.mediaPipeLoadMs ?? 'n/a'}${report.mediaPipeError ? `, err=${report.mediaPipeError.slice(0, 48)}` : ''})`,
      `CameraPerm: ${report.cameraPermission}`,
      `takePictureAsync(x${report.takePictureSampleCount}): avg=${report.takePictureAvgMs ?? 'n/a'}ms min=${report.takePictureMinMs ?? '-'} max=${report.takePictureMaxMs ?? '-'} (${report.takePictureNote})`,
      `Timing: decode=${report.decodeMs}ms paperDetect=${report.paperDetectMs}ms totalPipe=${report.totalPipeMs}ms`,
      `Snapshot: ${report.snapshotSize.width}x${report.snapshotSize.height} orient=${report.snapshotOrientation} rot=${report.appliedRotationDeg}deg | Preview: ${Math.round(report.previewSize.width)}x${Math.round(report.previewSize.height)}`,
      `Paper(${report.paperSource}): det=${report.paperDetected} conf=${Math.round(report.paperConfidence * 100)}% ratio=${report.paperAspectRatio.toFixed(2)}`,
      `PaperReason: ${report.paperFailureReason} (${report.paperFailureMessage})`,
      `SQLiteTest: ${report.sqliteTest}`,
      `FileTest: ${report.fileTest}`
    );
  } else {
    lines.push('Self-test: NOT RUN YET (tap "Run self-test" first)');
  }

  lines.push(
    'Checklist:',
    `${mark(checklist.autoDetectWorks)} auto-detect works`,
    `${mark(checklist.manual4TapWorks)} manual 4-tap works`,
    `${mark(checklist.overlayStaysOnPaper)} overlay stays on paper`,
    `${mark(checklist.handOcclusionPaperLost)} hand-occlusion shows "Paper lost"`,
    `${mark(checklist.saveAndReloadWorks)} save and reload works`
  );

  return lines.slice(0, 40).join('\n');
}
