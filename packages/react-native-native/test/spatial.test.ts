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
    expect(stroke?.props.pts).toEqual([0, 0, 0.25, 8, 4, 0.9]);
    expect(stroke?.props.isPen).toBe(true);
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

  describe('with the eraser selected', () => {
    const at = (x: number, down = true): SpatialStylusSample => ({
      tracked: true, position: [x, 20, 0], tipPressure: down ? 0.6 : 0, tipPressed: down,
    });
    const stroke = (input: ReturnType<typeof createQuickDrawSpatialInput>, from: number, to: number) => {
      input.handle(at(from), project);
      input.handle(at(to), project);
      input.handle(at(to, false), project);
    };
    function openWithInk() {
      const store = createQuickDrawNativeStore();
      const input = createQuickDrawSpatialInput(store);
      stroke(input, 100, 140);
      stroke(input, 300, 340);
      store.getState().setTool('eraser');
      return { store, input, count: () => store.getState().document.shapes().length };
    }

    it('erases what the pen crosses, in one undo step, and adds no ink', () => {
      const { store, input, count } = openWithInk();
      stroke(input, 60, 400);
      expect(count()).toBe(0);
      expect(store.getState().activeStroke).toBeNull();
      store.getState().undo();
      expect(count()).toBe(2);
      store.getState().dispose();
    });

    it('erases nothing when tracking is lost, and draws again with the pen tool', () => {
      const { store, input, count } = openWithInk();
      input.handle(at(100), project);
      input.handle({ ...at(140), tracked: false, position: null }, project);
      expect(count()).toBe(2);
      input.handle(at(140, false), project);
      store.getState().setTool('draw');
      stroke(input, 500, 540);
      expect(count()).toBe(3);
      store.getState().dispose();
    });

    it('leaves a read-only board alone', () => {
      const { store, input, count } = openWithInk();
      store.getState().setReadonly(true);
      stroke(input, 60, 400);
      expect(count()).toBe(2);
      store.getState().dispose();
    });
  });
});
