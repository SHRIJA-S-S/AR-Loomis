import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { COLORS } from '../theme/colors';

interface DriftAlertBannerProps {
  isDrifting: boolean;
  onRecalibrate: () => void;
  onDismiss?: () => void;
}

export const DriftAlertBanner: React.FC<DriftAlertBannerProps> = ({
  isDrifting,
  onRecalibrate,
  onDismiss,
}) => {
  if (!isDrifting) return null;

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <View style={styles.indicator} />
        <View style={styles.textContainer}>
          <Text style={styles.title}>Paper Shift Detected</Text>
          <Text style={styles.subtitle}>
            Phone or paper has moved. Realign device or recalibrate corners.
          </Text>
        </View>
      </View>
      <View style={styles.actionRow}>
        <TouchableOpacity style={styles.recalibrateBtn} onPress={onRecalibrate}>
          <Text style={styles.recalibrateText}>Recalibrate</Text>
        </TouchableOpacity>
        {onDismiss ? (
          <TouchableOpacity style={styles.dismissBtn} onPress={onDismiss}>
            <Text style={styles.dismissText}>Ignore</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 50,
    left: 16,
    right: 16,
    backgroundColor: '#FFF1EE',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#FF4D4F',
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 6,
    zIndex: 999,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  indicator: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#FF4D4F',
  },
  textContainer: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: '#A8071A',
  },
  subtitle: {
    fontSize: 12,
    color: '#5C1D24',
    marginTop: 2,
    lineHeight: 16,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 10,
  },
  recalibrateBtn: {
    backgroundColor: '#FF4D4F',
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  recalibrateText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  dismissBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  dismissText: {
    color: '#5C1D24',
    fontSize: 13,
  },
});

