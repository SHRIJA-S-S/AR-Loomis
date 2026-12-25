import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  GestureResponderEvent,
  Platform,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import Svg, { Polygon, Circle, Line, Text as SvgText } from 'react-native-svg';
import { COLORS } from '../src/theme/colors';
import { appState, updateSession } from '../src/services/store';
import {
  computeHomography,
  computeCornerDrift,
  computeReprojectionErrorPx,
  getPaperReferenceCornersMm,
  distance,
  PaperCornerTuple,
  PaperOrientation,
} from '@forma/loomis-core';
import {
  analyzeCapturedPaperPhoto,
  FullPaperAnalysisTelemetry,
  runDeskSelfTest,
  formatPaperDebugHistoryText,
  getLastPaperDebugFrames,
} from '../src/services/paperFrameAnalyzer';
import { PaperDebugOverlay } from '../src/components/PaperDebugOverlay';
import { copyPlainText } from '../src/utils/copyText';

export default function CalibrateScreen() {
  const router = useRouter();
  const [isFocused, setIsFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, [])
  );

  const initialWindow = Dimensions.get('window');
  const [viewSize, setViewSize] = useState({
    width: initialWindow.width,
    height: initialWindow.height,
  });
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const viewWidth = viewSize.width;
  const viewHeight = viewSize.height;

  const [corners, setCorners] = useState<PaperCornerTuple>([
    ...appState.calibratedCorners,
  ]);
  const [activeCornerIdx, setActiveCornerIdx] = useState<number | null>(null);
  const [isDraggingCorner, setIsDraggingCorner] = useState(false);
  const [manualTapIndex, setManualTapIndex] = useState<number>(0);
  const [isManualTapMode, setIsManualTapMode] = useState<boolean>(false);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [driftFeedback, setDriftFeedback] = useState<string | null>(null);
  const [showDebug, setShowDebug] = useState<boolean>(false);
  const [paperTelemetry, setPaperTelemetry] = useState<FullPaperAnalysisTelemetry | null>(null);
  const [autoFallbackPrompted, setAutoFallbackPrompted] = useState<boolean>(false);

  const firstFailTimestampRef = useRef<number | null>(null);
  const isBusyRef = useRef(false);
  const cornerLabels = ['TL (1)', 'TR (2)', 'BR (3)', 'BL (4)'];

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      requestPermission().catch(() => {});
    }
  }, [permission?.granted]);

  // Core frame scan using downscaled JPEG + coordinate mapping + PixelPaperDetector
  const scanOneFrame = useCallback(
    async (manualTrigger = false) => {
      if (isBusyRef.current) return;
      if (!isFocused || !cameraRef.current || !permission?.granted) {
        if (manualTrigger) {
          setDriftFeedback(
            Platform.OS === 'web'
              ? 'Live camera unavailable on web — drag corners with magnifier or tap Manual 4-Tap.'
              : 'Camera permission needed — drag corners or enable camera.'
          );
        }
        return;
      }

      isBusyRef.current = true;
      if (manualTrigger) setIsScanning(true);

      try {
        const tSnap0 = Date.now();
        const photo = await cameraRef.current.takePictureAsync({
          quality: 0.25,
          skipProcessing: true,
          shutterSound: false,
          exif: true,
        });
        const snapMs = Date.now() - tSnap0;

        if (!photo) return;
        const analysis = await analyzeCapturedPaperPhoto(
          photo,
          { width: viewWidth, height: viewHeight },
          snapMs,
          'calibrate'
        );
        setPaperTelemetry(analysis);

        if (analysis.detected && analysis.previewCorners) {
          firstFailTimestampRef.current = null;
          setAutoFallbackPrompted(false);
          setCorners(analysis.previewCorners);
          updateSession({
            lastPaperConfidence: analysis.confidence,
            lastPaperAspectRatio: analysis.aspectRatio,
          });
          setDriftFeedback(
            `✓ A4 ${analysis.orientation} quad (${Math.round(analysis.confidence * 100)}% conf, ${analysis.stagesMs.totalMs}ms)`
          );
        } else {
          // Track continuous failure duration -> auto-prompt Manual 4-Tap after ~3s
          if (firstFailTimestampRef.current === null) {
            firstFailTimestampRef.current = Date.now();
          }
          const failElapsed = Date.now() - firstFailTimestampRef.current;
          setDriftFeedback(
            `Auto-detect (${analysis.failureMessage}) — drag corners or use 4-Tap`
          );

          if (failElapsed >= 3000 && !autoFallbackPrompted && !isManualTapMode) {
            setAutoFallbackPrompted(true);
            setIsManualTapMode(true);
            setManualTapIndex(0);
            setDriftFeedback(
              `Auto-detect timed out after 3s (${analysis.failureMessage}). Tap the 4 paper corners (TL → TR → BR → BL), then drag with magnifier.`
            );
          }
        }
      } catch (err: any) {
        setDriftFeedback(`Scan notice: ${err?.message || 'Use Manual 4-Tap to align corners.'}`);
      } finally {
        if (manualTrigger) setIsScanning(false);
        isBusyRef.current = false;
      }
    },
    [isFocused, permission?.granted, viewWidth, viewHeight, autoFallbackPrompted, isManualTapMode]
  );

  // Automatic background paper scan during calibration (pauses once manual 4-tap or corner dragging is active)
  useEffect(() => {
    if (!isFocused || !permission?.granted || isManualTapMode || isDraggingCorner || autoFallbackPrompted) {
      return;
    }
    const timer = setInterval(() => {
      scanOneFrame(false);
    }, 650);
    return () => clearInterval(timer);
  }, [isFocused, permission?.granted, isManualTapMode, isDraggingCorner, autoFallbackPrompted, scanOneFrame]);

  const handleAutoDetectPaper = () => {
    firstFailTimestampRef.current = null;
    setAutoFallbackPrompted(false);
    setIsManualTapMode(false);
    scanOneFrame(true);
  };

  const handleRunDeskSelfTest = async (kind: 'dark_desk' | 'light_desk') => {
    const res = await runDeskSelfTest(kind, { width: viewWidth, height: viewHeight });
    setPaperTelemetry(res);
    if (res.detected && res.previewCorners) {
      setCorners(res.previewCorners);
      setDriftFeedback(
        `Self-test (${kind}): ✓ ${Math.round(res.confidence * 100)}% conf in ${res.stagesMs.totalMs}ms`
      );
    } else {
      setDriftFeedback(`Self-test (${kind}): ${res.failureMessage}`);
    }
  };

  // Draggable corner handles & 4-tap calibration responder
  const updateDraggedCorner = (locationX: number, locationY: number, idx: number) => {
    const normX = Math.max(0.03, Math.min(0.97, locationX / viewWidth));
    const normY = Math.max(0.03, Math.min(0.97, locationY / viewHeight));
    setCorners((prev) => {
      const next = [...prev] as PaperCornerTuple;
      next[idx] = { x: normX, y: normY };
      return next;
    });
  };

  const handleResponderGrant = (e: GestureResponderEvent) => {
    const { locationX, locationY } = e.nativeEvent;
    const normX = Math.max(0.03, Math.min(0.97, locationX / viewWidth));
    const normY = Math.max(0.03, Math.min(0.97, locationY / viewHeight));

    if (isManualTapMode) {
      const nextCorners = [...corners] as PaperCornerTuple;
      nextCorners[manualTapIndex] = { x: normX, y: normY };
      setCorners(nextCorners);
      setActiveCornerIdx(manualTapIndex);
      setIsDraggingCorner(true);
      return;
    }

    // Grab nearest corner handle within 72px radius
    let closestIdx = 0;
    let minDist = Infinity;
    corners.forEach((c, idx) => {
      const dx = c.x * viewWidth - locationX;
      const dy = c.y * viewHeight - locationY;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < minDist) {
        minDist = d;
        closestIdx = idx;
      }
    });

    if (minDist < 72) {
      setActiveCornerIdx(closestIdx);
      setIsDraggingCorner(true);
      updateDraggedCorner(locationX, locationY, closestIdx);
    }
  };

  const handleResponderMove = (e: GestureResponderEvent) => {
    if (!isDraggingCorner || activeCornerIdx === null) return;
    const { locationX, locationY } = e.nativeEvent;
    updateDraggedCorner(locationX, locationY, activeCornerIdx);
  };

  const handleResponderRelease = () => {
    if (isManualTapMode && isDraggingCorner) {
      if (manualTapIndex < 3) {
        setManualTapIndex(manualTapIndex + 1);
      } else {
        setIsManualTapMode(false);
        setManualTapIndex(0);
        setDriftFeedback('✓ All 4 corners placed manually. Drag any corner to refine, then tap Lock Calibration.');
      }
    }
    setIsDraggingCorner(false);
  };

  const [paperOrientPreset, setPaperOrientPreset] = useState<'portrait' | 'landscape'>(
    appState.paperOrientation || 'portrait'
  );

  const handleResetToAuto = () => {
    const nextOrient = paperOrientPreset === 'portrait' ? 'landscape' : 'portrait';
    setPaperOrientPreset(nextOrient);
    const autoCorners: PaperCornerTuple =
      nextOrient === 'portrait'
        ? [
            { x: 0.16, y: 0.21 },
            { x: 0.84, y: 0.21 },
            { x: 0.86, y: 0.74 },
            { x: 0.14, y: 0.74 },
          ]
        : [
            { x: 0.10, y: 0.25 },
            { x: 0.90, y: 0.25 },
            { x: 0.92, y: 0.65 },
            { x: 0.08, y: 0.65 },
          ];
    setCorners(autoCorners);
    setIsManualTapMode(false);
    setAutoFallbackPrompted(false);
    setManualTapIndex(0);
    setDriftFeedback(`Reset to centered ${nextOrient} A4 boundary.`);
  };

  const handleSimulateSmallShift = () => {
    const shifted = corners.map((c) => ({ x: c.x + 0.015, y: c.y - 0.01 })) as PaperCornerTuple;
    const drift = computeCornerDrift(corners, shifted);
    setDriftFeedback(`Small shift tested: ${(drift.maxDisplacement * 100).toFixed(1)}% shift (within tolerance).`);
    updateSession({ liveCorners: shifted, isDrifting: drift.isDrifting });
  };

  const handleSimulateLargeShift = () => {
    const shifted = [
      { x: corners[0].x + 0.08, y: corners[0].y },
      corners[1],
      corners[2],
      corners[3],
    ] as PaperCornerTuple;
    const drift = computeCornerDrift(corners, shifted);
    setDriftFeedback(`Large shift tested: ${(drift.maxDisplacement * 100).toFixed(1)}% shift (Drift alert fires!).`);
    updateSession({ liveCorners: shifted, isDrifting: drift.isDrifting });
  };

  const handleCopyDebugHistory = async () => {
    const count = getLastPaperDebugFrames().length;
    const res = await copyPlainText(formatPaperDebugHistoryText());
    setDriftFeedback(
      res === 'failed'
        ? 'Could not access clipboard'
        : `Copied ${count} debug frame(s) to clipboard.`
    );
  };

  const handleConfirmCalibration = () => {
    const pxCorners = corners.map((c) => ({
      x: c.x * viewWidth,
      y: c.y * viewHeight,
    })) as PaperCornerTuple;
    const avgPxW = (distance(pxCorners[0], pxCorners[1]) + distance(pxCorners[3], pxCorners[2])) / 2;
    const avgPxH = (distance(pxCorners[0], pxCorners[3]) + distance(pxCorners[1], pxCorners[2])) / 2;
    const detectedOrientation: PaperOrientation =
      paperTelemetry?.detected && (paperTelemetry.orientation === 'portrait' || paperTelemetry.orientation === 'landscape')
        ? paperTelemetry.orientation
        : avgPxW > avgPxH * 1.05
        ? 'landscape'
        : 'portrait';

    const srcMm = getPaperReferenceCornersMm(detectedOrientation);
    const H = computeHomography(srcMm, corners);
    if (!H) {
      setDriftFeedback('Invalid quadrilateral (collinear corners). Please separate corner handles.');
      return;
    }

    const hPx = computeHomography(srcMm, pxCorners);
    const reproj = hPx ? computeReprojectionErrorPx(srcMm, pxCorners, hPx) : null;

    updateSession({
      calibratedCorners: corners.map((c) => ({ ...c })) as PaperCornerTuple,
      liveCorners: corners.map((c) => ({ ...c })) as PaperCornerTuple,
      paperOrientation: detectedOrientation,
      homography: H,
      reprojectionErrorMaxPx: reproj ? reproj.maxPx : 0,
      isDrifting: false,
      isLocked: false,
    });

    router.push('/ar-canvas');
  };

  const screenCorners = corners.map((c) => ({
    x: c.x * viewWidth,
    y: c.y * viewHeight,
  }));
  const polygonPoints = screenCorners.map((c) => `${c.x},${c.y}`).join(' ');

  const activeDragCorner =
    isDraggingCorner && activeCornerIdx !== null ? corners[activeCornerIdx] : null;
  const activeScreenCorner =
    isDraggingCorner && activeCornerIdx !== null ? screenCorners[activeCornerIdx] : null;

  return (
    <View style={styles.container}>
      {/* Full-screen Live Camera Viewfinder matching AR Canvas 1:1 + Interactive Drag Responder */}
      <View
        style={styles.cameraView}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          if (width > 0 && height > 0 && (Math.abs(width - viewWidth) > 1 || Math.abs(height - viewHeight) > 1)) {
            setViewSize({ width, height });
          }
        }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={handleResponderGrant}
        onResponderMove={handleResponderMove}
        onResponderRelease={handleResponderRelease}
      >
        {isFocused && permission?.granted ? (
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="back"
            autofocus="off"
            animateShutter={false}
          />
        ) : (
          <View style={styles.deskBackdrop}>
            <View style={styles.deskGridLineH} />
            <View style={styles.deskGridLineV} />
            <Text style={styles.cameraWatermark}>
              {Platform.OS === 'web'
                ? 'DESK VIEWPORT • ALIGN A4 PAPER BOUNDS'
                : 'CAMERA PERMISSION REQUIRED • TAP TO ENABLE'}
            </Text>
            {!permission?.granted && Platform.OS !== 'web' && (
              <TouchableOpacity
                style={styles.enableCamBtn}
                onPress={() => {
                  if (permission && !permission.canAskAgain) {
                    Linking.openSettings();
                  } else {
                    requestPermission();
                  }
                }}
              >
                <Text style={styles.enableCamBtnText}>
                  {permission && !permission.canAskAgain ? '⚙️ Open Settings' : '📷 Enable Camera'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Paper quad polygon & draggable corner handles */}
        <Svg width={viewWidth} height={viewHeight} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Polygon
            points={polygonPoints}
            fill="rgba(255, 255, 255, 0.16)"
            stroke={COLORS.accent}
            strokeWidth={3}
          />
          <Line
            x1={screenCorners[0].x}
            y1={screenCorners[0].y}
            x2={screenCorners[2].x}
            y2={screenCorners[2].y}
            stroke="rgba(217, 107, 67, 0.4)"
            strokeWidth={1}
            strokeDasharray="4, 4"
          />
          <Line
            x1={screenCorners[1].x}
            y1={screenCorners[1].y}
            x2={screenCorners[3].x}
            y2={screenCorners[3].y}
            stroke="rgba(217, 107, 67, 0.4)"
            strokeWidth={1}
            strokeDasharray="4, 4"
          />
          {screenCorners.map((c, idx) => (
            <React.Fragment key={`corner-ui-${idx}`}>
              <Circle
                cx={c.x}
                cy={c.y}
                r={idx === activeCornerIdx ? 22 : 18}
                fill="rgba(217, 107, 67, 0.28)"
              />
              <Circle
                cx={c.x}
                cy={c.y}
                r={9}
                fill={idx === activeCornerIdx ? '#FFF' : COLORS.accent}
                stroke="#FFF"
                strokeWidth={2}
              />
              <SvgText
                x={c.x + 14}
                y={c.y - 10}
                fill="#FFF"
                fontSize={12}
                fontWeight="bold"
              >
                {cornerLabels[idx]}
              </SvgText>
            </React.Fragment>
          ))}
        </Svg>

        {/* Precision Magnifier Loupe during corner drag / 4-tap placement */}
        {activeDragCorner && activeScreenCorner && activeCornerIdx !== null && (
          <View
            pointerEvents="none"
            style={[
              styles.magnifierLoupe,
              {
                left: activeDragCorner.x > 0.5 ? 16 : undefined,
                right: activeDragCorner.x <= 0.5 ? 16 : undefined,
              },
            ]}
          >
            <Svg width={104} height={104}>
              {/* Magnified 2.5x neighborhood around the dragged corner */}
              <Line x1={52} y1={0} x2={52} y2={104} stroke="rgba(255,255,255,0.35)" strokeWidth={1} />
              <Line x1={0} y1={52} x2={104} y2={52} stroke="rgba(255,255,255,0.35)" strokeWidth={1} />
              {screenCorners.map((nbr, nIdx) => {
                if (nIdx === activeCornerIdx) return null;
                const prevIdx = (activeCornerIdx + 3) % 4;
                const nextIdx = (activeCornerIdx + 1) % 4;
                if (nIdx !== prevIdx && nIdx !== nextIdx) return null;
                const dx = (nbr.x - activeScreenCorner.x) * 2.5;
                const dy = (nbr.y - activeScreenCorner.y) * 2.5;
                return (
                  <Line
                    key={`mag-edge-${nIdx}`}
                    x1={52}
                    y1={52}
                    x2={52 + dx}
                    y2={52 + dy}
                    stroke={COLORS.accent}
                    strokeWidth={3}
                  />
                );
              })}
              <Circle cx={52} cy={52} r={8} fill="none" stroke="#22C55E" strokeWidth={2} />
              <Circle cx={52} cy={52} r={2} fill="#22C55E" />
            </Svg>
            <Text style={styles.magnifierLabel}>
              {cornerLabels[activeCornerIdx]} • {Math.round(activeDragCorner.x * 100)}%,{Math.round(activeDragCorner.y * 100)}%
            </Text>
          </View>
        )}

        {/* Toggleable Paper Debug Overlay (Item 1) */}
        <PaperDebugOverlay
          visible={showDebug}
          telemetry={paperTelemetry}
          viewWidth={viewWidth}
          viewHeight={viewHeight}
          onRunDeskTest={handleRunDeskSelfTest}
        />

        {/* Top Header Floating Controls */}
        <View style={styles.overlayHeader}>
          <TouchableOpacity style={styles.headerBtn} onPress={() => router.back()}>
            <Text style={styles.headerBtnText}>← Back</Text>
          </TouchableOpacity>
          <View style={styles.guidePill}>
            <Text style={styles.guidePillText}>
              {isScanning
                ? 'Scanning...'
                : isManualTapMode
                ? `Tap Corner ${manualTapIndex + 1} (${cornerLabels[manualTapIndex]})`
                : 'A4 Calibrate'}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <TouchableOpacity
              style={[styles.headerBtn, showDebug && { backgroundColor: '#15803D' }]}
              onPress={() => setShowDebug(!showDebug)}
            >
              <Text style={styles.headerBtnText}>🐞</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.headerBtn, { backgroundColor: COLORS.accent }]}
              onPress={handleAutoDetectPaper}
              disabled={isScanning}
            >
              {isScanning ? (
                <ActivityIndicator size="small" color="#FFF" />
              ) : (
                <Text style={styles.headerBtnText}>⚡ Scan</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Instructions banner */}
        <View style={styles.bannerContainer} pointerEvents="none">
          <Text style={styles.bannerText}>
            {isManualTapMode
              ? `Manual 4-Tap: Tap corner ${cornerLabels[manualTapIndex]} on your physical A4 paper.`
              : 'Drag corner handles (with magnifier) or tap ⚡ Scan to align A4 paper.'}
          </Text>
          {driftFeedback && <Text style={styles.driftFeedbackText}>{driftFeedback}</Text>}
        </View>

        {/* Floating Corner Alignment Controls & Confirm Bar (keeps CameraView full-screen 1:1 with AR Canvas) */}
        <View style={styles.bottomDock} pointerEvents="box-none">
          <View style={styles.manualActionsBar}>
            <TouchableOpacity
              style={[styles.manualModeBtn, isManualTapMode && styles.manualModeBtnActive]}
              onPress={() => {
                setIsManualTapMode(!isManualTapMode);
                setManualTapIndex(0);
              }}
            >
              <Text style={styles.manualModeBtnText}>
                {isManualTapMode ? 'Cancel 4-Tap' : 'Manual 4-Tap'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.resetBtn} onPress={handleResetToAuto}>
              <Text style={styles.resetBtnText} numberOfLines={1}>
                {paperOrientPreset === 'portrait' ? 'A4 Land' : 'A4 Port'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.testShiftBtn} onPress={handleCopyDebugHistory}>
              <Text style={styles.testShiftText} numberOfLines={1}>Copy debug</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.testShiftBtn} onPress={handleSimulateLargeShift}>
              <Text style={styles.testShiftText} numberOfLines={1}>Shift &gt;5%</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.confirmBtn} onPress={handleConfirmCalibration}>
            <Text style={styles.confirmBtnText}>Lock Calibration & Launch AR Canvas →</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1E1E22' },
  cameraView: { flex: 1, position: 'relative', backgroundColor: '#2A2A30', overflow: 'hidden' },
  deskBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#25252B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deskGridLineH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  deskGridLineV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  cameraWatermark: {
    color: 'rgba(255, 255, 255, 0.25)',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 2,
    textAlign: 'center',
  },
  enableCamBtn: {
    marginTop: 14,
    backgroundColor: COLORS.accent,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 20,
  },
  enableCamBtnText: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  magnifierLoupe: {
    position: 'absolute',
    top: 96,
    width: 108,
    backgroundColor: 'rgba(12, 12, 16, 0.92)',
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#22C55E',
    overflow: 'hidden',
    alignItems: 'center',
    zIndex: 35,
  },
  magnifierLabel: {
    color: '#4ADE80',
    fontSize: 9,
    fontWeight: '700',
    paddingVertical: 3,
    backgroundColor: 'rgba(0,0,0,0.8)',
    width: '100%',
    textAlign: 'center',
  },
  overlayHeader: {
    position: 'absolute',
    top: 44,
    left: 14,
    right: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 30,
  },
  headerBtn: {
    backgroundColor: 'rgba(20, 20, 22, 0.78)',
    paddingVertical: 8,
    paddingHorizontal: 11,
    borderRadius: 18,
  },
  headerBtnText: { color: '#FFF', fontSize: 12, fontWeight: '600' },
  guidePill: {
    backgroundColor: 'rgba(217, 107, 67, 0.92)',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
  },
  guidePillText: { color: '#FFF', fontSize: 11, fontWeight: '700' },
  bannerContainer: {
    position: 'absolute',
    top: 88,
    left: 14,
    right: 14,
    backgroundColor: 'rgba(20, 20, 22, 0.78)',
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  bannerText: { color: '#FFF', fontSize: 11, textAlign: 'center', lineHeight: 15 },
  driftFeedbackText: {
    color: '#4ADE80',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 3,
  },
  bottomDock: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(18, 18, 22, 0.88)',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 16,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
  },
  manualActionsBar: {
    flexDirection: 'row',
    gap: 6,
  },
  manualModeBtn: {
    flex: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  manualModeBtnActive: { backgroundColor: COLORS.accent },
  manualModeBtnText: { color: '#FFF', fontSize: 11, fontWeight: '600' },
  resetBtn: {
    flex: 1.2,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  resetBtnText: { color: '#FFF', fontSize: 11, fontWeight: '600' },
  testShiftBtn: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  testShiftText: { color: '#FFF', fontSize: 11, fontWeight: '600' },
  bottomBar: {
    height: 90,
    backgroundColor: '#18181C',
    paddingHorizontal: 20,
    justifyContent: 'center',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
  },
  confirmBtn: {
    height: 52,
    backgroundColor: COLORS.accent,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: { color: '#FFF', fontSize: 15, fontWeight: '700' },
});
