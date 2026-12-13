import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ScrollView,
  ActivityIndicator,
  Linking,
  Platform,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { COLORS } from '../src/theme/colors';
import { ConsentNoticeBanner } from '../src/components/ConsentNoticeBanner';
import { SubjectTypeSelector } from '../src/components/ui/SubjectTypeSelector';
import { hasGivenConsent, setConsentGiven } from '../src/services/db';
import {
  updateSession,
  appState,
  setPortraitFixture,
  rebuildAnySubjectStepsFromState,
  SubjectType,
} from '../src/services/store';
import { processPortraitPhoto } from '../src/services/faceMeshDetector';
import {
  validateFaceQuality,
  FaceQuality,
  DetectorType,
  FixtureName,
  ImageDataLike,
  buildAnySubjectSteps,
  decodeJpegBase64,
} from '@forma/loomis-core';
import * as ImageManipulator from 'expo-image-manipulator';

export default function CaptureScreen() {
  const router = useRouter();
  const [showConsent, setShowConsent] = useState(false);
  const [subjectType, setSubjectType] = useState<SubjectType>(appState.subjectType);
  const [selectedImage, setSelectedImage] = useState<string | null>(appState.imageUri);
  const [lastDecodedImage, setLastDecodedImage] = useState<ImageDataLike | undefined>(appState.decodedImage);
  const [activeFixture, setActiveFixture] = useState<FixtureName | 'custom'>(appState.fixtureName);
  const [isProcessing, setIsProcessing] = useState(false);
  const [qualityStatus, setQualityStatus] = useState<FaceQuality | null>(null);
  const [detectorUsed, setDetectorUsed] = useState<DetectorType | 'preset'>(appState.detectorUsed);
  const [permissionBlocked, setPermissionBlocked] = useState(false);
  const isMountedRef = useRef(true);

  useFocusEffect(
    useCallback(() => {
      hasGivenConsent().then((given) => {
        if (isMountedRef.current) {
          setShowConsent(!given);
        }
      });
      setSelectedImage(appState.imageUri);
      setSubjectType(appState.subjectType);
      setActiveFixture(appState.fixtureName);
      setDetectorUsed(appState.detectorUsed);
      if (appState.imageUri && appState.fixtureName === 'custom') {
        setQualityStatus(validateFaceQuality(1, 0.6, 0.35));
      } else if (!appState.imageUri) {
        setQualityStatus(null);
      }
    }, [])
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handleConsentAcknowledge = async () => {
    await setConsentGiven();
    if (isMountedRef.current) {
      setShowConsent(false);
    }
  };

  // Launch camera
  const handleTakePhoto = async () => {
    try {
      setPermissionBlocked(false);
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setPermissionBlocked(!permission.canAskAgain && Platform.OS !== 'web');
        setQualityStatus({
          isValid: false,
          brightness: 0,
          contrast: 0,
          faceCount: 0,
          userMessage: permission.canAskAgain
            ? 'Camera permission is required to take a portrait photo.'
            : 'Camera permission denied. Enable camera access in Android Settings.',
        });
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [3, 4],
        quality: 0.85,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        await processCapturedImage(asset.uri, asset.base64);
      }
    } catch (e: any) {
      console.warn('Camera error:', e);
      setQualityStatus({
        isValid: false,
        brightness: 0,
        contrast: 0,
        faceCount: 0,
        userMessage: e?.message || 'Unable to capture photo with camera.',
      });
    }
  };

  // Pick from library
  const handlePickPhoto = async () => {
    try {
      setPermissionBlocked(false);
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          setPermissionBlocked(!permission.canAskAgain);
          setQualityStatus({
            isValid: false,
            brightness: 0,
            contrast: 0,
            faceCount: 0,
            userMessage: permission.canAskAgain
              ? 'Photo library permission is required to pick a portrait photo.'
              : 'Photo permission denied. Enable Photos access in Android Settings.',
          });
          return;
        }
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [3, 4],
        quality: 0.85,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        await processCapturedImage(asset.uri, asset.base64);
      }
    } catch (e: any) {
      console.warn('Image picker error:', e);
      setQualityStatus({
        isValid: false,
        brightness: 0,
        contrast: 0,
        faceCount: 0,
        userMessage: e?.message || 'Unable to open photo gallery.',
      });
    }
  };

  const buildAnySubjectFromDecoded = (uri: string | null, decoded: ImageDataLike) => {
    const { steps } = buildAnySubjectSteps(decoded, {
      detail: appState.edgeDetail,
      contrast: appState.anySubjectContrast,
      centerSaliency: appState.anySubjectSaliency,
      gridDivisions: appState.anySubjectGridSize,
    });
    const artAspect = decoded.width > 0 && decoded.height > 0 ? decoded.width / decoded.height : 0.75;
    setActiveFixture('custom');
    updateSession({
      subjectType: 'any',
      imageUri: uri,
      fixtureName: 'custom',
      decodedImage: decoded,
      anySubjectSteps: steps,
      anySubjectEraseStrokes: [],
      artAspect,
      currentStepIndex: 0,
    });
    setSubjectType('any');
    setQualityStatus(validateFaceQuality(1, 0.65, 0.35));
  };

  const handleSelectSubjectType = (nextType: SubjectType) => {
    setSubjectType(nextType);
    updateSession({ subjectType: nextType, currentStepIndex: 0 });
    if (nextType === 'any') {
      if (lastDecodedImage) {
        buildAnySubjectFromDecoded(selectedImage, lastDecodedImage);
      } else if (appState.decodedImage) {
        rebuildAnySubjectStepsFromState(appState.decodedImage);
        setQualityStatus(validateFaceQuality(1, 0.65, 0.35));
      }
    }
  };

  const handleSwitchToAnySubjectFallback = () => {
    let img = lastDecodedImage || appState.decodedImage;
    if (!img) {
      // Create a simple shaded sphere sample buffer if user tested a mock simulation error without a real photo
      const w = 120;
      const h = 160;
      const d = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const dist = Math.hypot(x - 60, y - 80);
          const v = dist < 34 ? Math.max(40, Math.round(180 - (x - 60) * 2)) : 235;
          const idx = (y * w + x) * 4;
          d[idx] = v;
          d[idx + 1] = v;
          d[idx + 2] = v;
          d[idx + 3] = 255;
        }
      }
      img = { data: d, width: w, height: h };
    }
    buildAnySubjectFromDecoded(selectedImage, img);
  };

  // Process image and validate quality
  const processCapturedImage = async (
    uri: string,
    base64?: string | null,
    forceQuality?: Partial<FaceQuality>
  ) => {
    setIsProcessing(true);
    setSelectedImage(uri);
    setPermissionBlocked(false);

    const startTime = Date.now();

    try {
      // If explicit test simulation requested
      if (forceQuality) {
        const quality = {
          isValid: forceQuality.isValid ?? false,
          brightness: forceQuality.brightness ?? 0.5,
          contrast: forceQuality.contrast ?? 0.3,
          faceCount: forceQuality.faceCount ?? 1,
          errorCode: forceQuality.errorCode,
          userMessage: forceQuality.userMessage,
        } as FaceQuality;

        setQualityStatus(quality);
        return;
      }

      // If Any Subject mode selected: decode photo directly and build 4 non-face steps
      if (subjectType === 'any') {
        let imgB64 = base64;
        try {
          const manip = await ImageManipulator.manipulateAsync(
            uri,
            [{ resize: { width: 480 } }],
            { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG, base64: true }
          );
          if (manip.base64) imgB64 = manip.base64;
        } catch {
          // Use provided base64
        }
        if (imgB64) {
          const decoded = decodeJpegBase64(imgB64);
          setLastDecodedImage(decoded);
          buildAnySubjectFromDecoded(uri, decoded);
          return;
        }
      }

      // Execute genuine on-device pixel analysis and landmark detection
      const result = await processPortraitPhoto(uri, base64);
      if (!isMountedRef.current) return;
      setQualityStatus(result.quality);
      if (result.decodedImage) {
        setLastDecodedImage(result.decodedImage);
      }

      const used: DetectorType | 'preset' = result.detectorUsed || 'ycbcr_fallback';
      setDetectorUsed(used);

      if (result.quality.isValid && result.landmarks && result.steps) {
        const artAspect =
          result.decodedImage && result.decodedImage.height > 0
            ? result.decodedImage.width / result.decodedImage.height
            : 0.75;
        setActiveFixture('custom');
        updateSession({
          subjectType: 'face',
          imageUri: uri,
          fixtureName: 'custom',
          landmarks: result.landmarks,
          loomisSteps: result.steps,
          edgeLayers: result.edgeLayers || [],
          decodedImage: result.decodedImage,
          artAspect,
          detectorUsed: used,
          rawLandmarkCount: result.rawLandmarkCount || result.landmarks.allPoints.length,
          lastDetectionMs: result.inferenceMs || Date.now() - startTime,
          currentStepIndex: 0,
        });

        const elapsedMs = Date.now() - startTime;
        console.log(
          `[Forma] Real photo processed into Loomis steps in ${elapsedMs}ms (detector=${used})`
        );
      }
    } finally {
      if (isMountedRef.current) {
        setIsProcessing(false);
      }
    }
  };

  const handleUsePreset = (fixture: FixtureName) => {
    setPortraitFixture(fixture);
    setActiveFixture(fixture);
    setSelectedImage(null);
    setDetectorUsed('preset');
    setPermissionBlocked(false);
    setQualityStatus(validateFaceQuality(1, 0.60, 0.40));
  };

  const handleUseAnySample = () => {
    const w = 120;
    const h = 160;
    const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        // Still-life geometric cylinder + shaded sphere on soft studio backdrop
        const sphereDist = Math.hypot(x - 66, y - 98);
        const boxHit = x >= 24 && x <= 56 && y >= 54 && y <= 128;
        let v = 232 - Math.round((y / h) * 18);
        if (sphereDist < 28) {
          const nx = (x - 66) / 28;
          const ny = (y - 98) / 28;
          v = Math.max(48, Math.min(242, Math.round(165 - nx * 70 - ny * 45)));
        } else if (boxHit) {
          v = x < 40 ? 115 : 155;
        }
        const idx = (y * w + x) * 4;
        d[idx] = v;
        d[idx + 1] = v;
        d[idx + 2] = v;
        d[idx + 3] = 255;
      }
    }
    setSelectedImage(null);
    setPermissionBlocked(false);
    const img: ImageDataLike = { data: d, width: w, height: h };
    setLastDecodedImage(img);
    buildAnySubjectFromDecoded(null, img);
  };

  const handleSimulateQualityError = (type: 'DARK_PHOTO' | 'NO_FACE' | 'MULTI_FACE') => {
    const localSimUri = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    if (type === 'DARK_PHOTO') {
      processCapturedImage(localSimUri, null, {
        isValid: false,
        brightness: 0.08,
        contrast: 0.04,
        faceCount: 1,
        errorCode: 'DARK_PHOTO',
        userMessage: 'Photo is too dark. Please take or pick a brighter photo with clear lighting.',
      });
    } else if (type === 'NO_FACE') {
      processCapturedImage(localSimUri, null, {
        isValid: false,
        brightness: 0.60,
        contrast: 0.30,
        faceCount: 0,
        errorCode: 'NO_FACE',
        userMessage: 'No face detected. Please ensure the portrait is clearly visible and facing the camera.',
      });
    } else if (type === 'MULTI_FACE') {
      processCapturedImage(localSimUri, null, {
        isValid: false,
        brightness: 0.60,
        contrast: 0.30,
        faceCount: 3,
        errorCode: 'MULTI_FACE',
        userMessage: 'Multiple faces detected. Please frame a single subject portrait.',
      });
    }
  };

  const handleProceedToMode = () => {
    router.push('/mode');
  };

  return (
    <View style={styles.container}>
      <ScrollView style={styles.scrollArea} contentContainerStyle={styles.content}>
        {/* Top Bar */}
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backBtnText}>← Back</Text>
          </TouchableOpacity>
          <Text style={styles.screenTitle}>
            {subjectType === 'any' ? 'Select Subject' : 'Select Portrait'}
          </Text>
          <View style={{ width: 50 }} />
        </View>

        {/* One-Line Consent Notice (First Photo Upload) */}
        {showConsent && (
          <ConsentNoticeBanner onAcknowledge={handleConsentAcknowledge} />
        )}

        {/* Phase C: Face (Loomis) vs Any Subject Toggle */}
        <SubjectTypeSelector subjectType={subjectType} onSelect={handleSelectSubjectType} />

        {/* Preview Card */}
        <View style={styles.previewContainer}>
          {selectedImage ? (
            <Image
              source={{ uri: selectedImage }}
              style={styles.previewImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.placeholderBox}>
              <Text style={styles.placeholderIcon}>
                {subjectType === 'any' ? '🪴' : '👤'}
              </Text>
              <Text style={styles.placeholderTitle}>
                {subjectType === 'any'
                  ? appState.anySubjectSteps.length > 0
                    ? 'Still-Life Sample Study Ready'
                    : 'Ready for Any Subject'
                  : `Using '${activeFixture}' Calibrated Portrait`}
              </Text>
              <Text style={styles.placeholderSub}>
                {subjectType === 'any'
                  ? 'Tap "Sample Still Life" below or choose any object, pet, or scene photo'
                  : 'Take a photo or choose an image below to analyze a custom subject'}
              </Text>
            </View>
          )}

        {isProcessing && (
          <View style={styles.processingOverlay}>
            <ActivityIndicator size="large" color={COLORS.accent} />
            <Text style={styles.processingText}>Analyzing face landmarks on-device...</Text>
          </View>
        )}
      </View>

      {/* Quality Check Alert Banner */}
      {qualityStatus && !qualityStatus.isValid && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorIcon}>⚠️</Text>
          <View style={styles.errorTextCol}>
            <Text style={styles.errorTitle}>Quality Check Notice</Text>
            <Text style={styles.errorMessage}>{qualityStatus.userMessage}</Text>
            {subjectType === 'face' && (
              <TouchableOpacity
                style={{ marginTop: 8, alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 12, backgroundColor: COLORS.accent, borderRadius: 8 }}
                onPress={handleSwitchToAnySubjectFallback}
              >
                <Text style={{ color: '#FFF', fontSize: 12, fontWeight: '700' }}>
                  🪴 Switch to Any subject instead
                </Text>
              </TouchableOpacity>
            )}
            {permissionBlocked && (
              <TouchableOpacity
                style={{ marginTop: 8, alignSelf: 'flex-start', paddingVertical: 4, paddingHorizontal: 10, backgroundColor: COLORS.error, borderRadius: 6 }}
                onPress={() => Linking.openSettings()}
              >
                <Text style={{ color: '#FFF', fontSize: 12, fontWeight: '700' }}>Open Settings</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {qualityStatus && qualityStatus.isValid && (
        <View style={styles.successBanner}>
          <Text style={styles.successIcon}>✓</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.successMessage}>
              {subjectType === 'any'
                ? 'Subject loaded cleanly! 4 drawing steps (Grid, Block-in, Canny, 3-Tone) ready.'
                : 'Face detected cleanly. Landmarks ready for Loomis construction!'}
            </Text>
            <Text style={{ fontSize: 11, color: detectorUsed === 'ycbcr_fallback' && subjectType === 'face' ? '#92400E' : '#1B5E20', marginTop: 2, fontWeight: '600' }}>
              {subjectType === 'any'
                ? '🪴 Mode: Any subject (non-face tracer)'
                : detectorUsed === 'ycbcr_fallback'
                ? '⚠️ Fallback detector (YCbCr heuristic) used — MediaPipe unavailable'
                : detectorUsed === 'mediapipe'
                ? '✓ Primary detector: MediaPipe Face Landmarker (offline)'
                : 'Preset reference fixture active'}
            </Text>
          </View>
        </View>
      )}

      {/* Capture Actions */}
      <View style={styles.buttonCol}>
        <TouchableOpacity style={styles.primaryBtn} onPress={handleTakePhoto}>
          <Text style={styles.primaryBtnText}>📷 Take Photo with Camera</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.secondaryBtn} onPress={handlePickPhoto}>
          <Text style={styles.secondaryBtnText}>🖼️ Choose from Gallery</Text>
        </TouchableOpacity>
      </View>

      {/* Calibrated Presets */}
      <View style={styles.presetsSection}>
        <Text style={styles.presetLabel}>
          {subjectType === 'any' ? 'Or try a ready-made study:' : 'Or pick a reference face fixture:'}
        </Text>
        {subjectType === 'any' ? (
          <View style={styles.presetRow}>
            <TouchableOpacity
              style={[
                styles.presetChip,
                !selectedImage && appState.anySubjectSteps.length > 0 && styles.presetChipActive,
              ]}
              onPress={handleUseAnySample}
            >
              <Text style={styles.presetChipText}>🪴 Sample Still Life</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.presetRow}>
            <TouchableOpacity
              style={[
                styles.presetChip,
                activeFixture === 'frontal' && styles.presetChipActive,
              ]}
              onPress={() => handleUsePreset('frontal')}
            >
              <Text style={styles.presetChipText}>Frontal (Default)</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.presetChip,
                activeFixture === 'slight_tilt' && styles.presetChipActive,
              ]}
              onPress={() => handleUsePreset('slight_tilt')}
            >
              <Text style={styles.presetChipText}>Slight Tilt</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.presetChip,
                activeFixture === 'wide_face' && styles.presetChipActive,
              ]}
              onPress={() => handleUsePreset('wide_face')}
            >
              <Text style={styles.presetChipText}>Wide Face</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Quality Check Simulation Bar (For immediate verification) */}
      <View style={styles.testSection}>
        <Text style={styles.testLabel}>Test Quality Check Scenarios:</Text>
        <View style={styles.testButtonRow}>
          <TouchableOpacity
            style={styles.testBtn}
            onPress={() => handleSimulateQualityError('DARK_PHOTO')}
          >
            <Text style={styles.testBtnText}>Dark Photo</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.testBtn}
            onPress={() => handleSimulateQualityError('NO_FACE')}
          >
            <Text style={styles.testBtnText}>No Face</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.testBtn}
            onPress={() => handleSimulateQualityError('MULTI_FACE')}
          >
            <Text style={styles.testBtnText}>Multi-Face</Text>
          </TouchableOpacity>
        </View>
      </View>

      </ScrollView>

      {/* Docked Proceed Button */}
      <View style={styles.bottomBar}>
        <TouchableOpacity
          style={[
            styles.proceedBtn,
            qualityStatus && !qualityStatus.isValid && styles.proceedBtnDisabled,
          ]}
          disabled={qualityStatus !== null && !qualityStatus.isValid}
          onPress={handleProceedToMode}
        >
          <Text style={styles.proceedBtnText}>Next: Select Mode →</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollArea: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 50,
    paddingBottom: 24,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  backBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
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
  previewContainer: {
    width: '100%',
    height: 320,
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 12,
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  placeholderBox: {
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderIcon: {
    fontSize: 48,
    marginBottom: 12,
  },
  placeholderTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text,
    textAlign: 'center',
  },
  placeholderSub: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  processingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(247, 244, 238, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  processingText: {
    fontSize: 14,
    color: COLORS.text,
    fontWeight: '600',
  },
  errorBanner: {
    backgroundColor: COLORS.errorBg,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FFCDD2',
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  errorIcon: {
    fontSize: 20,
  },
  errorTextCol: {
    flex: 1,
  },
  errorTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.error,
  },
  errorMessage: {
    fontSize: 13,
    color: '#5C1D24',
    marginTop: 2,
    lineHeight: 18,
  },
  successBanner: {
    backgroundColor: COLORS.successBg,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#C8E6C9',
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    marginBottom: 16,
  },
  successIcon: {
    color: COLORS.success,
    fontSize: 16,
    fontWeight: '800',
  },
  successMessage: {
    fontSize: 13,
    color: '#1B5E20',
    fontWeight: '600',
    flex: 1,
  },
  buttonCol: {
    gap: 12,
    marginBottom: 20,
  },
  primaryBtn: {
    height: 52,
    backgroundColor: COLORS.accent,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryBtn: {
    height: 52,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '600',
  },
  presetsSection: {
    marginBottom: 16,
  },
  presetLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textMuted,
    marginBottom: 8,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
  },
  presetChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  presetChipActive: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accentSubtle,
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
  },
  testSection: {
    backgroundColor: COLORS.surfaceSubtle,
    padding: 14,
    borderRadius: 12,
    marginBottom: 24,
  },
  testLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  testButtonRow: {
    flexDirection: 'row',
    gap: 8,
  },
  testBtn: {
    flex: 1,
    paddingVertical: 6,
    backgroundColor: COLORS.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  testBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.text,
  },
  bottomBar: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: COLORS.background,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  proceedBtn: {
    height: 54,
    backgroundColor: COLORS.text,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  proceedBtnDisabled: {
    opacity: 0.4,
  },
  proceedBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
  },
});

