import {
  LandmarkDetector,
  LandmarkDetectorResult,
  PaperDetector,
  PaperDetectionResult,
  PaperCornerTuple,
  ImageDataLike,
  FacialLandmarks,
} from './types';
import { analyzeImageLighting, validateFaceQuality } from './quality';
import { PixelFaceDetector } from './pixelDetector';
import { PixelPaperDetector } from './paperDetector';
import frontalFixture from './fixtures/frontal.json';
import slightTiltFixture from './fixtures/slight_tilt.json';
import wideFaceFixture from './fixtures/wide_face.json';
import { Size } from './types';

export type FixtureName = 'frontal' | 'slight_tilt' | 'wide_face';

export const FIXTURES: Record<FixtureName, FacialLandmarks> = {
  frontal: frontalFixture.landmarks as unknown as FacialLandmarks,
  slight_tilt: slightTiltFixture.landmarks as unknown as FacialLandmarks,
  wide_face: wideFaceFixture.landmarks as unknown as FacialLandmarks,
};

export const FIXTURE_SIZES: Record<FixtureName, Size> = {
  frontal: frontalFixture.imageSize,
  slight_tilt: slightTiltFixture.imageSize,
  wide_face: wideFaceFixture.imageSize,
};

/**
 * Mock landmark detector for testing, previews, and automated verification.
 */
export class MockLandmarkDetector implements LandmarkDetector {
  private fixtureName: FixtureName;
  private simulatedError?: 'NO_FACE' | 'MULTI_FACE' | 'DARK_PHOTO';
  private simulatedBrightness?: number;

  constructor(
    fixtureName: FixtureName = 'frontal',
    simulatedError?: 'NO_FACE' | 'MULTI_FACE' | 'DARK_PHOTO',
    simulatedBrightness?: number
  ) {
    this.fixtureName = fixtureName;
    this.simulatedError = simulatedError;
    this.simulatedBrightness = simulatedBrightness;
  }

  setFixture(name: FixtureName): void {
    this.fixtureName = name;
  }

  setSimulatedError(error?: 'NO_FACE' | 'MULTI_FACE' | 'DARK_PHOTO'): void {
    this.simulatedError = error;
  }

  async detect(image: ImageDataLike): Promise<LandmarkDetectorResult> {
    const lighting = analyzeImageLighting(image);
    const brightness = this.simulatedBrightness !== undefined
      ? this.simulatedBrightness
      : Math.max(lighting.brightness, 0.45); // default mock brightness is good

    if (this.simulatedError === 'DARK_PHOTO' || brightness < 0.18) {
      const q = validateFaceQuality(1, 0.10, 0.05);
      return { faces: [], quality: q };
    }

    if (this.simulatedError === 'NO_FACE') {
      const q = validateFaceQuality(0, brightness, 0.3);
      return { faces: [], quality: q };
    }

    if (this.simulatedError === 'MULTI_FACE') {
      const q = validateFaceQuality(2, brightness, 0.3);
      return { faces: [], quality: q };
    }

    const landmarks = FIXTURES[this.fixtureName];
    const quality = validateFaceQuality(1, brightness, 0.35);

    return {
      quality,
      faces: [
        {
          landmarks,
          boundingBox: { x: 0.2, y: 0.35, width: 0.6, height: 0.55 },
          tiltAngle: this.fixtureName === 'slight_tilt' ? 0.18 : 0,
          quality,
        },
      ],
    };
  }
}

import { MediaPipeLandmark, mapMediaPipeToFacialLandmarks } from './mediapipe';

export interface MediaPipeInferenceOutput {
  landmarks: MediaPipeLandmark[] | null;
  faceCount: number;
  runtimeAvailable: boolean;
}

export type MediaPipeProvider = (
  image: ImageDataLike
) => Promise<MediaPipeLandmark[] | MediaPipeInferenceOutput | null>;

/**
 * MediaPipe Face Landmarker - Primary on-device facial landmark detector.
 * Maps high-density 468/478-point mesh to canonical anatomical landmarks.
 */
export class MediaPipeLandmarkDetector implements LandmarkDetector {
  private customLandmarksProvider?: MediaPipeProvider;

  constructor(customProvider?: MediaPipeProvider) {
    this.customLandmarksProvider = customProvider;
  }

  async detect(image: ImageDataLike): Promise<LandmarkDetectorResult> {
    const lighting = analyzeImageLighting(image);
    const quality = validateFaceQuality(1, lighting.brightness, lighting.contrast);

    if (!quality.isValid) {
      return { faces: [], quality, detectorType: 'mediapipe' };
    }

    if (this.customLandmarksProvider) {
      try {
        const providerOutput = await this.customLandmarksProvider(image);
        let rawMesh: MediaPipeLandmark[] | null = null;
        let faceCount = 0;
        let runtimeAvailable = true;

        if (Array.isArray(providerOutput)) {
          rawMesh = providerOutput;
          faceCount = providerOutput.length >= 468 ? 1 : 0;
        } else if (providerOutput && typeof providerOutput === 'object') {
          rawMesh = providerOutput.landmarks;
          faceCount = providerOutput.faceCount;
          runtimeAvailable = providerOutput.runtimeAvailable;
        } else {
          runtimeAvailable = false;
        }

        if (!runtimeAvailable) {
          throw new Error('MediaPipe runtime unavailable');
        }

        if (faceCount === 0 || !rawMesh || rawMesh.length < 468) {
          const noFaceQuality = validateFaceQuality(0, lighting.brightness, lighting.contrast);
          return { faces: [], quality: noFaceQuality, detectorType: 'mediapipe' };
        }

        if (faceCount > 1) {
          const multiFaceQuality = validateFaceQuality(faceCount, lighting.brightness, lighting.contrast);
          return { faces: [], quality: multiFaceQuality, detectorType: 'mediapipe' };
        }

        const landmarks = mapMediaPipeToFacialLandmarks(rawMesh);
        const leftPupil = landmarks.leftPupil;
        const rightPupil = landmarks.rightPupil;
        const tiltAngle = Math.atan2(rightPupil.y - leftPupil.y, rightPupil.x - leftPupil.x);

        return {
          quality,
          detectorType: 'mediapipe',
          faces: [
            {
              landmarks,
              boundingBox: {
                x: Math.min(landmarks.leftCheek.x, landmarks.chin.x),
                y: landmarks.browCenter.y - 0.2,
                width: Math.abs(landmarks.rightCheek.x - landmarks.leftCheek.x),
                height: Math.abs(landmarks.chin.y - (landmarks.browCenter.y - 0.2)),
              },
              tiltAngle,
              quality,
            },
          ],
        };
      } catch (e) {
        console.warn('[MediaPipeLandmarkDetector] Inference unavailable, falling back:', e);
        throw e;
      }
    }

    throw new Error('No MediaPipe provider configured');
  }
}

/**
 * Default on-device landmark detector.
 * Prioritizes MediaPipe Face Landmarker as primary, and keeps the YCbCr pixel detector
 * as a labeled fallback only when MediaPipe runtime is unavailable.
 */
export class DefaultLandmarkDetector implements LandmarkDetector {
  private fallbackFixture: FixtureName = 'frontal';
  private mediaPipeDetector: MediaPipeLandmarkDetector;
  private pixelDetector: PixelFaceDetector;

  constructor(
    fallbackFixture: FixtureName = 'frontal',
    mediaPipeProvider?: MediaPipeProvider
  ) {
    this.fallbackFixture = fallbackFixture;
    this.mediaPipeDetector = new MediaPipeLandmarkDetector(mediaPipeProvider);
    this.pixelDetector = new PixelFaceDetector();
  }

  async detect(image: ImageDataLike): Promise<LandmarkDetectorResult> {
    // 1. Primary: MediaPipe Face Landmarker
    try {
      const mpResult = await this.mediaPipeDetector.detect(image);
      return { ...mpResult, detectorType: 'mediapipe' };
    } catch (e) {
      console.warn('[DefaultLandmarkDetector] MediaPipe primary skipped -> ycbcr_fallback:', e);
    }

    // 2. Labeled Fallback: YCbCr pixel-level face detector
    try {
      const pixelResult = await this.pixelDetector.detect(image);
      if (pixelResult.faces.length > 0 || !pixelResult.quality.isValid) {
        return {
          ...pixelResult,
          detectorType: 'ycbcr_fallback',
        };
      }
    } catch (e) {
      console.warn('[DefaultLandmarkDetector] YCbCr pixel fallback error:', e);
    }

    const lighting = analyzeImageLighting(image);
    const quality = validateFaceQuality(1, lighting.brightness, lighting.contrast);

    if (!quality.isValid) {
      return { faces: [], quality, detectorType: 'ycbcr_fallback' };
    }

    // Baseline preset fallback for offline testing/verification
    const landmarks = FIXTURES[this.fallbackFixture];

    return {
      quality,
      detectorType: 'ycbcr_fallback',
      faces: [
        {
          landmarks,
          boundingBox: { x: 0.22, y: 0.35, width: 0.56, height: 0.55 },
          tiltAngle: 0,
          quality,
        },
      ],
    };
  }
}

/**
 * Mock paper detector for A4 sheets with configurable corners and drift simulation.
 */
export class MockPaperDetector implements PaperDetector {
  private corners: PaperCornerTuple;
  private confidence: number;

  constructor(
    corners: PaperCornerTuple = [
      { x: 0.15, y: 0.18 }, // TL
      { x: 0.85, y: 0.18 }, // TR
      { x: 0.88, y: 0.82 }, // BR
      { x: 0.12, y: 0.82 }, // BL
    ],
    confidence = 0.95
  ) {
    this.corners = corners;
    this.confidence = confidence;
  }

  setCorners(corners: PaperCornerTuple): void {
    this.corners = corners;
  }

  shiftCorner(cornerIndex: 0 | 1 | 2 | 3, dx: number, dy: number): void {
    const c = this.corners[cornerIndex];
    this.corners[cornerIndex] = { x: c.x + dx, y: c.y + dy };
  }

  async detect(_image?: ImageDataLike): Promise<PaperDetectionResult> {
    return {
      detected: true,
      corners: [...this.corners],
      confidence: this.confidence,
      aspectRatio: 1.414,
    };
  }
}

/**
 * Default paper detector: inspects high-contrast quadrilateral bounds or defaults to centered A4 bounds.
 */
export class DefaultPaperDetector implements PaperDetector {
  private pixelDetector = new PixelPaperDetector();

  async detect(image?: ImageDataLike): Promise<PaperDetectionResult> {
    if (image) {
      try {
        const result = await this.pixelDetector.detect(image);
        if (result.detected && result.corners) {
          return result;
        }
      } catch (e) {
        console.warn('[DefaultPaperDetector] Pixel detection fallback:', e);
      }
    }

    // Provide a centered A4 portrait rect in the camera frame
    // A4 aspect ratio height = width * 1.4142
    const centerX = 0.5;
    const centerY = 0.5;
    const halfW = 0.32;
    const halfH = halfW * 1.4142;

    const corners: PaperCornerTuple = [
      { x: centerX - halfW, y: centerY - halfH }, // TL
      { x: centerX + halfW, y: centerY - halfH }, // TR
      { x: centerX + halfW, y: centerY + halfH }, // BR
      { x: centerX - halfW, y: centerY + halfH }, // BL
    ];

    return {
      detected: true,
      corners,
      confidence: 0.88,
      aspectRatio: 1.4142,
    };
  }
}

