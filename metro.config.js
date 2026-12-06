const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

const extraWatchFolders = [
  path.resolve(__dirname, 'packages'),
  path.resolve(__dirname, 'apps'),
];
const existingWatchFolders = Array.isArray(config.watchFolders) ? config.watchFolders : [];
config.watchFolders = Array.from(new Set([...existingWatchFolders, ...extraWatchFolders]));

config.resolver.nodeModulesPaths = [
  path.resolve(__dirname, 'node_modules'),
  path.resolve(__dirname, 'apps/mobile/node_modules'),
];

for (const ext of ['wasm', 'task', 'binarypb', 'data', 'mpjs']) {
  if (!config.resolver.assetExts.includes(ext)) {
    config.resolver.assetExts.push(ext);
  }
}

module.exports = config;
