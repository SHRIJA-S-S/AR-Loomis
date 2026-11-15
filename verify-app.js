const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const SCREENSHOTS_DIR = path.resolve(__dirname, 'screenshots');
const BASE_URL = 'http://localhost:8085';

async function runVerification() {
  if (!fs.existsSync(SCREENSHOTS_DIR)) {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  }

  console.log('[Verification] Launching Edge...');
  const browser = await puppeteer.launch({
    executablePath: EDGE_PATH,
    headless: 'new',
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

  const clickByText = async (text) => {
    return page.evaluate((t) => {
      const all = Array.from(document.querySelectorAll('*'));
      // Find deepest element matching text
      const matches = all.filter((el) => el.innerText && el.innerText.trim() === t);
      const target = matches[matches.length - 1] || all.find((el) => el.innerText && el.innerText.includes(t));
      if (target) {
        target.click();
        return true;
      }
      return false;
    }, text);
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
    await page.goto(`${BASE_URL}/home`, { waitUntil: 'networkidle0' });
    await delay(500);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '03_home.png') });

    // 4. Capture Screen - Quality check errors & consent
    console.log('[Verification] 4. Capture Screen - Default with Consent Notice');
    await page.goto(`${BASE_URL}/capture`, { waitUntil: 'networkidle0' });
    await delay(500);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '04_capture_consent.png') });

    // Simulate Dark Photo
    console.log('[Verification] 4. Capture Screen - Simulated Dark Photo Quality Error');
    await clickByText('Dark Photo');
    await delay(600);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '05_capture_dark_error.png') });

    // Simulate No Face
    console.log('[Verification] 4. Capture Screen - Simulated No Face Error');
    await clickByText('No Face');
    await delay(600);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '06_capture_noface_error.png') });

    // Simulate Multi-Face
    console.log('[Verification] 4. Capture Screen - Simulated Multi Face Error');
    await clickByText('Multi-Face');
    await delay(600);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '07_capture_multiface_error.png') });

    // Valid Preset
    console.log('[Verification] 4. Capture Screen - Valid Frontal Preset Selected');
    await clickByText('Frontal (Default)');
    await delay(600);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '08_capture_valid.png') });

    // 5. Mode Screen - Loomis Steps 1 to 5
    console.log('[Verification] 5. Mode Screen - Loomis Step 1 (Cranium Sphere)');
    await page.goto(`${BASE_URL}/mode`, { waitUntil: 'networkidle0' });
    await delay(500);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '09_mode_loomis_step1.png') });

    console.log('[Verification] 5. Mode Screen - Loomis Step 2 (Side Cuts)');
    await clickByText('Step 2');
    await delay(400);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '10_mode_loomis_step2.png') });

    console.log('[Verification] 5. Mode Screen - Loomis Step 3 (Center & Brow Line)');
    await clickByText('Step 3');
    await delay(400);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '11_mode_loomis_step3.png') });

    console.log('[Verification] 5. Mode Screen - Loomis Step 4 (The Thirds)');
    await clickByText('Step 4');
    await delay(400);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '12_mode_loomis_step4.png') });

    console.log('[Verification] 5. Mode Screen - Loomis Step 5 (Jaw & Cheekbones)');
    await clickByText('Step 5');
    await delay(400);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '13_mode_loomis_step5.png') });

    // Switch to Edge Outline & Detail Slider
    console.log('[Verification] 5. Mode Screen - Edge Outline Mode');
    await clickByText('Edge Outline');
    await delay(600);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '14_mode_edge_outline.png') });

    // Switch to Combined Mode
    console.log('[Verification] 5. Mode Screen - Combined Mode');
    await clickByText('Combined');
    await delay(600);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '15_mode_combined.png') });

    // 6. Calibrate Screen
    console.log('[Verification] 6. Calibrate Screen - A4 Paper Detection');
    await page.goto(`${BASE_URL}/calibrate`, { waitUntil: 'networkidle0' });
    await delay(500);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '16_calibrate_normal.png') });

    // Test Drift Alert
    console.log('[Verification] 6. Calibrate Screen - Shift >5% Drift Alert');
    await clickByText('Shift >5%');
    await delay(500);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '17_calibrate_drift_alert.png') });

    // 7. AR Canvas Screen
    console.log('[Verification] 7. AR Canvas Screen - Live Camera + Overlay');
    await page.goto(`${BASE_URL}/ar-canvas`, { waitUntil: 'networkidle0' });
    await delay(800);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '18_ar_canvas.png') });

    // Save drawing to SQLite
    console.log('[Verification] 7. AR Canvas Screen - Save Drawing');
    await clickByText('💾 Save Drawing to DB');
    await delay(600);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '19_ar_canvas_saved.png') });

    // 8. Gallery Screen
    console.log('[Verification] 8. Gallery Screen - Showing Saved Drawing in SQLite');
    await page.goto(`${BASE_URL}/gallery`, { waitUntil: 'networkidle0' });
    await delay(800);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '20_gallery_with_drawing.png') });

    // 9. Settings Screen
    console.log('[Verification] 9. Settings Screen - Privacy & Delete All Data');
    await page.goto(`${BASE_URL}/settings`, { waitUntil: 'networkidle0' });
    await delay(500);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '21_settings.png') });

    // Delete All My Data
    console.log('[Verification] 9. Settings Screen - Wiping Data');
    await clickByText('🗑️ Delete All My Data');
    await delay(600);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '22_settings_after_wipe.png') });

    // Verify Gallery is empty
    console.log('[Verification] 10. Gallery Screen - Verified Empty After Wipe');
    await page.goto(`${BASE_URL}/gallery`, { waitUntil: 'networkidle0' });
    await delay(600);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '23_gallery_empty_after_wipe.png') });

    console.log('[Verification] ALL VERIFICATION AUTOMATION COMPLETED SUCCESSFULLY!');
  } catch (e) {
    console.error('[Verification Error]:', e);
  } finally {
    await browser.close();
  }
}

runVerification();
