import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Dimensions,
  Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import { COLORS } from '../src/theme/colors';
import { LoomisStepViewer } from '../src/components/LoomisStepViewer';
import { SvgStepOverlay } from '../src/components/SvgStepOverlay';
import {
  appState,
  updateSession,
  DrawingMode,
  subscribe,
} from '../src/services/store';
import {
  buildLandmarkOutlineLayers,
  extractEdgeLayers,
  StepLayer,
} from '@forma/loomis-core';

export default function ModeScreen() {
  const router = useRouter();
  const [mode, setMode] = useState<DrawingMode>(appState.mode);
  const [currentStepIndex, setCurrentStepIndex] = useState(appState.currentStepIndex);
  const [edgeDetail, setEdgeDetail] = useState(appState.edgeDetail);
  const [edgeLayers, setEdgeLayers] = useState<StepLayer[]>([]);
  const [detectorUsed, setDetectorUsed] = useState(appState.detectorUsed);
  const [decodedImage, setDecodedImage] = useState(appState.decodedImage);

  useEffect(() => {
    const unsub = subscribe(() => {
      setMode(appState.mode);
      setCurrentStepIndex(appState.currentStepIndex);
      setEdgeDetail(appState.edgeDetail);
      setDetectorUsed(appState.detectorUsed);
      setDecodedImage(appState.decodedImage);
    });
    return () => {
      unsub();
    };
  }, []);

  useEffect(() => {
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
  }, [edgeDetail, mode, decodedImage, appState.landmarks, appState.overlayColor]);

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
            Loomis Steps (1-5)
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
          steps={appState.loomisSteps}
          currentStepIndex={currentStepIndex}
          onStepChange={handleStepChange}
          photoUri={appState.imageUri}
          imageAspectRatio={imageAspect}
          overlayColor={appState.overlayColor}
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
                <Text style={styles.sliderStepText}>Simple</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.sliderStep, edgeDetail > 0.1 && edgeDetail <= 0.4 && styles.sliderStepActive]}
                onPress={() => handleDetailChange(0.35)}
              >
                <Text style={styles.sliderStepText}>Low</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.sliderStep, edgeDetail > 0.4 && edgeDetail <= 0.7 && styles.sliderStepActive]}
                onPress={() => handleDetailChange(0.55)}
              >
                <Text style={styles.sliderStepText}>Medium</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.sliderStep, edgeDetail > 0.7 && styles.sliderStepActive]}
                onPress={() => handleDetailChange(1.0)}
              >
                <Text style={styles.sliderStepText}>Detailed</Text>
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

            {/* If Combined, also render current Loomis step */}
            {mode === 'combined' && (
              <SvgStepOverlay
                step={appState.loomisSteps[currentStepIndex]}
                width={canvasWidth}
                height={canvasHeight}
                overlayColor="black"
                opacity={0.7}
              />
            )}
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
});

