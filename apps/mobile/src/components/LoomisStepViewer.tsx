import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  Image,
} from 'react-native';
import { Step } from '@forma/loomis-core';
import { SvgStepOverlay } from './SvgStepOverlay';
import { COLORS } from '../theme/colors';

interface LoomisStepViewerProps {
  steps: Step[];
  currentStepIndex: number;
  onStepChange: (index: number) => void;
  photoUri?: string | null;
  imageAspectRatio?: number;
  overlayColor?: 'black' | 'cyan' | 'red';
  onProceedToAR?: () => void;
}

export const LoomisStepViewer: React.FC<LoomisStepViewerProps> = ({
  steps,
  currentStepIndex,
  onStepChange,
  photoUri,
  imageAspectRatio = 1.25,
  overlayColor = 'red',
  onProceedToAR,
}) => {
  const [zoomLevel, setZoomLevel] = useState(1.0);
  const screenWidth = Dimensions.get('window').width;
  const canvasWidth = Math.min(screenWidth - 32, 420);
  const clampedRatio = Math.max(0.75, Math.min(1.6, imageAspectRatio || 1.25));
  const canvasHeight = canvasWidth * clampedRatio;

  const currentStep = steps[currentStepIndex] || steps[0];

  const handlePrev = () => {
    if (currentStepIndex > 0) {
      onStepChange(currentStepIndex - 1);
    }
  };

  const handleNext = () => {
    if (currentStepIndex < steps.length - 1) {
      onStepChange(currentStepIndex + 1);
    }
  };

  const handleZoomIn = () => setZoomLevel((z) => Math.min(2.5, z + 0.25));
  const handleZoomOut = () => setZoomLevel((z) => Math.max(0.75, z - 0.25));
  const handleResetZoom = () => setZoomLevel(1.0);

  return (
    <View style={styles.container}>
      {/* Step Indicators */}
      <View style={styles.stepIndicatorRow}>
        {steps.map((s, idx) => (
          <TouchableOpacity
            key={s.id}
            onPress={() => onStepChange(idx)}
            style={[
              styles.stepBadge,
              idx === currentStepIndex && styles.stepBadgeActive,
            ]}
          >
            <Text
              style={[
                styles.stepBadgeText,
                idx === currentStepIndex && styles.stepBadgeTextActive,
              ]}
            >
              Step {idx + 1}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Canvas Viewport with Zoom */}
      <View
        style={[
          styles.canvasViewport,
          { width: canvasWidth, height: canvasHeight },
        ]}
      >
        <View
          style={[
            styles.zoomWrapper,
            {
              width: canvasWidth,
              height: canvasHeight,
              transform: [{ scale: zoomLevel }],
            },
          ]}
        >
          {/* Base photo or portrait placeholder */}
          {photoUri ? (
            <Image
              source={{ uri: photoUri }}
              style={[styles.photo, { width: canvasWidth, height: canvasHeight }]}
              resizeMode="contain"
            />
          ) : (
            <View style={[styles.blankCanvas, { width: canvasWidth, height: canvasHeight }]}>
              <View style={styles.placeholderFaceOutline} />
            </View>
          )}

          {/* SVG Overlay for Current Step */}
          <SvgStepOverlay
            step={currentStep}
            width={canvasWidth}
            height={canvasHeight}
            overlayColor={overlayColor}
            opacity={0.9}
          />
        </View>

        {/* Floating Zoom Controls */}
        <View style={styles.zoomControls}>
          <TouchableOpacity onPress={handleZoomIn} style={styles.zoomBtn}>
            <Text style={styles.zoomBtnText}>+</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleResetZoom} style={styles.zoomBtn}>
            <Text style={styles.zoomBtnTextSm}>{Math.round(zoomLevel * 100)}%</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleZoomOut} style={styles.zoomBtn}>
            <Text style={styles.zoomBtnText}>-</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Instructional Card */}
      <View style={styles.instructionCard}>
        <View style={styles.titleRow}>
          <Text style={styles.stepTitle}>{currentStep?.title}</Text>
          <Text style={styles.stepCounter}>
            {currentStepIndex + 1} of {steps.length}
          </Text>
        </View>
        <Text style={styles.instructionText}>{currentStep?.instruction}</Text>
        {currentStep?.tip ? (
          <View style={styles.tipBox}>
            <Text style={styles.tipLabel}>Loomis Tip:</Text>
            <Text style={styles.tipText}>{currentStep.tip}</Text>
          </View>
        ) : null}
      </View>

      {/* Navigation Buttons */}
      <View style={styles.navigationRow}>
        <TouchableOpacity
          onPress={handlePrev}
          disabled={currentStepIndex === 0}
          style={[
            styles.navBtn,
            currentStepIndex === 0 && styles.navBtnDisabled,
          ]}
        >
          <Text style={styles.navBtnText}>Previous</Text>
        </TouchableOpacity>

        {currentStepIndex < steps.length - 1 ? (
          <TouchableOpacity onPress={handleNext} style={[styles.navBtn, styles.navBtnPrimary]}>
            <Text style={styles.navBtnPrimaryText}>Next Step</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            onPress={onProceedToAR}
            style={[styles.navBtn, styles.navBtnPrimary]}
          >
            <Text style={styles.navBtnPrimaryText}>Open AR Canvas</Text>
          </TouchableOpacity>
        )}
      </View>
      {currentStepIndex < steps.length - 1 && (
        <TouchableOpacity
          onPress={onProceedToAR}
          style={[styles.navBtn, styles.navBtnPrimary, { flex: 0, width: '100%', marginTop: 8 }]}
        >
          <Text style={styles.navBtnPrimaryText}>Proceed to A4 Calibration →</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    width: '100%',
  },
  stepIndicatorRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    marginVertical: 10,
    flexWrap: 'wrap',
  },
  stepBadge: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  stepBadgeActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  stepBadgeText: {
    fontSize: 13,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  stepBadgeTextActive: {
    color: '#FFF',
  },
  canvasViewport: {
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderFaceOutline: {
    width: '55%',
    height: '65%',
    borderRadius: 100,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.06)',
    borderStyle: 'dashed',
  },
  zoomControls: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: 'rgba(34, 34, 36, 0.75)',
    borderRadius: 24,
    flexDirection: 'column',
    padding: 4,
    gap: 4,
  },
  zoomBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomBtnText: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: 'bold',
  },
  zoomBtnTextSm: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: '600',
  },
  instructionCard: {
    width: '92%',
    backgroundColor: COLORS.surface,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 14,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  stepTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.text,
  },
  stepCounter: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.accent,
  },
  instructionText: {
    fontSize: 14,
    color: COLORS.text,
    lineHeight: 20,
    marginBottom: 8,
  },
  tipBox: {
    backgroundColor: COLORS.accentSubtle,
    padding: 10,
    borderRadius: 8,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.accent,
  },
  tipLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.accent,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  tipText: {
    fontSize: 13,
    color: COLORS.text,
    lineHeight: 18,
  },
  navigationRow: {
    flexDirection: 'row',
    width: '92%',
    justifyContent: 'space-between',
    marginTop: 14,
    marginBottom: 20,
    gap: 12,
  },
  navBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBtnDisabled: {
    opacity: 0.4,
  },
  navBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.text,
  },
  navBtnPrimary: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  navBtnPrimaryText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFF',
  },
});

