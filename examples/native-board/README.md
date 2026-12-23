# Native board

An Expo app that puts [NYC Tron UI](https://github.com/mikevocalz/NYC-Tron-UI) controls around `QuickDrawNativeCanvas`. Every control calls a board command that works today: pen, highlighter, four sizes, twelve colors, undo, redo, paper, theme and clear.

![The board on a phone, light paper, and on a tablet, dark paper](./screenshot.png)

The size and color swatches are strokes from QuickDraw's ink engine, drawn with the tool in hand. The tray is a 6 by 3 grid at the bottom of a phone and turns on its side at 700 points wide.

## Run it

```sh
npm install
npm run web      # copies CanvasKit into public/ first
npm run ios
npm run android
```

It needs a development build on iOS and Android because Skia is native code; `npm run ios` and `npm run android` make one.

The app bundles the workspace sources in `packages/` directly (see `metro.config.js`) and has its own lockfile, so it is not an npm workspace. Tron comes from its [v2.0.0-alpha.1 release](https://github.com/mikevocalz/NYC-Tron-UI/releases/tag/v2.0.0-alpha.1).

## Change the look

`global.css` maps QuickDraw's paper and ink onto Tron's semantic tokens for light and dark. Tron components read only those tokens, so replacing the values rethemes the controls. The paper and ink colors come from `packages/core/src/palette.js`.
