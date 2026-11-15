const Metro = require('metro');
const path = require('path');

async function testBundle() {
  console.log('[Test] Loading Metro config for apps/mobile...');
  const projectRoot = path.resolve(__dirname, 'apps/mobile');
  const metroConfig = require('./apps/mobile/metro.config.js');

  console.log('[Test] Building Android bundle with entry point: index.js...');
  const startTime = Date.now();

  try {
    const result = await Metro.runBuild(metroConfig, {
      entry: 'index.js',
      platform: 'android',
      minify: false,
      dev: true,
      sourceMap: false,
    });

    const elapsed = Date.now() - startTime;
    console.log(`[Test] SUCCESS! Android bundle built in ${elapsed}ms!`);
    console.log(`[Test] Output code length: ${result.code.length} bytes`);
  } catch (err) {
    console.error('[Test Error]:', err.message);
    if (err.stack) console.error(err.stack);
  }
}

testBundle();
