import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import Svg, { Polygon, Circle, Text as SvgText } from 'react-native-svg';
import {
  FullPaperAnalysisTelemetry,
  formatPaperDebugHistoryText,
  getLastPaperDebugFrames,
} from '../services/paperFrameAnalyzer';
import { WorkletPaperResult } from '../worklets/paperWorkletDetector';
import { copyPlainText } from '../utils/copyText';

interface PaperDebugOverlayProps {
  visible: boolean;
  telemetry: FullPaperAnalysisTelemetry | null;
  workletResult?: WorkletPaperResult | null;
  viewWidth: number;
  viewHeight: number;
  trackerState?: string;
  reprojErrorPx?: number | null;
  fps?: number;
  lagMs?: number;
  onRunDeskTest?: (kind: 'dark_desk' | 'light_desk') => void;
  onCopyAlignmentReport?: () => Promise<void> | void;
}

export const PaperDebugOverlay: React.FC<PaperDebugOverlayProps> = ({
  visible,
  telemetry,
  workletResult,
  viewWidth,
  viewHeight,
  trackerState,
  reprojErrorPx,
  fps,
  lagMs,
  onRunDeskTest,
  onCopyAlignmentReport,
}) => {
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  if (!visible) return null;

  const handleCopyDebug = async () => {
    const count = getLastPaperDebugFrames().length;
    const text = formatPaperDebugHistoryText();
    const res = await copyPlainText(text);
    setCopyStatus(
      res === 'failed' ? 'Copy failed' : `Copied ${count} frame(s)`
    );
    setTimeout(() => setCopyStatus(null), 2500);
  };

  const handleCopyAlign = async () => {
    if (!onCopyAlignmentReport) return;
    await onCopyAlignmentReport();
    setCopyStatus('Copied alignment report');
    setTimeout(() => setCopyStatus(null), 2500);
  };

  const fmtPts = (pts: { x: number; y: number }[]) =>
    pts.map((p) => `(${Math.round(p.x)},${Math.round(p.y)})`).join(' ');

  const workletCorners =
    workletResult && workletResult.corners.length === 8
      ? [
          { x: workletResult.corners[0], y: workletResult.corners[1] },
          { x: workletResult.corners[2], y: workletResult.corners[3] },
          { x: workletResult.corners[4], y: workletResult.corners[5] },
          { x: workletResult.corners[6], y: workletResult.corners[7] },
        ]
      : undefined;

  const corners = workletCorners || telemetry?.previewCorners;
  const polyPoints = corners
    ? corners.map((c) => `${(c.x * viewWidth).toFixed(1)},${(c.y * viewHeight).toFixed(1)}`).join(' ')
    : '';
  const cornerNames = ['TL', 'TR', 'BR', 'BL'];

  const isDetected = workletResult ? workletResult.detected : Boolean(telemetry?.detected);
  const activeConf = workletResult ? workletResult.confidence : telemetry?.confidence ?? 0;

  return (
    <View style={[styles.root, { width: viewWidth, height: viewHeight }]} pointerEvents="box-none">
      {/* Detected quad overlay directly over live preview */}
      {corners && (
        <Svg width={viewWidth} height={viewHeight} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Polygon
            points={polyPoints}
            fill="rgba(34, 197, 94, 0.14)"
            stroke="#22C55E"
            strokeWidth={2.5}
          />
          {corners.map((c, idx) => (
            <React.Fragment key={`dbg-c-${idx}`}>
              <Circle
                cx={c.x * viewWidth}
                cy={c.y * viewHeight}
                r={5.5}
                fill="#22C55E"
                stroke="#000"
                strokeWidth={1}
              />
              <SvgText
                x={c.x * viewWidth + 8}
                y={c.y * viewHeight - 6}
                fill="#22C55E"
                fontSize={11}
                fontWeight="bold"
              >
                {cornerNames[idx]}
              </SvgText>
            </React.Fragment>
          ))}
        </Svg>
      )}

      {/* Telemetry Readout Panel */}
      <View style={styles.panel} pointerEvents="box-none">
        <Text style={styles.header}>
          TRACKER DEBUG • {isDetected ? 'QUAD LOCKED' : 'NO QUAD'} {trackerState ? `(${trackerState})` : ''}
        </Text>

        {workletResult ? (
          <>
            <Text style={styles.line}>
              Source: {workletResult.source} • OpenCV: {workletResult.opencvActive ? 'JSI ON' : 'Fallback'} • LK Feats: {workletResult.featureCount}
            </Text>
            <Text style={styles.line}>
              Conf: {Math.round(activeConf * 100)}% • Ratio: {workletResult.aspectRatio.toFixed(2)} • Orient: {workletResult.orientationCode === 2 ? 'landscape' : 'portrait'}
            </Text>
            <Text style={styles.line}>
              FPS: {fps !== undefined ? fps.toFixed(1) : '-'} • Frame: {workletResult.detectMs}ms • Lost: {workletResult.lostMs}ms {workletResult.markerIds.length > 0 ? `• ArUco=[${workletResult.markerIds.join(',')}]` : ''}
            </Text>
            <Text style={styles.line}>
              ReprojErr: {reprojErrorPx !== null && reprojErrorPx !== undefined ? `${reprojErrorPx.toFixed(3)}px` : 'n/a'} • Luma: {Math.round(workletResult.meanLuma)}
            </Text>
            {workletCorners && (
              <Text style={styles.stageLine}>
                Corners(px): {fmtPts(workletCorners.map((c) => ({ x: c.x * viewWidth, y: c.y * viewHeight })))}
              </Text>
            )}
          </>
        ) : telemetry ? (
          <>
            <Text style={styles.line}>
              Raw: {telemetry.rawSnapshotSize.width}x{telemetry.rawSnapshotSize.height} (rot {telemetry.appliedRotationDeg}° {'->'} {telemetry.effectiveSize.width}x{telemetry.effectiveSize.height}) | Preview: {Math.round(telemetry.previewSize.width)}x{Math.round(telemetry.previewSize.height)}
            </Text>
            <Text style={styles.line}>
              Crop vis: X={Math.round(telemetry.visibleFractionX * 100)}% Y={Math.round(telemetry.visibleFractionY * 100)}% • Orient: {telemetry.orientation} • Ratio: {telemetry.aspectRatio.toFixed(2)}
            </Text>
            <Text style={styles.line}>
              Conf: {Math.round(telemetry.confidence * 100)}% • Strategy: {telemetry.stats?.strategyUsed || 'none'} • Luma: {telemetry.stats?.minLuma ?? '-'}-{telemetry.stats?.maxLuma ?? '-'} (avg {telemetry.stats?.meanLuma ?? '-'})
            </Text>
            <Text style={styles.line}>
              ms: snap={telemetry.stagesMs.snapMs} resize={telemetry.stagesMs.resizeMs} dec={telemetry.stagesMs.decodeMs} gray={telemetry.stagesMs.grayscaleMs} blur={telemetry.stagesMs.blurMs} edge={telemetry.stagesMs.edgeThresholdMs} quad={telemetry.stagesMs.contourQuadMs} | total={telemetry.stagesMs.totalMs}ms
              {fps !== undefined ? ` | ${fps.toFixed(1)}fps lag=${lagMs ?? 0}ms` : ''}
            </Text>
            <Text style={styles.line}>
              ReprojErr: {(reprojErrorPx ?? telemetry.reprojectionErrorMaxPx) !== null && (reprojErrorPx ?? telemetry.reprojectionErrorMaxPx) !== undefined ? `${(reprojErrorPx ?? telemetry.reprojectionErrorMaxPx)!.toFixed(3)}px (<0.5 target)` : 'n/a'}
            </Text>
            {telemetry.coordinateStages && telemetry.coordinateStages.length === 4 && (
              <>
                <Text style={styles.stageLine}>
                  SnapPx: {fmtPts(telemetry.coordinateStages.map((s) => s.snapshotPx))}
                </Text>
                <Text style={styles.stageLine}>
                  PrevPx: {fmtPts(telemetry.coordinateStages.map((s) => s.previewPx))}
                </Text>
              </>
            )}
            <Text
              style={[
                styles.reasonLine,
                { color: telemetry.detected ? '#4ADE80' : '#F87171' },
              ]}
            >
              Reason: {telemetry.detected ? 'ok (quad locked)' : `${telemetry.failureReason} — "${telemetry.failureMessage}"`}
            </Text>
          </>
        ) : (
          <Text style={styles.line}>Waiting for first camera frame...</Text>
        )}

        <View style={styles.btnRow}>
          {onRunDeskTest && (
            <>
              <TouchableOpacity style={styles.testBtn} onPress={() => onRunDeskTest('dark_desk')}>
                <Text style={styles.testBtnText}>Test Dark Desk</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.testBtn} onPress={() => onRunDeskTest('light_desk')}>
                <Text style={styles.testBtnText}>Test Light Desk</Text>
              </TouchableOpacity>
            </>
          )}
          <TouchableOpacity
            style={[styles.testBtn, styles.copyBtn]}
            onPress={handleCopyDebug}
          >
            <Text style={styles.testBtnText}>
              {copyStatus || '📋 Copy debug'}
            </Text>
          </TouchableOpacity>
          {onCopyAlignmentReport && (
            <TouchableOpacity
              style={[styles.testBtn, styles.copyBtn]}
              onPress={handleCopyAlign}
            >
              <Text style={styles.testBtnText}>Copy align</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 28,
  },
  panel: {
    position: 'absolute',
    top: 94,
    left: 10,
    right: 10,
    backgroundColor: 'rgba(10, 12, 16, 0.88)',
    borderRadius: 10,
    padding: 8,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.45)',
    gap: 2,
  },
  header: {
    color: '#4ADE80',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  line: {
    color: '#E5E7EB',
    fontSize: 9.5,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    lineHeight: 13,
  },
  stageLine: {
    color: '#93C5FD',
    fontSize: 8.5,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    lineHeight: 11.5,
  },
  reasonLine: {
    fontSize: 10,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginTop: 2,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
  },
  testBtn: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    paddingVertical: 5,
    borderRadius: 6,
    alignItems: 'center',
  },
  copyBtn: {
    backgroundColor: 'rgba(34, 197, 94, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.5)',
  },
  testBtnText: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: '700',
  },
});
