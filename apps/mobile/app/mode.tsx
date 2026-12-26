import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Dimensions,
  Image,
  GestureResponderEvent,
} from 'react-native';
import { useRouter } from 'expo-router';
import { COLORS } from '../src/theme/colors';
import { LoomisStepViewer } from '../src/components/LoomisStepViewer';
import { SvgStepOverlay } from '../src/components/SvgStepOverlay';
import {
  appState,
  updateSession,
  DrawingMode,
  SubjectType,
  rebuildAnySubjectStepsFromState,
  toggleDrawingStepEnabled,
  setAllDrawingStepsEnabled,
  subscribe,
} from '../src/services/store';
import {
  buildLandmarkOutlineLayers,
  extractEdgeLayers,
  buildAnySubjectSteps,
  getActiveSteps,
  StepLayer,
  Step,
  EraseBrushStroke,
} from '@forma/loomis-core';

export default function ModeScreen() {
  const router = useRouter();
  const [subjectType, setSubjectType] = useState<SubjectType>(appState.subjectType);
  const [mode, setMode] = useState<DrawingMode>(appState.mode);
  const [currentStepIndex, setCurrentStepIndex] = useState(appState.currentStepIndex);
  const [edgeDetail, setEdgeDetail] = useState(appState.edgeDetail);
  const [contrast, setContrast] = useState(appState.anySubjectContrast);
  const [saliency, setSaliency] = useState(appState.anySubjectSaliency);
  const [gridDivisions, setGridDivisions] = useState(appState.anySubjectGridSize);
  const [eraseStrokes, setEraseStrokes] = useState<EraseBrushStroke[]>(appState.anySubjectEraseStrokes);
  const [brushEraseActive, setBrushEraseActive] = useState(false);
  const [anySubjectSteps, setAnySubjectSteps] = useState<Step[]>(appState.anySubjectSteps);
  const [drawingSteps, setDrawingSteps] = useState<Step[]>(appState.drawingSteps);
  const [strokeScale, setStrokeScale] = useState<number>(appState.strokeScale);
  const [edgeLayers, setEdgeLayers] = useState<StepLayer[]>([]);
  const [detectorUsed, setDetectorUsed] = useState(appState.detectorUsed);
  const [decodedImage, setDecodedImage] = useState(appState.decodedImage);

  useEffect(() => {
    const unsub = subscribe(() => {
      setSubjectType(appState.subjectType);
      setMode(appState.mode);
      setCurrentStepIndex(appState.currentStepIndex);
      setEdgeDetail(appState.edgeDetail);
      setContrast(appState.anySubjectContrast);
      setSaliency(appState.anySubjectSaliency);
      setGridDivisions(appState.anySubjectGridSize);
      setEraseStrokes(appState.anySubjectEraseStrokes);
      setAnySubjectSteps(appState.anySubjectSteps);
      setDrawingSteps(appState.drawingSteps);
      setStrokeScale(appState.strokeScale);
      setDetectorUsed(appState.detectorUsed);
      setDecodedImage(appState.decodedImage);
    });
    return () => {
      unsub();
    };
  }, []);

  useEffect(() => {
    if (subjectType === 'any' && decodedImage) {
      const { steps } = buildAnySubjectSteps(decodedImage, {
        detail: edgeDetail,
        contrast,
        centerSaliency: saliency,
        eraseStrokes,
        gridDivisions,
        strokeColor:
          appState.overlayColor === 'cyan'
            ? '#00E5FF'
            : appState.overlayColor === 'black'
            ? '#222222'
            : '#D96B43',
      });
      setAnySubjectSteps(steps);
      updateSession({ anySubjectSteps: steps });
      return;
    }

    // Generate edge layers from actual photo pixels if available, or landmark outlines
    if (decodedImage) {
      const strokeColor =
        appState.overlayColor === 'cyan'
          ? '#00E5FF'
          : appState.overlayColor === 'black'
          ? '#222222'
          : '#D96B43';
      const layers = extractEdgeLayers(decodedImage, {
        detail: edgeDetail,
        strokeColor,
      });
      setEdgeLayers(layers);
    } else {
      const layers = buildLandmarkOutlineLayers(appState.landmarks, edgeDetail);
      setEdgeLayers(layers);
    }
  }, [
    subjectType,
    edgeDetail,
    contrast,
    saliency,
    gridDivisions,
    eraseStrokes,
    mode,
    decodedImage,
    appState.landmarks,
    appState.overlayColor,
  ]);

  const handleModeChange = (newMode: DrawingMode) => {
    setMode(newMode);
    updateSession({ mode: newMode });
  };

  const handleStepChange = (index: number) => {
    setCurrentStepIndex(index);
    updateSession({ currentStepIndex: index });
  };

  const handleDetailChange = (val: number) => {
    const clamped = Math.max(0, Math.min(1, val));
    setEdgeDetail(clamped);
    updateSession({ edgeDetail: clamped });
  };

  const screenWidth = Dimensions.get('window').width;
  const canvasWidth = Math.min(screenWidth - 32, 400);
  const imageAspect =
    decodedImage && decodedImage.width > 0
      ? Math.max(0.75, Math.min(1.6, decodedImage.height / decodedImage.width))
      : 1.25;
  const canvasHeight = canvasWidth * imageAspect;

  const addBrushErasePoint = (e: GestureResponderEvent) => {
    if (!brushEraseActive) return;
    const { locationX, locationY } = e.nativeEvent;
    const nx = Math.max(0, Math.min(1, locationX / canvasWidth));
    const ny = Math.max(0, Math.min(1, locationY / canvasHeight));
    const next = [...eraseStrokes, { x: nx, y: ny, radius: 0.08 }];
    setEraseStrokes(next);
    updateSession({ anySubjectEraseStrokes: next });
  };

  if (subjectType === 'any') {
    const safeIdx = Math.max(0, Math.min(3, currentStepIndex));
    const activeAnyStep = anySubjectSteps[safeIdx];
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content} scrollEnabled={!brushEraseActive}>
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backBtnText}>← Back</Text>
          </TouchableOpacity>
          <Text style={styles.screenTitle}>Any Subject Guide</Text>
          <TouchableOpacity style={styles.calibBtn} onPress={() => router.push('/calibrate')}>
            <Text style={styles.calibBtnText}>AR Calib 📐</Text>
          </TouchableOpacity>
        </View>

        {/* 4 Any-Subject Step Pills */}
        <View style={styles.modeSegment}>
          {['1. Grid', '2. Shapes', '3. Outline', '4. 3-Tone'].map((lbl, idx) => (
            <TouchableOpacity
              key={lbl}
              style={[styles.segmentBtn, safeIdx === idx && styles.segmentBtnActive]}
              onPress={() => handleStepChange(idx)}
            >
              <Text style={[styles.segmentText, safeIdx === idx && styles.segmentTextActive]}>
                {lbl}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Preview with Manual Brush Erase support */}
        <View
          style={[styles.previewBox, { width: canvasWidth, height: canvasHeight }]}
          onStartShouldSetResponder={() => brushEraseActive}
          onMoveShouldSetResponder={() => brushEraseActive}
          onResponderGrant={addBrushErasePoint}
          onResponderMove={addBrushErasePoint}
        >
          {appState.imageUri ? (
            <Image
              source={{ uri: appState.imageUri }}
              style={[styles.photo, { width: canvasWidth, height: canvasHeight }]}
              resizeMode="contain"
            />
          ) : (
            <View style={[styles.blankCanvas, { width: canvasWidth, height: canvasHeight }]} />
          )}
          <SvgStepOverlay
            step={activeAnyStep}
            width={canvasWidth}
            height={canvasHeight}
            overlayColor={appState.overlayColor}
            opacity={0.9}
          />
        </View>

        {/* Guided Step Card (matches Loomis 5-Step rhythm) */}
        {activeAnyStep && (
          <View style={styles.anyStepCard}>
            <View style={styles.anyStepHeader}>
              <Text style={styles.anyStepTitle}>{activeAnyStep.title}</Text>
              <View style={styles.anyStepBadge}>
                <Text style={styles.anyStepBadgeText}>{safeIdx + 1} of 4</Text>
              </View>
            </View>
            <Text style={styles.anyStepDesc}>{activeAnyStep.instruction}</Text>
            {activeAnyStep.tip ? (
              <View style={styles.anyTipBox}>
                <Text style={styles.anyTipText}>💡 {activeAnyStep.tip}</Text>
              </View>
            ) : null}
            <View style={styles.anyNavRow}>
              <TouchableOpacity
                style={[styles.anyNavBtn, safeIdx === 0 && styles.anyNavBtnDisabled]}
                disabled={safeIdx === 0}
                onPress={() => handleStepChange(Math.max(0, safeIdx - 1))}
              >
                <Text style={styles.anyNavBtnText}>Previous</Text>
              </TouchableOpacity>
              {safeIdx < 3 ? (
                <TouchableOpacity
                  style={[styles.anyNavBtn, styles.anyNavBtnPrimary]}
                  onPress={() => handleStepChange(Math.min(3, safeIdx + 1))}
                >
                  <Text style={styles.anyNavBtnPrimaryText}>Next Step</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={[styles.anyNavBtn, styles.anyNavBtnPrimary]}
                  onPress={() => router.push('/calibrate')}
                >
                  <Text style={styles.anyNavBtnPrimaryText}>Open AR Calib →</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {/* Controls Card: Detail, Contrast, Saliency Clutter Mask, Grid N, Brush Erase */}
        <View style={styles.sliderCard}>
          <View style={styles.sliderHeader}>
            <Text style={styles.sliderLabel}>Edge Detail</Text>
            <Text style={styles.sliderValue}>{Math.round(edgeDetail * 100)}%</Text>
          </View>
          <View style={styles.sliderBarContainer}>
            {[
              { lbl: 'Simple', val: 0.15 },
              { lbl: 'Low', val: 0.35 },
              { lbl: 'Med', val: 0.55 },
              { lbl: 'Detailed', val: 0.9 },
            ].map((it) => (
              <TouchableOpacity
                key={it.lbl}
                style={[styles.sliderStep, Math.abs(edgeDetail - it.val) < 0.1 && styles.sliderStepActive]}
                onPress={() => handleDetailChange(it.val)}
              >
                <Text style={[styles.sliderStepText, Math.abs(edgeDetail - it.val) < 0.1 && styles.sliderStepTextActive]}>{it.lbl}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={[styles.sliderHeader, { marginTop: 12 }]}>
            <Text style={styles.sliderLabel}>Contrast & Clutter Mask</Text>
            <Text style={styles.sliderValue}>{contrast.toFixed(2)}x • Sal {Math.round(saliency * 100)}%</Text>
          </View>
          <View style={styles.sliderBarContainer}>
            {[0.8, 1.15, 1.5, 1.9].map((cVal) => (
              <TouchableOpacity
                key={cVal}
                style={[styles.sliderStep, Math.abs(contrast - cVal) < 0.1 && styles.sliderStepActive]}
                onPress={() => {
                  setContrast(cVal);
                  updateSession({ anySubjectContrast: cVal });
                }}
              >
                <Text style={[styles.sliderStepText, Math.abs(contrast - cVal) < 0.1 && styles.sliderStepTextActive]}>{cVal}x</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={[styles.sliderBarContainer, { marginTop: 8 }]}>
            {[
              { lbl: 'Bg: Keep', val: 0 },
              { lbl: 'Bg: Clean', val: 0.65 },
              { lbl: 'Bg: Strong', val: 0.95 },
            ].map((sIt) => (
              <TouchableOpacity
                key={sIt.lbl}
                style={[styles.sliderStep, Math.abs(saliency - sIt.val) < 0.15 && styles.sliderStepActive]}
                onPress={() => {
                  setSaliency(sIt.val);
                  updateSession({ anySubjectSaliency: sIt.val });
                }}
              >
                <Text style={[styles.sliderStepText, Math.abs(saliency - sIt.val) < 0.15 && styles.sliderStepTextActive]}>{sIt.lbl}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={[styles.sliderBarContainer, { marginTop: 8 }]}>
            {[3, 4, 6, 8].map((n) => (
              <TouchableOpacity
                key={n}
                style={[styles.sliderStep, gridDivisions === n && styles.sliderStepActive]}
                onPress={() => {
                  setGridDivisions(n);
                  updateSession({ anySubjectGridSize: n });
                }}
              >
                <Text style={[styles.sliderStepText, gridDivisions === n && styles.sliderStepTextActive]}>{n}×{n}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={[styles.sliderBarContainer, { marginTop: 8 }]}>
            <TouchableOpacity
              style={[styles.sliderStep, brushEraseActive && styles.sliderStepActive]}
              onPress={() => setBrushEraseActive(!brushEraseActive)}
            >
              <Text style={[styles.sliderStepText, brushEraseActive && styles.sliderStepTextActive]}>
                {brushEraseActive ? '✏️ Brush ON (Drag)' : '✏️ Brush Erase'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.sliderStep}
              onPress={() => {
                setEraseStrokes([]);
                updateSession({ anySubjectEraseStrokes: [] });
              }}
            >
              <Text style={styles.sliderStepText}>Reset Brush ({eraseStrokes.length})</Text>
            </TouchableOpacity>
          </View>
        </View>

        <TouchableOpacity style={styles.proceedARBtn} onPress={() => router.push('/calibrate')}>
          <Text style={styles.proceedARBtnText}>Proceed to A4 Calibration →</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.screenTitle}>Drawing Guide</Text>
        <TouchableOpacity
          style={styles.calibBtn}
          onPress={() => router.push('/calibrate')}
        >
          <Text style={styles.calibBtnText}>AR Calib 📐</Text>
        </TouchableOpacity>
      </View>

      {/* Mode Segmented Controls */}
      <View style={styles.modeSegment}>
        <TouchableOpacity
          style={[styles.segmentBtn, mode === 'loomis' && styles.segmentBtnActive]}
          onPress={() => handleModeChange('loomis')}
        >
          <Text
            style={[
              styles.segmentText,
              mode === 'loomis' && styles.segmentTextActive,
            ]}
          >
            Guided Steps ({getActiveSteps(drawingSteps).length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.segmentBtn, mode === 'edge' && styles.segmentBtnActive]}
          onPress={() => handleModeChange('edge')}
        >
          <Text
            style={[
              styles.segmentText,
              mode === 'edge' && styles.segmentTextActive,
            ]}
          >
            Edge Outline
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.segmentBtn, mode === 'combined' && styles.segmentBtnActive]}
          onPress={() => handleModeChange('combined')}
        >
          <Text
            style={[
              styles.segmentText,
              mode === 'combined' && styles.segmentTextActive,
            ]}
          >
            Combined
          </Text>
        </TouchableOpacity>
      </View>

      {/* Mode Content: Loomis 5-Step Swiper */}
      {detectorUsed === 'ycbcr_fallback' && (
        <View style={{ width: '100%', backgroundColor: '#FFF7ED', borderColor: '#FDBA74', borderWidth: 1, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 12, marginBottom: 10 }}>
          <Text style={{ fontSize: 11, fontWeight: '700', color: '#9A3412', textAlign: 'center' }}>
            ⚠️ Fallback detector (YCbCr pixel heuristic) active
          </Text>
        </View>
      )}

      {mode === 'loomis' && (
        <LoomisStepViewer
          steps={drawingSteps}
          currentStepIndex={currentStepIndex}
          onStepChange={handleStepChange}
          onToggleStep={(stepId) => toggleDrawingStepEnabled(stepId)}
          onResetAutoSteps={() => setAllDrawingStepsEnabled('auto')}
          photoUri={appState.imageUri}
          imageAspectRatio={imageAspect}
          overlayColor={appState.overlayColor}
          strokeScale={strokeScale}
          onStrokeScaleChange={(val) => {
            setStrokeScale(val);
            updateSession({ strokeScale: val });
          }}
          onProceedToAR={() => router.push('/calibrate')}
        />
      )}

      {/* Mode Content: Edge Outline with Detail Slider */}
      {(mode === 'edge' || mode === 'combined') && (
        <View style={styles.edgeContainer}>
          {/* Detail Slider Card */}
          <View style={styles.sliderCard}>
            <View style={styles.sliderHeader}>
              <Text style={styles.sliderLabel}>Edge Detail Slider</Text>
              <Text style={styles.sliderValue}>
                {edgeDetail <= 0.25
                  ? 'Simple Silhouettes'
                  : edgeDetail <= 0.65
                  ? 'Feature Contours'
                  : 'Detailed Anatomy'} ({Math.round(edgeDetail * 100)}%)
              </Text>
            </View>

            {/* Stepped slider controls */}
            <View style={styles.sliderBarContainer}>
              <TouchableOpacity
                style={[styles.sliderStep, edgeDetail <= 0.1 && styles.sliderStepActive]}
                onPress={() => handleDetailChange(0.0)}
              >
                <Text style={[styles.sliderStepText, edgeDetail <= 0.1 && styles.sliderStepTextActive]}>Simple</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.sliderStep, edgeDetail > 0.1 && edgeDetail <= 0.4 && styles.sliderStepActive]}
                onPress={() => handleDetailChange(0.35)}
              >
                <Text style={[styles.sliderStepText, edgeDetail > 0.1 && edgeDetail <= 0.4 && styles.sliderStepTextActive]}>Low</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.sliderStep, edgeDetail > 0.4 && edgeDetail <= 0.7 && styles.sliderStepActive]}
                onPress={() => handleDetailChange(0.55)}
              >
                <Text style={[styles.sliderStepText, edgeDetail > 0.4 && edgeDetail <= 0.7 && styles.sliderStepTextActive]}>Medium</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.sliderStep, edgeDetail > 0.7 && styles.sliderStepActive]}
                onPress={() => handleDetailChange(1.0)}
              >
                <Text style={[styles.sliderStepText, edgeDetail > 0.7 && styles.sliderStepTextActive]}>Detailed</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Canvas Preview for Edge / Combined */}
          <View
            style={[
              styles.previewBox,
              { width: canvasWidth, height: canvasHeight },
            ]}
          >
            {appState.imageUri ? (
              <Image
                source={{ uri: appState.imageUri }}
                style={[styles.photo, { width: canvasWidth, height: canvasHeight }]}
                resizeMode="contain"
              />
            ) : (
              <View style={[styles.blankCanvas, { width: canvasWidth, height: canvasHeight }]} />
            )}

            {/* Render Edge Outline */}
            <SvgStepOverlay
              layers={edgeLayers}
              width={canvasWidth}
              height={canvasHeight}
              overlayColor={appState.overlayColor}
              opacity={0.9}
            />

            {/* If Combined, also render current active guided step */}
            {mode === 'combined' && (() => {
              const active = getActiveSteps(drawingSteps);
              const cur = active[Math.max(0, Math.min(active.length - 1, currentStepIndex))];
              return (
                <SvgStepOverlay
                  step={cur}
                  width={canvasWidth}
                  height={canvasHeight}
                  overlayColor="black"
                  strokeScale={strokeScale}
                  opacity={0.7}
                />
              );
            })()}
          </View>

          {/* Proceed to AR */}
          <TouchableOpacity
            style={styles.proceedARBtn}
            onPress={() => router.push('/calibrate')}
          >
            <Text style={styles.proceedARBtnText}>Proceed to A4 Calibration →</Text>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 50,
    paddingBottom: 40,
    alignItems: 'center',
  },
  topBar: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  backBtn: {
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
  backBtnText: {
    fontSize: 15,
    color: COLORS.text,
    fontWeight: '600',
  },
  screenTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.text,
  },
  calibBtn: {
    backgroundColor: COLORS.surfaceSubtle,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  calibBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
  },
  modeSegment: {
    flexDirection: 'row',
    width: '100%',
    backgroundColor: COLORS.surfaceSubtle,
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 10,
  },
  segmentBtnActive: {
    backgroundColor: COLORS.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  segmentTextActive: {
    color: COLORS.text,
    fontWeight: '700',
  },
  edgeContainer: {
    width: '100%',
    alignItems: 'center',
  },
  sliderCard: {
    width: '100%',
    backgroundColor: COLORS.surface,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 16,
  },
  sliderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sliderLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  sliderValue: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.accent,
  },
  sliderBarContainer: {
    flexDirection: 'row',
    gap: 8,
  },
  sliderStep: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  sliderStepActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  sliderStepText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
  },
  sliderStepTextActive: {
    color: '#FFF',
    fontWeight: '700',
  },
  previewBox: {
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginBottom: 20,
  },
  photo: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  blankCanvas: {
    position: 'absolute',
    top: 0,
    left: 0,
    backgroundColor: '#FAF7F0',
  },
  proceedARBtn: {
    width: '100%',
    height: 52,
    backgroundColor: COLORS.accent,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  proceedARBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
  },
  anyStepCard: {
    width: '100%',
    backgroundColor: COLORS.surface,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 14,
  },
  anyStepHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  anyStepTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text,
    flex: 1,
    paddingRight: 8,
  },
  anyStepBadge: {
    backgroundColor: COLORS.accentSubtle,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  anyStepBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.accent,
  },
  anyStepDesc: {
    fontSize: 13,
    color: COLORS.textMuted,
    lineHeight: 19,
  },
  anyTipBox: {
    marginTop: 8,
    backgroundColor: COLORS.surfaceSubtle,
    padding: 8,
    borderRadius: 8,
  },
  anyTipText: {
    fontSize: 12,
    color: COLORS.text,
  },
  anyNavRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  anyNavBtn: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  anyNavBtnDisabled: {
    opacity: 0.4,
  },
  anyNavBtnPrimary: {
    backgroundColor: COLORS.text,
    borderColor: COLORS.text,
  },
  anyNavBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
  },
  anyNavBtnPrimaryText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFF',
  },
});

