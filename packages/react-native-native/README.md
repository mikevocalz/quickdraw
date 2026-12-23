# @quickdrawjs/react-native-native

A native React Native / Expo drawing surface for QuickDraw. It uses React Native Skia, Gesture Handler, the existing QuickDraw document format, and Zustand. It has no WebView, DOM canvas, or browser runtime.

## Why a separate package

The existing @quickdrawjs/react-native package is explicitly WebView-based. This package is the native path; the legacy package remains available for existing consumers while applications migrate.

ArtCraft is a creative-workflow reference, not a runtime dependency. Application chrome and drawing controls belong to the host app's design system (NYC Tron UI in the Moyo/Viro integration).

## Install

```sh
npm install @quickdrawjs/react-native-native zustand
npm install react-native-skia react-native-gesture-handler react-native-reanimated react-native-worklets
```

Configure Skia, Gesture Handler and Reanimated as required by their platform setup guides.

The renderer needs [React Native Skia 3](https://wcandillon.github.io/react-native-skia/docs/getting-started/installation/), published as `react-native-skia`. It needs React 19, React Native 0.79 and, on Android, API 26 and Vulkan 1.1. It does not run in Expo Go. Remove `@shopify/react-native-skia` first; the two cannot be installed together.

## Basic use

Create one board store per document and pass it to the canvas:

```tsx
import { QuickDrawNativeCanvas, createQuickDrawNativeStore } from '@quickdrawjs/react-native-native';

const board = createQuickDrawNativeStore({ theme: 'light', color: 'blue', size: 'm' });

export function HomeworkBoard() {
  return <QuickDrawNativeCanvas store={board} style={{ flex: 1 }} pointerType="stylus" />;
}
```

The package supplies the board: every tool, the document and the camera. Controls stay with your app and use NYC Tron UI. [examples/native-board](../../examples/native-board) is a complete editor built that way.

No React useState is used. Zustand owns render-affecting editor state; refs are reserved for gesture/resource lifetimes.

See [Native editor parity and Tron UI contract](../../docs/NATIVE_EDITOR_PARITY.md) for the complete control inventory, architecture boundaries and release gates. The initial native canvas is explicitly not feature-parity complete.

## Tools and styles

The board runs the same `Editor` as `@quickdrawjs/core`, drawn with Skia and fed by Gesture Handler, so tools behave as they do on the web. The store mirrors it for your controls:

```tsx
const tool = useStore(board, (state) => state.tool);
board.getState().setTool('arrow');       // select, hand, draw, highlight, eraser, laser, arrow, line, geo, text, note
board.getState().setGeoKind('star');     // restyles selected shapes, or arms the shape tool
board.getState().setStyle('fill', 'pattern');
```

| State | |
| --- | --- |
| `styles` | Styles of the selection, `null` where mixed, or of the pen |
| `activeStyles` | The styles that do anything for this tool or selection; hide the rest |
| `selection`, `selectedGeoKind` | What is selected |
| `zoom`, `penMode`, `readonly`, `canUndo`, `canRedo` | |
| `editor` | Everything else: `duplicateSelection`, `bringToFront`, `selectAll`, `fitContent`, `zoomBy`, `exportPng`, `copySelection`, `pasteFromClipboard`, `pickImage` |

`exportPng({ background, scale, margin, ids, bounds })` resolves to a PNG data URL, or `null` for an empty board. It crops to the drawing; pass `bounds` in board coordinates for a fixed area, such as a page shown in a scene. Once a stylus is used, fingers move the board and stop drawing; `setPenMode(false)` turns that off.

Images and the clipboard need platform modules, so you pass them in:

```ts
createQuickDrawNativeStore({
  clipboard: Clipboard,                  // expo-clipboard; add getImageAsync to paste images
  pickImages: async () => ['data:image/jpeg;base64,...'],
});
```

## Canvas props

| Prop | Default | |
| --- | --- | --- |
| `readonly` | | View only |
| `autoFit` | `false` | Fit the drawing on mount and resize |
| `background` | `true` | `false` lays ink over your own view |
| `watermark`, `watermarkInset` | `true` | The corner mark, and its distance from the edges |
| `onStrokeCommitted` | | Called with each freehand stroke |

Listen for document changes with `board.getState().document.listen((diff, source) => {})`.

## Fonts

Text uses the closest system face until you register one. The web board's face is Libre Baskerville:

```ts
registerQuickDrawFont('draw', { data: ttfBytes }, 'QuickDraw-draw');
board.getState().editor.refreshFonts();
```

The last argument is the name the same font is loaded under in React Native, so text looks alike while it is typed. The ids are `draw`, `sans`, `serif` and `mono`. CanvasKit has no system fonts, so a web build must register at least one.

## Without a renderer

`@quickdrawjs/react-native-native/store` is the board store alone, with no Skia
or React Native import, so tests can drive the real editor in Node. It draws
nothing, and `exportPng` throws, until the main entry is loaded.

## Performance

Finished shapes are kept as Skia recordings in groups of 32, so panning and zooming replay them and a new stroke redraws only its own group. In a browser build with the CPU slowed four times, a frame of drawing on a 5,000-stroke board went from 252 ms to 4 ms of main-thread time. That does not include the GPU's share, and devices have not been measured.

## Ink samples

`inkSample(width, height, { size, tool })` returns the path of a short stroke from the board's ink engine, and `inkColor(color, theme)` resolves a named color. Use them for controls that match the ink.

## Sharing the document with Viro

Pass an existing QuickDraw Store when creating the native canvas store. Viro's QuickDrawBoardSession accepts that same Store, so the 2D Skia canvas and the spatial Viro board edit one document and share undo history/snapshots — no second document and no WebView bridge.

```ts
import { Store } from '@quickdrawjs/core';
import { createQuickDrawNativeStore } from '@quickdrawjs/react-native-native';
import { createQuickDrawBoardSession } from '@viro-external/ui';

const document = new Store();
const board = createQuickDrawNativeStore({ document });
const viroSession = createQuickDrawBoardSession({ store: document });
```

Mount QuickDrawNativeCanvas with board in the native 2D view and QuickDrawNativeBoard with viroSession in the Viro scene. Dispose the canvas store wrapper and Viro session when the owning document closes; the shared Store remains the single source of truth until then.

## Spatial stylus input

Viro adapters can project a device sample onto a drawing surface and feed the same document store:

```ts
import { createQuickDrawSpatialInput } from '@quickdrawjs/react-native-native';

const input = createQuickDrawSpatialInput(board);
input.handle(sample, (frame) => projectStylusToBoard(frame));
```

SpatialStylusSample is device-neutral: pose, tip pressure, button pressure, buttons and tracking state. The Viro visionOS provider supplies Logitech Muse samples; the Quest/OpenXR provider supplies Logitech MX Ink samples. The Viro provider must deliver its sample stream to the app before this adapter can consume it on Quest.

Tracking loss and leaving the surface cancel the current stroke and block re-entry until release, preventing jump segments. Tip force takes precedence over button force.

## Current scope

- All eleven web tools, seven shapes, styles, selection handles, labels, images, camera, history and PNG export.
- One finger draws, two fingers pan and zoom, a double tap edits text.
- Spatial stylus input for Muse and MX Ink adapters: pen, highlighter and eraser.

Checked in a browser build and by unit tests. It bundles for iOS and Android but has not been run on either, and stylus pressure has not been tried on hardware. Emoji and scripts your font lacks use system fonts and are drawn character by character, so joined emoji and connected scripts such as Arabic can come apart.
