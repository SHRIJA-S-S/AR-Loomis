import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import {
  DefaultLandmarkDetector,
  decodeJpegBase64,
  buildLoomisSteps,
  generateDrawingStepsFromPhoto,
  extractEdgeLayers,
  FacialLandmarks,
  Step,
  StepLayer,
  FaceQuality,
  ImageDataLike,
  DetectorType,
} from '@forma/loomis-core';
import { runOfflineMediaPipe } from './mediapipeBridge';

export interface FaceAnalysisResult {
  quality: FaceQuality;
  landmarks?: FacialLandmarks;
  steps?: Step[];
  drawingSteps?: Step[];
  edgeLayers?: StepLayer[];
  decodedImage?: ImageDataLike;
  tiltAngle?: number;
  detectorUsed?: DetectorType;
  inferenceMs?: number;
  rawLandmarkCount?: number;
}

/**
 * Genuine on-device portrait processing pipeline.
 * Runs primary offline MediaPipe Face Landmarker (@mediapipe/tasks-vision with bundled WASM & float16 .task)
 * and uses YCbCr PixelFaceDetector strictly as a labeled fallback if MediaPipe runtime is unavailable.
 */
export async function processPortraitPhoto(
  uri: string,
  providedBase64?: string | null
): Promise<FaceAnalysisResult> {
  const startTime = Date.now();

  try {
    let base64 = providedBase64;

    // 1. Resize portrait to max 600px width for fast decode & inference
    try {
      const manipResult = await ImageManipulator.manipulateAsync(
        uri,
        [{ resize: { width: 600 } }],
        {
          compress: 0.85,
          format: ImageManipulator.SaveFormat.JPEG,
          base64: true,
        }
      );
      if (manipResult.base64) {
        base64 = manipResult.base64;
      }
    } catch (manipErr) {
      console.warn('[Forma] ImageManipulator fallback to raw base64:', manipErr);
      if (!base64) {
        if (Platform.OS === 'web') {
          const resp = await fetch(uri);
          const buf = await resp.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let binary = '';
          const chunk = 0x8000;
          for (let i = 0; i < bytes.length; i += chunk) {
            binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
          }
          base64 = btoa(binary);
        } else {
          base64 = await new File(uri).base64();
        }
      }
    }

    if (!base64) {
      throw new Error('Unable to read image pixel data from uri: ' + uri);
    }

    // 2. Decode raw RGBA pixel buffer on-device (zero network)
    const decodedImage = decodeJpegBase64(base64);

    // 3. Configure MediaPipe Face Landmarker provider using local offline runner
    let rawLandmarkCount = 0;
    const landmarkDetector = new DefaultLandmarkDetector('frontal', async () => {
      const mpOut = await runOfflineMediaPipe(base64!);
      rawLandmarkCount = mpOut.landmarks ? mpOut.landmarks.length : 0;
      return mpOut;
    });

    // 4. Execute detection (Primary: MediaPipe; Fallback: YCbCr pixel heuristic)
    const detectionResult = await landmarkDetector.detect(decodedImage);
    const detectorUsed: DetectorType = detectionResult.detectorType || 'ycbcr_fallback';

    console.log(
      `[Forma FaceDetection] detectorType=${detectorUsed} faces=${detectionResult.faces.length} rawLandmarks=${rawLandmarkCount}`
    );

    if (!detectionResult.quality.isValid || detectionResult.faces.length === 0) {
      console.log(
        `[Forma] Image quality check failed (${detectorUsed}): ${detectionResult.quality.errorCode} - ${detectionResult.quality.userMessage}`
      );
      return {
        quality: detectionResult.quality,
        decodedImage,
        detectorUsed,
        inferenceMs: Date.now() - startTime,
      };
    }

    const detectedFace = detectionResult.faces[0];
    const realLandmarks = detectedFace.landmarks;

    // 5. Build canonical Andrew Loomis construction stages 1-5 + full 18-step dynamic layers from photo
    const loomisSteps = buildLoomisSteps(realLandmarks, {
      width: decodedImage.width,
      height: decodedImage.height,
    });
    const generated = generateDrawingStepsFromPhoto({
      image: decodedImage,
      landmarks: realLandmarks,
      detail: 0.6,
      strokeColor: '#D96B43',
    });

    // 6. Compute real Canny image edge outlines from actual pixel gradients
    const edgeLayers = extractEdgeLayers(decodedImage, {
      detail: 0.5,
      strokeColor: '#D96B43',
    });

    const elapsedMs = Date.now() - startTime;
    console.log(
      `[AR LOOMIS ART] Real photo processed in ${elapsedMs}ms (detectorType=${detectorUsed}). Face tilt: ${(
        (detectedFace.tiltAngle * 180) /
        Math.PI
      ).toFixed(1)}°`
    );

    return {
      quality: detectionResult.quality,
      landmarks: realLandmarks,
      steps: loomisSteps,
      drawingSteps: generated.steps,
      edgeLayers,
      decodedImage,
      tiltAngle: detectedFace.tiltAngle,
      detectorUsed,
      inferenceMs: elapsedMs,
      rawLandmarkCount,
    };
  } catch (error: any) {
    console.error('[Forma] Portrait processing error:', error);
    return {
      quality: {
        isValid: false,
        brightness: 0,
        contrast: 0,
        faceCount: 0,
        errorCode: 'NO_FACE',
        userMessage:
          error?.message ||
          'Failed to process image. Please choose another portrait photo.',
      },
      inferenceMs: Date.now() - startTime,
    };
  }
}
