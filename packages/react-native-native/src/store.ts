import {
  STYLE_TYPES, Store, newId, type Camera, type ColorId, type Diff, type GeoId, type GridId, type ShapeType,
  type SizeId, type Snapshot, type Styles, type ThemeId, type ToolId,
} from '@quickdrawjs/core';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { NativeEditor, type NativeEditorOptions, type QuickDrawTextField } from './NativeEditor';

export type QuickDrawTool = ToolId;
export type QuickDrawSize = SizeId;
export type QuickDrawTheme = ThemeId;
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
  type: 'draw' | 'highlight';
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
  type: 'draw' | 'highlight';
  color: string;
  size: QuickDrawSize;
  opacity: number;
  pointerType: QuickDrawPointerType;
  points: StrokePoint[];
}

export interface QuickDrawNativeOptions extends Pick<NativeEditorOptions, 'clipboard' | 'pickImages' | 'readonly' | 'geoKind'> {
  /** Share the same document with a Viro QuickDrawBoardSession or another surface. */
  document?: InstanceType<typeof Store>;
  theme?: QuickDrawTheme;
  color?: ColorId;
  size?: QuickDrawSize;
  /** Initial pen styles; `color` and `size` win over the same keys here. */
  styles?: Partial<Styles>;
  /** Paper backdrop. Defaults to 'lines', like the web board. */
  grid?: QuickDrawGrid;
  camera?: Camera;
  snapshot?: Snapshot;
}

export type StyleKey = keyof Styles;

export interface QuickDrawNativeState {
  document: InstanceType<typeof Store>;
  /** Everything the web editor can do. The actions below cover most apps. */
  editor: NativeEditor;
  revision: number;
  activeStroke: ActiveStroke | null;
  tool: QuickDrawTool;
  /** The shape the shape tool draws. */
  geoKind: GeoId;
  /** The pen's color and size. */
  color: ColorId;
  size: QuickDrawSize;
  /** Styles of the selection (null where it is mixed), or of the pen. */
  styles: { [K in StyleKey]: Styles[K] | null };
  /** Styles that change something for the current tool or selection. */
  activeStyles: StyleKey[];
  selection: readonly string[];
  /** The selected shapes' kind: undefined when none is a shape, null when mixed. */
  selectedGeoKind: GeoId | null | undefined;
  zoom: number;
  theme: QuickDrawTheme;
  grid: QuickDrawGrid;
  readonly: boolean;
  /** True once a stylus has been used: fingers then move the board and never draw. */
  penMode: boolean;
  textField: QuickDrawTextField | null;
  canUndo: boolean;
  canRedo: boolean;
  /**
   * Feed a stroke in board coordinates, for pens that never touch the screen.
   * With the eraser selected it erases; every other tool draws ink. Returns the
   * gesture's id, or null when none started.
   */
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
  /** Change the selected shapes, or what the shape tool draws next. */
  setGeoKind(kind: GeoId): void;
  /** Restyle the selection, and set the pen for what comes next. */
  setStyle<K extends StyleKey>(key: K, value: Styles[K]): void;
  setColor(color: ColorId): void;
  setSize(size: QuickDrawSize): void;
  setTheme(theme: QuickDrawTheme): void;
  setGrid(grid: QuickDrawGrid): void;
  setReadonly(readonly: boolean): void;
  setPenMode(on: boolean): void;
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
  const first = active.points[0]!; // beginStroke starts every stroke with one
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
      opacity: active.opacity,
    },
  };
}

/** Which styles matter now: the selection's types, else what the tool draws. */
function stylesInUse(editor: NativeEditor): StyleKey[] {
  const types = new Set<ShapeType>();
  for (const id of editor.selection) {
    const record = editor.store.get(id);
    if (record?.typeName === 'shape') types.add(record.type);
  }
  if (!types.size && editor.tool in { draw: 1, highlight: 1, geo: 1, arrow: 1, line: 1, text: 1, note: 1 }) {
    types.add(editor.tool as ShapeType);
  }
  return (Object.keys(STYLE_TYPES) as StyleKey[]).filter((key) => STYLE_TYPES[key].some((type) => types.has(type)));
}

/**
 * One Zustand store and one QuickDraw document per board.
 * The document Store owns records, diffs, snapshots and history. The editor
 * owns tools, selection and camera. Zustand mirrors both, so components read
 * all of it from one place.
 */
export function createQuickDrawNativeStore(options: QuickDrawNativeOptions = {}): QuickDrawNativeStore {
  const document = options.document ?? new Store();
  if (options.snapshot) document.loadSnapshot(options.snapshot, 'remote');

  const { color, size, styles, theme, grid, readonly, geoKind, camera, clipboard, pickImages } = options;
  const editor = new NativeEditor({
    store: document, theme, grid, readonly, geoKind, camera, clipboard, pickImages,
    styles: { ...styles, ...(color ? { color } : {}), ...(size ? { size } : {}) },
  });

  return createStore<QuickDrawNativeState>((set, get) => {
    const tools = () => ({ tool: editor.tool, geoKind: editor.geoKind, activeStyles: stylesInUse(editor) });
    const looks = () => ({
      color: editor.styles.color,
      size: editor.styles.size,
      styles: editor.currentStyles() as QuickDrawNativeState['styles'],
    });
    const picked = () => ({
      selection: [...editor.selection],
      selectedGeoKind: editor.selectedGeoKind(),
      activeStyles: stylesInUse(editor),
      ...looks(),
    });
    const history = () => ({ canUndo: document.canUndo, canRedo: document.canRedo });
    const text = () => ({ textField: editor.textField() });

    const stops = [
      editor.on('change', () => set((current) => ({
        revision: current.revision + 1,
        ...(editor.selection.size ? picked() : {}),
        ...(editor.editing || current.textField ? text() : {}),
      }))),
      editor.on('history', () => set(history())),
      editor.on('tool', () => set({ ...tools(), selectedGeoKind: editor.selectedGeoKind() })),
      editor.on('styles', () => set(looks())),
      editor.on('selection', () => set(picked())),
      editor.on('theme', () => set({ theme: editor.theme.id })),
      editor.on('grid', () => set({ grid: editor.grid })),
      editor.on('penmode', () => set({ penMode: editor.penMode })),
      editor.on('edit', () => set(text())),
      editor.on('camera', () => set({ zoom: editor.camera.z, ...(editor.editing ? text() : {}) })),
    ];
    // An erase begun by beginStroke. The editor can end it first (undo, a tool change).
    let erasing = false;
    const isErasing = () => erasing && editor.session?.type === 'erasing';
    const preview = (activeStroke: ActiveStroke | null) => {
      editor.liveShape = activeStroke && strokeRecord(activeStroke);
      editor.requestRender();
      set({ activeStroke });
    };

    return {
      document,
      editor,
      revision: 0,
      activeStroke: null,
      ...tools(),
      ...picked(),
      ...history(),
      zoom: editor.camera.z,
      theme: editor.theme.id,
      grid: editor.grid,
      readonly: editor.readonly,
      penMode: false,
      textField: null,

      beginStroke(point, pointerType = 'touch') {
        if (get().activeStroke || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
        const id = newId();
        if (editor.tool === 'eraser') {
          if (editor.readonly || editor.session) return null;
          editor._beginErase(point);
          erasing = true;
          return id;
        }
        document.beginBatch();
        preview({
          id,
          type: editor.tool === 'highlight' ? 'highlight' : 'draw',
          color: editor.styles.color,
          size: editor.styles.size,
          opacity: editor.styles.opacity,
          pointerType,
          points: [{ ...point, pressure: clampPressure(point.pressure) }],
        });
        return id;
      },

      appendPoint(point) {
        if (isErasing()) {
          if (Number.isFinite(point.x) && Number.isFinite(point.y)) editor._extendErase(point);
          return;
        }
        const active = get().activeStroke;
        if (!active || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
        const previous = active.points[active.points.length - 1];
        if (previous && previous.x === point.x && previous.y === point.y && previous.pressure === point.pressure) return;
        preview({ ...active, points: [...active.points, { ...point, pressure: clampPressure(point.pressure) }] });
      },

      finishStroke() {
        if (isErasing()) editor._endErase();
        erasing = false;
        const active = get().activeStroke;
        if (!active) return null;
        const shape = strokeRecord(active, document.maxZ() + 1);
        document.put(shape);
        document.endBatch();
        preview(null);
        return shape;
      },

      cancelStroke() {
        if (isErasing()) editor._cancelSession();
        erasing = false;
        if (!get().activeStroke) return;
        document.endBatch();
        preview(null);
      },

      undo() {
        get().cancelStroke();
        if (editor.session) editor._cancelSession();
        document.undo();
      },
      redo() {
        get().cancelStroke();
        document.redo();
      },
      clear() {
        get().cancelStroke();
        editor.clearBoard();
      },
      erase(ids) {
        if (ids.length) document.remove(ids);
      },
      loadSnapshot(snapshot) {
        get().cancelStroke();
        document.loadSnapshot(snapshot, 'remote');
        set(history());
      },
      applyDiff(diff) {
        document.applyDiff(diff, 'remote');
      },
      getSnapshot() {
        return document.getSnapshot();
      },
      setTool(tool) {
        get().cancelStroke();
        editor.setTool(tool);
      },
      setGeoKind(kind) {
        if (editor.selectedGeoKind() !== undefined) editor.setSelectedGeoKind(kind);
        else {
          editor.setGeoKind(kind);
          editor.setTool('geo');
        }
      },
      setStyle(key, value) {
        editor.setStyle(key, value);
      },
      setColor(color) {
        editor.setStyle('color', color);
      },
      setSize(size) {
        editor.setStyle('size', size);
      },
      setTheme(theme) {
        editor.setTheme(theme);
      },
      setGrid(grid) {
        editor.setGrid(grid);
      },
      setReadonly(readonly) {
        editor.setReadonly(readonly);
        set({ readonly: editor.readonly });
      },
      setPenMode(on) {
        editor.setPenMode(on);
      },
      dispose() {
        get().cancelStroke();
        stops.forEach((stop) => stop());
        editor.destroy();
      },
    };
  });
}
