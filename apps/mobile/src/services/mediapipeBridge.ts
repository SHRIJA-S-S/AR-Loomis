import { Platform } from 'react-native';
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { MediaPipeInferenceOutput, MediaPipeLandmark } from '@forma/loomis-core';

// Bundled local offline assets (ZERO CDN URLs)
const ASSET_VISION_BUNDLE = require('../../assets/mediapipe/vision_bundle.mpjs');
const ASSET_WASM_LOADER = require('../../assets/mediapipe/vision_wasm_loader.mpjs');
const ASSET_WASM_BIN = require('../../assets/mediapipe/vision_wasm_internal.wasm');
const ASSET_FACE_TASK = require('../../assets/mediapipe/face_landmarker.task');

export type BridgeStatus = 'idle' | 'initializing' | 'ready' | 'failed';

export interface MediaPipeBundleAssets {
  visionBundleJs: string;
  wasmLoaderJs: string;
  wasmBase64: string;
  modelBase64: string;
}

type NativeInvoker = (base64Jpeg: string) => Promise<MediaPipeInferenceOutput>;

let bridgeStatus: BridgeStatus = 'idle';
let bridgeError: string | null = null;
let bridgeLoadStartMs: number | null = null;
let bridgeLoadTimeMs: number | null = null;
let nativeInvoker: NativeInvoker | null = null;
let nativeReadyPromise: Promise<boolean> | null = null;
let nativeReadyResolver: ((ready: boolean) => void) | null = null;

// Web runtime singleton
let webLandmarkerPromise: Promise<any> | null = null;
let cachedBundlePromise: Promise<MediaPipeBundleAssets> | null = null;

export function getMediaPipeBridgeStatus(): {
  status: BridgeStatus;
  error: string | null;
  loadTimeMs: number | null;
} {
  return { status: bridgeStatus, error: bridgeError, loadTimeMs: bridgeLoadTimeMs };
}

export function registerNativeMediaPipeInvoker(invoker: NativeInvoker | null): void {
  nativeInvoker = invoker;
}

export function setNativeMediaPipeStatus(status: BridgeStatus, error?: string | null): void {
  if (status === 'initializing') {
    bridgeLoadStartMs = Date.now();
  } else if (status === 'ready' && bridgeLoadStartMs !== null) {
    bridgeLoadTimeMs = Date.now() - bridgeLoadStartMs;
  }
  bridgeStatus = status;
  bridgeError = error || null;
  if (nativeReadyResolver && (status === 'ready' || status === 'failed')) {
    nativeReadyResolver(status === 'ready');
    nativeReadyResolver = null;
  }
}

/**
 * Loads all 4 bundled MediaPipe assets locally from app assets (offline, no CDN).
 */
export async function loadLocalMediaPipeAssets(): Promise<MediaPipeBundleAssets> {
  if (cachedBundlePromise) return cachedBundlePromise;

  cachedBundlePromise = (async () => {
    const [bundleAsset, loaderAsset, wasmAsset, taskAsset] = await Promise.all([
      Asset.fromModule(ASSET_VISION_BUNDLE).downloadAsync(),
      Asset.fromModule(ASSET_WASM_LOADER).downloadAsync(),
      Asset.fromModule(ASSET_WASM_BIN).downloadAsync(),
      Asset.fromModule(ASSET_FACE_TASK).downloadAsync(),
    ]);

    if (Platform.OS === 'web') {
      const readSameOriginText = async (asset: Asset): Promise<string> => {
        const res = await fetch(asset.localUri || asset.uri);
        return await res.text();
      };
      const readSameOriginB64 = async (asset: Asset): Promise<string> => {
        const res = await fetch(asset.localUri || asset.uri);
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode.apply(
            null,
            Array.from(bytes.subarray(i, i + chunkSize))
          );
        }
        return btoa(binary);
      };

      const [visionBundleJs, wasmLoaderJs, wasmBase64, modelBase64] = await Promise.all([
        readSameOriginText(bundleAsset),
        readSameOriginText(loaderAsset),
        readSameOriginB64(wasmAsset),
        readSameOriginB64(taskAsset),
      ]);
      return { visionBundleJs, wasmLoaderJs, wasmBase64, modelBase64 };
    }

    const bundleUri = bundleAsset.localUri || bundleAsset.uri;
    const loaderUri = loaderAsset.localUri || loaderAsset.uri;
    const wasmUri = wasmAsset.localUri || wasmAsset.uri;
    const taskUri = taskAsset.localUri || taskAsset.uri;

    const [visionBundleJs, wasmLoaderJs, wasmBase64, modelBase64] = await Promise.all([
      new File(bundleUri).text(),
      new File(loaderUri).text(),
      new File(wasmUri).base64(),
      new File(taskUri).base64(),
    ]);

    return { visionBundleJs, wasmLoaderJs, wasmBase64, modelBase64 };
  })().catch((err) => {
    cachedBundlePromise = null;
    throw err;
  });

  return cachedBundlePromise;
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const len = bin.length;
  const u8 = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    u8[i] = bin.charCodeAt(i);
  }
  return u8;
}

async function initWebLandmarker(): Promise<any> {
  if (webLandmarkerPromise) return webLandmarkerPromise;
  bridgeStatus = 'initializing';
  const t0 = Date.now();

  webLandmarkerPromise = (async () => {
    const assets = await loadLocalMediaPipeAssets();

    // Evaluate bundled IIFE scripts in browser global scope without external requests
    const g: any = typeof window !== 'undefined' ? window : globalThis;
    if (!g.Vision) {
      const execBundle = new Function(
        assets.visionBundleJs +
          '; if (typeof Vision !== "undefined") { window.Vision = Vision; }'
      );
      execBundle.call(g);
    }
    if (!g.ModuleFactory) {
      const execLoader = new Function(
        assets.wasmLoaderJs +
          '; if (typeof ModuleFactory !== "undefined") { window.ModuleFactory = ModuleFactory; }'
      );
      execLoader.call(g);
    }

    const wasmBytes = base64ToUint8(assets.wasmBase64);
    const modelBytes = base64ToUint8(assets.modelBase64);

    const wasmBlobUrl = URL.createObjectURL(
      new Blob([wasmBytes.buffer as ArrayBuffer], { type: 'application/wasm' })
    );
    const dummyLoaderUrl = URL.createObjectURL(
      new Blob(['/* loaded inline offline */'], { type: 'text/javascript' })
    );

    const landmarker = await g.Vision.FaceLandmarker.createFromOptions(
      { wasmLoaderPath: dummyLoaderUrl, wasmBinaryPath: wasmBlobUrl },
      {
        baseOptions: {
          modelAssetBuffer: modelBytes,
          delegate: 'CPU',
        },
        runningMode: 'IMAGE',
        numFaces: 2,
      }
    );

    bridgeLoadTimeMs = Date.now() - t0;
    bridgeStatus = 'ready';
    bridgeError = null;
    return landmarker;
  })().catch((err) => {
    bridgeStatus = 'failed';
    bridgeError = err?.message || 'Web MediaPipe initialization failed';
    webLandmarkerPromise = null;
    throw err;
  });

  return webLandmarkerPromise;
}

async function detectOnWeb(base64Jpeg: string): Promise<MediaPipeInferenceOutput> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return { landmarks: null, faceCount: 0, runtimeAvailable: false };
  }

  try {
    const landmarker = await initWebLandmarker();
    const cleanB64 = base64Jpeg.replace(/^data:image\/[a-zA-Z]+;base64,/, '');
    const dataUrl = `data:image/jpeg;base64,${cleanB64}`;

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode JPEG for MediaPipe'));
      el.src = dataUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { landmarks: null, faceCount: 0, runtimeAvailable: false };
    }
    ctx.drawImage(img, 0, 0);

    const res = landmarker.detect(canvas);
    const faces: MediaPipeLandmark[][] = res?.faceLandmarks || [];
    return {
      landmarks: faces.length > 0 ? faces[0] : null,
      faceCount: faces.length,
      runtimeAvailable: true,
    };
  } catch (err: any) {
    console.warn('[MediaPipeBridge Web] Inference failed:', err?.message || err);
    return { landmarks: null, faceCount: 0, runtimeAvailable: false };
  }
}

/**
 * Runs offline MediaPipe FaceLandmarker on a JPEG base64 portrait.
 * Uses local bundled @mediapipe/tasks-vision WASM + face_landmarker.task (no CDN).
 */
export async function runOfflineMediaPipe(
  base64Jpeg: string
): Promise<MediaPipeInferenceOutput> {
  if (Platform.OS === 'web') {
    return detectOnWeb(base64Jpeg);
  }

  // Wait briefly if native WebView bridge is still initializing
  if (bridgeStatus === 'initializing' && !nativeReadyPromise) {
    nativeReadyPromise = new Promise<boolean>((resolve) => {
      nativeReadyResolver = resolve;
      setTimeout(() => resolve(bridgeStatus === 'ready'), 8000);
    });
  }

  if (nativeReadyPromise && bridgeStatus === 'initializing') {
    await nativeReadyPromise;
  }

  if (bridgeStatus !== 'ready' || !nativeInvoker) {
    return { landmarks: null, faceCount: 0, runtimeAvailable: false };
  }

  try {
    return await nativeInvoker(base64Jpeg);
  } catch (err) {
    console.warn('[MediaPipeBridge Native] Inference error:', err);
    return { landmarks: null, faceCount: 0, runtimeAvailable: false };
  }
}

