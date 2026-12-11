import { ImageDataLike } from './types';
export declare function base64ToUint8Array(b64: string): Uint8Array;
/**
 * Decodes a base64-encoded JPEG image string into raw RGBA ImageDataLike buffer.
 */
export declare function decodeJpegBase64(base64: string): ImageDataLike;
