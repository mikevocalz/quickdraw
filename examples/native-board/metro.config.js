const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const { withUniwindConfig } = require('uniwind/metro');

const packages = path.resolve(__dirname, '../../packages');
const sources = {
  '@quickdrawjs/core': path.join(packages, 'core/src/index.js'),
  '@quickdrawjs/react-native-native': path.join(packages, 'react-native-native/src/index.ts'),
};

const config = getDefaultConfig(__dirname);
config.watchFolders = [...(config.watchFolders ?? []), packages];

// The app runs the workspace sources. Their bare imports resolve from this
// app, so there is one copy of React, Skia and Zustand in the bundle.
config.resolver.resolveRequest = (context, name, platform) => {
  if (sources[name]) return { type: 'sourceFile', filePath: sources[name] };
  const fromPackages = context.originModulePath.startsWith(packages + path.sep);
  const bare = !name.startsWith('.') && !path.isAbsolute(name);
  return context.resolveRequest(
    fromPackages && bare ? { ...context, originModulePath: path.join(__dirname, 'index.js') } : context,
    name, platform,
  );
};

module.exports = withUniwindConfig(config, { cssEntryFile: './global.css', dtsFile: './uniwind-types.d.ts' });
