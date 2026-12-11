import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { ARTrackingState } from '@forma/loomis-core';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../theme';

interface StateHudBarProps {
  arState: ARTrackingState;
  fps: number;
  lagMs: number;
  reprojErrorPx: number | null;
  realtimeMode: boolean;
  showAlignmentPattern: boolean;
  showDebug: boolean;
  showControls: boolean;
  onExit: () => void;
  onToggleLockOrFollow: () => void;
  onToggleAlignmentPattern: () => void;
  onToggleDebug: () => void;
  onToggleControls: () => void;
}

const STATE_DOT_COLOR: Record<ARTrackingState, string> = {
  SCANNING: '#38BDF8',
  CANDIDATE: '#FBBF24',
  TRACKING: '#22C55E',
  LOCKED: '#FFB800',
  LOST: '#EF4444',
};

/**
 * Pure presentational Phase A/B/D top HUD bar separated from AR Canvas logic.
 * Shows AR state chip, Lock / Follow paper toggle, lag (ms), fps, reproj error (px),
 * Alignment Test Pattern toggle, Debug toggle, and Worklet vs Slow Mode badge.
 */
export const StateHudBar: React.FC<StateHudBarProps> = ({
  arState,
  fps,
  lagMs,
  reprojErrorPx,
  realtimeMode,
  showAlignmentPattern,
  showDebug,
  showControls,
  onExit,
  onToggleLockOrFollow,
  onToggleAlignmentPattern,
  onToggleDebug,
  onToggleControls,
}) => {
  const isLocked = arState === 'LOCKED';

  return (
    <View style={styles.container} pointerEvents="box-none">
      <View style={styles.row}>
        <TouchableOpacity style={styles.pill} onPress={onExit}>
          <Text style={styles.pillText}>← Exit</Text>
        </TouchableOpacity>

        {/* State Chip */}
        <View style={styles.stateChip}>
          <View style={[styles.dot, { backgroundColor: STATE_DOT_COLOR[arState] }]} />
          <Text style={styles.stateText}>{arState}</Text>
        </View>

        {/* Single Clear Lock / Follow Paper Button */}
        <TouchableOpacity
          style={[styles.modeBtn, isLocked ? styles.modeBtnLocked : styles.modeBtnFollow]}
          onPress={onToggleLockOrFollow}
        >
          <Text style={styles.modeBtnText}>
            {isLocked ? 'Follow paper' : 'Lock'}
          </Text>
        </TouchableOpacity>

        <View style={styles.rightCluster}>
          <TouchableOpacity
            style={[styles.iconPill, showAlignmentPattern && styles.pillActive]}
            onPress={onToggleAlignmentPattern}
          >
            <Text style={styles.pillText}>📐</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.iconPill, showDebug && styles.pillActive]}
            onPress={onToggleDebug}
          >
            <Text style={styles.pillText}>🐞</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.pill} onPress={onToggleControls}>
            <Text style={styles.pillText}>{showControls ? 'Hide' : 'HUD'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Sub-telemetry strip: lag, fps, reproj px, engine mode */}
      <View style={styles.metricsStrip} pointerEvents="none">
        <Text style={styles.metricsText}>
          {fps.toFixed(1)} fps • lag {lagMs}ms • reproj {reprojErrorPx !== null ? `${reprojErrorPx.toFixed(2)}px` : '-'} •{' '}
          {realtimeMode ? 'Worklet RT' : 'Slow mode (Expo Go)'}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 42,
    left: SPACING.sm,
    right: SPACING.sm,
    gap: SPACING.xxs,
    zIndex: 25,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xxs,
  },
  pill: {
    backgroundColor: 'rgba(18, 18, 22, 0.82)',
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
  },
  iconPill: {
    backgroundColor: 'rgba(18, 18, 22, 0.82)',
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: RADII.pill,
  },
  pillActive: {
    backgroundColor: COLORS.success,
  },
  pillText: {
    color: '#FFF',
    fontSize: FONT_SIZES.xs,
    fontWeight: '700',
  },
  stateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(18, 18, 22, 0.86)',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  stateText: {
    color: '#FFF',
    fontSize: FONT_SIZES.xs,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  modeBtn: {
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
  },
  modeBtnLocked: {
    backgroundColor: '#2563EB',
  },
  modeBtnFollow: {
    backgroundColor: COLORS.accent,
  },
  modeBtnText: {
    color: '#FFF',
    fontSize: FONT_SIZES.xs,
    fontWeight: '800',
  },
  rightCluster: {
    flexDirection: 'row',
    gap: 4,
  },
  metricsStrip: {
    alignSelf: 'center',
    backgroundColor: 'rgba(12, 12, 16, 0.78)',
    paddingVertical: 3,
    paddingHorizontal: 10,
    borderRadius: RADII.sm,
  },
  metricsText: {
    color: '#E5E7EB',
    fontSize: FONT_SIZES.xs,
    fontWeight: '600',
  },
});
