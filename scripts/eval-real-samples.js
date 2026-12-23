/**
 * Evaluates real consented portrait photos in docs/eval/samples/ using:
 * 1. Offline @mediapipe/tasks-vision FaceLandmarker (via headless Edge + bundled local WASM & .task)
 * 2. @forma/loomis-core buildLoomisSteps + extractEdgeLayers (Canny)
 * Usage: node scripts/eval-real-samples.js
 */
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');
const {
  decodeJpegBase64,
  extractEdgeLayers,
  mapMediaPipeToFacialLandmarks,
  buildLoomisSteps,
  PixelFaceDetector,
} = require('../packages/loomis-core/dist/index.js');

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const SAMPLES_DIR = path.resolve(__dirname, '../docs/eval/samples');
const ASSETS_DIR = path.resolve(__dirname, '../apps/mobile/assets/mediapipe');
const EVAL_OUT_JSON = path.resolve(__dirname, '../docs/eval/real_samples_report.json');

async function main() {
  if (!fs.existsSync(SAMPLES_DIR)) {
    fs.mkdirSync(SAMPLES_DIR, { recursive: true });
  }

  const files = fs
    .readdirSync(SAMPLES_DIR)
    .filter((f) => /\.(jpe?g|png)$/i.test(f));

  if (files.length === 0) {
    console.log('[Eval] 0 real photos found in docs/eval/samples/. Add consented .jpg/.png photos and re-run.');
    fs.writeFileSync(
      EVAL_OUT_JSON,
      JSON.stringify({ evaluatedAt: new Date().toISOString(), sampleCount: 0, results: [] }, null, 2)
    );
    return;
  }

  const browser = await puppeteer.launch({
    executablePath: EDGE_PATH,
    headless: 'new',
    userDataDir: path.resolve(__dirname, '../.eval_edge_profile'),
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();
  const visionBundleCode = fs.readFileSync(path.join(ASSETS_DIR, 'vision_bundle.mpjs'), 'utf8');
  const wasmLoaderCode = fs.readFileSync(path.join(ASSETS_DIR, 'vision_wasm_loader.mpjs'), 'utf8');
  const wasmB64 = fs.readFileSync(path.join(ASSETS_DIR, 'vision_wasm_internal.wasm')).toString('base64');
  const modelB64 = fs.readFileSync(path.join(ASSETS_DIR, 'face_landmarker.task')).toString('base64');

  await page.setContent(`
    <!DOCTYPE html>
    <html><body>
      <canvas id="c"></canvas>
      <script>${visionBundleCode}</script>
      <script>${wasmLoaderCode}</script>
    </body></html>
  `);

  await page.evaluate(async ({ wasmB64, modelB64 }) => {
    function b64ToU8(b64) {
      const bin = atob(b64);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      return u8;
    }
    const wasmUrl = URL.createObjectURL(new Blob([b64ToU8(wasmB64)], { type: 'application/wasm' }));
    const loaderUrl = URL.createObjectURL(new Blob(['/* inline */'], { type: 'text/javascript' }));
    window.__landmarker = await Vision.FaceLandmarker.createFromOptions(
      { wasmLoaderPath: loaderUrl, wasmBinaryPath: wasmUrl },
      { baseOptions: { modelAssetBuffer: b64ToU8(modelB64), delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 2 }
    );
  }, { wasmB64, modelB64 });

  const results = [];
  const ycbcrFallback = new PixelFaceDetector();

  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
    const b64 = fs.readFileSync(path.join(SAMPLES_DIR, file)).toString('base64');
    const dataUrl = `data:${mime};base64,${b64}`;

    const mpOut = await page.evaluate((src) => {
      return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.getElementById('c');
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0);
          const t0 = performance.now();
          const res = window.__landmarker.detect(canvas);
          const dt = Math.round(performance.now() - t0);
          const faces = res && res.faceLandmarks ? res.faceLandmarks : [];
          resolve({
            faceCount: faces.length,
            landmarks: faces[0] || null,
            inferenceMs: dt,
            width: canvas.width,
            height: canvas.height,
          });
        };
        img.src = src;
      });
    }, dataUrl);

    let detectorType = 'mediapipe';
    let stepsCount = 0;
    let cannySegments = 0;

    if (mpOut.faceCount === 1 && mpOut.landmarks && mpOut.landmarks.length >= 468) {
      const mapped = mapMediaPipeToFacialLandmarks(mpOut.landmarks);
      stepsCount = buildLoomisSteps(mapped, { width: mpOut.width, height: mpOut.height }).length;
    } else if (ext !== '.png') {
      detectorType = 'ycbcr_fallback';
      const decoded = decodeJpegBase64(b64);
      const fb = await ycbcrFallback.detect(decoded);
      if (fb.faces.length > 0) {
        stepsCount = buildLoomisSteps(fb.faces[0].landmarks, { width: decoded.width, height: decoded.height }).length;
      }
      cannySegments = extractEdgeLayers(decoded, { detail: 0.5 }).length;
    }

    if (ext !== '.png' && cannySegments === 0) {
      const decoded = decodeJpegBase64(b64);
      cannySegments = extractEdgeLayers(decoded, { detail: 0.5 }).length;
    }

    const row = {
      file,
      resolution: `${mpOut.width}x${mpOut.height}`,
      detectorType,
      mpFaceCount: mpOut.faceCount,
      mpInferenceMs: mpOut.inferenceMs,
      stepsCount,
      cannySegments,
    };
    console.log('[Eval Real]', row);
    results.push(row);
  }

  fs.writeFileSync(
    EVAL_OUT_JSON,
    JSON.stringify({ evaluatedAt: new Date().toISOString(), sampleCount: results.length, results }, null, 2)
  );
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

