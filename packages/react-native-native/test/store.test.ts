import { describe, expect, it } from 'vitest';
import { Store } from '@quickdrawjs/core';
import { createQuickDrawNativeStore } from '../src/store';

describe('QuickDraw native Zustand document store', () => {
  it('commits a pressure stroke as one undoable QuickDraw record', () => {
    const store = createQuickDrawNativeStore();
    store.getState().beginStroke({ x: 10, y: 20, pressure: 0.2 }, 'stylus');
    store.getState().appendPoint({ x: 18.25, y: 24.5, pressure: 0.85 });
    const committed = store.getState().finishStroke();

    expect(committed?.type).toBe('draw');
    expect(committed?.props.isPen).toBe(true);
    expect(committed?.props.pts).toEqual([0, 0, 0.2, 8.25, 4.5, 0.85]);
    expect(store.getState().document.shapes()).toHaveLength(1);
    expect(store.getState().canUndo).toBe(true);

    store.getState().undo();
    expect(store.getState().document.shapes()).toHaveLength(0);
    expect(store.getState().canRedo).toBe(true);
    store.getState().redo();
    expect(store.getState().document.shapes()).toHaveLength(1);
    store.getState().dispose();
  });

  it('keeps an unfinished gesture out of document history when cancelled', () => {
    const store = createQuickDrawNativeStore();
    store.getState().beginStroke({ x: 1, y: 2, pressure: 0.5 }, 'stylus');
    store.getState().appendPoint({ x: 4, y: 5, pressure: 0.8 });
    store.getState().cancelStroke();
    expect(store.getState().document.shapes()).toHaveLength(0);
    expect(store.getState().canUndo).toBe(false);
    store.getState().dispose();
  });

  it('can share its document with a Viro QuickDrawBoardSession', () => {
    const document = new Store();
    const store = createQuickDrawNativeStore({ document });
    expect(store.getState().document).toBe(document);
    store.getState().beginStroke({ x: 10, y: 20, pressure: 0.7 }, 'stylus');
    store.getState().finishStroke();
    expect(document.shapes()).toHaveLength(1);
    store.getState().dispose();
  });

  it('round-trips the existing QuickDraw snapshot envelope', () => {
    const first = createQuickDrawNativeStore();
    first.getState().beginStroke({ x: 3, y: 7, pressure: 0.6 }, 'touch');
    first.getState().finishStroke();
    const snapshot = first.getState().getSnapshot();
    const second = createQuickDrawNativeStore({ snapshot });
    expect(second.getState().document.getSnapshot()).toEqual(snapshot);
    expect(second.getState().canUndo).toBe(false);
    first.getState().dispose();
    second.getState().dispose();
  });

  it('clears the board as one undoable step', () => {
    const store = createQuickDrawNativeStore();
    for (const x of [1, 50]) {
      store.getState().beginStroke({ x, y: 2, pressure: 0.5 });
      store.getState().finishStroke();
    }
    store.getState().clear();
    expect(store.getState().document.shapes()).toHaveLength(0);
    store.getState().undo();
    expect(store.getState().document.shapes()).toHaveLength(2);
  });

  it('stores highlighter at full opacity, because renderers thin it themselves', () => {
    const store = createQuickDrawNativeStore();
    store.getState().setTool('highlight');
    store.getState().beginStroke({ x: 1, y: 2, pressure: 0.5 });
    expect(store.getState().finishStroke()?.props.opacity).toBe(1);
  });

  it('ignores a backdrop it does not know', () => {
    const store = createQuickDrawNativeStore();
    expect(store.getState().grid).toBe('lines');
    store.getState().setGrid('dots');
    store.getState().setGrid('plaid' as never);
    expect(store.getState().grid).toBe('dots');
  });
});
