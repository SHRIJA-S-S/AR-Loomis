import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { COLORS } from '../theme/colors';

interface ConsentNoticeBannerProps {
  onAcknowledge: () => void;
}

export const ConsentNoticeBanner: React.FC<ConsentNoticeBannerProps> = ({
  onAcknowledge,
}) => {
  return (
    <View style={styles.banner}>
      <View style={styles.iconContainer}>
        <Text style={styles.icon}>🔒</Text>
      </View>
      <View style={styles.textContainer}>
        <Text style={styles.noticeText}>
          AR LOOMIS ART processes all photos and landmarks 100% locally on your device. No data or images are ever uploaded to a server.
        </Text>
      </View>
      <TouchableOpacity style={styles.ackBtn} onPress={onAcknowledge}>
        <Text style={styles.ackBtnText}>Got it</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    backgroundColor: '#FAF5ED',
    borderWidth: 1,
    borderColor: '#E6D7C3',
    borderRadius: 12,
    padding: 12,
    marginHorizontal: 16,
    marginVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconContainer: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#EDE1D1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    fontSize: 14,
  },
  textContainer: {
    flex: 1,
  },
  noticeText: {
    fontSize: 12,
    lineHeight: 16,
    color: COLORS.text,
    fontWeight: '500',
  },
  ackBtn: {
    backgroundColor: COLORS.accent,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  ackBtnText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '700',
  },
});

