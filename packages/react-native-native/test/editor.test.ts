import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShapeRecord } from '@quickdrawjs/core';
import { setBackend, type NativePointer } from '../src/NativeEditor';
import { createQuickDrawNativeStore, type QuickDrawNativeStore } from '../src/store';

let board: QuickDrawNativeStore;
const state = () => board.getState();
const shapes = () => state().document.shapes();
const only = () => { expect(shapes()).toHaveLength(1); return shapes()[0] as ShapeRecord; };

function open(options: Parameters<typeof createQuickDrawNativeStore>[0] = {}) {
  board = createQuickDrawNativeStore(options);
  state().editor.setView(400, 600, 1);
}
function drag(from: [number, number], to: [number, number], pointer: Partial<NativePointer> = {}) {
  const { editor } = state();
  const at = (x: number, y: number): NativePointer => ({ id: 1, kind: 'touch', x, y, ...pointer });
  editor.pointerDown(at(...from));
  for (let i = 1; i <= 8; i++) {
    editor.pointerMove(at(from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8));
  }
  return editor.pointerUp(at(...to));
}
const tap = (x: number, y: number) => drag([x, y], [x, y]);

beforeEach(() => open());

describe('export area', () => {
  it('crops to the drawing, or keeps the area it is given', () => {
    const page = { x: 0, y: 0, w: 400, h: 250 };
    expect(state().editor._exportPlan({ bounds: page })).toBeNull();
    drag([100, 100], [140, 120]);
    expect(state().editor._exportPlan({ scale: 1 })?.width).toBeLessThan(200);
    expect(state().editor._exportPlan({ scale: 2, bounds: page })).toMatchObject({ b: page, k: 2, width: 800, height: 500 });
  });
});

describe('gesture events', () => {
  it('span the first landing to the last lift, after the stroke is in the document', () => {
    const seen: string[] = [];
    const { editor } = state();
    editor.on('gesturestart', () => seen.push(`start ${shapes().length}`));
    editor.on('gestureend', () => seen.push(`end ${shapes().length}`));
    drag([10, 10], [90, 60]);
    expect(seen).toEqual(['start 0', 'end 1']);
    editor.pointerDown({ id: 1, kind: 'touch', x: 10, y: 10 });
    editor.pointerDown({ id: 2, kind: 'touch', x: 90, y: 90 });
    editor.pointerUp({ id: 1, kind: 'touch', x: 10, y: 10 });
    expect(seen).toHaveLength(3);
    editor.pointerUp({ id: 2, kind: 'touch', x: 90, y: 90 });
    expect(seen).toHaveLength(4);
  });
});

describe('native editor tools', () => {
  it('returns the stroke a lift commits, and nothing for other tools', () => {
    const stroke = drag([10, 10], [90, 60]);
    expect(stroke?.id).toBe(only().id);
    state().setTool('hand');
    expect(drag([10, 10], [50, 10])).toBeNull();
    expect(shapes()).toHaveLength(1);
    expect(state().editor.camera.x).toBe(40);
  });

  it.each(['rectangle', 'cloud'] as const)('draws a %s in one undo step', (kind) => {
    state().setGeoKind(kind);
    expect(state().tool).toBe('geo');
    drag([50, 50], [150, 130]);
    expect(only()).toMatchObject({ type: 'geo', x: 50, y: 50, props: { geo: kind, w: 100, h: 80 } });
    state().undo();
    expect(shapes()).toHaveLength(0);
  });

  it.each(['line', 'arrow'] as const)('draws a %s', (tool) => {
    state().setTool(tool);
    drag([20, 20], [120, 60]);
    expect(only()).toMatchObject({ type: tool, props: { dx: 100, dy: 40 } });
  });

  it('erases what a swipe crosses, as one undo step', () => {
    drag([50, 0], [50, 100]);
    drag([80, 0], [80, 100]);
    state().setTool('eraser');
    drag([20, 50], [120, 50]);
    expect(shapes()).toHaveLength(0);
    state().undo();
    expect(shapes()).toHaveLength(2);
  });

  it('keeps the laser out of the document', () => {
    state().setTool('laser');
    drag([10, 10], [90, 90]);
    expect(shapes()).toHaveLength(0);
    expect(state().canUndo).toBe(false);
    expect(state().editor.getScribbles()).toHaveLength(1);
  });
});

describe('selection', () => {
  beforeEach(() => {
    state().setGeoKind('rectangle');
    state().setStyle('fill', 'solid');
    drag([100, 100], [200, 200]);
    state().setTool('select');
  });

  it('selects, moves, resizes and rotates', () => {
    tap(150, 150);
    expect(state().selection).toEqual([only().id]);
    drag([150, 150], [170, 160]);
    expect(only()).toMatchObject({ x: 120, y: 110 });
    drag([220, 210], [270, 260]);
    expect(only().props.w).toBeGreaterThan(130);
    const top = state().editor.selectionBounds()!;
    drag([top.x + top.w / 2, top.y - 22], [top.x + top.w + 60, top.y + top.h / 2]);
    expect(only().rot).toBeGreaterThan(1);
  });

  it('restyles the selection and reports what applies to it', () => {
    tap(150, 150);
    expect(state().activeStyles).toContain('fill');
    state().setStyle('fill', 'pattern');
    state().setGeoKind('star');
    expect(only().props).toMatchObject({ fill: 'pattern', geo: 'star' });
    expect(state().styles.fill).toBe('pattern');
    expect(state().tool).toBe('select');
  });

  it('copies and pastes through the host clipboard', async () => {
    let clip = '';
    open({ clipboard: { getStringAsync: async () => clip, setStringAsync: async (text) => { clip = text; } } });
    state().setGeoKind('ellipse');
    drag([10, 10], [80, 80]);
    state().editor.selectAll();
    await state().editor.copySelection();
    await state().editor.pasteFromClipboard();
    expect(shapes()).toHaveLength(2);
    clip = 'a note from another app';
    await state().editor.pasteFromClipboard();
    expect(shapes()).toHaveLength(2);
  });

  it('selects by dragging a box around shapes', () => {
    drag([60, 60], [240, 240]);
    expect(state().selection).toHaveLength(1);
    drag([300, 300], [340, 340]);
    expect(state().selection).toHaveLength(0);
  });
});

describe('text', () => {
  it('opens a field where the tap was, and keeps what is typed', () => {
    state().setTool('text');
    tap(120, 200);
    expect(state().textField).toMatchObject({ x: 120, initialValue: '', selectAll: false });
    state().editor.inputText('hello');
    expect(state().textField!.w).toBeGreaterThan(50);
    state().editor.finishText();
    expect(state().textField).toBeNull();
    expect(only().props.text).toBe('hello');
  });

  it('drops text left empty', () => {
    state().setTool('note');
    tap(200, 200);
    state().editor.finishText();
    expect(shapes()).toHaveLength(0);
  });

  it('opens a label on a mouse double click', () => {
    state().setGeoKind('rectangle');
    state().setStyle('fill', 'solid');
    drag([100, 100], [260, 260]);
    state().setTool('select');
    drag([180, 180], [180, 180], { kind: 'mouse' });
    expect(state().textField).toBeNull();
    drag([180, 180], [180, 180], { kind: 'mouse' });
    const field = state().textField!;
    expect(field.y + field.paddingTop + field.lineHeight / 2).toBeCloseTo(180);
  });

  it('labels a shape on double tap and moves the field with the camera', () => {
    state().setGeoKind('diamond');
    state().setStyle('fill', 'solid');
    drag([100, 100], [260, 260]);
    state().setTool('select');
    tap(180, 180);
    tap(180, 180);
    const before = state().textField!;
    state().editor.pan(0, -40);
    expect(state().textField!.y).toBe(before.y - 40);
    state().editor.inputText('yes');
    state().editor.finishText();
    expect(only().props.label).toBe('yes');
  });
});

describe('touch', () => {
  it('turns a second finger into a zoom and takes the stroke back', () => {
    const { editor } = state();
    editor.pointerDown({ id: 1, kind: 'touch', x: 100, y: 100 });
    editor.pointerMove({ id: 1, kind: 'touch', x: 110, y: 100 });
    editor.pointerDown({ id: 2, kind: 'touch', x: 210, y: 100 });
    editor.pointerMove({ id: 2, kind: 'touch', x: 310, y: 100 });
    editor.pointerUp({ id: 2, kind: 'touch', x: 310, y: 100 });
    editor.pointerUp({ id: 1, kind: 'touch', x: 110, y: 100 });
    expect(shapes()).toHaveLength(0);
    expect(state().zoom).toBeCloseTo(2);
  });

  it('stops fingers drawing once a stylus is seen, until told otherwise', () => {
    drag([10, 10], [60, 60], { kind: 'pen', pressure: 0.8 });
    expect(state().penMode).toBe(true);
    expect(only().props).toMatchObject({ isPen: true });
    drag([10, 90], [60, 90]);
    expect(shapes()).toHaveLength(1);
    state().setPenMode(false);
    drag([10, 90], [60, 90]);
    expect(shapes()).toHaveLength(2);
  });

  it('repairs a first point that beat its pressure', () => {
    const { editor } = state();
    editor.pointerDown({ id: 1, kind: 'pen', x: 5, y: 5 });
    editor.seedPressure(0.13);
    editor.pointerMove({ id: 1, kind: 'pen', x: 30, y: 5, pressure: 0.4 });
    editor.seedPressure(0.9);
    editor.pointerUp({ id: 1, kind: 'pen', x: 30, y: 5 });
    expect(only().props.pts.filter((_: number, i: number) => i % 3 === 2)).toEqual([0.13, 0.4]);
  });

  it('ignores input when read only', () => {
    state().setReadonly(true);
    drag([10, 10], [60, 60]);
    expect(shapes()).toHaveLength(0);
  });
});

describe('spatial strokes', () => {
  it('show in the scene while they are drawn, highlighter under ink', () => {
    drag([10, 10], [60, 60]);
    state().setTool('highlight');
    state().beginStroke({ x: 0, y: 0, pressure: 0.5 }, 'stylus');
    expect(state().editor.shapesSorted().map((shape) => shape.type)).toEqual(['highlight', 'draw']);
    expect(shapes()).toHaveLength(1);
    state().cancelStroke();
    expect(state().editor.shapesSorted()).toHaveLength(1);
  });
});

it('answers the web keyboard map', () => {
  const press = (key: string, extra = {}) => state().editor.keyDown({
    key, metaKey: false, ctrlKey: false, shiftKey: false, preventDefault: vi.fn(), ...extra,
  });
  press('r');
  expect(state()).toMatchObject({ tool: 'geo', geoKind: 'rectangle' });
  drag([10, 10], [90, 90]);
  press('a', { metaKey: true });
  press('d', { metaKey: true });
  expect(shapes()).toHaveLength(2);
  press('Backspace');
  expect(shapes()).toHaveLength(1);
  press('z', { metaKey: true });
  expect(shapes()).toHaveLength(2);
});

describe('images and export', () => {
  const pixel = 'data:image/png;base64,AAAA';
  it('selects picked images once all of them have decoded', async () => {
    const importImage = vi.fn(async (src: string) => ({ src, w: 100, h: 50 }));
    setBackend({ record: () => null, recordShapes: () => null, drawPicture: () => {}, rasterize: async () => 'data:out', importImage });
    open({ pickImages: async () => [pixel, pixel] });
    await state().editor.pickImage();
    expect(shapes().map((shape) => shape.type)).toEqual(['image', 'image']);
    expect(state().selection).toHaveLength(2);
    await expect(state().editor.exportPng()).resolves.toBe('data:out');
  });

  it('adds nothing when an image cannot be read, and exports nothing from an empty board', async () => {
    setBackend({ record: () => null, recordShapes: () => null, drawPicture: () => {}, rasterize: async () => 'data:out', importImage: async () => { throw new Error('unreadable'); } });
    open({ pickImages: async () => [pixel] });
    await expect(state().editor.pickImage()).rejects.toThrow('unreadable');
    expect(shapes()).toHaveLength(0);
    await expect(state().editor.exportPng()).resolves.toBeNull();
  });
});
