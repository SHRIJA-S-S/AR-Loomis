import React from 'react';
import { Modal, View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { ARUCO_4X4_CORNER_CODES } from '../worklets/paperWorkletDetector';
import { COLORS } from '../theme/colors';

interface ArucoMarkerGuideModalProps {
  visible: boolean;
  onClose: () => void;
}

const MARKER_LABELS = ['ID 0 • Top-Left', 'ID 1 • Top-Right', 'ID 2 • Bottom-Right', 'ID 3 • Bottom-Left'];

const MarkerSvg: React.FC<{ code: number[]; size?: number }> = ({ code, size = 78 }) => {
  const cell = size / 6;
  const whiteCells: { r: number; c: number }[] = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (code[r * 4 + c] === 1) {
        whiteCells.push({ r: r + 1, c: c + 1 });
      }
    }
  }
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Rect x={0} y={0} width={size} height={size} fill="#000" />
      {whiteCells.map((cellPos, idx) => (
        <Rect
          key={idx}
          x={cellPos.c * cell}
          y={cellPos.r * cell}
          width={cell}
          height={cell}
          fill="#FFF"
        />
      ))}
    </Svg>
  );
};

/**
 * Displays the 4 corner ArUco 4x4 markers (IDs 0-3) used by optional Marker Mode
 * for rock-solid tracking on plain white A4 paper over bright desks.
 */
export const ArucoMarkerGuideModal: React.FC<ArucoMarkerGuideModalProps> = ({
  visible,
  onClose,
}) => {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>ArUco Corner Marker Mode</Text>
          <Text style={styles.sub}>
            Place or print these 4 markers at the corners of your A4 paper for rock-solid tracking on plain white surfaces. Tracking still holds if 1 corner is covered.
          </Text>

          <View style={styles.grid}>
            {ARUCO_4X4_CORNER_CODES.map((code, idx) => (
              <View key={idx} style={styles.cell}>
                <View style={styles.markerFrame}>
                  <MarkerSvg code={code} />
                </View>
                <Text style={styles.label}>{MARKER_LABELS[idx]}</Text>
              </View>
            ))}
          </View>

          <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeBtnText}>Done</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#18181C',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  title: {
    color: '#FFF',
    fontSize: 17,
    fontWeight: '800',
  },
  sub: {
    color: '#CBD5E1',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 6,
    marginBottom: 14,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  cell: {
    width: '47%',
    alignItems: 'center',
    backgroundColor: '#232329',
    borderRadius: 12,
    padding: 10,
  },
  markerFrame: {
    backgroundColor: '#FFF',
    padding: 8,
    borderRadius: 6,
  },
  label: {
    color: '#E5E7EB',
    fontSize: 11,
    fontWeight: '700',
    marginTop: 8,
    textAlign: 'center',
  },
  closeBtn: {
    marginTop: 16,
    backgroundColor: COLORS.accent,
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
  },
  closeBtnText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
