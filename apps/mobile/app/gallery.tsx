import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  Image,
  Platform,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { FixtureName } from '@forma/loomis-core';
import { COLORS } from '../src/theme/colors';
import { getDrawings, deleteDrawing, SavedDrawing } from '../src/services/db';
import {
  updateSession,
  setPortraitFixture,
  rebuildAnySubjectStepsFromState,
  createSampleStillLifeImage,
  appState,
  DrawingMode,
  OverlayColor,
} from '../src/services/store';

export default function GalleryScreen() {
  const router = useRouter();
  const [drawings, setDrawings] = useState<SavedDrawing[]>([]);

  const loadDrawings = useCallback(async () => {
    const list = await getDrawings();
    setDrawings(list);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadDrawings();
    }, [loadDrawings])
  );

  const handleDelete = async (id: string) => {
    if (Platform.OS !== 'web') {
      Alert.alert(
        'Delete Drawing',
        'Remove this drawing study from your device?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              await deleteDrawing(id);
              loadDrawings();
            },
          },
        ]
      );
      return;
    }
    await deleteDrawing(id);
    loadDrawings();
  };

  const handleReopen = (item: SavedDrawing) => {
    const upperTitle = item.title.toUpperCase();
    const isAny = upperTitle.startsWith('ANY SUBJECT');

    if (isAny) {
      const sample = appState.decodedImage || createSampleStillLifeImage();
      updateSession({
        subjectType: 'any',
        decodedImage: sample,
        imageUri: item.imagePath || null,
        mode: item.mode as DrawingMode,
        currentStepIndex: item.stepIndex ?? 0,
        edgeDetail: item.detailLevel ?? 0.5,
      });
      rebuildAnySubjectStepsFromState(sample);
    } else {
      const matchedFixture: FixtureName = upperTitle.includes('SLIGHT_TILT')
        ? 'slight_tilt'
        : upperTitle.includes('WIDE_FACE')
        ? 'wide_face'
        : 'frontal';
      if (!item.imagePath) {
        setPortraitFixture(matchedFixture);
      }
      updateSession({
        subjectType: 'face',
        mode: item.mode as DrawingMode,
        currentStepIndex: item.stepIndex ?? 0,
        edgeDetail: item.detailLevel ?? 0.5,
        imageUri: item.imagePath || null,
      });
    }

    if (item.notes) {
      const colorMatch = item.notes.match(/Overlay Color:\s*(black|cyan|red)/i);
      const opMatch = item.notes.match(/Opacity:\s*(\d+)%/i);
      const scaleMatch = item.notes.match(/Scale:\s*([\d.]+)/i);
      updateSession({
        ...(colorMatch ? { overlayColor: colorMatch[1].toLowerCase() as OverlayColor } : {}),
        ...(opMatch ? { overlayOpacity: Math.min(1, Math.max(0.1, Number(opMatch[1]) / 100)) } : {}),
        ...(scaleMatch ? { overlayScale: Math.min(1.5, Math.max(0.4, Number(scaleMatch[1]))) } : {}),
      });
    }

    router.push('/mode');
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.screenTitle}>Saved Gallery</Text>
        <View style={{ width: 50 }} />
      </View>

      {/* Database Status Pill */}
      <View style={styles.statusPill}>
        <Text style={styles.statusText}>
          🗄️ Local SQLite Store (forma.db) • {drawings.length} Saved Drawing{drawings.length === 1 ? '' : 's'}
        </Text>
      </View>

      {/* Empty State */}
      {drawings.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyIcon}>🎨</Text>
          <Text style={styles.emptyTitle}>No Saved Drawings Yet</Text>
          <Text style={styles.emptySub}>
            Start a drawing study in AR Canvas and tap "Save Drawing" to record it locally.
          </Text>
          <TouchableOpacity
            style={styles.newDrawingBtn}
            onPress={() => router.push('/capture')}
          >
            <Text style={styles.newDrawingBtnText}>Start New Drawing</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.drawingList}>
          {drawings.map((item) => (
            <View key={item.id} style={styles.drawingCard}>
              <View style={styles.cardHeader}>
                <View style={styles.modeTag}>
                  <Text style={styles.modeTagText}>{item.mode.toUpperCase()}</Text>
                </View>
                <View style={styles.cardActions}>
                  <TouchableOpacity
                    style={styles.reopenBtn}
                    onPress={() => handleReopen(item)}
                  >
                    <Text style={styles.reopenBtnText}>Open Study →</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.deleteBtn}
                    onPress={() => handleDelete(item.id)}
                  >
                    <Text style={styles.deleteBtnText}>✕ Delete</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <Text style={styles.cardTitle}>{item.title}</Text>
              {item.imagePath ? (
                <Image
                  source={{ uri: item.imagePath }}
                  style={{ width: '100%', height: 140, borderRadius: 10, marginTop: 8, backgroundColor: '#EFECE6' }}
                  resizeMode="cover"
                />
              ) : null}
              <Text style={styles.cardDate}>
                {new Date(item.createdAt).toLocaleDateString()} at{' '}
                {new Date(item.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>
              {item.notes ? (
                <Text style={styles.cardNotes}>{item.notes}</Text>
              ) : null}
            </View>
          ))}
        </View>
      )}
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
    marginBottom: 16,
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
  statusPill: {
    backgroundColor: COLORS.surfaceSubtle,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    alignSelf: 'center',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  emptyContainer: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 30,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 20,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.text,
  },
  emptySub: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
    marginBottom: 20,
  },
  newDrawingBtn: {
    backgroundColor: COLORS.accent,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 24,
  },
  newDrawingBtnText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '700',
  },
  drawingList: {
    gap: 14,
  },
  drawingCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  modeTag: {
    backgroundColor: COLORS.accentSubtle,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  modeTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.accent,
  },
  deleteBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  deleteBtnText: {
    fontSize: 12,
    color: COLORS.error,
    fontWeight: '600',
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reopenBtn: {
    backgroundColor: COLORS.surfaceSubtle,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  reopenBtnText: {
    fontSize: 12,
    color: COLORS.text,
    fontWeight: '700',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text,
  },
  cardDate: {
    fontSize: 12,
    color: COLORS.textLight,
    marginTop: 2,
  },
  cardNotes: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 6,
    backgroundColor: COLORS.surfaceSubtle,
    padding: 8,
    borderRadius: 6,
  },
});

