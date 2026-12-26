import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  Platform,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useKeepAwake } from 'expo-keep-awake';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useSharedValue } from 'react-native-reanimated';
import { COLORS } from '../src/theme/colors';
import { HomographyPaperOverlay } from '../src/components/HomographyPaperOverlay';
import { DriftAlertBanner } from '../src/components/DriftAlertBanner';
import { PaperDebugOverlay } from '../src/components/PaperDebugOverlay';
import { ArucoMarkerGuideModal } from '../src/components/ArucoMarkerGuideModal';
import { StateHudBar } from '../src/components/ui/StateHudBar';
import {
  VisionCameraPaperTracker,
  isVisionCameraRealtimeAvailable,
} from '../src/components/VisionCameraPaperTracker';
import { WorkletPaperResult } from '../src/worklets/paperWorkletDetector';
import {
  appState,
  updateSession,
  subscribe,
  OverlayColor,
} from '../src/services/store';
import { saveDrawing } from '../src/services/db';
import {
  analyzeCapturedPaperPhoto,
  FullPaperAnalysisTelemetry,
  runDeskSelfTest,
  formatPaperDebugHistoryText,
  formatAlignmentReportText,
  getLastPaperDebugFrames,
} from '../src/services/paperFrameAnalyzer';
import { copyPlainText } from '../src/utils/copyText';
import {
  buildLandmarkOutlineLayers,
  extractEdgeLayers,
  getActiveSteps,
  getPreviousFadedLayers,
  StepLayer,
  Step,
  ARTrackingState,
  ARTrackingStateMachine,
  PaperCornerTuple,
  PaperOrientation,
} from '@forma/loomis-core';

export default function ARCanvasScreen() {
  useKeepAwake();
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
  const screenWidth = viewSize.width;
  const screenHeight = viewSize.height;
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [opacity, setOpacity] = useState(appState.overlayOpacity);
  const [strokeScale, setStrokeScale] = useState(appState.strokeScale);
  const [color, setColor] = useState<OverlayColor>(appState.overlayColor);
  const [isFlipped, setIsFlipped] = useState(appState.isFlipped);
  const [showGrid, setShowGrid] = useState(appState.showGrid);
  // Follow paper continuously by default (Kalman + OpenCV + LK optical flow + gyro); Lock is optional for tripods
  const [isLocked, setIsLocked] = useState(appState.isLocked);
  const [markerMode, setMarkerMode] = useState(appState.markerMode);
  const [showMarkerGuide, setShowMarkerGuide] = useState(false);
  const [currentStepIndex, setCurrentStepIndex] = useState(appState.currentStepIndex);
  const [isDrifting, setIsDrifting] = useState(appState.isDrifting);
  const [isSavedFeedback, setIsSavedFeedback] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showControlsMenu, setShowControlsMenu] = useState(true);
  const [detectorUsed, setDetectorUsed] = useState(appState.detectorUsed);

  // AR Trace Positioning & Detail (paper-mm space)
  const [overlayScale, setOverlayScale] = useState(appState.overlayScale);
  const [nudgeXMm, setNudgeXMm] = useState(appState.nudgeXMm);
  const [nudgeYMm, setNudgeYMm] = useState(appState.nudgeYMm);
  const [paperOrientation, setPaperOrientation] = useState<PaperOrientation>(appState.paperOrientation);
  const [edgeDetail, setEdgeDetail] = useState(appState.edgeDetail);
  const [showAlignmentPattern, setShowAlignmentPattern] = useState(appState.showAlignmentPattern);

  // Phase A/B State Machine, Lag/FPS, Autofocus & Debug Telemetry
  const [arState, setArState] = useState<ARTrackingState>(appState.isLocked ? 'LOCKED' : 'TRACKING');
  const [isTrackingChecking, setIsTrackingChecking] = useState(false);
  const [reprojErrorPx, setReprojErrorPx] = useState<number | null>(appState.reprojectionErrorMaxPx ?? null);
  const [lagMs, setLagMs] = useState<number>(0);
  const [fps, setFps] = useState<number>(0);
  const [showTripodTip, setShowTripodTip] = useState(true);
  const [afLocked, setAfLocked] = useState(true);
  const [showPaperDebug, setShowPaperDebug] = useState(false);
  const [paperTelemetry, setPaperTelemetry] = useState<FullPaperAnalysisTelemetry | null>(null);
  const [workletTelemetry, setWorkletTelemetry] = useState<WorkletPaperResult | null>(null);
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const [useWorkletRealtime] = useState<boolean>(() => isVisionCameraRealtimeAvailable());

  const sharedCornersSV = useSharedValue<number[]>([]);
  const sharedHomographySV = useSharedValue<number[]>([]);
  const stateMachineRef = useRef(
    new ARTrackingStateMachine({
      consistentFramesRequired: 2,
      maxLostFrames: 3,
      lossTimeoutMs: 2000,
      minConfidence: 0.72,
      smoothingMode: 'kalman',
      smoothingAlpha: 0.35,
      outlierJumpRatio: 0.18,
      lockedDriftRatio: 0.07,
    })
  );
  const lastFrameTimestampRef = useRef<number | null>(null);
  const isProcessingFrameRef = useRef(false);

  // Lock screen orientation to Portrait while AR Canvas is active
  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (isFocused) {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => { });
    }
    return () => {
      ScreenOrientation.unlockAsync().catch(() => { });
    };
  }, [isFocused]);

  useEffect(() => {
    let isMounted = true;
    const initRes = stateMachineRef.current.setCalibration(
      appState.calibratedCorners,
      appState.paperOrientation,
      appState.isLocked,
      { width: screenWidth, height: screenHeight }
    );
    setArState(initRes.state);
    if (initRes.reprojectionErrorPx) {
      setReprojErrorPx(initRes.reprojectionErrorPx.maxPx);
    }

    const unsub = subscribe(() => {
      if (!isMounted) return;
      setOpacity(appState.overlayOpacity);
      setStrokeScale(appState.strokeScale);
      setColor(appState.overlayColor);
      setIsFlipped(appState.isFlipped);
      setShowGrid(appState.showGrid);
      setShowAlignmentPattern(appState.showAlignmentPattern);
      setCurrentStepIndex(appState.currentStepIndex);
      setIsDrifting(appState.isDrifting);
      setOverlayScale(appState.overlayScale);
      setNudgeXMm(appState.nudgeXMm);
      setNudgeYMm(appState.nudgeYMm);
      setPaperOrientation(appState.paperOrientation);
      setEdgeDetail(appState.edgeDetail);
      setDetectorUsed(appState.detectorUsed);
    });
    return () => {
      isMounted = false;
      unsub();
    };
  }, []);

  const recordLoopRate = (currentLagMs: number) => {
    const now = Date.now();
    if (lastFrameTimestampRef.current !== null) {
      const dt = Math.max(16, now - lastFrameTimestampRef.current);
      const instFps = Math.min(60, 1000 / dt);
      setFps((prev) => (prev > 0 ? prev * 0.7 + instFps * 0.3 : instFps));
    }
    lastFrameTimestampRef.current = now;
    setLagMs(currentLagMs);
  };

  // Phase B real-time Worklet callback (25-30 fps when running in Dev Client)
  const handleWorkletFrame = useCallback(
    (res: WorkletPaperResult) => {
      recordLoopRate(res.detectMs);
      setWorkletTelemetry(res);
      const detCorners: PaperCornerTuple | null =
        res.detected && res.corners.length === 8
          ? [
            { x: res.corners[0], y: res.corners[1] },
            { x: res.corners[2], y: res.corners[3] },
            { x: res.corners[4], y: res.corners[5] },
            { x: res.corners[6], y: res.corners[7] },
          ]
          : null;

      const orient: PaperOrientation =
        res.orientationCode === 2 ? 'landscape' : 'portrait';

      const smOut = stateMachineRef.current.processFrame(
        {
          detected: res.detected,
          corners: detCorners,
          confidence: res.confidence,
          aspectRatio: res.aspectRatio,
          orientation: res.detected ? orient : 'none',
        },
        { width: screenWidth, height: screenHeight }
      );

      // Respect worklet's continuous 2000ms loss hold timer directly
      if (!isLocked && res.isLost) {
        setArState('LOST');
      } else {
        setArState(smOut.state);
      }
      if (smOut.reprojectionErrorPx) {
        setReprojErrorPx(smOut.reprojectionErrorPx.maxPx);
      }

      // Only show drift alert in explicit LOCKED (tripod) state
      if (smOut.state === 'LOCKED') {
        if (smOut.isDrifting) {
          setIsDrifting(true);
          updateSession({ isDrifting: true });
        }
      } else {
        if (isDrifting) {
          setIsDrifting(false);
          updateSession({ isDrifting: false });
        }
        if (smOut.isUpdated && smOut.corners && smOut.homography) {
          setPaperOrientation(smOut.orientation);
          updateSession({
            liveCorners: smOut.corners,
            paperOrientation: smOut.orientation,
            homography: smOut.homography,
            lastPaperConfidence: res.confidence,
            lastPaperAspectRatio: res.aspectRatio,
            reprojectionErrorMaxPx: smOut.reprojectionErrorPx?.maxPx ?? 0,
          });
        }
      }
    },
    [screenWidth, screenHeight, isDrifting, isLocked]
  );

  // Slow mode (Expo Go) snapshot paper tracking cycle -> feeds identical ARTrackingStateMachine
  const checkPaperTracking = async () => {
    if (
      useWorkletRealtime ||
      !isFocused ||
      !cameraRef.current ||
      !permission?.granted ||
      isProcessingFrameRef.current
    ) {
      return;
    }
    isProcessingFrameRef.current = true;
    setIsTrackingChecking(true);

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
        { width: screenWidth, height: screenHeight },
        snapMs,
        'ar-canvas'
      );
      setPaperTelemetry(analysis);
      recordLoopRate(analysis.stagesMs.totalMs);

      const smOut = stateMachineRef.current.processFrame(
        {
          detected: analysis.detected,
          corners: analysis.previewCorners,
          confidence: analysis.confidence,
          aspectRatio: analysis.aspectRatio,
          orientation: analysis.orientation,
        },
        { width: screenWidth, height: screenHeight }
      );

      setArState(smOut.state);
      if (smOut.reprojectionErrorPx) {
        setReprojErrorPx(smOut.reprojectionErrorPx.maxPx);
      }

      if (smOut.state === 'LOCKED') {
        setIsDrifting(smOut.isDrifting);
        updateSession({ isDrifting: smOut.isDrifting });
      } else {
        setIsDrifting(false);
        if (smOut.isUpdated && smOut.corners && smOut.homography) {
          setPaperOrientation(smOut.orientation);
          updateSession({
            isDrifting: false,
            liveCorners: smOut.corners,
            paperOrientation: smOut.orientation,
            homography: smOut.homography,
            lastPaperConfidence: analysis.confidence,
            lastPaperAspectRatio: analysis.aspectRatio,
            reprojectionErrorMaxPx: smOut.reprojectionErrorPx?.maxPx ?? 0,
          });
        }
      }
    } catch {
      // Non-fatal frame capture timing; homography remains locked untouched
    } finally {
      setIsTrackingChecking(false);
      isProcessingFrameRef.current = false;
    }
  };

  // Throttled ~2 fps snapshot loop for Slow Mode (Expo Go) when tracking OR debug HUD open
  useEffect(() => {
    let isMounted = true;
    if (useWorkletRealtime || !isFocused || !permission?.granted || (isLocked && !showPaperDebug)) return;

    const interval = setInterval(() => {
      if (isMounted) {
        checkPaperTracking();
      }
    }, 500);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [useWorkletRealtime, isFocused, isLocked, showPaperDebug, permission?.granted]);

  const handleRunDeskSelfTest = async (kind: 'dark_desk' | 'light_desk') => {
    const res = await runDeskSelfTest(kind, { width: screenWidth, height: screenHeight });
    setPaperTelemetry(res);
    setLagMs(res.stagesMs.totalMs);
    if (res.reprojectionErrorMaxPx !== undefined && res.reprojectionErrorMaxPx !== null) {
      setReprojErrorPx(res.reprojectionErrorMaxPx);
    }
  };

  const handleCopyDebugHistory = async () => {
    const count = getLastPaperDebugFrames().length;
    const res = await copyPlainText(formatPaperDebugHistoryText());
    setCopyToast(
      res === 'failed' ? 'Clipboard failed' : `✓ Copied ${count} debug frame(s)`
    );
    setTimeout(() => setCopyToast(null), 2500);
  };

  const handleCopyAlignmentReport = async () => {
    const text = formatAlignmentReportText({
      state: arState,
      transitions: stateMachineRef.current.getTransitions(),
      fps,
      lagMs,
      reprojMaxPx: reprojErrorPx,
      realtimeMode: useWorkletRealtime,
      orientation: paperOrientation,
      telemetry: paperTelemetry,
    });
    const res = await copyPlainText(text);
    setCopyToast(
      res === 'failed' ? 'Clipboard failed' : '✓ Copied alignment report'
    );
    setTimeout(() => setCopyToast(null), 2500);
  };

  // Determine active & previous-faded layers to render (supports dynamic 18-step pipeline & Any Subject)
  const dynamicSteps: Step[] =
    appState.subjectType === 'any' && appState.anySubjectSteps.length > 0
      ? appState.anySubjectSteps
      : getActiveSteps(appState.drawingSteps);
  const activeStepCount = Math.max(1, dynamicSteps.length);
  const safeStepIdx = Math.max(0, Math.min(activeStepCount - 1, currentStepIndex));
  const currentDynamicStep = dynamicSteps[safeStepIdx];

  let activeLayers: StepLayer[] = [];
  let fadedLayers: StepLayer[] = [];
  const activeColorHex =
    color === 'cyan' ? '#00E5FF' : color === 'black' ? '#222222' : '#D96B43';

  if (appState.subjectType === 'any' && appState.anySubjectSteps.length > 0) {
    activeLayers = currentDynamicStep ? currentDynamicStep.layers : [];
    fadedLayers = getPreviousFadedLayers(dynamicSteps, safeStepIdx);
  } else if (appState.mode === 'loomis') {
    activeLayers = currentDynamicStep ? currentDynamicStep.layers : [];
    fadedLayers = getPreviousFadedLayers(dynamicSteps, safeStepIdx);
  } else if (appState.mode === 'edge') {
    if (appState.decodedImage) {
      activeLayers = extractEdgeLayers(appState.decodedImage, {
        detail: edgeDetail,
        strokeColor: activeColorHex,
      });
    } else {
      activeLayers = buildLandmarkOutlineLayers(appState.landmarks, edgeDetail);
    }
  } else {
    const stepLayers = currentDynamicStep ? currentDynamicStep.layers : [];
    const edge = appState.decodedImage
      ? extractEdgeLayers(appState.decodedImage, {
        detail: edgeDetail,
        strokeColor: activeColorHex,
      })
      : buildLandmarkOutlineLayers(appState.landmarks, edgeDetail);
    activeLayers = [...stepLayers, ...edge];
    fadedLayers = getPreviousFadedLayers(dynamicSteps, safeStepIdx);
  }

  const handleToggleLock = () => {
    const nextLocked = !isLocked;
    setIsLocked(nextLocked);
    if (nextLocked) {
      stateMachineRef.current.lock();
    } else {
      stateMachineRef.current.followPaper();
      setIsDrifting(false);
      updateSession({ isDrifting: false });
    }
    setArState(stateMachineRef.current.getState());
    updateSession({ isLocked: nextLocked });
  };

  const handleToggleFlip = () => {
    const next = !isFlipped;
    setIsFlipped(next);
    updateSession({ isFlipped: next });
  };

  const handleToggleGrid = () => {
    const next = !showGrid;
    setShowGrid(next);
    updateSession({ showGrid: next });
  };

  const handleChangeColor = (c: OverlayColor) => {
    setColor(c);
    updateSession({ overlayColor: c });
  };

  const handleChangeOpacity = (o: number) => {
    setOpacity(o);
    updateSession({ overlayOpacity: o });
  };

  const handleScale = (delta: number) => {
    const next = Math.max(0.4, Math.min(1.4, Number((overlayScale + delta).toFixed(2))));
    setOverlayScale(next);
    updateSession({ overlayScale: next });
  };

  const handleNudgeMm = (dxMm: number, dyMm: number) => {
    const nextX = Math.max(-60, Math.min(60, Math.round(nudgeXMm + dxMm)));
    const nextY = Math.max(-80, Math.min(80, Math.round(nudgeYMm + dyMm)));
    setNudgeXMm(nextX);
    setNudgeYMm(nextY);
    updateSession({ nudgeXMm: nextX, nudgeYMm: nextY });
  };

  const handleResetPosition = () => {
    setOverlayScale(0.9);
    setNudgeXMm(0);
    setNudgeYMm(0);
    updateSession({ overlayScale: 0.9, nudgeXMm: 0, nudgeYMm: 0 });
  };

  const handleDetailChange = (lvl: number) => {
    setEdgeDetail(lvl);
    updateSession({ edgeDetail: lvl });
  };

  const handleSaveDrawing = async () => {
    try {
      setSaveError(null);
      const studyLabel =
        appState.subjectType === 'any'
          ? `ANY SUBJECT Study (${currentStepIndex + 1}/4)`
          : `${appState.fixtureName.toUpperCase()} Study (${appState.mode})`;
      const newDrawing = {
        id: `dwg_${Date.now()}`,
        title: studyLabel,
        mode: appState.mode,
        createdAt: new Date().toISOString(),
        imagePath: appState.imageUri || '',
        stepIndex: currentStepIndex,
        detailLevel: edgeDetail,
        notes: `Overlay Color: ${color}, Opacity: ${Math.round(opacity * 100)}%, Scale: ${overlayScale}`,
      };

      await saveDrawing(newDrawing);
      setIsSavedFeedback(true);
      setTimeout(() => setIsSavedFeedback(false), 2500);
    } catch (e: any) {
      setSaveError(e?.message || 'Failed to save drawing locally.');
    }
  };

  const handleTriggerSimulatedDrift = () => {
    const nextDrift = !isDrifting;
    setIsDrifting(nextDrift);
    updateSession({ isDrifting: nextDrift });
  };

  return (
    <View style={styles.container}>
      <View
        style={styles.cameraViewfinder}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          if (width > 0 && height > 0 && (Math.abs(width - screenWidth) > 1 || Math.abs(height - screenHeight) > 1)) {
            setViewSize({ width, height });
          }
        }}
      >
        {isFocused && permission?.granted ? (
          useWorkletRealtime ? (
            <VisionCameraPaperTracker
              isActive={isFocused}
              previewWidth={screenWidth}
              previewHeight={screenHeight}
              markerMode={markerMode}
              isLocked={isLocked}
              seedCorners={appState.calibratedCorners.flatMap((c) => [c.x, c.y])}
              seedOrientationCode={paperOrientation === 'landscape' ? 2 : 1}
              sharedCorners={sharedCornersSV}
              sharedHomography={sharedHomographySV}
              onWorkletResult={handleWorkletFrame}
            />
          ) : (
            <CameraView
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              facing="back"
              autofocus={afLocked ? 'on' : 'off'}
              animateShutter={false}
            />
          )
        ) : (
          <View style={styles.deskStream}>
            <View style={styles.paperSheetGraphic}>
              <Text style={styles.paperSheetWatermark}>PHYSICAL A4 PAPER</Text>
              <Text style={styles.paperNotice}>
                {Platform.OS === 'web'
                  ? 'Lines appear ON SCREEN above this paper'
                  : 'Camera permission required to see live paper'}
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
          </View>
        )}

        {/* Paper-mm / Normalized Paper Homography Projection Overlay + Alignment Test Pattern */}
        <HomographyPaperOverlay
          layers={activeLayers}
          fadedLayers={fadedLayers}
          homography={appState.homography}
          paperCorners={isLocked ? appState.calibratedCorners : appState.liveCorners}
          paperOrientation={paperOrientation}
          viewWidth={screenWidth}
          viewHeight={screenHeight}
          opacity={opacity}
          strokeScale={strokeScale}
          overlayColor={color}
          isFlipped={isFlipped}
          showGrid={showGrid}
          showAlignmentPattern={showAlignmentPattern}
          isLocked={isLocked}
          overlayScale={overlayScale}
          nudgeXMm={nudgeXMm}
          nudgeYMm={nudgeYMm}
          artAspect={appState.artAspect}
          sharedCornersSV={useWorkletRealtime ? sharedCornersSV : undefined}
          sharedHomographySV={useWorkletRealtime ? sharedHomographySV : undefined}
        />

        {/* Toggleable Paper Debug Overlay (Phase A stage corners + live OpenCV/LK/ArUco telemetry) */}
        <PaperDebugOverlay
          visible={showPaperDebug}
          telemetry={paperTelemetry}
          workletResult={workletTelemetry}
          viewWidth={screenWidth}
          viewHeight={screenHeight}
          trackerState={arState}
          reprojErrorPx={reprojErrorPx}
          fps={fps}
          lagMs={lagMs}
          onRunDeskTest={handleRunDeskSelfTest}
          onCopyAlignmentReport={handleCopyAlignmentReport}
        />

        {/* Fallback Face Detector Notice */}
        {appState.subjectType === 'face' && detectorUsed === 'ycbcr_fallback' && !showPaperDebug && (
          <View style={styles.fallbackFaceNotice}>
            <Text style={styles.fallbackFaceText}>
              ⚠️ Fallback detector (YCbCr heuristic) active for face landmarks
            </Text>
          </View>
        )}

        {/* Paper Lost Banner (only after >2s continuous loss) */}
        {arState === 'LOST' && (
          <View style={styles.paperLostBanner}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={styles.paperLostTitle}>⚠️ Paper Lost (&gt;2s)</Text>
                <Text style={styles.paperLostSub}>
                  Overlay holds last good pose. Point at the A4 sheet or recalibrate if needed.
                </Text>
              </View>
              <TouchableOpacity
                style={styles.paperLostRecalibBtn}
                onPress={() => router.push('/calibrate')}
              >
                <Text style={styles.paperLostRecalibText}>Recalibrate</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Tripod Setup Tip Banner (25-35 cm above A4) */}
        {showTripodTip && !showPaperDebug && (
          <View style={styles.tripodTipBanner}>
            <Text style={styles.tripodTipText}>
              💡 Tip: Mount phone 25–35 cm directly above A4 paper. Lines appear on screen, not paper.
            </Text>
            <TouchableOpacity onPress={() => setShowTripodTip(false)}>
              <Text style={styles.tripodTipDismiss}>✕</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Drift Alert Banner ONLY in LOCKED state */}
        <DriftAlertBanner
          isDrifting={arState === 'LOCKED' && isDrifting}
          onRecalibrate={() => router.push('/calibrate')}
          onDismiss={() => {
            setIsDrifting(false);
            updateSession({ isDrifting: false });
          }}
        />

        {/* Phase A/D State HUD Bar: state chip, Lock / Follow paper, metrics, toggles */}
        <StateHudBar
          arState={arState}
          fps={fps}
          lagMs={lagMs}
          reprojErrorPx={reprojErrorPx}
          realtimeMode={useWorkletRealtime}
          showAlignmentPattern={showAlignmentPattern}
          showDebug={showPaperDebug}
          showControls={showControlsMenu}
          onExit={() => router.push('/home')}
          onToggleLockOrFollow={handleToggleLock}
          onToggleAlignmentPattern={() => {
            const next = !showAlignmentPattern;
            setShowAlignmentPattern(next);
            updateSession({ showAlignmentPattern: next });
          }}
          onToggleDebug={() => setShowPaperDebug(!showPaperDebug)}
          onToggleControls={() => setShowControlsMenu(!showControlsMenu)}
        />

        {/* Saved Toast Feedback */}
        {isSavedFeedback && (
          <View style={styles.saveToast}>
            <Text style={styles.saveToastText}>✓ Drawing Saved to Local Gallery</Text>
          </View>
        )}

        {saveError && (
          <View style={[styles.saveToast, { backgroundColor: '#C62828' }]}>
            <Text style={styles.saveToastText}>⚠️ {saveError}</Text>
          </View>
        )}

        {copyToast && (
          <View style={[styles.saveToast, { backgroundColor: '#15803D' }]}>
            <Text style={styles.saveToastText}>{copyToast}</Text>
          </View>
        )}

        {/* Minimal Floating Controls HUD */}
        {showControlsMenu && (
          <View style={styles.floatingHUD}>
            {(appState.mode === 'loomis' || appState.mode === 'combined' || appState.subjectType === 'any') && (
              <View style={styles.dynamicStepBox}>
                <View style={styles.dynamicStepTopRow}>
                  <TouchableOpacity
                    style={[styles.stepNavBtn, safeStepIdx === 0 && styles.stepNavBtnDisabled]}
                    disabled={safeStepIdx === 0}
                    onPress={() => {
                      const prev = Math.max(0, safeStepIdx - 1);
                      setCurrentStepIndex(prev);
                      updateSession({ currentStepIndex: prev });
                    }}
                  >
                    <Text style={styles.stepNavBtnText}>◀ Back</Text>
                  </TouchableOpacity>

                  <View style={styles.dynamicStepTitleCol}>
                    <Text style={styles.dynamicStepTitle} numberOfLines={1}>
                      {currentDynamicStep?.title || `Step ${safeStepIdx + 1}`}
                    </Text>
                    <View style={styles.arProgressTrack}>
                      <View
                        style={[
                          styles.arProgressFill,
                          { width: `${((safeStepIdx + 1) / activeStepCount) * 100}%` },
                        ]}
                      />
                    </View>
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.stepNavBtn,
                      styles.stepNavBtnNext,
                      safeStepIdx >= activeStepCount - 1 && styles.stepNavBtnDisabled,
                    ]}
                    disabled={safeStepIdx >= activeStepCount - 1}
                    onPress={() => {
                      const next = Math.min(activeStepCount - 1, safeStepIdx + 1);
                      setCurrentStepIndex(next);
                      updateSession({ currentStepIndex: next });
                    }}
                  >
                    <Text style={styles.stepNavBtnText}>Next ▶</Text>
                  </TouchableOpacity>
                </View>

                {currentDynamicStep?.hint || currentDynamicStep?.instruction ? (
                  <Text style={styles.dynamicStepHint} numberOfLines={2}>
                    {safeStepIdx + 1}/{activeStepCount} • {currentDynamicStep.hint || currentDynamicStep.instruction}
                  </Text>
                ) : null}
              </View>
            )}

            {(appState.mode === 'edge' || appState.mode === 'combined') && (
              <View style={styles.hudRow}>
                <Text style={styles.hudLabel}>Outline Detail:</Text>
                <View style={styles.pillGroup}>
                  {[
                    { label: 'Simple', val: 0.25 },
                    { label: 'Low', val: 0.45 },
                    { label: 'Med', val: 0.65 },
                    { label: 'High', val: 0.85 },
                  ].map((lvl) => (
                    <TouchableOpacity
                      key={lvl.label}
                      style={[
                        styles.controlChip,
                        Math.abs(edgeDetail - lvl.val) < 0.1 && styles.controlChipActive,
                      ]}
                      onPress={() => handleDetailChange(lvl.val)}
                    >
                      <Text
                        style={[
                          styles.controlChipText,
                          Math.abs(edgeDetail - lvl.val) < 0.1 && styles.controlChipTextActive,
                        ]}
                      >
                        {lvl.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

            <View style={styles.hudRow}>
              <Text style={styles.hudLabel}>Scale &amp; Nudge (mm):</Text>
              <View style={styles.positionBtnRow}>
                <TouchableOpacity style={styles.posBtn} onPress={() => handleScale(-0.05)}>
                  <Text style={styles.posBtnText}>－</Text>
                </TouchableOpacity>
                <Text style={styles.posValText}>{Math.round(overlayScale * 100)}%</Text>
                <TouchableOpacity style={styles.posBtn} onPress={() => handleScale(0.05)}>
                  <Text style={styles.posBtnText}>＋</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.posNudgeBtn} onPress={() => handleNudgeMm(-5, 0)}>
                  <Text style={styles.posNudgeText}>←</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.posNudgeBtn} onPress={() => handleNudgeMm(5, 0)}>
                  <Text style={styles.posNudgeText}>→</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.posNudgeBtn} onPress={() => handleNudgeMm(0, -5)}>
                  <Text style={styles.posNudgeText}>↑</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.posNudgeBtn} onPress={() => handleNudgeMm(0, 5)}>
                  <Text style={styles.posNudgeText}>↓</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.posResetBtn} onPress={handleResetPosition}>
                  <Text style={styles.posResetText}>0mm</Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.hudRow}>
              <Text style={styles.hudLabel}>Line Width:</Text>
              <View style={styles.pillGroup}>
                {[
                  { label: 'Thin', val: 0.7 },
                  { label: 'Med', val: 1.0 },
                  { label: 'Bold', val: 1.45 },
                  { label: 'Thick', val: 1.9 },
                ].map((th) => (
                  <TouchableOpacity
                    key={th.label}
                    style={[
                      styles.controlChip,
                      Math.abs(strokeScale - th.val) < 0.15 && styles.controlChipActive,
                    ]}
                    onPress={() => {
                      setStrokeScale(th.val);
                      updateSession({ strokeScale: th.val });
                    }}
                  >
                    <Text
                      style={[
                        styles.controlChipText,
                        Math.abs(strokeScale - th.val) < 0.15 && styles.controlChipTextActive,
                      ]}
                    >
                      {th.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={styles.hudRow}>
              <Text style={styles.hudLabel}>Opacity:</Text>
              <View style={styles.pillGroup}>
                {[0.25, 0.5, 0.85, 1.0].map((op) => (
                  <TouchableOpacity
                    key={op}
                    style={[
                      styles.controlChip,
                      Math.abs(opacity - op) < 0.05 && styles.controlChipActive,
                    ]}
                    onPress={() => handleChangeOpacity(op)}
                  >
                    <Text
                      style={[
                        styles.controlChipText,
                        Math.abs(opacity - op) < 0.05 && styles.controlChipTextActive,
                      ]}
                    >
                      {Math.round(op * 100)}%
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={styles.hudRow}>
              <Text style={styles.hudLabel}>Line Color:</Text>
              <View style={styles.colorRow}>
                <TouchableOpacity
                  style={[
                    styles.colorCircle,
                    { backgroundColor: '#18181A' },
                    color === 'black' && styles.colorCircleActive,
                  ]}
                  onPress={() => handleChangeColor('black')}
                />
                <TouchableOpacity
                  style={[
                    styles.colorCircle,
                    { backgroundColor: '#00E5FF' },
                    color === 'cyan' && styles.colorCircleActive,
                  ]}
                  onPress={() => handleChangeColor('cyan')}
                />
                <TouchableOpacity
                  style={[
                    styles.colorCircle,
                    { backgroundColor: '#FF334B' },
                    color === 'red' && styles.colorCircleActive,
                  ]}
                  onPress={() => handleChangeColor('red')}
                />
              </View>
            </View>

            <View style={styles.toggleRow}>
              <TouchableOpacity
                style={[styles.toggleBtn, isFlipped && styles.toggleBtnActive]}
                onPress={handleToggleFlip}
              >
                <Text style={styles.toggleBtnText}>{isFlipped ? 'Flip: ON' : 'Flip: OFF'}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.toggleBtn, showGrid && styles.toggleBtnActive]}
                onPress={handleToggleGrid}
              >
                <Text style={styles.toggleBtnText}>{showGrid ? 'Grid: ON' : 'Grid: OFF'}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.toggleBtn, isLocked && styles.toggleBtnActive]}
                onPress={handleToggleLock}
              >
                <Text style={styles.toggleBtnText}>{isLocked ? 'H Locked 🔒' : 'Auto Track 🔓'}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.toggleBtn, afLocked && styles.toggleBtnActive]}
                onPress={() => setAfLocked(!afLocked)}
              >
                <Text style={styles.toggleBtnText}>{afLocked ? 'AF: Lock' : 'AF: Auto'}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.toggleBtn, markerMode && styles.toggleBtnActive]}
                onPress={() => {
                  const next = !markerMode;
                  setMarkerMode(next);
                  updateSession({ markerMode: next });
                }}
              >
                <Text style={styles.toggleBtnText}>{markerMode ? 'ArUco: ON' : 'ArUco: OFF'}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.toggleBtn, { flex: 0.45 }]}
                onPress={() => setShowMarkerGuide(true)}
              >
                <Text style={styles.toggleBtnText}>🏷️?</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.saveActionBtn} onPress={handleSaveDrawing}>
                <Text style={styles.saveActionText} numberOfLines={1}>💾 Save Drawing</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.trackActionBtn}
                onPress={checkPaperTracking}
                disabled={isTrackingChecking}
              >
                {isTrackingChecking ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <Text style={styles.trackActionText} numberOfLines={1}>⚡ Re-Check Paper</Text>
                )}
              </TouchableOpacity>

              {__DEV__ && (
                <TouchableOpacity
                  style={styles.driftTestBtn}
                  onPress={() => router.push('/debug')}
                >
                  <Text style={styles.driftTestText} numberOfLines={1}>🔧 Debug</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={[styles.actionRow, { marginTop: 6 }]}>
              <TouchableOpacity
                style={styles.driftTestBtn}
                onPress={handleCopyDebugHistory}
              >
                <Text style={styles.driftTestText} numberOfLines={1}>📋 Copy debug</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.driftTestBtn}
                onPress={handleCopyAlignmentReport}
              >
                <Text style={styles.driftTestText} numberOfLines={1}>📐 Align Report</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.driftTestBtn}
                onPress={handleTriggerSimulatedDrift}
              >
                <Text style={styles.driftTestText} numberOfLines={1}>{isDrifting ? 'Clear' : 'Drift'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      <ArucoMarkerGuideModal
        visible={showMarkerGuide}
        onClose={() => setShowMarkerGuide(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  cameraViewfinder: { flex: 1, position: 'relative', backgroundColor: '#1E1E22' },
  deskStream: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#202026',
    alignItems: 'center',
    justifyContent: 'center',
  },
  paperSheetGraphic: {
    width: '68%',
    height: '62%',
    backgroundColor: '#2D2D35',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  paperSheetWatermark: {
    color: 'rgba(255, 255, 255, 0.2)',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 3,
  },
  paperNotice: {
    color: 'rgba(255, 255, 255, 0.4)',
    fontSize: 11,
    marginTop: 6,
    textAlign: 'center',
  },
  enableCamBtn: {
    marginTop: 14,
    backgroundColor: COLORS.accent,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 20,
  },
  enableCamBtnText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  topHUD: {
    position: 'absolute',
    top: 44,
    left: 14,
    right: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 30,
  },
  hudPill: {
    backgroundColor: 'rgba(24, 24, 28, 0.85)',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  hudPillText: { color: '#FFF', fontSize: 12, fontWeight: '600' },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(24, 24, 28, 0.85)',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { color: '#FFF', fontSize: 10.5, fontWeight: '700', letterSpacing: 0.4 },
  fallbackFaceNotice: {
    position: 'absolute',
    top: 90,
    left: 16,
    right: 16,
    backgroundColor: 'rgba(146, 64, 14, 0.9)',
    borderRadius: 8,
    paddingVertical: 4,
    paddingHorizontal: 10,
    zIndex: 24,
  },
  fallbackFaceText: { color: '#FEF3C7', fontSize: 10.5, fontWeight: '700', textAlign: 'center' },
  saveToast: {
    position: 'absolute',
    bottom: 350,
    alignSelf: 'center',
    backgroundColor: '#2E7D32',
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 20,
    zIndex: 35,
  },
  saveToastText: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  tripodTipBanner: {
    position: 'absolute',
    top: 122,
    left: 16,
    right: 16,
    backgroundColor: 'rgba(20, 20, 24, 0.88)',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: 'rgba(217, 107, 67, 0.4)',
    zIndex: 25,
  },
  tripodTipText: { color: '#F0ECE1', fontSize: 11, flex: 1, lineHeight: 15 },
  tripodTipDismiss: { color: '#BBB', fontSize: 14, fontWeight: '700', paddingLeft: 8 },
  paperLostBanner: {
    position: 'absolute',
    top: 174,
    left: 16,
    right: 16,
    backgroundColor: 'rgba(168, 7, 26, 0.92)',
    borderRadius: 12,
    padding: 10,
    zIndex: 25,
  },
  paperLostTitle: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  paperLostSub: { color: '#FFEBE8', fontSize: 11, marginTop: 2 },
  paperLostRecalibBtn: {
    backgroundColor: '#FFF',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  paperLostRecalibText: { color: '#A8071A', fontSize: 11, fontWeight: '800' },
  floatingHUD: {
    position: 'absolute',
    bottom: 24,
    left: 14,
    right: 14,
    backgroundColor: 'rgba(24, 24, 28, 0.92)',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    gap: 10,
    zIndex: 20,
  },
  hudRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  hudLabel: { color: '#AAA', fontSize: 12, fontWeight: '600' },
  dynamicStepBox: { gap: 4 },
  dynamicStepTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dynamicStepTitleCol: { flex: 1, gap: 4 },
  dynamicStepTitle: { color: '#FFF', fontSize: 12, fontWeight: '700', textAlign: 'center' },
  arProgressTrack: {
    width: '100%',
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.16)',
    overflow: 'hidden',
  },
  arProgressFill: { height: '100%', backgroundColor: '#D96B43', borderRadius: 2 },
  dynamicStepHint: { color: '#CBD5E1', fontSize: 10.5, textAlign: 'center', lineHeight: 14 },
  stepNavBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  stepNavBtnNext: { backgroundColor: '#D96B43' },
  stepNavBtnDisabled: { opacity: 0.35 },
  stepNavBtnText: { color: '#FFF', fontSize: 11, fontWeight: '700' },
  stepBtnRow: { flexDirection: 'row', gap: 6 },
  hudStepBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudStepBtnActive: { backgroundColor: '#FF334B' },
  hudStepText: { color: '#DDD', fontSize: 12, fontWeight: '700' },
  hudStepTextActive: { color: '#FFF' },
  pillGroup: { flexDirection: 'row', gap: 6 },
  controlChip: {
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  controlChipActive: { backgroundColor: '#FFF' },
  controlChipText: { color: '#AAA', fontSize: 11, fontWeight: '600' },
  controlChipTextActive: { color: '#000', fontWeight: '700' },
  positionBtnRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  posBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  posBtnText: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  posValText: { color: '#FFF', fontSize: 11, fontWeight: '600', minWidth: 32, textAlign: 'center' },
  posNudgeBtn: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  posNudgeText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  posResetBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  posResetText: { color: '#DDD', fontSize: 10, fontWeight: '600' },
  colorRow: { flexDirection: 'row', gap: 12 },
  colorCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.45)',
  },
  colorCircleActive: { borderWidth: 2.5, borderColor: '#FFF', transform: [{ scale: 1.15 }] },
  toggleRow: { flexDirection: 'row', gap: 6 },
  toggleBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
  },
  toggleBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.4)',
  },
  toggleBtnText: { color: '#FFF', fontSize: 10.5, fontWeight: '600' },
  actionRow: { flexDirection: 'row', gap: 6, marginTop: 2 },
  saveActionBtn: {
    flex: 2,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#D96B43',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveActionText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  trackActionBtn: {
    flex: 1.5,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackActionText: { color: '#FFF', fontSize: 11, fontWeight: '700' },
  driftTestBtn: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  driftTestText: { color: '#FFF', fontSize: 11, fontWeight: '600' },
});
