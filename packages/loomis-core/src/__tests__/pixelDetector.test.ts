import { PixelFaceDetector } from '../pixelDetector';
import { DefaultLandmarkDetector } from '../detectors';
import { ImageDataLike } from '../types';
import { buildLoomisSteps } from '../steps';

describe('PixelFaceDetector', () => {
  const detector = new PixelFaceDetector();

  function createMockImage(
    width: number,
    height: number,
    fillColor: [number, number, number] = [0, 0, 0]
  ): ImageDataLike {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = fillColor[0];
      data[i + 1] = fillColor[1];
      data[i + 2] = fillColor[2];
      data[i + 3] = 255;
    }
    return { data, width, height };
  }

  function paintFaceOval(
    img: ImageDataLike,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    skinColor: [number, number, number] = [215, 155, 125]
  ) {
    const { width, height, data } = img;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        if (dx * dx + dy * dy <= 1.0) {
          const idx = (y * width + x) * 4;
          data[idx] = skinColor[0];
          data[idx + 1] = skinColor[1];
          data[idx + 2] = skinColor[2];
        }
      }
    }
  }

  it('detects DARK_PHOTO when image brightness is too low', async () => {
    const darkImg = createMockImage(64, 64, [10, 10, 10]);
    const res = await detector.detect(darkImg);

    expect(res.quality.isValid).toBe(false);
    expect(res.quality.errorCode).toBe('DARK_PHOTO');
    expect(res.faces).toHaveLength(0);
  });

  it('detects NO_FACE when an image has uniform light with no skin/face pattern', async () => {
    // Landscape with blue sky and green ground (high contrast, zero skin tone)
    const sceneryImg = createMockImage(64, 64, [40, 100, 210]);
    for (let y = 32; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const idx = (y * 64 + x) * 4;
        sceneryImg.data[idx] = 30;
        sceneryImg.data[idx + 1] = 160;
        sceneryImg.data[idx + 2] = 40;
      }
    }
    const res = await detector.detect(sceneryImg);

    expect(res.quality.isValid).toBe(false);
    expect(res.quality.errorCode).toBe('NO_FACE');
    expect(res.faces).toHaveLength(0);
  });

  it('detects single face and extracts valid FacialLandmarks when portrait is present', async () => {
    // 100x120 portrait canvas with dark backdrop (high contrast realistic portrait)
    const portrait = createMockImage(100, 120, [30, 30, 35]);
    // Paint a human skin face oval in center
    paintFaceOval(portrait, 50, 60, 26, 38, [215, 150, 120]);

    // Paint dark eyes
    const { data, width } = portrait;
    // Left eye (screen left)
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const idx = ((48 + dy) * width + (40 + dx)) * 4;
        data[idx] = 20;
        data[idx + 1] = 15;
        data[idx + 2] = 15;
      }
    }
    // Right eye (screen right)
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const idx = ((48 + dy) * width + (60 + dx)) * 4;
        data[idx] = 20;
        data[idx + 1] = 15;
        data[idx + 2] = 15;
      }
    }

    const res = await detector.detect(portrait);

    expect(res.quality.isValid).toBe(true);
    expect(res.faces).toHaveLength(1);

    const face = res.faces[0];
    expect(face.landmarks.chin.y).toBeGreaterThan(face.landmarks.browCenter.y);
    expect(face.landmarks.leftCheek.x).toBeLessThan(face.landmarks.rightCheek.x);
    expect(face.landmarks.leftPupil.x).toBeLessThan(face.landmarks.rightPupil.x);

    // Build Loomis steps directly from these detected landmarks
    const steps = buildLoomisSteps(face.landmarks);
    expect(steps).toHaveLength(5);
  });

  it('DefaultLandmarkDetector uses PixelFaceDetector on real images', async () => {
    const defaultDet = new DefaultLandmarkDetector();
    const portrait = createMockImage(80, 100, [30, 30, 35]);
    paintFaceOval(portrait, 40, 50, 22, 32, [210, 145, 115]);

    const res = await defaultDet.detect(portrait);
    expect(res.quality.isValid).toBe(true);
    expect(res.faces).toHaveLength(1);
  });
});
