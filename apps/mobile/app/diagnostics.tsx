import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Platform,
  Linking,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { COLORS } from '../src/theme/colors';
import {
  ChecklistState,
  DEFAULT_CHECKLIST,
  DiagnosticsReport,
  executeDiagnosticsSelfTest,
  formatDiagnosticsReport,
} from '../src/services/diagnosticsRunner';
import { copyPlainText } from '../src/utils/copyText';

const CHECKLIST_KEY = '@forma_diag_checklist_v1';

const CHECKLIST_ITEMS: { key: keyof ChecklistState; label: string }[] = [
  { key: 'autoDetectWorks', label: 'Auto-detect works' },
  { key: 'manual4TapWorks', label: 'Manual 4-tap works' },
  { key: 'overlayStaysOnPaper', label: 'Overlay stays on paper' },
  { key: 'handOcclusionPaperLost', label: 'Hand-occlusion shows "Paper lost"' },
  { key: 'saveAndReloadWorks', label: 'Save and reload works' },
];

export default function DiagnosticsScreen() {
  const router = useRouter();
  const [isFocused, setIsFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, [])
  );

  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [previewSize, setPreviewSize] = useState({ width: 320, height: 180 });
  const [isRunning, setIsRunning] = useState(false);
  const [progressMsg, setProgressMsg] = useState<string | null>(null);
  const [report, setReport] = useState<DiagnosticsReport | null>(null);
  const [checklist, setChecklist] = useState<ChecklistState>(DEFAULT_CHECKLIST);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(CHECKLIST_KEY)
      .then((raw) => {
        if (raw) {
          setChecklist({ ...DEFAULT_CHECKLIST, ...JSON.parse(raw) });
        }
      })
      .catch(() => {});
  }, []);

  const toggleChecklistItem = async (key: keyof ChecklistState) => {
    const next = { ...checklist, [key]: !checklist[key] };
    setChecklist(next);
    try {
      await AsyncStorage.setItem(CHECKLIST_KEY, JSON.stringify(next));
    } catch {
      // Non-fatal persistence error
    }
  };

  const permLabel = permission
    ? `${permission.status} (granted=${permission.granted}, canAsk=${permission.canAskAgain})`
    : 'loading';

  const handleRunSelfTest = async () => {
    if (isRunning) return;
    setIsRunning(true);
    setCopyFeedback(null);
    setProgressMsg('Starting self-test...');

    try {
      const canSnap = Boolean(
        Platform.OS !== 'web' && isFocused && permission?.granted && cameraRef.current
      );

      const res = await executeDiagnosticsSelfTest({
        cameraPermissionState: permLabel,
        previewSize,
        onProgress: setProgressMsg,
        takeSnapshot: canSnap
          ? async () => {
              if (!cameraRef.current) return null;
              return await cameraRef.current.takePictureAsync({
                quality: 0.25,
                skipProcessing: true,
                shutterSound: false,
                exif: true,
              });
            }
          : undefined,
      });
      setReport(res);
      setProgressMsg('Self-test complete.');
    } catch (err: any) {
      setProgressMsg(`Self-test error: ${err?.message || 'unknown error'}`);
    } finally {
      setIsRunning(false);
    }
  };

  const reportText = formatDiagnosticsReport(report, checklist);

  const handleCopyReport = async () => {
    const lineCount = reportText.split('\n').length;
    const mode = await copyPlainText(reportText);
    setCopyFeedback(
      mode === 'failed'
        ? 'Clipboard unavailable'
        : `✓ Copied ${lineCount} lines (no photos / no PII)`
    );
    setTimeout(() => setCopyFeedback(null), 3000);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.screenTitle}>Diagnostics</Text>
        <View style={{ width: 50 }} />
      </View>

      {/* Camera Probe Box (enables real takePictureAsync x10 benchmark on device) */}
      <View
        style={styles.cameraBox}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          if (width > 0 && height > 0) {
            setPreviewSize({ width, height });
          }
        }}
      >
        {Platform.OS !== 'web' && isFocused && permission?.granted ? (
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="back"
            autofocus="off"
            animateShutter={false}
          />
        ) : (
          <View style={styles.cameraPlaceholder}>
            <Text style={styles.cameraPlaceholderTitle}>
              {Platform.OS === 'web'
                ? 'Web Preview (No Native Camera)'
                : `Camera Permission: ${permission?.status || 'checking'}`}
            </Text>
            {Platform.OS !== 'web' && !permission?.granted && (
              <TouchableOpacity
                style={styles.permBtn}
                onPress={() => {
                  if (permission && !permission.canAskAgain) {
                    Linking.openSettings();
                  } else {
                    requestPermission();
                  }
                }}
              >
                <Text style={styles.permBtnText}>
                  {permission && !permission.canAskAgain ? '⚙️ Open Settings' : '📷 Grant Camera'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        <View style={styles.previewTag}>
          <Text style={styles.previewTagText}>
            Preview {Math.round(previewSize.width)}x{Math.round(previewSize.height)}
          </Text>
        </View>
      </View>

      {/* Action Buttons */}
      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={[styles.runBtn, isRunning && styles.btnDisabled]}
          onPress={handleRunSelfTest}
          disabled={isRunning}
        >
          {isRunning ? (
            <ActivityIndicator size="small" color="#FFF" />
          ) : (
            <Text style={styles.runBtnText}>▶ Run self-test</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity style={styles.copyBtn} onPress={handleCopyReport}>
          <Text style={styles.copyBtnText}>📋 Copy report</Text>
        </TouchableOpacity>
      </View>

      {(progressMsg || copyFeedback) && (
        <View style={styles.statusBanner}>
          <Text style={styles.statusText}>{copyFeedback || progressMsg}</Text>
        </View>
      )}

      {/* Report Output Card (max 40 lines plain text) */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Self-Test Output (Plain Text, max 40 lines)</Text>
        <View style={styles.monoBox}>
          <Text selectable style={styles.monoText}>
            {reportText}
          </Text>
        </View>
      </View>

      {/* Physical-Device Test Checklist */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Test checklist</Text>
        <Text style={styles.cardSub}>
          Tick items verified on your phone before copying the report.
        </Text>
        <View style={styles.checklistWrap}>
          {CHECKLIST_ITEMS.map((item) => {
            const checked = checklist[item.key];
            return (
              <TouchableOpacity
                key={item.key}
                style={[styles.checkRow, checked && styles.checkRowDone]}
                onPress={() => toggleChecklistItem(item.key)}
              >
                <Text style={styles.checkBox}>{checked ? '☑' : '☐'}</Text>
                <Text style={[styles.checkLabel, checked && styles.checkLabelDone]}>
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: 18, paddingTop: 48, paddingBottom: 40, gap: 14 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backBtn: { paddingVertical: 8, paddingHorizontal: 8 },
  backBtnText: { fontSize: 15, color: COLORS.text, fontWeight: '600' },
  screenTitle: { fontSize: 18, fontWeight: '700', color: COLORS.text },
  cameraBox: {
    height: 150,
    backgroundColor: '#1E1E22',
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cameraPlaceholder: { alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  cameraPlaceholderTitle: { color: '#D1D5DB', fontSize: 12, fontWeight: '600', textAlign: 'center' },
  permBtn: {
    backgroundColor: COLORS.accent,
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 16,
  },
  permBtnText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  previewTag: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.72)',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  previewTagText: { color: '#FFF', fontSize: 10, fontWeight: '600' },
  actionsRow: { flexDirection: 'row', gap: 10 },
  runBtn: {
    flex: 1.2,
    height: 46,
    backgroundColor: COLORS.accent,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabled: { opacity: 0.6 },
  runBtnText: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  copyBtn: {
    flex: 1,
    height: 46,
    backgroundColor: COLORS.text,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyBtnText: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  statusBanner: {
    backgroundColor: COLORS.successBg,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  statusText: { color: COLORS.success, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  cardTitle: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  cardSub: { fontSize: 12, color: COLORS.textMuted },
  monoBox: {
    backgroundColor: '#141418',
    borderRadius: 10,
    padding: 10,
  },
  monoText: {
    color: '#E5E7EB',
    fontSize: 10.5,
    lineHeight: 15,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  checklistWrap: { gap: 8, marginTop: 4 },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  checkRowDone: {
    backgroundColor: COLORS.successBg,
    borderColor: COLORS.success,
  },
  checkBox: { fontSize: 18, color: COLORS.text },
  checkLabel: { fontSize: 13, color: COLORS.text, fontWeight: '600', flex: 1 },
  checkLabelDone: { color: COLORS.success },
});
