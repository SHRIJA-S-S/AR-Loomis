import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { HomographyPaperOverlay } from '../src/components/HomographyPaperOverlay';
import { DriftAlertBanner } from '../src/components/DriftAlertBanner';
import {
  appState,
  updateSession,
  subscribe,
  OverlayColor,
} from '../src/services/store';
import { saveDrawing } from '../src/services/db';
import {
  buildLandmarkOutlineLayers,
  StepLayer,
} from '@forma/loomis-core';

export default function ARCanvasScreen() {
  const router = useRouter();
  const screenWidth = Dimensions.get('window').width;
  const screenHeight = Dimensions.get('window').height;

  const [opacity, setOpacity] = useState(appState.overlayOpacity);
  const [color, setColor] = useState<OverlayColor>(appState.overlayColor);
  const [isFlipped, setIsFlipped] = useState(appState.isFlipped);
  const [showGrid, setShowGrid] = useState(appState.showGrid);
  const [isLocked, setIsLocked] = useState(appState.isLocked);
  const [currentStepIndex, setCurrentStepIndex] = useState(appState.currentStepIndex);
  const [isDrifting, setIsDrifting] = useState(appState.isDrifting);
  const [isSavedFeedback, setIsSavedFeedback] = useState(false);
  const [showControlsMenu, setShowControlsMenu] = useState(true);

  useEffect(() => {
    const unsub = subscribe(() => {
      setOpacity(appState.overlayOpacity);
      setColor(appState.overlayColor);
      setIsFlipped(appState.isFlipped);
      setShowGrid(appState.showGrid);
      setIsLocked(appState.isLocked);
      setCurrentStepIndex(appState.currentStepIndex);
      setIsDrifting(appState.isDrifting);
    });
    return unsub;
  }, []);

  // Determine active layers to render based on current mode
  let activeLayers: StepLayer[] = [];
  if (appState.mode === 'loomis') {
    const step = appState.loomisSteps[currentStepIndex] || appState.loomisSteps[0];
    activeLayers = step.layers;
  } else if (appState.mode === 'edge') {
    activeLayers = buildLandmarkOutlineLayers(appState.landmarks, appState.edgeDetail);
  } else {
    // Combined mode: both edge contours and Loomis step
    const step = appState.loomisSteps[currentStepIndex] || appState.loomisSteps[0];
    const edge = buildLandmarkOutlineLayers(appState.landmarks, appState.edgeDetail);
    activeLayers = [...step.layers, ...edge];
  }

  const handleToggleLock = () => {
    const next = !isLocked;
    setIsLocked(next);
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

  const handleSaveDrawing = async () => {
    const newDrawing = {
      id: `dwg_${Date.now()}`,
      title: `${appState.fixtureName.toUpperCase()} Study (${appState.mode})`,
      mode: appState.mode,
      createdAt: new Date().toISOString(),
      stepIndex: currentStepIndex,
      detailLevel: appState.edgeDetail,
      notes: `Overlay Color: ${color}, Opacity: ${Math.round(opacity * 100)}%`,
    };

    await saveDrawing(newDrawing);
    setIsSavedFeedback(true);
    setTimeout(() => setIsSavedFeedback(false), 2500);
  };

  const handleTriggerSimulatedDrift = () => {
    const nextDrift = !isDrifting;
    setIsDrifting(nextDrift);
    updateSession({ isDrifting: nextDrift });
  };

  return (
    <View style={styles.container}>
      {/* Live Camera Viewfinder */}
      <View style={[styles.cameraViewfinder, { width: screenWidth, height: screenHeight }]}>
        {/* Desk Backdrop representing live desk camera stream */}
        <View style={styles.deskStream}>
          <View style={styles.paperSheetGraphic}>
            <Text style={styles.paperSheetWatermark}>PHYSICAL A4 PAPER</Text>
            <Text style={styles.paperNotice}>
              Lines appear ON SCREEN above this paper
            </Text>
          </View>
        </View>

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
        />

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
          <TouchableOpacity
            style={styles.hudPill}
            onPress={() => router.push('/home')}
          >
            <Text style={styles.hudPillText}>← Exit</Text>
          </TouchableOpacity>

          <View style={styles.statusPill}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: isLocked ? '#FFB800' : '#00E676' },
              ]}
            />
            <Text style={styles.statusText}>
              {isLocked ? 'AR LOCKED' : 'AR TRACKING'}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.hudPill}
            onPress={() => setShowControlsMenu(!showControlsMenu)}
          >
            <Text style={styles.hudPillText}>
              {showControlsMenu ? 'Hide HUD' : 'Controls'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Saved Toast Feedback */}
        {isSavedFeedback && (
          <View style={styles.saveToast}>
            <Text style={styles.saveToastText}>✓ Drawing Saved to Local Gallery</Text>
          </View>
        )}

        {/* Minimal Floating Controls HUD */}
        {showControlsMenu && (
          <View style={styles.floatingHUD}>
            {/* Step Selector (if Loomis mode) */}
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

            {/* Opacity Controls */}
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

            {/* Color Palette (Black / Cyan / Red) */}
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

            {/* Toggles: Flip, Grid, Lock */}
            <View style={styles.toggleRow}>
              <TouchableOpacity
                style={[styles.toggleBtn, isFlipped && styles.toggleBtnActive]}
                onPress={handleToggleFlip}
              >
                <Text style={styles.toggleBtnText}>
                  {isFlipped ? 'Flip: ON' : 'Flip: OFF'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.toggleBtn, showGrid && styles.toggleBtnActive]}
                onPress={handleToggleGrid}
              >
                <Text style={styles.toggleBtnText}>
                  {showGrid ? 'Grid: ON' : 'Grid: OFF'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.toggleBtn, isLocked && styles.toggleBtnActive]}
                onPress={handleToggleLock}
              >
                <Text style={styles.toggleBtnText}>
                  {isLocked ? 'Locked 🔒' : 'Lock 🔓'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Save & Drift Test Actions */}
            <View style={styles.actionRow}>
              <TouchableOpacity
                style={styles.saveActionBtn}
                onPress={handleSaveDrawing}
              >
                <Text style={styles.saveActionText}>💾 Save Drawing to DB</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.driftTestBtn}
                onPress={handleTriggerSimulatedDrift}
              >
                <Text style={styles.driftTestText}>
                  {isDrifting ? 'Clear Drift' : 'Test Drift Alert'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  cameraViewfinder: {
    position: 'relative',
    backgroundColor: '#1E1E22',
  },
  deskStream: {
    ...StyleSheet.absoluteFillObject,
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
  topHUD: {
    position: 'absolute',
    top: 44,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 20,
  },
  hudPill: {
    backgroundColor: 'rgba(24, 24, 28, 0.85)',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  hudPillText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '600',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(24, 24, 28, 0.85)',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  saveToast: {
    position: 'absolute',
    top: 100,
    alignSelf: 'center',
    backgroundColor: '#2E7D32',
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 20,
    zIndex: 30,
  },
  saveToastText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  floatingHUD: {
    position: 'absolute',
    bottom: 24,
    left: 14,
    right: 14,
    backgroundColor: 'rgba(24, 24, 28, 0.90)',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    gap: 10,
    zIndex: 20,
  },
  hudRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  hudLabel: {
    color: '#AAA',
    fontSize: 12,
    fontWeight: '600',
  },
  stepBtnRow: {
    flexDirection: 'row',
    gap: 6,
  },
  hudStepBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudStepBtnActive: {
    backgroundColor: '#FF334B',
  },
  hudStepText: {
    color: '#DDD',
    fontSize: 12,
    fontWeight: '700',
  },
  hudStepTextActive: {
    color: '#FFF',
  },
  pillGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  controlChip: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  controlChipActive: {
    backgroundColor: '#FFF',
  },
  controlChipText: {
    color: '#AAA',
    fontSize: 11,
    fontWeight: '600',
  },
  controlChipTextActive: {
    color: '#000',
    fontWeight: '700',
  },
  colorRow: {
    flexDirection: 'row',
    gap: 12,
  },
  colorCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorCircleActive: {
    borderColor: '#FFF',
    transform: [{ scale: 1.15 }],
  },
  toggleRow: {
    flexDirection: 'row',
    gap: 8,
  },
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
  toggleBtnText: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '600',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  saveActionBtn: {
    flex: 2,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#D96B43',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveActionText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  driftTestBtn: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  driftTestText: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '600',
  },
});

