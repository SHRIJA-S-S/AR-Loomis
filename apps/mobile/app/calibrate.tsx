import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  GestureResponderEvent,
} from 'react-native';
import { useRouter } from 'expo-router';
import Svg, { Polygon, Circle, Line, Text as SvgText } from 'react-native-svg';
import { COLORS } from '../src/theme/colors';
import {
  appState,
  updateSession,
} from '../src/services/store';
import {
  computeHomography,
  computeCornerDrift,
  A4_REFERENCE_CORNERS,
  PaperCornerTuple,
  Point2D,
} from '@forma/loomis-core';

export default function CalibrateScreen() {
  const router = useRouter();
  const screenWidth = Dimensions.get('window').width;
  const screenHeight = Dimensions.get('window').height;

  // Viewport dimensions
  const viewWidth = screenWidth;
  const viewHeight = screenHeight - 140;

  // Working corners state (normalized 0 to 1)
  const [corners, setCorners] = useState<PaperCornerTuple>([
    ...appState.calibratedCorners,
  ]);
  const [activeCornerIdx, setActiveCornerIdx] = useState<number | null>(null);
  const [manualTapIndex, setManualTapIndex] = useState<number>(0);
  const [isManualTapMode, setIsManualTapMode] = useState<boolean>(false);
  const [driftFeedback, setDriftFeedback] = useState<string | null>(null);

  const cornerLabels = ['TL (1)', 'TR (2)', 'BR (3)', 'BL (4)'];

  // Handle tap in manual 4-tap mode
  const handleTouchViewport = (e: GestureResponderEvent) => {
    const { locationX, locationY } = e.nativeEvent;
    const normX = Math.max(0.05, Math.min(0.95, locationX / viewWidth));
    const normY = Math.max(0.05, Math.min(0.95, locationY / viewHeight));

    if (isManualTapMode) {
      const nextCorners = [...corners] as PaperCornerTuple;
      nextCorners[manualTapIndex] = { x: normX, y: normY };
      setCorners(nextCorners);

      if (manualTapIndex < 3) {
        setManualTapIndex(manualTapIndex + 1);
      } else {
        setIsManualTapMode(false);
        setManualTapIndex(0);
      }
    } else {
      // Find closest corner to select for dragging
      let closestIdx = 0;
      let minDist = 9999;
      corners.forEach((c, idx) => {
        const dx = c.x * viewWidth - locationX;
        const dy = c.y * viewHeight - locationY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < minDist) {
          minDist = dist;
          closestIdx = idx;
        }
      });

      if (minDist < 60) {
        setActiveCornerIdx(closestIdx);
        const next = [...corners] as PaperCornerTuple;
        next[closestIdx] = { x: normX, y: normY };
        setCorners(next);
      }
    }
  };

  const handleResetToAuto = () => {
    const autoCorners: PaperCornerTuple = [
      { x: 0.18, y: 0.20 }, // TL
      { x: 0.82, y: 0.20 }, // TR
      { x: 0.85, y: 0.82 }, // BR
      { x: 0.15, y: 0.82 }, // BL
    ];
    setCorners(autoCorners);
    setIsManualTapMode(false);
    setManualTapIndex(0);
    setDriftFeedback('Reset to centered A4 paper boundary.');
  };

  const handleSimulateSmallShift = () => {
    // Small shift (~1.5% displacement - below 5% threshold)
    const shifted = corners.map((c) => ({ x: c.x + 0.015, y: c.y - 0.01 })) as PaperCornerTuple;
    const drift = computeCornerDrift(corners, shifted);
    setDriftFeedback(`Small shift tested: ${(drift.maxDisplacement * 100).toFixed(1)}% shift (No drift alert: overlay stays locked).`);
    updateSession({ liveCorners: shifted, isDrifting: drift.isDrifting });
  };

  const handleSimulateLargeShift = () => {
    // Large shift (8% displacement - triggers drift alert)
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

  const handleConfirmCalibration = () => {
    const H = computeHomography(A4_REFERENCE_CORNERS, corners);
    if (!H) {
      setDriftFeedback('Failed to compute homography matrix. Please adjust corner points.');
      return;
    }

    updateSession({
      calibratedCorners: [...corners] as PaperCornerTuple,
      liveCorners: [...corners] as PaperCornerTuple,
      homography: H,
      isDrifting: false,
    });

    router.push('/ar-canvas');
  };

  // Screen corner points
  const screenCorners = corners.map((c) => ({
    x: c.x * viewWidth,
    y: c.y * viewHeight,
  }));
  const polygonPoints = screenCorners.map((c) => `${c.x},${c.y}`).join(' ');

  return (
    <View style={styles.container}>
      {/* Live Camera Viewfinder backdrop */}
      <View
        style={[styles.cameraView, { width: viewWidth, height: viewHeight }]}
        onTouchEnd={handleTouchViewport}
      >
        {/* Simulated desk surface / camera pattern */}
        <View style={styles.deskBackdrop}>
          <View style={styles.deskGridLineH} />
          <View style={styles.deskGridLineV} />
          <Text style={styles.cameraWatermark}>LIVE CAMERA • POINT AT A4 SHEET</Text>
        </View>

        {/* Paper quad polygon & corner crosshairs */}
        <Svg width={viewWidth} height={viewHeight} style={StyleSheet.absoluteFill}>
          {/* Paper outline */}
          <Polygon
            points={polygonPoints}
            fill="rgba(255, 255, 255, 0.22)"
            stroke={COLORS.accent}
            strokeWidth={3}
          />

          {/* Diagonals */}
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

          {/* Corner nodes & labels */}
          {screenCorners.map((c, idx) => (
            <React.Fragment key={`corner-ui-${idx}`}>
              <Circle
                cx={c.x}
                cy={c.y}
                r={16}
                fill="rgba(217, 107, 67, 0.25)"
              />
              <Circle
                cx={c.x}
                cy={c.y}
                r={8}
                fill={idx === activeCornerIdx ? '#FFF' : COLORS.accent}
                stroke="#FFF"
                strokeWidth={2}
              />
              <SvgText
                x={c.x + 12}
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

        {/* Top Header Floating Controls */}
        <View style={styles.overlayHeader}>
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={() => router.back()}
          >
            <Text style={styles.headerBtnText}>← Back</Text>
          </TouchableOpacity>
          <View style={styles.guidePill}>
            <Text style={styles.guidePillText}>
              {isManualTapMode
                ? `Tap Corner ${manualTapIndex + 1} (${cornerLabels[manualTapIndex]})`
                : 'A4 Paper Calibrated'}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={handleResetToAuto}
          >
            <Text style={styles.headerBtnText}>Reset Auto</Text>
          </TouchableOpacity>
        </View>

        {/* Instructions banner */}
        <View style={styles.bannerContainer}>
          <Text style={styles.bannerText}>
            Align the 4 corners to the edges of your physical A4 paper on the desk.
          </Text>
          {driftFeedback && (
            <Text style={styles.driftFeedbackText}>{driftFeedback}</Text>
          )}
        </View>

        {/* Corner alignment helpers */}
        <View style={styles.manualActionsBar}>
          <TouchableOpacity
            style={[
              styles.manualModeBtn,
              isManualTapMode && styles.manualModeBtnActive,
            ]}
            onPress={() => {
              setIsManualTapMode(!isManualTapMode);
              setManualTapIndex(0);
            }}
          >
            <Text style={styles.manualModeBtnText}>
              {isManualTapMode ? 'Cancel 4-Tap' : 'Manual 4-Tap Fallback'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.testShiftBtn}
            onPress={handleSimulateSmallShift}
          >
            <Text style={styles.testShiftText}>Shift &lt;5%</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.testShiftBtn}
            onPress={handleSimulateLargeShift}
          >
            <Text style={styles.testShiftText}>Shift &gt;5%</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Bottom Bar: Confirm Calibration */}
      <View style={styles.bottomBar}>
        <TouchableOpacity
          style={styles.confirmBtn}
          onPress={handleConfirmCalibration}
        >
          <Text style={styles.confirmBtnText}>Lock Calibration & Launch AR Canvas →</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1E1E22',
  },
  cameraView: {
    position: 'relative',
    backgroundColor: '#2A2A30',
    overflow: 'hidden',
  },
  deskBackdrop: {
    ...StyleSheet.absoluteFillObject,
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
  },
  overlayHeader: {
    position: 'absolute',
    top: 44,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 10,
  },
  headerBtn: {
    backgroundColor: 'rgba(20, 20, 22, 0.75)',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 18,
  },
  headerBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '600',
  },
  guidePill: {
    backgroundColor: 'rgba(217, 107, 67, 0.9)',
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 16,
  },
  guidePillText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '700',
  },
  bannerContainer: {
    position: 'absolute',
    bottom: 60,
    left: 16,
    right: 16,
    backgroundColor: 'rgba(20, 20, 22, 0.85)',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  bannerText: {
    color: '#FFF',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 16,
  },
  driftFeedbackText: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 4,
  },
  manualActionsBar: {
    position: 'absolute',
    bottom: 12,
    left: 16,
    right: 16,
    flexDirection: 'row',
    gap: 8,
  },
  manualModeBtn: {
    flex: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  manualModeBtnActive: {
    backgroundColor: COLORS.accent,
  },
  manualModeBtnText: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '600',
  },
  testShiftBtn: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  testShiftText: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '600',
  },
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
  confirmBtnText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: '700',
  },
});

