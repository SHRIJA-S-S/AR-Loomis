import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { COLORS } from '../src/theme/colors';
import { deleteAllData } from '../src/services/db';
import { resetSession, appState } from '../src/services/store';

export default function SettingsScreen() {
  const router = useRouter();
  const [wipeFeedback, setWipeFeedback] = useState<string | null>(null);

  const handleDeleteAllData = async () => {
    try {
      await deleteAllData();
      resetSession();
      setWipeFeedback('All local data, SQLite records, saved image files, session state, and consent preferences have been permanently deleted.');
    } catch (e) {
      console.error('Delete error:', e);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.screenTitle}>Settings & Privacy</Text>
        <View style={{ width: 50 }} />
      </View>

      {/* Privacy Guarantee Card */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardIcon}>🛡️</Text>
          <Text style={styles.cardHeading}>Zero Network Privacy</Text>
        </View>
        <Text style={styles.cardBody}>
          Forma is engineered as a strictly offline, on-device application. No camera frames, landmarks, sketches, or telemetry are ever transmitted to any remote server or third party.
        </Text>
        <View style={styles.securityPills}>
          <View style={styles.secPill}>
            <Text style={styles.secPillText}>✓ 100% On-Device</Text>
          </View>
          <View style={styles.secPill}>
            <Text style={styles.secPillText}>✓ Zero Analytics</Text>
          </View>
          <View style={styles.secPill}>
            <Text style={styles.secPillText}>✓ Local SQLite Store</Text>
          </View>
        </View>
      </View>

      {/* Device Diagnostics & Self-Test */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardIcon}>🔧</Text>
          <Text style={styles.cardHeading}>Diagnostics & Self-Test</Text>
        </View>
        <Text style={styles.cardBody}>
          Run offline MediaPipe, camera speed, paper detector, SQLite, and file-storage checks on your phone and copy a plain-text report without personal data.
        </Text>
        <TouchableOpacity
          style={styles.diagBtn}
          onPress={() => router.push('/diagnostics')}
        >
          <Text style={styles.diagBtnText}>🔧 Diagnostics</Text>
        </TouchableOpacity>
      </View>

      {/* Danger Zone: Delete All My Data */}
      <View style={[styles.card, styles.dangerCard]}>
        <Text style={styles.dangerHeading}>Danger Zone</Text>
        <Text style={styles.dangerBody}>
          Permanently delete all drawings, calibration profiles, and reset the privacy consent state. This action cannot be undone.
        </Text>

        {wipeFeedback && (
          <View style={styles.wipeNotice}>
            <Text style={styles.wipeNoticeText}>{wipeFeedback}</Text>
          </View>
        )}

        <TouchableOpacity
          style={styles.deleteDataBtn}
          onPress={handleDeleteAllData}
        >
          <Text style={styles.deleteDataBtnText}>🗑️ Delete All My Data</Text>
        </TouchableOpacity>
      </View>

      {/* Andrew Loomis Method Reference */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardIcon}>📖</Text>
          <Text style={styles.cardHeading}>The Loomis Method</Text>
        </View>
        <Text style={styles.cardBody}>
          Developed by American illustrator Andrew Loomis (1892–1959), this method divides head construction into 5 foundational steps:
        </Text>
        <View style={styles.stepList}>
          <Text style={styles.stepItem}>
            <Text style={styles.stepNum}>1. </Text>
            <Text style={styles.stepName}>The Cranial Sphere:</Text> Ball representing braincase mass.
          </Text>
          <Text style={styles.stepItem}>
            <Text style={styles.stepNum}>2. </Text>
            <Text style={styles.stepName}>Side Cuts:</Text> Slicing ~1/6th of cranium diameter on sides to establish temple planes.
          </Text>
          <Text style={styles.stepItem}>
            <Text style={styles.stepNum}>3. </Text>
            <Text style={styles.stepName}>The Facial Cross:</Text> Brow line equator crossed with sagittal center midline.
          </Text>
          <Text style={styles.stepItem}>
            <Text style={styles.stepNum}>4. </Text>
            <Text style={styles.stepName}>Harmonic Thirds:</Text> Hairline to Brow = Brow to Nose Base = Nose Base to Chin.
          </Text>
          <Text style={styles.stepItem}>
            <Text style={styles.stepNum}>5. </Text>
            <Text style={styles.stepName}>Jaw Construction:</Text> Cheekbones connected through gonial angles down to chin box.
          </Text>
        </View>
      </View>

      {/* App Version */}
      <Text style={styles.versionText}>Forma v1.0.0 (Build 2026.11) • On-Device Engine</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 50,
    paddingBottom: 40,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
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
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  cardIcon: {
    fontSize: 20,
  },
  cardHeading: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text,
  },
  cardBody: {
    fontSize: 13,
    color: COLORS.textMuted,
    lineHeight: 19,
  },
  securityPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  secPill: {
    backgroundColor: COLORS.successBg,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  secPillText: {
    fontSize: 11,
    color: COLORS.success,
    fontWeight: '700',
  },
  dangerCard: {
    borderColor: '#FFCDD2',
    backgroundColor: '#FFF8F8',
  },
  diagBtn: {
    marginTop: 12,
    height: 44,
    backgroundColor: COLORS.text,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  diagBtnText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '700',
  },
  dangerHeading: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.error,
    marginBottom: 6,
  },
  dangerBody: {
    fontSize: 13,
    color: '#5C1D24',
    lineHeight: 18,
    marginBottom: 14,
  },
  wipeNotice: {
    backgroundColor: '#FFEBEE',
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
  },
  wipeNoticeText: {
    fontSize: 12,
    color: COLORS.error,
    fontWeight: '600',
    lineHeight: 16,
  },
  deleteDataBtn: {
    height: 48,
    backgroundColor: COLORS.error,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteDataBtnText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '700',
  },
  stepList: {
    marginTop: 10,
    gap: 8,
  },
  stepItem: {
    fontSize: 13,
    color: COLORS.text,
    lineHeight: 18,
  },
  stepNum: {
    fontWeight: '800',
    color: COLORS.accent,
  },
  stepName: {
    fontWeight: '700',
  },
  versionText: {
    fontSize: 12,
    color: COLORS.textLight,
    textAlign: 'center',
    marginTop: 10,
  },
});

