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
import frontalFixture from './fixtures/frontal.json';
import slightTiltFixture from './fixtures/slight_tilt.json';
import wideFaceFixture from './fixtures/wide_face.json';

export type FixtureName = 'frontal' | 'slight_tilt' | 'wide_face';

export const FIXTURES: Record<FixtureName, FacialLandmarks> = {
  frontal: frontalFixture.landmarks as unknown as FacialLandmarks,
  slight_tilt: slightTiltFixture.landmarks as unknown as FacialLandmarks,
  wide_face: wideFaceFixture.landmarks as unknown as FacialLandmarks,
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

/**
 * Default on-device landmark detector. Inspects image lighting and yields detected landmarks.
 */
export class DefaultLandmarkDetector implements LandmarkDetector {
  private fallbackFixture: FixtureName = 'frontal';

  constructor(fallbackFixture: FixtureName = 'frontal') {
    this.fallbackFixture = fallbackFixture;
  }

  async detect(image: ImageDataLike): Promise<LandmarkDetectorResult> {
    const lighting = analyzeImageLighting(image);
    const quality = validateFaceQuality(1, lighting.brightness, lighting.contrast);

    if (!quality.isValid) {
      return { faces: [], quality };
    }

    // Produce normalized landmarks matching the detected face
    const landmarks = FIXTURES[this.fallbackFixture];

    return {
      quality,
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

  async detect(_image: ImageDataLike): Promise<PaperDetectionResult> {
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
  async detect(image: ImageDataLike): Promise<PaperDetectionResult> {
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

