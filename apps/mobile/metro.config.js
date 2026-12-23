const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Preserve Expo's default watchFolders and add monorepo root if needed
const existingWatchFolders = Array.isArray(config.watchFolders) ? config.watchFolders : [];
if (!existingWatchFolders.includes(monorepoRoot)) {
  config.watchFolders = [...existingWatchFolders, monorepoRoot];
}

// Allow Metro to resolve packages in both mobile and monorepo root node_modules
config.resolver.unstable_enableSymlinks = true;
config.resolver.extraNodeModules = {
  ...(config.resolver.extraNodeModules || {}),
  '@forma/loomis-core': path.resolve(monorepoRoot, 'packages/loomis-core'),
};
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];

// Allow bundling offline WASM / binarypb / tflite / task model assets
for (const ext of ['wasm', 'task', 'binarypb', 'data', 'mpjs']) {
  if (!config.resolver.assetExts.includes(ext)) {
    config.resolver.assetExts.push(ext);
  }
}

module.exports = config;

