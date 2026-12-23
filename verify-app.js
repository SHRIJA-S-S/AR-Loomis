const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const SCREENSHOTS_DIR = path.resolve(__dirname, 'screenshots');
const BASE_URL = process.env.FORMA_WEB_URL || 'http://localhost:8085';

async function runVerification() {
  if (!fs.existsSync(SCREENSHOTS_DIR)) {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  }

  console.log('[Verification] Launching Edge against', BASE_URL);
  const browser = await puppeteer.launch({
    executablePath: EDGE_PATH,
    headless: 'new',
    userDataDir: path.resolve(__dirname, '.eval_edge_profile_app'),
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
    defaultViewport: {
      width: 412,
      height: 892,
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    },
  });

  const page = await browser.newPage();
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));
  const pageErrors = [];
  const consoleErrors = [];
  const externalRequests = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message || String(err));
    console.error('[PAGEERROR]', err.message);
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
      console.error('[CONSOLE ERROR]', msg.text());
    }
  });

  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const url = req.url();
    if (
      url.startsWith('http://localhost') ||
      url.startsWith('http://127.0.0.1') ||
      url.startsWith('data:') ||
      url.startsWith('blob:')
    ) {
      req.continue();
    } else {
      externalRequests.push(url);
      console.warn('[BLOCKED EXTERNAL REQUEST]', url);
      req.abort();
    }
  });

  const clickByText = async (text) => {
    const clicked = await page.evaluate((t) => {
      const all = Array.from(document.querySelectorAll('*')).filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });
      const findDeepest = (pred) => {
        const matches = all.filter(pred);
        return matches.length > 0 ? matches[matches.length - 1] : null;
      };
      let target =
        findDeepest((el) => el.innerText && el.innerText.trim() === t) ||
        findDeepest((el) => el.innerText && el.innerText.includes(t));
      if (!target) return null;
      const clickable =
        target.closest('[role="button"], button, [tabindex], a') || target;
      clickable.scrollIntoView({ behavior: 'instant', block: 'center' });
      clickable.click();
      return clickable.innerText.trim().slice(0, 80);
    }, text);
    if (!clicked) {
      throw new Error(`clickByText("${text}") failed: element not found or not visible`);
    }
    return clicked;
  };

  const assertRoute = async (expectedSubstr) => {
    await page.waitForFunction(
      (sub) => window.location.pathname.includes(sub) || window.location.href.includes(sub),
      { timeout: 5000 },
      expectedSubstr
    );
  };

  try {
    // 1. Splash Screen
    console.log('[Verification] 1. Splash Screen');
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle0' });
    await delay(500);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '01_splash.png') });

    // 2. Login Screen
    console.log('[Verification] 2. Login Screen');
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle0' });
    await delay(500);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '02_login.png') });

    // 3. Home Screen
    console.log('[Verification] 3. Home Screen');
    await clickByText('Continue as Guest');
    await assertRoute('/home');
    await delay(500);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '03_home.png') });

    // 4. Capture Screen - Consent & Quality Checks
    console.log('[Verification] 4. Capture Screen');
    await clickByText('Capture / Pick Photo');
    await assertRoute('/capture');
    await delay(500);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '04_capture_consent.png') });

    await clickByText('Dark Photo');
    await delay(400);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '05_capture_dark_error.png') });

    await clickByText('No Face');
    await delay(400);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '06_capture_noface_error.png') });

    await clickByText('Multi-Face');
    await delay(400);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '07_capture_multiface_error.png') });

    await clickByText('Frontal (Default)');
    await delay(400);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '08_capture_valid.png') });

    // 5. Mode Screen - Loomis Steps 1-5, Edge Outline, Combined
    console.log('[Verification] 5. Mode Screen');
    await clickByText('Next: Select Mode →');
    await assertRoute('/mode');
    await delay(500);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '09_mode_loomis_step1.png') });

    for (let s = 2; s <= 5; s++) {
      await clickByText(`Step ${s}`);
      await delay(300);
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `1${s - 2}_mode_loomis_step${s}.png`) });
    }

    await clickByText('Edge Outline');
    await delay(400);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '14_mode_edge_outline.png') });

    await clickByText('Combined');
    await delay(400);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '15_mode_combined.png') });

    // 6. Calibrate Screen
    console.log('[Verification] 6. Calibrate Screen');
    await clickByText('Proceed to A4 Calibration →');
    await assertRoute('/calibrate');
    await delay(600);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '16_calibrate_normal.png') });

    // Open Paper Debug View & test Dark Desk + Light Desk
    await clickByText('🐞');
    await delay(350);
    await clickByText('Test Dark Desk');
    await delay(450);
    const darkDeskTelemetry = await page.evaluate(() => document.body.innerText);
    console.log('[Dark Desk Debug Telemetry]\n' + darkDeskTelemetry.slice(0, 600));
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '16b_calibrate_debug_dark.png') });
    await clickByText('Test Light Desk');
    await delay(450);
    const lightDeskTelemetry = await page.evaluate(() => document.body.innerText);
    console.log('[Light Desk Debug Telemetry]\n' + lightDeskTelemetry.slice(0, 600));
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '16c_calibrate_debug_light.png') });
    await clickByText('🐞');
    await delay(300);

    await clickByText('Shift >5%');
    await delay(400);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '17_calibrate_drift_alert.png') });

    // 7. AR Canvas Screen + Save
    console.log('[Verification] 7. AR Canvas Screen');
    await clickByText('Lock Calibration & Launch AR Canvas →');
    await assertRoute('/ar-canvas');
    await delay(700);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '18_ar_canvas.png') });

    await clickByText('🐞');
    await delay(350);
    await clickByText('Test Dark Desk');
    await delay(450);
    await clickByText('Copy debug');
    await delay(250);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '18b_ar_canvas_debug.png') });
    await clickByText('🐞');
    await delay(300);

    // Phase A: Alignment Test Pattern & Follow paper / Lock transition
    await clickByText('📐');
    await delay(350);
    await clickByText('Follow paper');
    await delay(250);
    await clickByText('Lock');
    await delay(250);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '18c_ar_canvas_alignment.png') });
    await clickByText('📐');
    await delay(250);

    await clickByText('💾 Save Drawing');
    await delay(500);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '19_ar_canvas_saved.png') });

    // Phase C: Any Subject recovery & 4 steps verification
    console.log('[Verification] 7b. Any Subject Flow');
    await page.goto(`${BASE_URL}/capture`, { waitUntil: 'networkidle0' });
    await delay(500);
    await clickByText('No Face');
    await delay(400);
    await clickByText('Switch to Any subject instead');
    await delay(400);
    await clickByText('Next: Select Mode →');
    await assertRoute('/mode');
    await delay(500);
    await clickByText('2. Shapes');
    await delay(250);
    await clickByText('3. Outline');
    await delay(250);
    await clickByText('4. 3-Tone');
    await delay(350);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '26_any_subject_mode.png') });

    // 8. Debug Inspector Screen (Dev-only)
    console.log('[Verification] 8. Debug Inspector Screen');
    await page.goto(`${BASE_URL}/debug`, { waitUntil: 'networkidle0' });
    await delay(600);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '24_debug_inspector.png') });

    // 9. Gallery Screen
    console.log('[Verification] 9. Gallery Screen');
    await page.goto(`${BASE_URL}/gallery`, { waitUntil: 'networkidle0' });
    await delay(700);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '20_gallery_with_drawing.png') });
    await clickByText('Open Study →');
    await assertRoute('/mode');
    await delay(400);

    // 10. Settings -> Diagnostics & Delete All My Data
    console.log('[Verification] 10. Settings Screen & Diagnostics');
    await page.goto(`${BASE_URL}/settings`, { waitUntil: 'networkidle0' });
    await delay(600);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '21_settings.png') });

    await clickByText('🔧 Diagnostics');
    await assertRoute('/diagnostics');
    await delay(400);
    await clickByText('▶ Run self-test');
    await delay(2500);
    await clickByText('Auto-detect works');
    await delay(300);
    await clickByText('📋 Copy report');
    await delay(400);
    const diagText = await page.evaluate(() => {
      const pre = Array.from(document.querySelectorAll('*')).find(
        (el) => el.innerText && el.innerText.includes('FORMA DIAGNOSTICS REPORT')
      );
      return pre ? pre.innerText : '';
    });
    console.log('[Diagnostics Screen Report]\n' + diagText.slice(0, 1800));
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '25_settings_diagnostics.png') });

    await clickByText('← Back');
    await assertRoute('/settings');
    await delay(400);

    await clickByText('Delete All My Data');
    await delay(600);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '22_settings_after_wipe.png') });

    await page.goto(`${BASE_URL}/gallery`, { waitUntil: 'networkidle0' });
    await delay(600);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '23_gallery_empty_after_wipe.png') });

    console.log('[Verification Summary]', {
      pageErrorsCount: pageErrors.length,
      consoleErrorsCount: consoleErrors.length,
      externalRequestsCount: externalRequests.length,
      pageErrors,
      consoleErrors,
      externalRequests,
    });

    if (pageErrors.length > 0 || externalRequests.length > 0) {
      process.exitCode = 1;
    }
  } catch (e) {
    console.error('[Verification Error]:', e);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

runVerification();
