import React, { useEffect, useRef, useState } from 'react';
import { Platform, View, StyleSheet } from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';

const NativeWebView = WebView as unknown as React.ComponentType<any>;
import { MediaPipeInferenceOutput } from '@forma/loomis-core';
import {
  loadLocalMediaPipeAssets,
  MediaPipeBundleAssets,
  registerNativeMediaPipeInvoker,
  setNativeMediaPipeStatus,
} from '../services/mediapipeBridge';

interface PendingRequest {
  resolve: (val: MediaPipeInferenceOutput) => void;
  timeoutId: ReturnType<typeof setTimeout>;
}

const CHUNK_SIZE = 250_000;

/**
 * Hidden native WebView host executing offline @mediapipe/tasks-vision FaceLandmarker
 * using bundled local WASM and float16 .task assets (zero CDN).
 */
export const MediaPipeWebViewHost: React.FC = () => {
  const webViewRef = useRef<WebView>(null);
  const [htmlContent, setHtmlContent] = useState<string | null>(null);
  const assetsRef = useRef<MediaPipeBundleAssets | null>(null);
  const pendingRef = useRef<Map<string, PendingRequest>>(new Map());
  const reqCounterRef = useRef(0);
  const injectedRef = useRef(false);

  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }

    let mounted = true;
    setNativeMediaPipeStatus('initializing');

    loadLocalMediaPipeAssets()
      .then((assets) => {
        if (!mounted) return;
        assetsRef.current = assets;

        // Build self-contained local runner HTML (no external CDN URLs)
        const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body>
<canvas id="mpCanvas"></canvas>
<script>${assets.visionBundleJs}</script>
<script>${assets.wasmLoaderJs}</script>
<script>
(function() {
  var chunks = { wasm: [], model: [], img: {} };
  var landmarker = null;

  function sendMsg(payload) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify(payload));
    }
  }

  function b64ToU8(b64) {
    var bin = atob(b64);
    var len = bin.length;
    var u8 = new Uint8Array(len);
    for (var i = 0; i < len; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }

  window.__mpAppendChunk = function(kind, part) {
    chunks[kind].push(part);
  };

  window.__mpInit = async function() {
    try {
      var wasmB64 = chunks.wasm.join('');
      var modelB64 = chunks.model.join('');
      chunks.wasm = [];
      chunks.model = [];

      var wasmBytes = b64ToU8(wasmB64);
      var modelBytes = b64ToU8(modelB64);

      var wasmBlobUrl = URL.createObjectURL(new Blob([wasmBytes], { type: 'application/wasm' }));
      var dummyLoaderUrl = URL.createObjectURL(new Blob(['/* inline */'], { type: 'text/javascript' }));

      landmarker = await Vision.FaceLandmarker.createFromOptions(
        { wasmLoaderPath: dummyLoaderUrl, wasmBinaryPath: wasmBlobUrl },
        {
          baseOptions: { modelAssetBuffer: modelBytes, delegate: 'CPU' },
          runningMode: 'IMAGE',
          numFaces: 2
        }
      );
      sendMsg({ type: 'INIT_OK' });
    } catch (err) {
      sendMsg({ type: 'INIT_ERR', error: String(err && err.message ? err.message : err) });
    }
  };

  window.__mpAppendImageChunk = function(reqId, part) {
    if (!chunks.img[reqId]) chunks.img[reqId] = [];
    chunks.img[reqId].push(part);
  };

  window.__mpDetect = function(reqId) {
    var b64 = (chunks.img[reqId] || []).join('');
    delete chunks.img[reqId];
    if (!landmarker) {
      sendMsg({ type: 'RESULT', id: reqId, runtimeAvailable: false, faceCount: 0, landmarks: null });
      return;
    }
    var img = new Image();
    img.onload = function() {
      try {
        var canvas = document.getElementById('mpCanvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        var res = landmarker.detect(canvas);
        var faces = res && res.faceLandmarks ? res.faceLandmarks : [];
        sendMsg({
          type: 'RESULT',
          id: reqId,
          runtimeAvailable: true,
          faceCount: faces.length,
          landmarks: faces.length > 0 ? faces[0] : null
        });
      } catch (err) {
        sendMsg({ type: 'RESULT', id: reqId, runtimeAvailable: false, faceCount: 0, landmarks: null, error: String(err) });
      }
    };
    img.onerror = function() {
      sendMsg({ type: 'RESULT', id: reqId, runtimeAvailable: false, faceCount: 0, landmarks: null, error: 'Image decode error' });
    };
    img.src = 'data:image/jpeg;base64,' + b64;
  };

  sendMsg({ type: 'DOM_READY' });
})();
</script>
</body>
</html>`;
        setHtmlContent(html);
      })
      .catch((err) => {
        if (mounted) {
          setNativeMediaPipeStatus('failed', err?.message || 'Failed to load MediaPipe assets');
        }
      });

    registerNativeMediaPipeInvoker((base64Jpeg: string) => {
      return new Promise<MediaPipeInferenceOutput>((resolve) => {
        if (!webViewRef.current) {
          resolve({ landmarks: null, faceCount: 0, runtimeAvailable: false });
          return;
        }
        const id = `mp_${++reqCounterRef.current}`;
        const clean = base64Jpeg.replace(/^data:image\/[a-zA-Z]+;base64,/, '');

        const timeoutId = setTimeout(() => {
          pendingRef.current.delete(id);
          resolve({ landmarks: null, faceCount: 0, runtimeAvailable: false });
        }, 6000);

        pendingRef.current.set(id, { resolve, timeoutId });

        for (let i = 0; i < clean.length; i += CHUNK_SIZE) {
          const slice = clean.slice(i, i + CHUNK_SIZE);
          webViewRef.current.injectJavaScript(
            `window.__mpAppendImageChunk(${JSON.stringify(id)}, ${JSON.stringify(slice)}); true;`
          );
        }
        webViewRef.current.injectJavaScript(
          `window.__mpDetect(${JSON.stringify(id)}); true;`
        );
      });
    });

    return () => {
      mounted = false;
      registerNativeMediaPipeInvoker(null);
      pendingRef.current.forEach((p) => clearTimeout(p.timeoutId));
      pendingRef.current.clear();
    };
  }, []);

  if (Platform.OS === 'web' || !htmlContent) {
    return null;
  }

  const streamBinaryChunksToWebView = () => {
    if (injectedRef.current || !webViewRef.current || !assetsRef.current) return;
    injectedRef.current = true;

    const { wasmBase64, modelBase64 } = assetsRef.current;

    for (let i = 0; i < wasmBase64.length; i += CHUNK_SIZE) {
      const slice = wasmBase64.slice(i, i + CHUNK_SIZE);
      webViewRef.current.injectJavaScript(
        `window.__mpAppendChunk('wasm', ${JSON.stringify(slice)}); true;`
      );
    }

    for (let i = 0; i < modelBase64.length; i += CHUNK_SIZE) {
      const slice = modelBase64.slice(i, i + CHUNK_SIZE);
      webViewRef.current.injectJavaScript(
        `window.__mpAppendChunk('model', ${JSON.stringify(slice)}); true;`
      );
    }

    webViewRef.current.injectJavaScript(`window.__mpInit(); true;`);
  };

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'DOM_READY') {
        streamBinaryChunksToWebView();
      } else if (msg.type === 'INIT_OK') {
        setNativeMediaPipeStatus('ready');
      } else if (msg.type === 'INIT_ERR') {
        setNativeMediaPipeStatus('failed', msg.error);
      } else if (msg.type === 'RESULT' && msg.id) {
        const pending = pendingRef.current.get(msg.id);
        if (pending) {
          clearTimeout(pending.timeoutId);
          pendingRef.current.delete(msg.id);
          pending.resolve({
            runtimeAvailable: Boolean(msg.runtimeAvailable),
            faceCount: Number(msg.faceCount || 0),
            landmarks: msg.landmarks || null,
          });
        }
      }
    } catch {
      // Ignore malformed bridge messages
    }
  };

  return (
    <View style={styles.hiddenContainer} pointerEvents="none">
      <NativeWebView
        ref={webViewRef}
        originWhitelist={['*']}
        source={{ html: htmlContent }}
        javaScriptEnabled
        onMessage={handleMessage}
        onError={() => setNativeMediaPipeStatus('failed', 'WebView error')}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  hiddenContainer: {
    position: 'absolute',
    width: 1,
    height: 1,
    left: -9999,
    top: -9999,
    opacity: 0,
  },
});

