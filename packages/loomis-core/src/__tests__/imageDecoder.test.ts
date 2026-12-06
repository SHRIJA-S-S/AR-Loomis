import * as jpeg from 'jpeg-js';
import { decodeJpegBase64 } from '../imageDecoder';

describe('imageDecoder', () => {
  it('decodes base64 JPEG into raw RGBA ImageDataLike buffer', () => {
    // Encode a 2x2 red square as JPEG
    const width = 2;
    const height = 2;
    const rawData = Buffer.alloc(width * height * 4);
    for (let i = 0; i < rawData.length; i += 4) {
      rawData[i] = 255;   // R
      rawData[i + 1] = 0; // G
      rawData[i + 2] = 0; // B
      rawData[i + 3] = 255;
    }

    const jpegData = jpeg.encode({ data: rawData, width, height }, 90);
    const base64 = `data:image/jpeg;base64,${jpegData.data.toString('base64')}`;

    const decoded = decodeJpegBase64(base64);
    expect(decoded.width).toBe(2);
    expect(decoded.height).toBe(2);
    expect(decoded.data.length).toBe(16);
    // Red channel should be high (~254 due to lossy JPEG compression)
    expect(decoded.data[0]).toBeGreaterThan(240);
  });
});

