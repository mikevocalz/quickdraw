# Native editor parity and Tron UI contract

This document is the release contract for making the native QuickDraw editor a complete editor rather than a drawing-only canvas. The live editor at https://tryquickdraw.com/ is the behavioral reference. The native implementation must preserve QuickDraw's document model and editing semantics while using native rendering and NYC Tron UI chrome.

## Non-negotiable architecture

- One QuickDraw document is the source of truth. Web, native 2D, Viro spatial and Moyo/Yjs adapters are presentations/transports over that document, not competing document models.
- Zustand owns all render-affecting editor/application state. Do not introduce React useState. Refs are only for native handles, gesture lifetimes, measurements and other non-rendering resources.
- NYC Tron UI owns application controls, toolbar, menus, contextual controls, inspectors, dialogs, responsive layout and accessibility. Do not recreate a parallel QuickDraw toolbar or ship a DOM/WebView toolbar in native apps.
- Rendering is platform-adapted: browser canvas/SVG for web, Skia for native 2D, Viro-native geometry/materials for spatial. Shared tool commands and document operations must not depend on a renderer.
- Native and spatial modes must not silently fall back to WebView.
- Preserve existing QuickDraw JSON snapshot/diff compatibility. Moyo's Yjs BoardDoc remains its source of truth; implement a bidirectional adapter rather than replacing it with another store.

## Control and behavior parity matrix

Every item below is a release gate. A control is not complete merely because it is visible: it must dispatch a real editor command, update the shared document/state, render correctly, support undo where applicable, and have automated coverage.

### Tool rail
- Select tool: single and multi-select, shift-select, marquee selection, selection handles.
- Hand/pan tool: camera pan without modifying document content.
- Pen: pressure-aware freehand, mouse/touch fallback, palm rejection, stroke taper.
- Highlighter: translucent wide stroke with correct compositing.
- Eraser: stroke/object erasing with hit testing and predictable undo.
- Laser pointer: ephemeral presentation pointer, excluded from snapshots/history.
- Line and arrow: create, select, move, resize, rotate, edit arrow bend.
- Shapes: rectangle, ellipse, triangle, diamond, hexagon, star and cloud; editable geometry and labels.
- Text: create, edit, format, resize, move and commit/cancel editing.
- Sticky note: create, edit text, recolor, resize and move.
- Image: insert from picker, paste/drop where supported, store document-safe asset references, select/transform/crop and remove.

### Contextual style controls
- Color palette with all QuickDraw named colors and theme-aware resolution.
- Stroke size and pressure settings.
- Line dash/style.
- Fill style and fill color for supported shapes.
- Opacity.
- Text font, size, weight, alignment and color.
- Shape/arrow-specific properties.
- Contextual controls reflect current selection and disable when inapplicable.

### Board and document controls
- Undo/redo, one history entry per completed gesture or logical edit.
- Duplicate, delete, bring forward/send backward, grouping where supported.
- Clear board with confirmation and a single undoable operation.
- Zoom in/out, zoom-to-fit, camera reset and pan.
- Grid/backdrop selection: plain, ruled, notebook, dots, crosses/blueprint and isometric; grid spacing adapts to zoom.
- PNG export for whole board and selection, with paper and transparent backgrounds.
- Clipboard copy/paste where platform permissions permit.
- Keyboard shortcuts, shortcut help and accessible command alternatives.
- Light/dark theme and theme-aware palette.

### Responsive and spatial controls
- Adaptive toolbar prioritizes primary tools and moves overflow into an accessible menu at narrow widths.
- Touch targets meet platform accessibility minimums; keyboard and screen-reader operation are first-class.
- Foldables/tablets use available regions and avoid placing popovers across hinges/occluded regions.
- Spatial panels use Tron UI controls sized and arranged for the panel; the board remains a separate interactive surface.
- Spatial input supports Logitech Muse on visionOS and MX Ink on supported Quest/OpenXR runtimes, including tracking loss, pose, tip/button pressure, handedness and timestamp.
- Spatial geometry must support the same document object types as native 2D. Freehand-only geometry is an interim milestone, not parity.

## NYC Tron UI component mapping

Use the existing NYC-Tron-UI package components and extend that library only when a reusable primitive is genuinely missing:

| Editor UI | Tron UI building block |
| --- | --- |
| Primary tool palette | `ToolRail` |
| Narrow-screen tool overflow | `AdaptiveDock`, `MenuButton`, `CommandPopover` |
| Contextual selected-object actions | `ContextualToolbar` |
| Icon actions (undo, redo, duplicate, delete, zoom) | `IconButton` |
| Labeled actions / destructive confirmation | `Button`, dialog/confirmation primitives |
| Stroke size, opacity, zoom | `SliderField` |
| Color, dash, fill and theme choices | Existing Select/Color controls; add a shared Tron color swatch/field only if no suitable primitive exists |
| Object properties | Inspector/property rows and responsive split layout |
| Image insertion | Tron asset browser / platform-native picker adapter |
| Menus and shortcuts | `MenuButton`, `CommandPopover`, command registry |
| Responsive board shell | Tron shell/layout primitives, adaptive regions and split view |

Keep the tool model and command registry in QuickDraw. Tron components render controls and invoke typed commands; they do not own drawing logic or duplicate document state.

## Required package boundaries

- `@quickdrawjs/core`: renderer-independent tools, object schemas, commands, hit testing, transforms, camera model, history and snapshot/diff semantics.
- `@quickdrawjs/react-native-native`: Skia renderer, native gesture/pointer adapters and native export/clipboard adapters. No WebView or DOM.
- NYC Tron UI: all visible editor chrome and responsive control presentation.
- Viro integration: spatial renderer and spatial pointer adapter over the same commands/document.
- Moyo integration: Yjs adapter preserving BoardDoc as SOT, diff/snapshot mapping, cross-surface undo policy, export/OCR and calibration.

## Release gates

- [ ] Every control above has an implemented command and a real UI binding.
- [ ] Web/native/spatial renderers pass shared fixture tests for every object type.
- [ ] Selection, transforms, erasing and z-order are consistent across renderers.
- [ ] Undo/redo and snapshots/diffs round-trip without losing object properties.
- [ ] Export tests cover full board, selection, paper and transparent output.
- [ ] Tron UI is used for all visible app chrome; no parallel custom toolbar.
- [ ] Responsive tests cover phone portrait/landscape, tablet, foldable regions and spatial panels.
- [ ] Accessibility tests cover labels, roles, focus, keyboard and screen-reader actions.
- [ ] Muse and MX Ink input tests cover pressure, buttons, tracking loss and surface exit/re-entry.
- [ ] Moyo Yjs adapter tests prove no lost updates across native 2D and spatial presentations.
- [ ] No React useState is introduced in app/editor state; Zustand owns render-affecting state.
- [ ] CI passes for core, web, native, Android, iOS, visionOS and supported Quest/OpenXR targets.

## Current implementation status

The native package runs core's `Editor` through a host seam (`packages/core/src/platform.js` and the overridable methods on `Editor`), so tools, hit testing, transforms, history and the scene renderer are shared code and not ports. `examples/native-board` binds them to Tron UI.

| Area | State |
| --- | --- |
| Tool rail | Done: every tool in the matrix. Image crop is not in the web editor either. |
| Style controls | Done: color, size, line, fill, font and opacity, shown only where they apply. Text alignment has no control on web or native. |
| Board controls | Done, except grouping, which core does not have. |
| Keyboard | The full map works in web builds. iOS and Android need a hardware-key module. |
| Responsive | Checked at 320, 390, 844 and 1180 points wide. Foldable regions are not handled. |
| Accessibility | Controls have names, roles and states from Tron. No screen reader pass yet, and board contents are not exposed. |
| Device testing | None yet. Verified in a browser build; iOS and Android bundle. |
| Spatial, Moyo and Yjs | Not started here. Spatial strokes cover pen, highlighter and eraser only. |

Do not mark the native editor complete until the release gates are satisfied.
