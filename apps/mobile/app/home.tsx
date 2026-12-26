import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { COLORS } from '../src/theme/colors';
import { getDrawings, SavedDrawing } from '../src/services/db';
import { setPortraitFixture, appState, subscribe } from '../src/services/store';
import { FixtureName } from '@forma/loomis-core';

export default function HomeScreen() {
  const router = useRouter();
  const [recentDrawings, setRecentDrawings] = useState<SavedDrawing[]>([]);
  const [activeFixture, setActiveFixture] = useState(appState.fixtureName);

  const loadDrawings = useCallback(async () => {
    const items = await getDrawings();
    setRecentDrawings(items);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadDrawings();
      setActiveFixture(appState.fixtureName);
    }, [loadDrawings])
  );

  useEffect(() => {
    const unsub = subscribe(() => {
      setActiveFixture(appState.fixtureName);
    });
    return () => {
      unsub();
    };
  }, []);

  const handleSelectPreset = (fixture: FixtureName) => {
    setPortraitFixture(fixture);
    router.push('/mode');
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <View>
          <Text style={styles.brandTitle}>AR LOOMIS ART</Text>
          <Text style={styles.brandSubtitle}>AR Loomis Studio • Portrait & Any Subject</Text>
        </View>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => router.push('/settings')}
        >
          <Text style={styles.iconBtnText}>⚙️</Text>
        </TouchableOpacity>
      </View>

      {/* Hero Action Card */}
      <View style={styles.heroCard}>
        <View style={styles.heroTextContainer}>
          <Text style={styles.heroTag}>START DRAWING</Text>
          <Text style={styles.heroTitle}>New Drawing Study</Text>
          <Text style={styles.heroDesc}>
            Trace portraits (Loomis 5-step) or any subject (grid, shapes, Canny, 3-tone) locked to A4 paper.
          </Text>
        </View>
        <TouchableOpacity
          style={styles.heroBtn}
          onPress={() => router.push('/capture')}
        >
          <Text style={styles.heroBtnText}>Capture / Pick Photo</Text>
        </TouchableOpacity>
      </View>

      {/* Quick Access Preset Fixtures */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Try Reference Presets</Text>
        <Text style={styles.sectionSubtitle}>
          Test Loomis steps instantly with calibrated portraits
        </Text>

        <View style={styles.presetRow}>
          <TouchableOpacity
            style={[
              styles.presetCard,
              activeFixture === 'frontal' && styles.presetCardActive,
            ]}
            onPress={() => handleSelectPreset('frontal')}
          >
            <Text style={styles.presetIcon}>👤</Text>
            <Text style={styles.presetName}>Frontal</Text>
            <Text style={styles.presetDetail}>Standard thirds</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.presetCard,
              activeFixture === 'slight_tilt' && styles.presetCardActive,
            ]}
            onPress={() => handleSelectPreset('slight_tilt')}
          >
            <Text style={styles.presetIcon}>📐</Text>
            <Text style={styles.presetName}>Slight Tilt</Text>
            <Text style={styles.presetDetail}>~10° roll angle</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.presetCard,
              activeFixture === 'wide_face' && styles.presetCardActive,
            ]}
            onPress={() => handleSelectPreset('wide_face')}
          >
            <Text style={styles.presetIcon}>🏛️</Text>
            <Text style={styles.presetName}>Wide Face</Text>
            <Text style={styles.presetDetail}>Broad jaw & brow</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Studio Navigation Cards */}
      <View style={styles.navGrid}>
        <TouchableOpacity
          style={styles.gridCard}
          onPress={() => router.push('/ar-canvas')}
        >
          <View style={styles.gridIconCircle}>
            <Text style={styles.gridIcon}>📷</Text>
          </View>
          <Text style={styles.gridTitle}>AR Canvas</Text>
          <Text style={styles.gridDesc}>Live camera trace over paper</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.gridCard}
          onPress={() => router.push('/calibrate')}
        >
          <View style={styles.gridIconCircle}>
            <Text style={styles.gridIcon}>📏</Text>
          </View>
          <Text style={styles.gridTitle}>Calibrate A4</Text>
          <Text style={styles.gridDesc}>Detect & lock paper corners</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.gridCard}
          onPress={() => router.push('/gallery')}
        >
          <View style={styles.gridIconCircle}>
            <Text style={styles.gridIcon}>🖼️</Text>
          </View>
          <Text style={styles.gridTitle}>Saved Gallery</Text>
          <Text style={styles.gridDesc}>
            {recentDrawings.length} drawing{recentDrawings.length === 1 ? '' : 's'} stored
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.gridCard}
          onPress={() => router.push('/settings')}
        >
          <View style={styles.gridIconCircle}>
            <Text style={styles.gridIcon}>🔒</Text>
          </View>
          <Text style={styles.gridTitle}>Privacy & Data</Text>
          <Text style={styles.gridDesc}>Offline storage & reset</Text>
        </TouchableOpacity>

        {__DEV__ && (
          <TouchableOpacity
            style={[styles.gridCard, { width: '100%', borderColor: COLORS.accent }]}
            onPress={() => router.push('/debug')}
          >
            <View style={styles.gridIconCircle}>
              <Text style={styles.gridIcon}>🛠️</Text>
            </View>
            <Text style={styles.gridTitle}>Dev Debug Inspector</Text>
            <Text style={styles.gridDesc}>Landmarks, detected quad, homography matrix</Text>
          </TouchableOpacity>
        )}
      </View>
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
    marginBottom: 24,
  },
  brandTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: COLORS.text,
    letterSpacing: 4,
  },
  brandSubtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
    fontWeight: '500',
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnText: {
    fontSize: 18,
  },
  heroCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    padding: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  heroTextContainer: {
    marginBottom: 16,
  },
  heroTag: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.accent,
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.text,
  },
  heroDesc: {
    fontSize: 14,
    color: COLORS.textMuted,
    lineHeight: 20,
    marginTop: 6,
  },
  heroBtn: {
    height: 50,
    backgroundColor: COLORS.accent,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBtnText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: '700',
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.text,
  },
  sectionSubtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 2,
    marginBottom: 12,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 10,
  },
  presetCard: {
    flex: 1,
    minHeight: 112,
    backgroundColor: COLORS.surface,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetCardActive: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accentSubtle,
  },
  presetIcon: {
    fontSize: 22,
    marginBottom: 6,
  },
  presetName: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  presetDetail: {
    fontSize: 11,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: 2,
  },
  navGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  gridCard: {
    width: '48%',
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  gridIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  gridIcon: {
    fontSize: 18,
  },
  gridTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  gridDesc: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
});

