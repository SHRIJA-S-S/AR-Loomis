import {
  analyzeImageLighting,
  validateFaceQuality,
  QUALITY_MESSAGES,
} from '../quality';
import { MockLandmarkDetector } from '../detectors';
import { ImageDataLike } from '../types';

describe('face quality checks and detector errors', () => {
  const dummyBuffer = (lum: number, width = 10, height = 10): ImageDataLike => {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = lum;     // R
      data[i + 1] = lum; // G
      data[i + 2] = lum; // B
      data[i + 3] = 255; // A
    }
    return { data, width, height };
  };

  test('analyzeImageLighting computes brightness for dark vs bright images', () => {
    const darkImg = dummyBuffer(20); // very dark
    const darkStats = analyzeImageLighting(darkImg);
    expect(darkStats.brightness).toBeLessThan(0.15);

    const brightImg = dummyBuffer(200); // well lit
    const brightStats = analyzeImageLighting(brightImg);
    expect(brightStats.brightness).toBeGreaterThan(0.70);
  });

  test('validateFaceQuality flags dark photos with friendly message', () => {
    const result = validateFaceQuality(1, 0.10, 0.20);
    expect(result.isValid).toBe(false);
    expect(result.errorCode).toBe('DARK_PHOTO');
    expect(result.userMessage).toBe(QUALITY_MESSAGES.DARK_PHOTO);
  });

  test('validateFaceQuality flags no-face photos with friendly message', () => {
    const result = validateFaceQuality(0, 0.60, 0.30);
    expect(result.isValid).toBe(false);
    expect(result.errorCode).toBe('NO_FACE');
    expect(result.userMessage).toBe(QUALITY_MESSAGES.NO_FACE);
  });

  test('validateFaceQuality flags multi-face photos with friendly message', () => {
    const result = validateFaceQuality(2, 0.60, 0.30);
    expect(result.isValid).toBe(false);
    expect(result.errorCode).toBe('MULTI_FACE');
    expect(result.userMessage).toBe(QUALITY_MESSAGES.MULTI_FACE);
  });

  test('validateFaceQuality succeeds on valid single-face photo', () => {
    const result = validateFaceQuality(1, 0.55, 0.35);
    expect(result.isValid).toBe(true);
    expect(result.errorCode).toBeUndefined();
    expect(result.userMessage).toBeUndefined();
  });

  test('MockLandmarkDetector simulates error states gracefully without crashing', async () => {
    const detector = new MockLandmarkDetector();
    const dummy = dummyBuffer(120);

    // 1. Success case
    const successRes = await detector.detect(dummy);
    expect(successRes.quality.isValid).toBe(true);
    expect(successRes.faces).toHaveLength(1);

    // 2. Dark photo simulation
    detector.setSimulatedError('DARK_PHOTO');
    const darkRes = await detector.detect(dummy);
    expect(darkRes.quality.isValid).toBe(false);
    expect(darkRes.quality.errorCode).toBe('DARK_PHOTO');
    expect(darkRes.faces).toHaveLength(0);

    // 3. No face simulation
    detector.setSimulatedError('NO_FACE');
    const noFaceRes = await detector.detect(dummy);
    expect(noFaceRes.quality.isValid).toBe(false);
    expect(noFaceRes.quality.errorCode).toBe('NO_FACE');
    expect(noFaceRes.faces).toHaveLength(0);

    // 4. Multi face simulation
    detector.setSimulatedError('MULTI_FACE');
    const multiFaceRes = await detector.detect(dummy);
    expect(multiFaceRes.quality.isValid).toBe(false);
    expect(multiFaceRes.quality.errorCode).toBe('MULTI_FACE');
    expect(multiFaceRes.faces).toHaveLength(0);
  });
});

