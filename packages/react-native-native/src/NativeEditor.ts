import {
  Editor, type Bounds, type DrawView, type EditorOptions, type SelectionPayload, type ShapeRecord,
  type TextFieldHandle, type TextFieldLayout,
} from '@quickdrawjs/core';
import { ShapeCache } from './ShapeCache';
import type { QuickDrawShapeRecord } from './store';

/** What the editor needs from a renderer. `./skia` provides it. */
export interface Backend {
  record(width: number, height: number, pixelRatio: number, draw: (ctx: CanvasRenderingContext2D) => void): unknown;
  /** Record shapes in page space. `scale` is the zoom they will be drawn at. */
  recordShapes(bounds: Bounds, scale: number, draw: (ctx: CanvasRenderingContext2D) => void): unknown;
  drawPicture(ctx: CanvasRenderingContext2D, picture: unknown): void;
  /** Resolves to a data URL. */
  rasterize(width: number, height: number, format: 'png' | 'jpeg', draw: (ctx: CanvasRenderingContext2D) => void): Promise<string>;
  importImage(dataUrl: string): Promise<{ src: string; w: number; h: number }>;
}
let backend: Backend | null = null;
export function setBackend(next: Backend): void { backend = next; }

export interface QuickDrawClipboard {
  getStringAsync(): Promise<string>;
  setStringAsync(text: string): Promise<unknown>;
  /** Resolves to a data URL, or null when the clipboard holds no image. */
  getImageAsync?(): Promise<string | null>;
}

export interface NativeEditorOptions extends Omit<EditorOptions, 'container'> {
  /** expo-clipboard's string functions fit as they are. */
  clipboard?: QuickDrawClipboard;
  /** Open the platform's image picker; resolves to data URLs. */
  pickImages?: () => Promise<string[]>;
}

/** The text being edited, for the field laid over the board. */
export interface QuickDrawTextField extends TextFieldLayout {
  key: string;
  initialValue: string;
  /** Existing text opens selected; new text opens empty. */
  selectAll: boolean;
}

export interface NativePointer {
  id: number;
  x: number;
  y: number;
  kind: 'touch' | 'pen' | 'mouse';
  pressure?: number;
  shiftKey?: boolean;
  altKey?: boolean;
}

/** A finger covers far more than a cursor does. */
const TOUCH_REACH = 14;

// Set in _mount, which the Editor constructor calls, so these are declared here
// and not as class fields: field initializers would run after it and reset them.
export interface NativeEditor {
  view: { w: number; h: number };
  pixelRatio: number;
  paper: boolean;
  /** Held on a hardware keyboard; touches do not report it. */
  shiftHeld: boolean;
  liveShape: QuickDrawShapeRecord | null;
  /** Pointers on the board, so a gesture spans the first landing to the last lift. */
  touching: Set<number>;
  cache: ShapeCache;
  sorted: ShapeRecord[] | null;
  stopWatching: () => void;
  lastClick: { x: number; y: number; t: number } | null;
  field: { value: string; onInput: (next: string) => void } | null;
  options: NativeEditorOptions;
}

/**
 * QuickDraw's editor without a page. Tools, selection, handles, text, camera,
 * history and export are core's; this class feeds them native pointers and
 * hands their drawing to Skia.
 */
export class NativeEditor extends Editor {
  constructor(options: NativeEditorOptions) {
    super({
      ...options,
      container: { style: {}, dataset: {}, focus() {}, setPointerCapture() {} } as unknown as HTMLElement,
    });
    this.options = options;
  }

  override _mount() {
    this.view = { w: 0, h: 0 };
    this.pixelRatio = 1;
    this.paper = true;
    this.shiftHeld = false;
    this.liveShape = null;
    this.touching = new Set();
    this.cache = new ShapeCache();
    this.sorted = null;
    this.stopWatching = this.store.listen(() => { this.sorted = null; });
    this.lastClick = null;
    this.field = null;
    this.handleReach = TOUCH_REACH;
  }
  override _unmount() { this.stopWatching(); }
  override _crossfadeTheme() {}
  override _syncCursor() {}
  override viewSize() { return { w: this.view.w || 1, h: this.view.h || 1 }; }
  override _evPoint(e: { clientX: number; clientY: number }) { return { x: e.clientX, y: e.clientY }; }

  setView(w: number, h: number, pixelRatio: number) {
    this.view = { w, h };
    this.pixelRatio = pixelRatio;
    this.requestRender();
  }

  // ---- input ---------------------------------------------------------------
  private toEvent(p: NativePointer, type: string) {
    return {
      type, pointerId: p.id, pointerType: p.kind, clientX: p.x, clientY: p.y, button: 0,
      pressure: p.pressure ?? 0.5, shiftKey: p.shiftKey ?? this.shiftHeld, altKey: !!p.altKey,
      target: this.container, preventDefault() {},
    };
  }
  pointerDown(p: NativePointer) {
    this.handleReach = p.kind === 'mouse' ? 8 : TOUCH_REACH;
    if (!this.touching.size) this.emit('gesturestart');
    this.touching.add(p.id);
    this._pointerDown(this.toEvent(p, 'pointerdown'));
  }
  pointerMove(p: NativePointer) { this._pointerMove(this.toEvent(p, 'pointermove')); }
  /** Returns the freehand stroke this lift committed, if it did. */
  pointerUp(p: NativePointer, cancelled = false): QuickDrawShapeRecord | null {
    const drawing = this.session?.type === 'drawing' ? this.session.id : undefined;
    this._pointerUp(this.toEvent(p, cancelled ? 'pointercancel' : 'pointerup'));
    if (p.kind === 'mouse' && !cancelled) this.noteClick(p);
    const done = drawing && this.session === null ? this.store.get(drawing) : undefined;
    // After the commit, so a host can group everything the gesture changed.
    if (this.touching.delete(p.id) && !this.touching.size) this.emit('gestureend');
    return (done as QuickDrawShapeRecord | undefined) ?? null;
  }
  /** Core counts taps itself but leaves a mouse's to the browser's dblclick. */
  private noteClick({ x, y }: NativePointer) {
    const last = this.lastClick;
    const t = performance.now();
    const double = last && t - last.t < 400 && Math.hypot(x - last.x, y - last.y) < 6;
    this.lastClick = double ? null : { x, y, t };
    if (double) this._dblClick({ clientX: x, clientY: y });
  }
  /** Pressure can arrive just after the touch does; fix the point it missed. */
  seedPressure(pressure: number) {
    if (this.session?.type !== 'drawing' || !this.session.id) return;
    const shape = this.store.get(this.session.id);
    if (shape?.typeName !== 'shape' || shape.props.pts.length !== 3) return;
    this.store.update(shape.id, { props: { pts: [0, 0, Math.round(pressure * 100) / 100] } });
  }
  /** Browser-shaped key events, from a hardware keyboard or the web. */
  keyDown(e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'preventDefault'>) {
    this.shiftHeld = e.shiftKey;
    this._keyDown(e);
  }
  keyUp(e: Pick<KeyboardEvent, 'key' | 'shiftKey'>) {
    this.shiftHeld = e.shiftKey;
    this._keyUp(e);
  }
  wheel(e: Pick<WheelEvent, 'clientX' | 'clientY' | 'deltaX' | 'deltaY' | 'ctrlKey' | 'metaKey' | 'preventDefault'>) { this._wheel(e); }

  zoomBy(factor: number) {
    const { w, h } = this.viewSize();
    this.zoomAt(w / 2, h / 2, factor, { animate: 140 });
  }
  resetZoom() { this.zoomBy(1 / this.camera.z); }

  // ---- text ----------------------------------------------------------------
  override _openTextField(value: string, onInput: (next: string) => void): TextFieldHandle {
    this.field = { value, onInput };
    return { focus() {}, select() {}, remove: () => { this.field = null; } };
  }
  /** The field reads its layout from textField(); every frame reports it. */
  override _layoutTextEditor() {}
  textField(): QuickDrawTextField | null {
    const layout = this.textFieldLayout();
    if (!layout || !this.editing || !this.field) return null;
    return {
      ...layout,
      key: `${this.editing.id}:${this.editing.field}`,
      initialValue: this.field.value,
      selectAll: !this.editing.fresh,
    };
  }
  inputText(value: string) { this.field?.onInput(value); }
  finishText() { this._commitText(); }

  // ---- clipboard and images --------------------------------------------------
  override async copySelection() {
    const payload = this.selectionPayload();
    if (payload) await this.options.clipboard?.setStringAsync(JSON.stringify(payload));
  }
  override async pasteFromClipboard() {
    const { clipboard } = this.options;
    if (!clipboard) return;
    const image = await clipboard.getImageAsync?.();
    if (image) { await this.addImage(image); return; }
    let payload: SelectionPayload;
    try {
      payload = JSON.parse(await clipboard.getStringAsync());
    } catch {
      return; // Text from another app, not shapes.
    }
    if (payload?.quickdraw && Array.isArray(payload.shapes)) this._pasteShapes(payload);
  }
  /** Resolves to the new shape's id; rejects when the data is not a readable image. */
  async addImage(dataUrl: string, at?: { x: number; y: number }): Promise<string> {
    if (!backend) throw new Error('No renderer is installed.');
    return this.placeImage(await backend.importImage(dataUrl), at);
  }
  override async pickImage() {
    const images = await this.options.pickImages?.() ?? [];
    if (!images.length) return;
    const ids: string[] = [];
    for (const image of images) ids.push(await this.addImage(image));
    this.setTool('select');
    this.setSelection(ids);
  }

  // ---- drawing ---------------------------------------------------------------
  override refreshFonts() {
    this.cache.clear();
    super.refreshFonts();
  }
  override _drawShapes(ctx: CanvasRenderingContext2D, vis: Bounds, view: DrawView) {
    if (backend) this.cache.draw(this, backend, ctx, vis, view);
  }
  /** A stroke fed from outside the pointer pipeline draws with the rest. */
  override shapesSorted() {
    // Panning asks for this every frame, and the order only changes with the document.
    const shapes = this.sorted ??= super.shapesSorted();
    if (!this.liveShape) return shapes;
    const firstInk = shapes.findIndex((shape) => shape.type !== 'highlight');
    const at = this.liveShape.type === 'highlight' && firstInk >= 0 ? firstInk : shapes.length;
    return [...shapes.slice(0, at), this.liveShape, ...shapes.slice(at)];
  }
  override render() {
    const { w, h } = this.view;
    if (!backend || w <= 0 || h <= 0) return;
    this._flushPendingFit();
    const dpr = this.pixelRatio;
    this.emit('frame',
      backend.record(w, h, dpr, (ctx) =>
        this.renderScene(ctx, this.camera, w, h, { dpr, background: this.paper, hideEditing: true })),
      backend.record(w, h, dpr, (ctx) => this._renderOverlay(ctx, dpr)));
  }
  /** A PNG data URL of the board or of `ids`; null when there is nothing to draw. */
  async exportPng({ background = true, ...opts }: { background?: boolean; scale?: number; margin?: number; ids?: Set<string> | null; bounds?: Bounds | null } = {}): Promise<string | null> {
    const plan = this._exportPlan(opts);
    if (!plan) return null;
    if (!backend) throw new Error('No renderer is installed.');
    return backend.rasterize(plan.width, plan.height, 'png', (ctx) => this._paintExport(ctx, plan, background));
  }
}
