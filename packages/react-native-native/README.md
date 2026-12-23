# @quickdrawjs/react-native-native

A native React Native / Expo drawing surface for QuickDraw. It uses React Native Skia, Gesture Handler, the existing QuickDraw document format, and Zustand. It has no WebView, DOM canvas, or browser runtime.

## Why a separate package

The existing @quickdrawjs/react-native package is explicitly WebView-based. This package is the native path; the legacy package remains available for existing consumers while applications migrate.

ArtCraft is a creative-workflow reference, not a runtime dependency. Application chrome and drawing controls belong to the host app's design system (NYC Tron UI in the Moyo/Viro integration).

## Install

```sh
npm install @quickdrawjs/react-native-native zustand
npm install @shopify/react-native-skia react-native-gesture-handler react-native-reanimated react-native-worklets
```

Configure Skia, Gesture Handler and Reanimated as required by their platform setup guides.

## Basic use

Create one board store per document and pass it to the canvas:

```tsx
import { QuickDrawNativeCanvas, createQuickDrawNativeStore } from '@quickdrawjs/react-native-native';

const board = createQuickDrawNativeStore({ theme: 'light', color: 'blue', size: 'm' });

export function HomeworkBoard() {
  return <QuickDrawNativeCanvas store={board} style={{ flex: 1 }} pointerType="stylus" />;
}
```

The current package supplies a drawing surface and store foundation, not the complete QuickDraw editor UI. The full editor must use NYC Tron UI for every visible control: `ToolRail`, `AdaptiveDock`, `ContextualToolbar`, `IconButton`, `MenuButton`, `SliderField`, inspector/property primitives and responsive shell components. QuickDraw owns typed editor commands and the document; Tron UI renders the controls and calls those commands. Do not create a parallel toolbar or use a WebView.

No React useState is used. Zustand owns render-affecting editor state; refs are reserved for gesture/resource lifetimes.

See [Native editor parity and Tron UI contract](../../docs/NATIVE_EDITOR_PARITY.md) for the complete control inventory, architecture boundaries and release gates. The initial native canvas is explicitly not feature-parity complete.

## Paper, ink and samples

The canvas draws QuickDraw's paper with one of the web board's backdrops: `none`, `lines` (default), `ruled`, `dots`, `crosses` or `iso`. Set it with the `grid` option or `setGrid`. Pass `background={false}` to lay ink over your own view.

Pen, highlighter, line styles and stacking follow the web renderer: highlighter lies under ink, multiplies into light paper and lightens dark paper. The stroke in progress is drawn from the record it will commit, so it does not change shape when the pen lifts. Strokes from a spatial stylus preview the same way.

`inkSample(width, height, { size, tool })` returns the path of a short stroke made by the same engine, and `inkColor(color, theme)` resolves a named color. Use them to draw tool, size and color controls that match the board. [examples/native-board](../../examples/native-board) does this with NYC Tron UI.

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

- Native Skia rendering with paper, backdrops and light/dark themes; no WebView.
- Pressure-sensitive freehand records in the existing QuickDraw snapshot/diff format.
- Zustand store with one-gesture undo/redo, clear, erase-by-record-id, snapshot load and diff apply.
- Spatial stylus input contract for Muse and MX Ink adapters.
- Toolbar/chrome remains host-owned so Moyo can use NYC Tron UI.

Text editing, image placement, arbitrary shape tools, multi-user transport, native 3D freehand geometry, and Viro's Quest stylus event bridge are separate follow-up work. This package does not claim those features are implemented.
