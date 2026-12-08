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
import { COLORS } from '../src/theme/colors';
import { HomographyPaperOverlay } from '../src/components/HomographyPaperOverlay';
import { DriftAlertBanner } from '../src/components/DriftAlertBanner';
import { PaperDebugOverlay } from '../src/components/PaperDebugOverlay';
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
  getLastPaperDebugFrames,
} from '../src/services/paperFrameAnalyzer';
import { copyPlainText } from '../src/utils/copyText';
import {
  buildLandmarkOutlineLayers,
  extractEdgeLayers,
  StepLayer,
  PaperTrackingFilter,
  TrackingStatus,
  computeCornerDrift,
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
  const [color, setColor] = useState<OverlayColor>(appState.overlayColor);
  const [isFlipped, setIsFlipped] = useState(appState.isFlipped);
  const [showGrid, setShowGrid] = useState(appState.showGrid);
  // Hold calibrated homography fixed after calibration by default (can switch to confident tracking)
  const [isLocked, setIsLocked] = useState(true);
  const [currentStepIndex, setCurrentStepIndex] = useState(appState.currentStepIndex);
  const [isDrifting, setIsDrifting] = useState(appState.isDrifting);
  const [isSavedFeedback, setIsSavedFeedback] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showControlsMenu, setShowControlsMenu] = useState(true);
  const [detectorUsed, setDetectorUsed] = useState(appState.detectorUsed);

  // AR Trace Positioning & Detail
  const [overlayScale, setOverlayScale] = useState(appState.overlayScale);
  const [offsetX, setOffsetX] = useState(appState.overlayOffsetX);
  const [offsetY, setOffsetY] = useState(appState.overlayOffsetY);
  const [edgeDetail, setEdgeDetail] = useState(appState.edgeDetail);

  // Tracking, Occlusion, Autofocus & Debug Telemetry
  const [isTrackingChecking, setIsTrackingChecking] = useState(false);
  const [trackingStatus, setTrackingStatus] = useState<TrackingStatus>('LOCKED');
  const [driftDisplacement, setDriftDisplacement] = useState<number | null>(null);
  const [showTripodTip, setShowTripodTip] = useState(true);
  const [afLocked, setAfLocked] = useState(true); // AF locked after calibration
  const [showPaperDebug, setShowPaperDebug] = useState(false);
  const [paperTelemetry, setPaperTelemetry] = useState<FullPaperAnalysisTelemetry | null>(null);
  const [copyToast, setCopyToast] = useState<string | null>(null);

  const trackingFilterRef = useRef(
    new PaperTrackingFilter({ maxLostFrames: 3, minConfidence: 0.72 })
  );
  const isProcessingFrameRef = useRef(false);

  // Lock screen orientation to Portrait while AR Canvas is active
  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (isFocused) {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    }
    return () => {
      ScreenOrientation.unlockAsync().catch(() => {});
    };
  }, [isFocused]);

  useEffect(() => {
    let isMounted = true;
    if (appState.homography) {
      trackingFilterRef.current.setCalibration(appState.calibratedCorners, appState.homography);
    }
    const unsub = subscribe(() => {
      if (!isMounted) return;
      setOpacity(appState.overlayOpacity);
      setColor(appState.overlayColor);
      setIsFlipped(appState.isFlipped);
      setShowGrid(appState.showGrid);
      setCurrentStepIndex(appState.currentStepIndex);
      setIsDrifting(appState.isDrifting);
      setOverlayScale(appState.overlayScale);
      setOffsetX(appState.overlayOffsetX);
      setOffsetY(appState.overlayOffsetY);
      setEdgeDetail(appState.edgeDetail);
      setDetectorUsed(appState.detectorUsed);
    });
    return () => {
      isMounted = false;
      unsub();
    };
  }, []);

  // Confident paper tracking cycle: NEVER moves homography on failed or low-confidence detection
  const checkPaperTracking = async () => {
    if (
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

      // When overlay is fixed/locked, keep debug telemetry updated without moving overlay
      if (isLocked) {
        setTrackingStatus('LOCKED');
        return;
      }

      const filterResult = trackingFilterRef.current.processFrame({
        detected: analysis.detected,
        corners: analysis.previewCorners,
        confidence: analysis.confidence,
        aspectRatio: analysis.aspectRatio,
        orientation: analysis.orientation,
      });
      setTrackingStatus(filterResult.status);

      // Only evaluate drift & update homography when 3 consecutive confident frames succeeded
      if (filterResult.isUpdated && filterResult.corners && filterResult.homography) {
        const drift = computeCornerDrift(appState.calibratedCorners, filterResult.corners, 0.07);
        setDriftDisplacement(drift.maxDisplacement);

        if (drift.isDrifting) {
          setIsDrifting(true);
          updateSession({ isDrifting: true });
        } else {
          setIsDrifting(false);
          updateSession({
            isDrifting: false,
            liveCorners: filterResult.corners,
            homography: filterResult.homography,
            lastPaperConfidence: analysis.confidence,
            lastPaperAspectRatio: analysis.aspectRatio,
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

  // Throttled ~2 fps tracking loop when tracking is unlocked OR debug view is active
  useEffect(() => {
    let isMounted = true;
    if (!isFocused || !permission?.granted || (isLocked && !showPaperDebug)) return;

    const interval = setInterval(() => {
      if (isMounted) {
        checkPaperTracking();
      }
    }, 500);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [isFocused, isLocked, showPaperDebug, permission?.granted]);

  const handleRunDeskSelfTest = async (kind: 'dark_desk' | 'light_desk') => {
    const res = await runDeskSelfTest(kind, { width: screenWidth, height: screenHeight });
    setPaperTelemetry(res);
  };

  const handleCopyDebugHistory = async () => {
    const count = getLastPaperDebugFrames().length;
    const res = await copyPlainText(formatPaperDebugHistoryText());
    setCopyToast(
      res === 'failed' ? 'Clipboard failed' : `✓ Copied ${count} debug frame(s)`
    );
    setTimeout(() => setCopyToast(null), 2500);
  };

  // Determine active layers to render based on current mode & detail
  let activeLayers: StepLayer[] = [];
  const activeColorHex =
    color === 'cyan' ? '#00E5FF' : color === 'black' ? '#222222' : '#D96B43';

  if (appState.mode === 'loomis') {
    const step = appState.loomisSteps[currentStepIndex] || appState.loomisSteps[0];
    activeLayers = step.layers;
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
    const step = appState.loomisSteps[currentStepIndex] || appState.loomisSteps[0];
    const edge = appState.decodedImage
      ? extractEdgeLayers(appState.decodedImage, {
          detail: edgeDetail,
          strokeColor: activeColorHex,
        })
      : buildLandmarkOutlineLayers(appState.landmarks, edgeDetail);
    activeLayers = [...step.layers, ...edge];
  }

  const handleToggleLock = () => {
    const next = !isLocked;
    setIsLocked(next);
    setTrackingStatus(next ? 'LOCKED' : 'TRACKING');
    updateSession({ isLocked: next });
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

  const handleNudge = (dx: number, dy: number) => {
    const nextX = Math.max(-0.4, Math.min(0.4, Number((offsetX + dx).toFixed(3))));
    const nextY = Math.max(-0.4, Math.min(0.4, Number((offsetY + dy).toFixed(3))));
    setOffsetX(nextX);
    setOffsetY(nextY);
    updateSession({ overlayOffsetX: nextX, overlayOffsetY: nextY });
  };

  const handleResetPosition = () => {
    setOverlayScale(0.85);
    setOffsetX(0.075);
    setOffsetY(0.175);
    updateSession({ overlayScale: 0.85, overlayOffsetX: 0.075, overlayOffsetY: 0.175 });
  };

  const handleDetailChange = (lvl: number) => {
    setEdgeDetail(lvl);
    updateSession({ edgeDetail: lvl });
  };

  const handleSaveDrawing = async () => {
    try {
      setSaveError(null);
      const newDrawing = {
        id: `dwg_${Date.now()}`,
        title: `${appState.fixtureName.toUpperCase()} Study (${appState.mode})`,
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
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="back"
            autofocus={afLocked ? 'on' : 'off'}
            animateShutter={false}
          />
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

        {/* Locked Homography Projection Overlay */}
        <HomographyPaperOverlay
          layers={activeLayers}
          homography={appState.homography}
          paperCorners={isLocked ? appState.calibratedCorners : appState.liveCorners}
          viewWidth={screenWidth}
          viewHeight={screenHeight}
          opacity={opacity}
          overlayColor={color}
          isFlipped={isFlipped}
          showGrid={showGrid}
          isLocked={isLocked}
          overlayScale={overlayScale}
          offsetX={offsetX}
          offsetY={offsetY}
        />

        {/* Toggleable Paper Debug Overlay (Item 1) */}
        <PaperDebugOverlay
          visible={showPaperDebug}
          telemetry={paperTelemetry}
          viewWidth={screenWidth}
          viewHeight={screenHeight}
          trackerState={isLocked ? 'FIXED_LOCK' : trackingStatus}
          onRunDeskTest={handleRunDeskSelfTest}
        />

        {/* Fallback Face Detector Notice */}
        {detectorUsed === 'ycbcr_fallback' && !showPaperDebug && (
          <View style={styles.fallbackFaceNotice}>
            <Text style={styles.fallbackFaceText}>
              ⚠️ Fallback detector (YCbCr heuristic) active for face landmarks
            </Text>
          </View>
        )}

        {/* Paper Lost Banner */}
        {trackingStatus === 'LOST' && !isLocked && (
          <View style={styles.paperLostBanner}>
            <Text style={styles.paperLostTitle}>⚠️ Paper Lost</Text>
            <Text style={styles.paperLostSub}>
              A4 corners occluded or out of view. Overlay remains locked to calibrated position.
            </Text>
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

        {/* Drift Alert Banner */}
        <DriftAlertBanner
          isDrifting={isDrifting}
          onRecalibrate={() => router.push('/calibrate')}
          onDismiss={() => {
            setIsDrifting(false);
            updateSession({ isDrifting: false });
          }}
        />

        {/* Top Minimal HUD Bar */}
        <View style={styles.topHUD}>
          <TouchableOpacity style={styles.hudPill} onPress={() => router.push('/home')}>
            <Text style={styles.hudPillText}>← Exit</Text>
          </TouchableOpacity>

          <View style={styles.statusPill}>
            <View
              style={[
                styles.statusDot,
                {
                  backgroundColor: isLocked
                    ? '#FFB800'
                    : trackingStatus === 'LOST'
                    ? '#FF334B'
                    : '#00E676',
                },
              ]}
            />
            <Text style={styles.statusText}>
              {isLocked
                ? 'H LOCKED 🔒'
                : trackingStatus === 'LOST'
                ? 'PAPER LOST'
                : isTrackingChecking
                ? 'SCANNING...'
                : driftDisplacement !== null
                ? `TRACKING (${(driftDisplacement * 100).toFixed(0)}%)`
                : 'AR TRACKING'}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', gap: 6 }}>
            <TouchableOpacity
              style={[styles.hudPill, showPaperDebug && { backgroundColor: '#15803D' }]}
              onPress={() => setShowPaperDebug(!showPaperDebug)}
            >
              <Text style={styles.hudPillText}>🐞</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.hudPill}
              onPress={() => setShowControlsMenu(!showControlsMenu)}
            >
              <Text style={styles.hudPillText}>{showControlsMenu ? 'Hide' : 'HUD'}</Text>
            </TouchableOpacity>
          </View>
        </View>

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
            {appState.mode === 'loomis' && (
              <View style={styles.hudRow}>
                <Text style={styles.hudLabel}>Loomis Step:</Text>
                <View style={styles.stepBtnRow}>
                  {[0, 1, 2, 3, 4].map((stepIdx) => (
                    <TouchableOpacity
                      key={stepIdx}
                      style={[
                        styles.hudStepBtn,
                        currentStepIndex === stepIdx && styles.hudStepBtnActive,
                      ]}
                      onPress={() => {
                        setCurrentStepIndex(stepIdx);
                        updateSession({ currentStepIndex: stepIdx });
                      }}
                    >
                      <Text
                        style={[
                          styles.hudStepText,
                          currentStepIndex === stepIdx && styles.hudStepTextActive,
                        ]}
                      >
                        {stepIdx + 1}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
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
              <Text style={styles.hudLabel}>Position & Scale:</Text>
              <View style={styles.positionBtnRow}>
                <TouchableOpacity style={styles.posBtn} onPress={() => handleScale(-0.05)}>
                  <Text style={styles.posBtnText}>－</Text>
                </TouchableOpacity>
                <Text style={styles.posValText}>{Math.round(overlayScale * 100)}%</Text>
                <TouchableOpacity style={styles.posBtn} onPress={() => handleScale(0.05)}>
                  <Text style={styles.posBtnText}>＋</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.posNudgeBtn} onPress={() => handleNudge(-0.02, 0)}>
                  <Text style={styles.posNudgeText}>←</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.posNudgeBtn} onPress={() => handleNudge(0.02, 0)}>
                  <Text style={styles.posNudgeText}>→</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.posNudgeBtn} onPress={() => handleNudge(0, -0.02)}>
                  <Text style={styles.posNudgeText}>↑</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.posNudgeBtn} onPress={() => handleNudge(0, 0.02)}>
                  <Text style={styles.posNudgeText}>↓</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.posResetBtn} onPress={handleResetPosition}>
                  <Text style={styles.posResetText}>Center</Text>
                </TouchableOpacity>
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
            </View>

            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.saveActionBtn} onPress={handleSaveDrawing}>
                <Text style={styles.saveActionText}>💾 Save Drawing</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.trackActionBtn}
                onPress={checkPaperTracking}
                disabled={isTrackingChecking}
              >
                {isTrackingChecking ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <Text style={styles.trackActionText}>⚡ Re-Check Paper</Text>
                )}
              </TouchableOpacity>

              {__DEV__ && (
                <TouchableOpacity
                  style={styles.driftTestBtn}
                  onPress={() => router.push('/debug')}
                >
                  <Text style={styles.driftTestText}>🔧 Debug</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.driftTestBtn}
                onPress={handleCopyDebugHistory}
              >
                <Text style={styles.driftTestText}>📋 Copy debug</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.driftTestBtn}
                onPress={handleTriggerSimulatedDrift}
              >
                <Text style={styles.driftTestText}>{isDrifting ? 'Clear' : 'Drift'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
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
    top: 100,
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
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorCircleActive: { borderColor: '#FFF', transform: [{ scale: 1.15 }] },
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
