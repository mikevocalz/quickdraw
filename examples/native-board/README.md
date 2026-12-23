# Native board

A complete drawing app: `QuickDrawNativeCanvas` with [NYC Tron UI](https://github.com/mikevocalz/NYC-Tron-UI) controls for everything the web toolbar does.

![The board on a phone, light paper, and on a tablet, dark paper](./screenshot.png)

- **Dock:** every tool. Narrow screens move some behind More tools, in the web toolbar's order.
- **Color and style:** only what the current tool or selection uses. Swatches are strokes from QuickDraw's ink engine.
- **Top bar:** history, selection actions, paper, theme and the board menu with export, clipboard and zoom.

`src/board.ts` creates the store, `src/files.ts` supplies images, clipboard and sharing, and `src/fonts.ts` loads the text faces.

## Run it

```sh
npm install
npm run web      # copies CanvasKit into public/ first
npm run ios
npm run android
```

It needs a development build on iOS and Android because Skia 3 does not run in Expo Go. Android needs API 26 and Vulkan 1.1; `npm run ios` and `npm run android` make one.

The app bundles the workspace sources in `packages/` directly (see `metro.config.js`) and has its own lockfile, so it is not an npm workspace. Tron comes from its [v2.0.0-alpha.1 release](https://github.com/mikevocalz/NYC-Tron-UI/releases/tag/v2.0.0-alpha.1).

Dependencies are the latest on npm that the latest Expo SDK accepts: Expo pins React Native, Gesture Handler, Reanimated, Worklets and SVG. Tron is the one that is not on npm.

## Change the look

`global.css` maps QuickDraw's paper and ink onto Tron's semantic tokens for light and dark. Tron components read only those tokens, so replacing the values rethemes the controls. The paper and ink colors come from `packages/core/src/palette.js`.
