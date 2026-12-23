import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Dimensions,
  Image,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import Svg, { Circle, Line, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { COLORS } from '../src/theme/colors';
import { appState, subscribe, updateSession } from '../src/services/store';
import { getMediaPipeBridgeStatus } from '../src/services/mediapipeBridge';
import {
  computeCornerDrift,
  computeHomography,
  getPaperDimensionsMm,
  getPaperReferenceCornersMm,
  PixelPaperDetector,
  Point2D,
} from '@forma/loomis-core';

export default function DebugScreen() {
  const router = useRouter();
  const [tick, setTick] = useState(0);
  const [showLandmarks, setShowLandmarks] = useState(true);
  const [showQuad, setShowQuad] = useState(true);
  const [showHomographyGrid, setShowHomographyGrid] = useState(true);
  const [syntheticTestResult, setSyntheticTestResult] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribe(() => setTick((t) => t + 1));
    return () => {
      unsub();
    };
  }, []);

  if (!__DEV__) {
    return (
      <View style={[styles.container, styles.lockedContainer]}>
        <Text style={styles.lockedTitle}>Dev-Only Debug Inspector</Text>
        <Text style={styles.lockedSub}>
          This diagnostic view is only available in development builds.
        </Text>
        <TouchableOpacity style={styles.backPill} onPress={() => router.back()}>
          <Text style={styles.backPillText}>← Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const screenW = Dimensions.get('window').width;
  const viewW = Math.min(screenW - 32, 420);
  const viewH = viewW * 1.25;

  const { landmarks, calibratedCorners, liveCorners, homography, detectorUsed } = appState;
  const mpStatus = getMediaPipeBridgeStatus();
  const drift = computeCornerDrift(calibratedCorners, liveCorners, 0.07);

  // Normalize landmark coordinate helper
  const normPt = (p: Point2D): Point2D => {
    const w = appState.decodedImage?.width || 1;
    const h = appState.decodedImage?.height || 1;
    return {
      x: p.x > 1.05 ? p.x / w : p.x,
      y: p.y > 1.05 ? p.y / h : p.y,
    };
  };

  // Compute warped 4x4 paper test grid via paper-mm homography matrix H
  const { widthMm, heightMm } = getPaperDimensionsMm(appState.paperOrientation);
  const warpedGridLines: { x1: number; y1: number; x2: number; y2: number }[] = [];
  if (homography && showHomographyGrid) {
    const steps = [0, 0.25, 0.5, 0.75, 1.0];
    for (const u of steps) {
      const a = homography.transformPoint({ x: u * widthMm, y: 0 });
      const b = homography.transformPoint({ x: u * widthMm, y: heightMm });
      warpedGridLines.push({
        x1: a.x * viewW,
        y1: a.y * viewH,
        x2: b.x * viewW,
        y2: b.y * viewH,
      });
    }
    for (const v of steps) {
      const a = homography.transformPoint({ x: 0, y: v * heightMm });
      const b = homography.transformPoint({ x: widthMm, y: v * heightMm });
      warpedGridLines.push({
        x1: a.x * viewW,
        y1: a.y * viewH,
        x2: b.x * viewW,
        y2: b.y * viewH,
      });
    }
  }

  const runSyntheticPaperQuadTest = async () => {
    // Construct an explicit white quad on dark desk in pixel buffer and test PixelPaperDetector
    const w = 160;
    const h = 160;
    const data = new Uint8Array(w * h * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 28;
      data[i + 1] = 28;
      data[i + 2] = 32;
      data[i + 3] = 255;
    }
    for (let y = 24; y < 136; y++) {
      for (let x = 40; x < 120; x++) {
        const idx = (y * w + x) * 4;
        data[idx] = 245;
        data[idx + 1] = 245;
        data[idx + 2] = 245;
      }
    }
    const detector = new PixelPaperDetector();
    const t0 = Date.now();
    const res = await detector.detect({ data, width: w, height: h });
    const dt = Date.now() - t0;

    if (res.detected && res.corners) {
      const pOrient = res.orientation === 'landscape' ? 'landscape' : 'portrait';
      const H = computeHomography(getPaperReferenceCornersMm(pOrient), res.corners);
      updateSession({
        liveCorners: res.corners,
        paperOrientation: pOrient,
        homography: H,
        lastPaperConfidence: res.confidence,
        lastPaperAspectRatio: res.aspectRatio,
      });
      setSyntheticTestResult(
        `Detected synthetic A4 quad in ${dt}ms: AR=${res.aspectRatio.toFixed(3)}, conf=${Math.round(
          res.confidence * 100
        )}%`
      );
    } else {
      setSyntheticTestResult(`Detection failed (${dt}ms)`);
    }
  };

  const quadPolyPts = liveCorners
    .map((c) => `${(c.x * viewW).toFixed(1)},${(c.y * viewH).toFixed(1)}`)
    .join(' ');
  const calPolyPts = calibratedCorners
    .map((c) => `${(c.x * viewW).toFixed(1)},${(c.y * viewH).toFixed(1)}`)
    .join(' ');

  const cornerNames = ['TL', 'TR', 'BR', 'BL'];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} key={tick}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.screenTitle}>Dev Debug Inspector</Text>
        <TouchableOpacity style={styles.arBtn} onPress={() => router.push('/ar-canvas')}>
          <Text style={styles.arBtnText}>AR Canvas</Text>
        </TouchableOpacity>
      </View>

      {/* Layer Toggles */}
      <View style={styles.toggleBar}>
        <TouchableOpacity
          style={[styles.chip, showLandmarks && styles.chipActive]}
          onPress={() => setShowLandmarks(!showLandmarks)}
        >
          <Text style={[styles.chipText, showLandmarks && styles.chipTextActive]}>
            Landmarks ({landmarks.allPoints.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.chip, showQuad && styles.chipActive]}
          onPress={() => setShowQuad(!showQuad)}
        >
          <Text style={[styles.chipText, showQuad && styles.chipTextActive]}>
            Paper Quad
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.chip, showHomographyGrid && styles.chipActive]}
          onPress={() => setShowHomographyGrid(!showHomographyGrid)}
        >
          <Text style={[styles.chipText, showHomographyGrid && styles.chipTextActive]}>
            Homography Grid
          </Text>
        </TouchableOpacity>
      </View>

      {/* Combined Visual Canvas */}
      <View style={[styles.canvasBox, { width: viewW, height: viewH }]}>
        {appState.imageUri ? (
          <Image
            source={{ uri: appState.imageUri }}
            style={{ width: viewW, height: viewH, position: 'absolute', opacity: 0.45 }}
            resizeMode="contain"
          />
        ) : (
          <View style={styles.gridBg} />
        )}

        <Svg width={viewW} height={viewH} style={StyleSheet.absoluteFill}>
          {/* Warped Homography Grid */}
          {showHomographyGrid &&
            warpedGridLines.map((ln, idx) => (
              <Line
                key={`hg-${idx}`}
                x1={ln.x1}
                y1={ln.y1}
                x2={ln.x2}
                y2={ln.y2}
                stroke="rgba(0, 229, 255, 0.5)"
                strokeWidth={1}
              />
            ))}

          {/* Calibrated Quad vs Live Paper Quad */}
          {showQuad && (
            <>
              <Polygon
                points={calPolyPts}
                fill="none"
                stroke="#F59E0B"
                strokeWidth={1.5}
                strokeDasharray="4,4"
              />
              <Polygon
                points={quadPolyPts}
                fill="rgba(0, 229, 255, 0.08)"
                stroke="#00E5FF"
                strokeWidth={2.5}
              />
              {liveCorners.map((c, idx) => (
                <React.Fragment key={`qc-${idx}`}>
                  <Circle cx={c.x * viewW} cy={c.y * viewH} r={6} fill="#00E5FF" />
                  <SvgText
                    x={c.x * viewW + 8}
                    y={c.y * viewH - 6}
                    fill="#FFF"
                    fontSize={10}
                    fontWeight="bold"
                  >
                    {cornerNames[idx]}
                  </SvgText>
                </React.Fragment>
              ))}
            </>
          )}

          {/* Raw Landmarks & Key Anchors */}
          {showLandmarks && (
            <>
              {landmarks.allPoints.map((pt, idx) => {
                const n = normPt(pt);
                return (
                  <Circle
                    key={`lm-${idx}`}
                    cx={n.x * viewW}
                    cy={n.y * viewH}
                    r={2.2}
                    fill="#22C55E"
                  />
                );
              })}
              {[
                { pt: normPt(landmarks.browCenter), color: '#EF4444' },
                { pt: normPt(landmarks.noseBase), color: '#EF4444' },
                { pt: normPt(landmarks.chin), color: '#EF4444' },
                { pt: normPt(landmarks.leftCheek), color: '#FACC15' },
                { pt: normPt(landmarks.rightCheek), color: '#FACC15' },
              ].map((item, idx) => (
                <Circle
                  key={`anchor-${idx}`}
                  cx={item.pt.x * viewW}
                  cy={item.pt.y * viewH}
                  r={4.5}
                  fill={item.color}
                  stroke="#000"
                  strokeWidth={1}
                />
              ))}
            </>
          )}
        </Svg>
      </View>

      {/* Diagnostics Cards */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Face Detector Telemetry</Text>
        <Text style={styles.monoLine}>
          Active Detector: {detectorUsed} (MediaPipe Bridge: {mpStatus.status})
        </Text>
        {mpStatus.error ? (
          <Text style={[styles.monoLine, { color: COLORS.error }]}>
            Bridge Error: {mpStatus.error}
          </Text>
        ) : null}
        <Text style={styles.monoLine}>
          Subject: {appState.fixtureName} • Landmarks: {appState.rawLandmarkCount} • Time:{' '}
          {appState.lastDetectionMs}ms
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Paper Quad & Homography</Text>
        <Text style={styles.monoLine}>
          Aspect Ratio: {appState.lastPaperAspectRatio.toFixed(3)} • Confidence:{' '}
          {Math.round(appState.lastPaperConfidence * 100)}%
        </Text>
        <Text style={styles.monoLine}>
          Drift Max: {(drift.maxDisplacement * 100).toFixed(2)}% / Threshold:{' '}
          {(drift.threshold * 100).toFixed(2)}% ({drift.isDrifting ? 'DRIFTING' : 'LOCKED'})
        </Text>
        {homography && (
          <Text style={styles.monoMatrix}>
            {homography.matrix
              .map(
                (row, i) =>
                  `${i === 0 ? 'H = ' : '    '}[ ${row.map((v) => v.toFixed(3)).join(', ')} ]`
              )
              .join('\n')}
          </Text>
        )}
        <TouchableOpacity style={styles.actionBtn} onPress={runSyntheticPaperQuadTest}>
          <Text style={styles.actionBtnText}>⚡ Test PixelPaperDetector on Synthetic Quad</Text>
        </TouchableOpacity>
        {syntheticTestResult && <Text style={styles.testRes}>{syntheticTestResult}</Text>}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#141418' },
  content: { paddingHorizontal: 16, paddingTop: 48, paddingBottom: 40, alignItems: 'center' },
  lockedContainer: { justifyContent: 'center', alignItems: 'center', padding: 24 },
  lockedTitle: { color: '#FFF', fontSize: 18, fontWeight: '700', marginBottom: 8 },
  lockedSub: { color: '#AAA', fontSize: 13, textAlign: 'center', marginBottom: 16 },
  backPill: { backgroundColor: COLORS.accent, paddingVertical: 10, paddingHorizontal: 20, borderRadius: 20 },
  backPillText: { color: '#FFF', fontWeight: '700' },
  topBar: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  backBtn: { paddingVertical: 8, paddingHorizontal: 8 },
  backBtnText: { color: '#FFF', fontSize: 14, fontWeight: '600' },
  screenTitle: { color: '#FFF', fontSize: 16, fontWeight: '800' },
  arBtn: { backgroundColor: COLORS.accent, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 14 },
  arBtnText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  toggleBar: { flexDirection: 'row', gap: 8, marginBottom: 12, width: '100%' },
  chip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#222228',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#333',
  },
  chipActive: { backgroundColor: '#0E7490', borderColor: '#22D3EE' },
  chipText: { color: '#AAA', fontSize: 11, fontWeight: '600' },
  chipTextActive: { color: '#FFF', fontWeight: '700' },
  canvasBox: {
    backgroundColor: '#1C1C22',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#333',
    overflow: 'hidden',
    marginBottom: 16,
  },
  gridBg: { ...StyleSheet.absoluteFill, backgroundColor: '#1E1E24' },
  card: {
    width: '100%',
    backgroundColor: '#1E1E24',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#2E2E36',
    marginBottom: 12,
    gap: 6,
  },
  cardTitle: { color: '#FFF', fontSize: 14, fontWeight: '700', marginBottom: 4 },
  monoLine: {
    color: '#D1D5DB',
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  monoMatrix: {
    color: '#A5F3FC',
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    backgroundColor: '#121216',
    padding: 8,
    borderRadius: 8,
    marginTop: 4,
  },
  actionBtn: {
    marginTop: 8,
    backgroundColor: COLORS.accent,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  actionBtnText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  testRes: { color: '#4ADE80', fontSize: 11, fontWeight: '600', marginTop: 4 },
});

