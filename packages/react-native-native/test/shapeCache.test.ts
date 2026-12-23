import { beforeEach, describe, expect, it } from 'vitest';
import { setPlatform, type ShapeRecord } from '@quickdrawjs/core';
import { setBackend } from '../src/NativeEditor';
import { createQuickDrawNativeStore, type QuickDrawNativeStore } from '../src/store';

/** Accepts every 2d context call and counts the shapes drawn through it. */
let drawn = 0;
let replayed = 0;
const ctx = new Proxy({} as Record<string, unknown>, {
  get: (target, key: string) => target[key] ?? (() => { if (key === 'save') drawn++; }),
}) as unknown as CanvasRenderingContext2D;

let board: QuickDrawNativeStore;
const state = () => board.getState();
/** Renders once and reports how many shapes had to be drawn again. */
function frame() {
  drawn = 0;
  replayed = 0;
  state().editor.render();
  // The backdrop saves once itself.
  return drawn - (state().grid === 'none' ? 0 : 1);
}
const stroke = (i: number, type = 'draw'): ShapeRecord => ({
  id: `s${String(i).padStart(4, '0')}`, typeName: 'shape', type: type as ShapeRecord['type'], x: i, y: i, rot: 0, z: i,
  props: type === 'note' ? { text: '', color: 'yellow', size: 'm' } : { pts: [0, 0, 0.5, 9, 9, 0.5, 20, 4, 0.5], color: 'blue', size: 'm', done: true },
});

beforeEach(() => {
  setPlatform({ createPath: () => ctx });
  setBackend({
    record: (_w, _h, _dpr, draw) => draw(ctx),
    recordShapes: (_bounds, _scale, draw) => draw(ctx),
    drawPicture: () => { replayed++; },
    rasterize: async () => '',
    importImage: async (src) => ({ src, w: 1, h: 1 }),
  });
  board = createQuickDrawNativeStore({ grid: 'none' });
  state().document.transact(() => { for (let i = 0; i < 100; i++) state().document.put(stroke(i)); });
  state().editor.setView(400, 400, 1);
});

describe('finished shapes', () => {
  it('are drawn once, then replayed while the camera moves', () => {
    expect(frame()).toBe(100);
    expect(replayed).toBe(4);
    state().editor.pan(10, 5);
    expect(frame()).toBe(0);
    state().editor.zoomAt(50, 50, 2);
    expect(frame()).toBe(0);
  });

  it('stay recorded while a new stroke is drawn', () => {
    frame();
    const { editor } = state();
    editor.pointerDown({ id: 1, kind: 'touch', x: 10, y: 10 });
    frame();
    editor.pointerMove({ id: 1, kind: 'touch', x: 40, y: 10 });
    expect(frame()).toBe(5); // the four left over from 3 × 32, and the stroke
  });

  it('are drawn again when they, the theme or the fonts change', () => {
    frame();
    state().document.update('s0000', { x: 5 });
    expect(frame()).toBe(32);
    state().setTheme('dark');
    expect(frame()).toBe(100);
    state().editor.refreshFonts();
    expect(frame()).toBe(100);
    state().document.remove(['s0099']);
    expect(frame()).toBe(3);
  });

  it('fade while being erased and come back when it is cancelled', () => {
    frame();
    state().setTool('eraser');
    state().editor.pointerDown({ id: 1, kind: 'touch', x: 0, y: 0 });
    expect(frame()).toBeGreaterThan(0);
    state().editor._cancelSession();
    expect(frame()).toBeGreaterThan(0);
    expect(frame()).toBe(0);
  });

  it('follow the zoom when a note\'s shadow is among them', () => {
    state().document.put(stroke(100, 'note'));
    frame();
    state().editor.pan(3, 3);
    expect(frame()).toBe(0);
    state().editor.zoomAt(0, 0, 1.5);
    expect(frame()).toBe(5);
  });

  it('are skipped when a whole group is out of view', () => {
    frame();
    state().editor.setCamera({ x: -5000, y: -5000, z: 1 });
    frame();
    expect(replayed).toBe(0);
  });
});
