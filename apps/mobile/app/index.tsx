import React, { useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import Svg, { Circle, Line } from 'react-native-svg';
import { COLORS } from '../src/theme/colors';

export default function SplashScreen() {
  const router = useRouter();

  useEffect(() => {
    const timer = setTimeout(() => {
      router.replace('/login');
    }, 1800);
    return () => clearTimeout(timer);
  }, [router]);

  return (
    <View style={styles.container}>
      <View style={styles.logoContainer}>
        {/* Geometric Loomis Sphere Mark */}
        <Svg width={140} height={140} viewBox="0 0 100 100">
          <Circle
            cx={50}
            cy={50}
            r={36}
            stroke={COLORS.accent}
            strokeWidth={3}
            fill="none"
          />
          {/* Side cut ellipse */}
          <Circle
            cx={65}
            cy={50}
            r={18}
            stroke={COLORS.textMuted}
            strokeWidth={1.5}
            strokeDasharray="3, 3"
            fill="none"
          />
          {/* Facial midline */}
          <Line
            x1={50}
            y1={14}
            x2={50}
            y2={86}
            stroke={COLORS.accent}
            strokeWidth={2}
          />
          {/* Brow line equator */}
          <Line
            x1={14}
            y1={50}
            x2={86}
            y2={50}
            stroke={COLORS.text}
            strokeWidth={2.5}
          />
          {/* Hairline & nose thirds */}
          <Line
            x1={22}
            y1={32}
            x2={78}
            y2={32}
            stroke={COLORS.textMuted}
            strokeWidth={1.2}
            strokeDasharray="2, 2"
          />
          <Line
            x1={24}
            y1={68}
            x2={76}
            y2={68}
            stroke={COLORS.textMuted}
            strokeWidth={1.2}
            strokeDasharray="2, 2"
          />
        </Svg>

        <Text style={styles.brandTitle}>AR LOOMIS ART</Text>
        <Text style={styles.brandSubtitle}>AR Loomis Drawing Assistant</Text>
      </View>

      <View style={styles.footer}>
        <TouchableOpacity
          style={styles.continueBtn}
          onPress={() => router.replace('/login')}
        >
          <Text style={styles.continueBtnText}>Get Started</Text>
        </TouchableOpacity>
        <Text style={styles.tagline}>
          100% On-Device • Classical Loomis Method
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 60,
    paddingHorizontal: 24,
  },
  logoContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  brandTitle: {
    fontSize: 38,
    fontWeight: '800',
    color: COLORS.text,
    letterSpacing: 6,
    marginTop: 24,
  },
  brandSubtitle: {
    fontSize: 15,
    color: COLORS.textMuted,
    fontWeight: '500',
    letterSpacing: 1,
    marginTop: 6,
  },
  footer: {
    width: '100%',
    alignItems: 'center',
    gap: 16,
  },
  continueBtn: {
    width: '100%',
    height: 54,
    backgroundColor: COLORS.accent,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: COLORS.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  continueBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  tagline: {
    fontSize: 12,
    color: COLORS.textLight,
    fontWeight: '500',
  },
});

