import { describe, expect, it } from 'vitest';
import { createQuickDrawNativeStore } from '../src/store';
import { createQuickDrawSpatialInput, type SpatialStylusSample } from '../src/spatial';

const project = (sample: SpatialStylusSample) => ({
  x: sample.position?.[0] ?? 0,
  y: sample.position?.[1] ?? 0,
});

describe('QuickDraw spatial stylus input', () => {
  it('maps pressure-sensitive tip contact into one committed stroke', () => {
    const store = createQuickDrawNativeStore();
    const input = createQuickDrawSpatialInput(store);
    const first: SpatialStylusSample = {
      tracked: true, position: [10, 20, 0], tipPressure: 0.25, tipPressed: true,
    };
    const second: SpatialStylusSample = {
      tracked: true, position: [18, 24, 0], tipPressure: 0.9, tipPressed: true,
    };
    input.handle(first, project);
    input.handle(second, project);
    input.handle({ ...second, tipPressure: 0, tipPressed: false }, project);

    const [stroke] = store.getState().document.shapes();
    expect(stroke.props.pts).toEqual([0, 0, 0.25, 8, 4, 0.9]);
    expect(stroke.props.isPen).toBe(true);
    store.getState().dispose();
  });

  it('cancels on tracking loss and blocks until the device is released', () => {
    const store = createQuickDrawNativeStore();
    const input = createQuickDrawSpatialInput(store);
    const held: SpatialStylusSample = {
      tracked: true, position: [1, 2, 3], buttonPressure: 0.7, primaryPressed: true,
    };
    input.handle(held, project);
    input.handle({ ...held, tracked: false, position: null }, project);
    input.handle(held, project);
    expect(store.getState().document.shapes()).toHaveLength(0);

    input.handle({ ...held, primaryPressed: false, buttonPressure: 0 }, project);
    input.handle(held, project);
    input.handle({ ...held, primaryPressed: false, buttonPressure: 0 }, project);
    expect(store.getState().document.shapes()).toHaveLength(1);
    store.getState().dispose();
  });

  it('blocks a held stroke that leaves the surface instead of drawing a jump', () => {
    const store = createQuickDrawNativeStore();
    const input = createQuickDrawSpatialInput(store);
    const held: SpatialStylusSample = {
      tracked: true, position: [1, 2, 3], tipPressure: 0.5, tipPressed: true,
    };
    input.handle(held, project);
    input.handle(held, () => null);
    input.handle(held, project);
    expect(store.getState().document.shapes()).toHaveLength(0);
    input.handle({ ...held, tipPressure: 0, tipPressed: false }, project);
    input.handle(held, project);
    input.handle({ ...held, tipPressure: 0, tipPressed: false }, project);
    expect(store.getState().document.shapes()).toHaveLength(1);
    store.getState().dispose();
  });
});
