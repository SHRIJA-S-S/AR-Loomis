const path = require('path');
const { getConfig } = require('@expo/config');
const { resolveMainModuleName } = require('@expo/cli/build/src/start/server/middleware/ManifestMiddleware');

const pRoot = path.resolve('apps/mobile');
const projectConfig = getConfig(pRoot);

const mainModuleName = resolveMainModuleName(pRoot, {
  pkg: projectConfig.pkg,
  platform: 'android',
});

console.log('Project Root:', pRoot);
console.log('Package main field:', projectConfig.pkg.main);
console.log('Resolved mainModuleName for Android:', mainModuleName);
