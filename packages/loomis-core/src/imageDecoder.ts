import * as jpeg from 'jpeg-js';
import { ImageDataLike } from './types';

const b64chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const b64tab = new Uint8Array(256);
for (let i = 0; i < b64chars.length; i++) {
  b64tab[b64chars.charCodeAt(i)] = i;
}

export function base64ToUint8Array(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const len = clean.length;
  let pad = 0;
  if (clean.endsWith('==')) pad = 2;
  else if (clean.endsWith('=')) pad = 1;
  const byteLen = Math.max(0, Math.floor((len * 3) / 4) - pad);
  const u8 = new Uint8Array(byteLen);
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const b0 = b64tab[clean.charCodeAt(i)];
    const b1 = b64tab[clean.charCodeAt(i + 1)];
    const b2 = b64tab[clean.charCodeAt(i + 2)];
    const b3 = b64tab[clean.charCodeAt(i + 3)];
    if (p < byteLen) u8[p++] = (b0 << 2) | (b1 >> 4);
    if (p < byteLen) u8[p++] = ((b1 & 15) << 4) | (b2 >> 2);
    if (p < byteLen) u8[p++] = ((b2 & 3) << 6) | b3;
  }
  return u8;
}

/**
 * Decodes a base64-encoded JPEG image string into raw RGBA ImageDataLike buffer.
 */
export function decodeJpegBase64(base64: string): ImageDataLike {
  // Strip optional data:image/jpeg;base64, prefix if present
  const cleanBase64 = base64.replace(/^data:image\/[a-zA-Z]+;base64,/, '');
  const buffer = base64ToUint8Array(cleanBase64);

  const decoded = jpeg.decode(buffer, { useTArray: true, maxMemoryUsageInMB: 64 });
  return {
    data: decoded.data,
    width: decoded.width,
    height: decoded.height,
  };
}


