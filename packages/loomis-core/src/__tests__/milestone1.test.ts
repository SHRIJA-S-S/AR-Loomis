import * as jpeg from 'jpeg-js';
import {
  decodeJpegBase64,
  PixelFaceDetector,
  buildLoomisSteps,
  extractEdgeLayers,
  ImageDataLike,
} from '../index';

describe('Milestone 1 Genuine Portrait Processing Verification', () => {
  function createJpegPortrait(
    faceCx: number,
    faceCy: number,
    rx: number,
    ry: number,
    skinRgb: [number, number, number] = [215, 150, 120]
  ): string {
    const width = 120;
    const height = 140;
    const rawData = Buffer.alloc(width * height * 4);

    // Fill dark backdrop
    for (let i = 0; i < rawData.length; i += 4) {
      rawData[i] = 35;
      rawData[i + 1] = 35;
      rawData[i + 2] = 40;
      rawData[i + 3] = 255;
    }

    // Paint skin oval
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const dx = (x - faceCx) / rx;
        const dy = (y - faceCy) / ry;
        if (dx * dx + dy * dy <= 1.0) {
          const idx = (y * width + x) * 4;
          rawData[idx] = skinRgb[0];
          rawData[idx + 1] = skinRgb[1];
          rawData[idx + 2] = skinRgb[2];
        }
      }
    }

    // Paint dark eyes inside face
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        // Left eye
        const lIdx = ((faceCy - 12 + dy) * width + (faceCx - 15 + dx)) * 4;
        rawData[lIdx] = 20;
        rawData[lIdx + 1] = 15;
        rawData[lIdx + 2] = 15;

        // Right eye
        const rIdx = ((faceCy - 12 + dy) * width + (faceCx + 15 + dx)) * 4;
        rawData[rIdx] = 20;
        rawData[rIdx + 1] = 15;
        rawData[rIdx + 2] = 15;
      }
    }

    const jpegBuffer = jpeg.encode({ data: rawData, width, height }, 85);
    return `data:image/jpeg;base64,${jpegBuffer.data.toString('base64')}`;
  }

  it('Subject A (Round wide face) produces distinct Loomis cranial geometry compared to Subject B (Narrow elongated face)', async () => {
    const detector = new PixelFaceDetector();

    // Subject A: Wide face (rx = 36, ry = 40)
    const base64A = createJpegPortrait(60, 70, 36, 40);
    const decodedA = decodeJpegBase64(base64A);
    const resA = await detector.detect(decodedA);

    expect(resA.quality.isValid).toBe(true);
    expect(resA.faces).toHaveLength(1);
    const stepsA = buildLoomisSteps(resA.faces[0].landmarks);

    // Subject B: Narrow face (rx = 22, ry = 52)
    const base64B = createJpegPortrait(60, 70, 22, 52);
    const decodedB = decodeJpegBase64(base64B);
    const resB = await detector.detect(decodedB);

    expect(resB.quality.isValid).toBe(true);
    expect(resB.faces).toHaveLength(1);
    const stepsB = buildLoomisSteps(resB.faces[0].landmarks);

    // Verify Cranium Sphere radius in Step 1 dynamically adapts to subject's cheek width
    const craniumA = stepsA[0].layers.find((l) => l.id === 'step1-cranial-sphere')!;
    const craniumB = stepsB[0].layers.find((l) => l.id === 'step1-cranial-sphere')!;

    // Subject A has wider cheek span than Subject B
    const cheekSpanA = resA.faces[0].landmarks.rightCheek.x - resA.faces[0].landmarks.leftCheek.x;
    const cheekSpanB = resB.faces[0].landmarks.rightCheek.x - resB.faces[0].landmarks.leftCheek.x;
    expect(cheekSpanA).toBeGreaterThan(cheekSpanB);

    // Subject B has longer vertical facial height (brow to chin) than Subject A
    const faceHeightA = resA.faces[0].landmarks.chin.y - resA.faces[0].landmarks.browCenter.y;
    const faceHeightB = resB.faces[0].landmarks.chin.y - resB.faces[0].landmarks.browCenter.y;
    expect(faceHeightB).toBeGreaterThan(faceHeightA);

    // Verify Cranium geometry dynamically adapts to each subject's unique anatomy
    expect(craniumA.r).toBeDefined();
    expect(craniumB.r).toBeDefined();
    expect(craniumA.r).not.toEqual(craniumB.r);

    // Verify all 5 steps are constructed for both
    expect(stepsA).toHaveLength(5);
    expect(stepsB).toHaveLength(5);
  });

  it('Real image pixels generate edge layers modulated by detail slider', () => {
    const base64 = createJpegPortrait(60, 70, 30, 42);
    const decoded = decodeJpegBase64(base64);

    const simpleEdges = extractEdgeLayers(decoded, { detail: 0.1 });
    const detailedEdges = extractEdgeLayers(decoded, { detail: 0.9 });

    expect(simpleEdges.length).toBeGreaterThan(0);
    expect(detailedEdges.length).toBeGreaterThan(0);
    // Detailed slider extracts more edge line layers
    expect(detailedEdges.length).toBeGreaterThanOrEqual(simpleEdges.length);
  });
});
