import { registerRootComponent } from 'expo';
import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';

// Skia reads CanvasKit at import time, so the app loads after it.
LoadSkiaWeb({ locateFile: (file) => `/${file}` })
  .then(() => import('./src/App'))
  .then(({ default: App }) => registerRootComponent(App));
