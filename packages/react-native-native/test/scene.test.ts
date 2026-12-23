import { describe, expect, it } from 'vitest';
import { GRID_STEP, HIGHLIGHT_ALPHA, HIGHLIGHT_SCALE, SIZES, themeOf } from '@quickdrawjs/core';
import { backdropLayers, inkSample, strokeMark, strokeMarks } from '../src/scene';
import { createQuickDrawNativeStore, strokeRecord } from '../src/store';

function boardWith(...tools: Array<'draw' | 'highlight'>) {
  const store = createQuickDrawNativeStore({ color: 'yellow' });
  for (const tool of tools) {
    store.getState().setTool(tool);
    store.getState().beginStroke({ x: 10, y: 20, pressure: 0.4 }, 'stylus');
    for (let i = 1; i < 8; i++) store.getState().appendPoint({ x: 10 + i * 9, y: 20 + i * i, pressure: 0.4 + i / 20 });
    store.getState().finishStroke();
  }
  return store;
}
const movesIn = (d: string) => d.split('M').length - 1;

describe('native scene', () => {
  it('paints highlighter under ink whatever order they were drawn in', () => {
    const marks = strokeMarks(boardWith('draw', 'highlight').getState().document.shapes(), 'light');
    expect(marks.map((mark) => mark.highlight)).toEqual([true, false]);
  });

  it('gives a highlighter the web board\'s width, opacity and blend', () => {
    const [record] = boardWith('highlight').getState().document.shapes();
    expect(strokeMark(record, 'light')).toMatchObject({
      width: SIZES.m * HIGHLIGHT_SCALE, opacity: HIGHLIGHT_ALPHA, blendMode: 'multiply',
    });
    expect(strokeMark(record, 'dark').blendMode).toBe('lighten');
  });

  it('previews exactly the stroke it commits', () => {
    const store = createQuickDrawNativeStore();
    store.getState().beginStroke({ x: 4, y: 4, pressure: 0.2 }, 'stylus');
    for (let i = 1; i < 12; i++) store.getState().appendPoint({ x: 4 + i * 7, y: 4 + (i % 3) * 5, pressure: i / 12 });
    const live = strokeMark(strokeRecord(store.getState().activeStroke!), 'light');
    const committed = strokeMark(store.getState().finishStroke()!, 'light');
    expect(live).toEqual(committed);
    expect(live.width).toBeNull();
  });

  it('keeps web line styles and rotation', () => {
    const [record] = boardWith('draw').getState().document.shapes();
    const mark = strokeMark({ ...record, rot: 1, props: { ...record.props, dash: 'dashed' } }, 'light');
    expect(mark.width).toBe(SIZES.m);
    expect(mark.dash).toEqual([SIZES.m * 3.2, SIZES.m * 2.6]);
    expect(mark.rotation?.angle).toBe(1);
  });

  it('prints one dot per lattice point and nothing on bare paper', () => {
    const [dots, ...rest] = backdropLayers('dots', GRID_STEP * 3 + 1, GRID_STEP * 2 + 1, 'dark');
    expect(movesIn(dots.d)).toBe(4 * 3);
    expect(dots.color).toBe(themeOf('dark').grid.dot.minor);
    expect(rest).toEqual([]);
    expect(backdropLayers('none', 400, 400, 'light')).toEqual([]);
    expect(backdropLayers('lines', 0, 0, 'light')).toEqual([]);
  });

  it('rules only across on ruled paper', () => {
    const count = (grid: 'lines' | 'ruled') =>
      backdropLayers(grid, 401, 401, 'light', 2).reduce((sum, layer) => sum + movesIn(layer.d), 0);
    expect(count('ruled')).toBe(6);
    expect(count('lines')).toBe(12);
  });

  it('covers the whole page with the isometric weave', () => {
    const [weave] = backdropLayers('iso', 800, 300, 'light');
    const starts = [...weave.d.matchAll(/M0 (-?[\d.]+)/g)].map((match) => Number(match[1]));
    expect(Math.min(...starts)).toBeLessThan(-300);
    expect(Math.max(...starts)).toBeGreaterThan(600);
  });

  it('fits every ink sample inside its box', () => {
    for (const size of ['s', 'm', 'l', 'xl'] as const) {
      const { d, width } = inkSample(32, 24, { size });
      expect(width).toBeNull();
      const xy = d.match(/-?[\d.]+/g)!.map(Number);
      const xs = xy.filter((_, i) => i % 2 === 0);
      const ys = xy.filter((_, i) => i % 2 === 1);
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...xs)).toBeLessThanOrEqual(32);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...ys)).toBeLessThanOrEqual(24);
    }
  });
});
