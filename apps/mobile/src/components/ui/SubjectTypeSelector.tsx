import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { SubjectType } from '../../services/store';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../theme';

interface SubjectTypeSelectorProps {
  subjectType: SubjectType;
  onSelect: (type: SubjectType) => void;
}

/**
 * Pure presentational selector allowing artists to pick Face (Loomis) or Any Subject.
 */
export const SubjectTypeSelector: React.FC<SubjectTypeSelectorProps> = ({
  subjectType,
  onSelect,
}) => {
  return (
    <View style={styles.container}>
      <Text style={styles.label}>Subject Mode</Text>
      <View style={styles.segmentRow}>
        <TouchableOpacity
          style={[styles.btn, subjectType === 'face' && styles.btnActive]}
          onPress={() => onSelect('face')}
        >
          <Text style={[styles.btnText, subjectType === 'face' && styles.btnTextActive]}>
            👤 Face (Loomis)
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.btn, subjectType === 'any' && styles.btnActive]}
          onPress={() => onSelect('any')}
        >
          <Text style={[styles.btnText, subjectType === 'any' && styles.btnTextActive]}>
            🪴 Any subject
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: SPACING.xs,
    gap: SPACING.xxs,
  },
  label: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '700',
    color: COLORS.text,
  },
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceSubtle,
    borderRadius: RADII.md,
    padding: 4,
    gap: 4,
  },
  btn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: RADII.sm,
    alignItems: 'center',
  },
  btnActive: {
    backgroundColor: COLORS.surface,
  },
  btnText: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  btnTextActive: {
    color: COLORS.text,
    fontWeight: '700',
  },
});
