import { drawShape, pageBounds, type Bounds, type DrawOptions, type DrawView, type ShapeRecord } from '@quickdrawjs/core';
import type { Backend, NativeEditor } from './NativeEditor';

/** Shapes per recording: few enough to redo while one of them is being drawn. */
const GROUP = 32;
/** Room around a shape for ink, arrowheads and shadows its bounds leave out. */
const BLEED = 48;

interface Group {
  shapes: ShapeRecord[];
  /** What besides the records changes how they draw. */
  look: string;
  bounds: Bounds;
  picture: unknown;
}

/**
 * Keeps finished shapes recorded, in paint order. Records are immutable, so a
 * group is current while it holds the same ones. Moving the camera re-records
 * nothing, and drawing a stroke re-records only the group it is in.
 */
export class ShapeCache {
  private groups: Group[] = [];

  clear() { this.groups = []; }

  draw(editor: NativeEditor, backend: Backend, ctx: CanvasRenderingContext2D, vis: Bounds, view: DrawView) {
    const shapes = editor.shapesSorted();
    const count = Math.ceil(shapes.length / GROUP);
    this.groups.length = Math.min(this.groups.length, count);
    for (let i = 0; i < count; i++) {
      const start = i * GROUP;
      const end = Math.min(start + GROUP, shapes.length);
      const group = this.current(i, shapes, start, end, editor, view) ?? this.record(i, shapes.slice(start, end), editor, backend, view);
      const { bounds: b } = group;
      if (b.x + b.w >= vis.x && b.x <= vis.x + vis.w && b.y + b.h >= vis.y && b.y <= vis.y + vis.h) {
        backend.drawPicture(ctx, group.picture);
      }
    }
  }

  private current(i: number, shapes: ShapeRecord[], start: number, end: number, editor: NativeEditor, view: DrawView): Group | null {
    const group = this.groups[i];
    if (!group || group.shapes.length !== end - start) return null;
    for (let k = start; k < end; k++) if (group.shapes[k - start] !== shapes[k]) return null;
    return group.look === lookOf(group.shapes, editor, view) ? group : null;
  }

  private record(i: number, shapes: ShapeRecord[], editor: NativeEditor, backend: Backend, view: DrawView): Group {
    let bounds: Bounds | null = null;
    for (const shape of shapes) {
      const b = pageBounds(shape);
      if (!bounds) { bounds = b; continue; }
      const x = Math.min(bounds.x, b.x);
      const y = Math.min(bounds.y, b.y);
      bounds = { x, y, w: Math.max(bounds.x + bounds.w, b.x + b.w) - x, h: Math.max(bounds.y + bounds.h, b.y + b.h) - y };
    }
    const { x, y, w, h } = bounds!;
    const padded = { x: x - BLEED, y: y - BLEED, w: w + BLEED * 2, h: h + BLEED * 2 };
    const picture = backend.recordShapes(padded, view.zoom * view.dpr, (ctx) => {
      for (const shape of shapes) drawShape(ctx, shape, editor._drawOptions(shape, view.zoom, view.hideEditing));
    });
    return this.groups[i] = { shapes, look: lookOf(shapes, editor, view), bounds: padded, picture };
  }
}

function lookOf(shapes: ShapeRecord[], editor: NativeEditor, view: DrawView): string {
  let look = editor.theme.id;
  // A note's shadow is sized in device pixels, so it is redrawn at each zoom.
  if (shapes.some((shape) => shape.type === 'note')) look += `|${view.zoom * view.dpr}`;
  if (editor.session?.type === 'erasing' || editor.editing) {
    for (const shape of shapes) {
      const { ghost, hideText }: DrawOptions = editor._drawOptions(shape, view.zoom, view.hideEditing);
      if (ghost || hideText) look += `|${shape.id}:${hideText ?? 'ghost'}`;
    }
  }
  return look;
}
