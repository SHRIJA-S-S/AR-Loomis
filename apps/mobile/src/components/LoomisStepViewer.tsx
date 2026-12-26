import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  Image,
  ScrollView,
} from 'react-native';
import {
  Step,
  getActiveSteps,
  getPreviousFadedLayers,
} from '@forma/loomis-core';
import { SvgStepOverlay } from './SvgStepOverlay';
import { COLORS } from '../theme/colors';

interface LoomisStepViewerProps {
  steps: Step[];
  currentStepIndex: number;
  onStepChange: (index: number) => void;
  onToggleStep?: (stepId: number) => void;
  onResetAutoSteps?: () => void;
  photoUri?: string | null;
  imageAspectRatio?: number;
  overlayColor?: 'black' | 'cyan' | 'red';
  strokeScale?: number;
  onStrokeScaleChange?: (scale: number) => void;
  onProceedToAR?: () => void;
}

export const LoomisStepViewer: React.FC<LoomisStepViewerProps> = ({
  steps,
  currentStepIndex,
  onStepChange,
  onToggleStep,
  onResetAutoSteps,
  photoUri,
  imageAspectRatio = 1.25,
  overlayColor = 'red',
  strokeScale = 1.0,
  onStrokeScaleChange,
  onProceedToAR,
}) => {
  const [zoomLevel, setZoomLevel] = useState(1.0);
  const [showStepManager, setShowStepManager] = useState(false);

  const activeSteps = useMemo(() => {
    const filtered = getActiveSteps(steps);
    return filtered.length > 0 ? filtered : steps;
  }, [steps]);

  const safeIdx = Math.max(0, Math.min(activeSteps.length - 1, currentStepIndex));
  const currentStep = activeSteps[safeIdx] || activeSteps[0];
  const fadedLayers = useMemo(
    () => getPreviousFadedLayers(activeSteps, safeIdx),
    [activeSteps, safeIdx]
  );

  const screenWidth = Dimensions.get('window').width;
  const canvasWidth = Math.min(screenWidth - 32, 420);
  const clampedRatio = Math.max(0.75, Math.min(1.6, imageAspectRatio || 1.25));
  const canvasHeight = canvasWidth * clampedRatio;

  const progressPct =
    activeSteps.length > 0 ? ((safeIdx + 1) / activeSteps.length) * 100 : 100;
  const skippedCount = Math.max(0, steps.length - activeSteps.length);

  const handlePrev = () => {
    if (safeIdx > 0) {
      onStepChange(safeIdx - 1);
    }
  };

  const handleNext = () => {
    if (safeIdx < activeSteps.length - 1) {
      onStepChange(safeIdx + 1);
    }
  };

  const handleZoomIn = () => setZoomLevel((z) => Math.min(2.5, z + 0.25));
  const handleZoomOut = () => setZoomLevel((z) => Math.max(0.75, z - 0.25));
  const handleResetZoom = () => setZoomLevel(1.0);

  return (
    <View style={styles.container}>
      {/* Step Progress Bar */}
      <View style={styles.progressWrap}>
        <View style={styles.progressMetaRow}>
          <Text style={styles.progressText}>
            Step {safeIdx + 1} of {activeSteps.length}
            {skippedCount > 0 ? ` (${skippedCount} skipped)` : ''}
          </Text>
          {onToggleStep && (
            <TouchableOpacity
              style={styles.manageStepsBtn}
              onPress={() => setShowStepManager(!showStepManager)}
            >
              <Text style={styles.manageStepsBtnText}>
                {showStepManager ? 'Done' : 'Steps Filter'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
        </View>
      </View>

      {/* Collapsible Step Skip / Toggle Drawer */}
      {showStepManager && onToggleStep && (
        <View style={styles.stepManagerCard}>
          <View style={styles.stepManagerHeader}>
            <Text style={styles.stepManagerTitle}>
              Toggle Steps (auto-skips inapplicable)
            </Text>
            {onResetAutoSteps && (
              <TouchableOpacity onPress={onResetAutoSteps}>
                <Text style={styles.resetAutoText}>Auto-Skip</Text>
              </TouchableOpacity>
            )}
          </View>
          {steps.map((s) => {
            const isOn = s.enabled !== false;
            return (
              <TouchableOpacity
                key={s.id}
                style={styles.stepToggleRow}
                onPress={() => onToggleStep(s.id)}
              >
                <View style={[styles.checkDot, isOn && styles.checkDotOn]}>
                  <Text style={styles.checkMark}>{isOn ? '✓' : ''}</Text>
                </View>
                <Text
                  style={[
                    styles.stepToggleLabel,
                    !isOn && styles.stepToggleLabelOff,
                  ]}
                  numberOfLines={1}
                >
                  {s.title}
                  {s.applicable === false ? ' (auto-skipped)' : ''}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Horizontal Step Indicators */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.stepIndicatorRow}
        style={styles.stepScroller}
      >
        {activeSteps.map((s, idx) => {
          const isCurrent = idx === safeIdx;
          const isPast = idx < safeIdx;
          return (
            <TouchableOpacity
              key={s.id}
              onPress={() => onStepChange(idx)}
              style={[
                styles.stepBadge,
                isPast && styles.stepBadgePast,
                isCurrent && styles.stepBadgeActive,
              ]}
            >
              <Text
                style={[
                  styles.stepBadgeText,
                  isPast && styles.stepBadgeTextPast,
                  isCurrent && styles.stepBadgeTextActive,
                ]}
              >
                Step {idx + 1}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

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

          {/* Previous steps faded + Current step bold */}
          <SvgStepOverlay
            step={currentStep}
            fadedLayers={fadedLayers}
            width={canvasWidth}
            height={canvasHeight}
            overlayColor={overlayColor}
            strokeScale={strokeScale}
            opacity={0.95}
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

      {/* Optional Thickness Row */}
      {onStrokeScaleChange && (
        <View style={styles.thicknessRow}>
          <Text style={styles.thicknessLabel}>Line Thickness:</Text>
          {[
            { lbl: 'Thin', val: 0.7 },
            { lbl: 'Med', val: 1.0 },
            { lbl: 'Bold', val: 1.45 },
            { lbl: 'Thick', val: 1.9 },
          ].map((opt) => (
            <TouchableOpacity
              key={opt.lbl}
              style={[
                styles.thicknessChip,
                Math.abs(strokeScale - opt.val) < 0.15 && styles.thicknessChipActive,
              ]}
              onPress={() => onStrokeScaleChange(opt.val)}
            >
              <Text
                style={[
                  styles.thicknessChipText,
                  Math.abs(strokeScale - opt.val) < 0.15 && styles.thicknessChipTextActive,
                ]}
              >
                {opt.lbl}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Instructional Card */}
      <View style={styles.instructionCard}>
        <View style={styles.titleRow}>
          <Text style={styles.stepTitle}>{currentStep?.title}</Text>
          <Text style={styles.stepCounter}>
            {safeIdx + 1} of {activeSteps.length}
          </Text>
        </View>
        <Text style={styles.instructionText}>
          {currentStep?.hint || currentStep?.instruction}
        </Text>
        {currentStep?.tip && currentStep.tip !== currentStep.hint ? (
          <View style={styles.tipBox}>
            <Text style={styles.tipLabel}>AR Loomis Tip:</Text>
            <Text style={styles.tipText}>{currentStep.tip}</Text>
          </View>
        ) : null}
      </View>

      {/* Navigation Buttons */}
      <View style={styles.navigationRow}>
        <TouchableOpacity
          onPress={handlePrev}
          disabled={safeIdx === 0}
          style={[
            styles.navBtn,
            safeIdx === 0 && styles.navBtnDisabled,
          ]}
        >
          <Text style={styles.navBtnText}>Previous</Text>
        </TouchableOpacity>

        {safeIdx < activeSteps.length - 1 ? (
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
      {safeIdx < activeSteps.length - 1 && (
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
  progressWrap: {
    width: '94%',
    marginTop: 4,
    marginBottom: 4,
  },
  progressMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
  },
  progressText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  manageStepsBtn: {
    paddingVertical: 3,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  manageStepsBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.accent,
  },
  progressTrack: {
    width: '100%',
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.border,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: COLORS.accent,
  },
  stepManagerCard: {
    width: '94%',
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    marginVertical: 6,
    gap: 5,
  },
  stepManagerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  stepManagerTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  resetAutoText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.accent,
  },
  stepToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 3,
  },
  checkDot: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkDotOn: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  checkMark: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '800',
  },
  stepToggleLabel: {
    flex: 1,
    fontSize: 12,
    color: COLORS.text,
    fontWeight: '600',
  },
  stepToggleLabelOff: {
    color: COLORS.textMuted,
    textDecorationLine: 'line-through',
  },
  stepScroller: {
    width: '100%',
    marginVertical: 8,
  },
  stepIndicatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  stepBadge: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  stepBadgePast: {
    opacity: 0.65,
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
  stepBadgeTextPast: {
    color: COLORS.text,
  },
  stepBadgeTextActive: {
    color: '#FFF',
    fontWeight: '700',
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
  thicknessRow: {
    width: '94%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    gap: 6,
  },
  thicknessLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  thicknessChip: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  thicknessChipActive: {
    backgroundColor: COLORS.text,
    borderColor: COLORS.text,
  },
  thicknessChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  thicknessChipTextActive: {
    color: '#FFF',
    fontWeight: '700',
  },
  instructionCard: {
    width: '92%',
    backgroundColor: COLORS.surface,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 12,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
    gap: 8,
  },
  stepTitle: {
    flex: 1,
    fontSize: 16,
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
