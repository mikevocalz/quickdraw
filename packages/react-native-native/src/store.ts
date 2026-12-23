import { GRID_IDS, Store, newId, type Diff, type GridId, type Snapshot } from '@quickdrawjs/core';
import { createStore, type StoreApi } from 'zustand/vanilla';

export type QuickDrawTool = 'draw' | 'highlight';
export type QuickDrawSize = 's' | 'm' | 'l' | 'xl';
export type QuickDrawTheme = 'light' | 'dark';
/** What the paper is printed with. The same ids as the web board. */
export type QuickDrawGrid = GridId;
export type QuickDrawPointerType = 'touch' | 'stylus';

export interface StrokePoint {
  x: number;
  y: number;
  pressure: number;
}

export interface QuickDrawShapeRecord {
  id: string;
  typeName: 'shape';
  type: QuickDrawTool;
  x: number;
  y: number;
  rot: number;
  z: number;
  props: {
    pts: number[];
    color: string;
    size: QuickDrawSize;
    dash: 'draw';
    done: true;
    isPen?: boolean;
    opacity: number;
  };
}

export interface ActiveStroke {
  id: string;
  type: QuickDrawTool;
  color: string;
  size: QuickDrawSize;
  pointerType: QuickDrawPointerType;
  points: StrokePoint[];
}

export interface QuickDrawNativeOptions {
  /** Share the same document with a Viro QuickDrawBoardSession or another surface. */
  document?: InstanceType<typeof Store>;
  theme?: QuickDrawTheme;
  color?: string;
  size?: QuickDrawSize;
  /** Paper backdrop. Defaults to 'lines', like the web board. */
  grid?: QuickDrawGrid;
  snapshot?: Snapshot;
}

export interface QuickDrawNativeState {
  document: InstanceType<typeof Store>;
  revision: number;
  activeStroke: ActiveStroke | null;
  tool: QuickDrawTool;
  color: string;
  size: QuickDrawSize;
  theme: QuickDrawTheme;
  grid: QuickDrawGrid;
  canUndo: boolean;
  canRedo: boolean;
  beginStroke(point: StrokePoint, pointerType?: QuickDrawPointerType): string | null;
  appendPoint(point: StrokePoint): void;
  finishStroke(): QuickDrawShapeRecord | null;
  cancelStroke(): void;
  undo(): void;
  redo(): void;
  clear(): void;
  erase(ids: string[]): void;
  loadSnapshot(snapshot: Snapshot): void;
  applyDiff(diff: Diff): void;
  getSnapshot(): Snapshot;
  setTool(tool: QuickDrawTool): void;
  setColor(color: string): void;
  setSize(size: QuickDrawSize): void;
  setTheme(theme: QuickDrawTheme): void;
  setGrid(grid: QuickDrawGrid): void;
  dispose(): void;
}

export type QuickDrawNativeStore = StoreApi<QuickDrawNativeState>;

const clampPressure = (value: number): number =>
  Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.5;
const roundHundredth = (value: number): number => Math.round(value * 100) / 100;

/**
 * The document record a gesture commits. The canvas previews the active stroke
 * through the same record, so lifting the pen changes nothing on screen.
 */
export function strokeRecord(active: ActiveStroke, z = 0): QuickDrawShapeRecord {
  const first = active.points[0];
  return {
    id: active.id,
    typeName: 'shape',
    type: active.type,
    x: roundHundredth(first.x),
    y: roundHundredth(first.y),
    rot: 0,
    z,
    props: {
      pts: active.points.flatMap((point) => [
        roundHundredth(point.x - first.x),
        roundHundredth(point.y - first.y),
        roundHundredth(clampPressure(point.pressure)),
      ]),
      color: active.color,
      size: active.size,
      dash: 'draw',
      done: true,
      ...(active.pointerType === 'stylus' ? { isPen: true } : {}),
      // Renderers apply HIGHLIGHT_ALPHA themselves; this is the user's opacity.
      opacity: 1,
    },
  };
}

/**
 * One Zustand store and one QuickDraw document per board.
 * The QuickDraw core Store owns records, diffs, snapshots and history.
 * Zustand owns application state and the active gesture. The canvas subscribes
 * to committed revisions, not every in-progress sample.
 */
export function createQuickDrawNativeStore(options: QuickDrawNativeOptions = {}): QuickDrawNativeStore {
  const document = options.document ?? new Store();
  if (options.snapshot) document.loadSnapshot(options.snapshot, 'remote');

  return createStore<QuickDrawNativeState>((set, get) => {
    const stopDocument = document.listen(() => {
      set((current) => ({ revision: current.revision + 1 }));
    });
    const stopHistory = document.listenHistory(() => {
      set({ canUndo: document.canUndo, canRedo: document.canRedo });
    });

    return {
      document,
      revision: 0,
      activeStroke: null,
      tool: 'draw',
      color: options.color ?? 'blue',
      size: options.size ?? 'm',
      theme: options.theme ?? 'light',
      grid: options.grid ?? 'lines',
      canUndo: document.canUndo,
      canRedo: document.canRedo,

      beginStroke(point, pointerType = 'touch') {
        if (get().activeStroke || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
        const id = newId();
        document.beginBatch();
        set({
          activeStroke: {
            id,
            type: get().tool,
            color: get().color,
            size: get().size,
            pointerType,
            points: [{ ...point, pressure: clampPressure(point.pressure) }],
          },
        });
        return id;
      },

      appendPoint(point) {
        const active = get().activeStroke;
        if (!active || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
        const previous = active.points[active.points.length - 1];
        if (previous && previous.x === point.x && previous.y === point.y && previous.pressure === point.pressure) return;
        set({
          activeStroke: {
            ...active,
            points: [...active.points, { ...point, pressure: clampPressure(point.pressure) }],
          },
        });
      },

      finishStroke() {
        const active = get().activeStroke;
        if (!active) return null;
        const shape = strokeRecord(active, document.maxZ() + 1);
        document.put(shape);
        document.endBatch();
        set({ activeStroke: null });
        return shape;
      },

      cancelStroke() {
        if (!get().activeStroke) return;
        document.endBatch();
        set({ activeStroke: null });
      },

      undo() {
        get().cancelStroke();
        document.undo();
      },
      redo() {
        get().cancelStroke();
        document.redo();
      },
      clear() {
        get().cancelStroke();
        document.clear();
      },
      erase(ids) {
        if (ids.length) document.remove(ids);
      },
      loadSnapshot(snapshot) {
        get().cancelStroke();
        document.loadSnapshot(snapshot, 'remote');
        set({ activeStroke: null, canUndo: false, canRedo: false });
      },
      applyDiff(diff) {
        document.applyDiff(diff, 'remote');
      },
      getSnapshot() {
        return document.getSnapshot();
      },
      setTool(tool) {
        get().cancelStroke();
        set({ tool });
      },
      setColor(color) {
        set({ color });
      },
      setSize(size) {
        set({ size });
      },
      setTheme(theme) {
        set({ theme });
      },
      setGrid(grid) {
        if (GRID_IDS.includes(grid)) set({ grid });
      },
      dispose() {
        get().cancelStroke();
        stopDocument();
        stopHistory();
      },
    };
  });
}
