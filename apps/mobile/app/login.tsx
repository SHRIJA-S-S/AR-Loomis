import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { COLORS } from '../src/theme/colors';

export default function LoginScreen() {
  const router = useRouter();

  const handleGuestLogin = () => {
    router.replace('/home');
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>OFFLINE FIRST</Text>
        </View>
        <Text style={styles.title}>Welcome to AR LOOMIS ART</Text>
        <Text style={styles.subtitle}>
          The classical Andrew Loomis head construction method brought to life with live on-device AR guidance.
        </Text>
      </View>

      <View style={styles.card}>
        <View style={styles.benefitRow}>
          <Text style={styles.benefitIcon}>🔒</Text>
          <View style={styles.benefitTextCol}>
            <Text style={styles.benefitTitle}>Private & On-Device</Text>
            <Text style={styles.benefitDesc}>
              No accounts, passwords, or network servers. Your portraits and drawings never leave this device.
            </Text>
          </View>
        </View>

        <View style={styles.benefitRow}>
          <Text style={styles.benefitIcon}>📐</Text>
          <View style={styles.benefitTextCol}>
            <Text style={styles.benefitTitle}>Loomis 5-Step System</Text>
            <Text style={styles.benefitDesc}>
              Sphere, side cuts, brow cross, thirds, and jaw contours mapped directly from facial anatomy.
            </Text>
          </View>
        </View>

        <View style={styles.benefitRow}>
          <Text style={styles.benefitIcon}>📱</Text>
          <View style={styles.benefitTextCol}>
            <Text style={styles.benefitTitle}>Live Paper AR Locking</Text>
            <Text style={styles.benefitDesc}>
              Calibrate to an A4 sheet on your desk. Lines float on your screen locked to the paper.
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity style={styles.primaryBtn} onPress={handleGuestLogin}>
          <Text style={styles.primaryBtnText}>Continue as Guest</Text>
        </TouchableOpacity>
        <Text style={styles.disclaimer}>
          By continuing, you acknowledge that all processing is performed locally on your device.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingHorizontal: 24,
    paddingVertical: 50,
    justifyContent: 'space-between',
  },
  header: {
    marginTop: 20,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.accentSubtle,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 6,
    marginBottom: 12,
  },
  badgeText: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  title: {
    fontSize: 32,
    fontWeight: '800',
    color: COLORS.text,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 15,
    color: COLORS.textMuted,
    lineHeight: 22,
    marginTop: 8,
  },
  card: {
    backgroundColor: COLORS.surface,
    padding: 20,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 18,
  },
  benefitRow: {
    flexDirection: 'row',
    gap: 14,
    alignItems: 'flex-start',
  },
  benefitIcon: {
    fontSize: 22,
  },
  benefitTextCol: {
    flex: 1,
  },
  benefitTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  benefitDesc: {
    fontSize: 13,
    color: COLORS.textMuted,
    lineHeight: 18,
    marginTop: 2,
  },
  actions: {
    gap: 12,
    alignItems: 'center',
  },
  primaryBtn: {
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
  primaryBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
  },
  disclaimer: {
    fontSize: 11,
    color: COLORS.textLight,
    textAlign: 'center',
    lineHeight: 16,
  },
});

