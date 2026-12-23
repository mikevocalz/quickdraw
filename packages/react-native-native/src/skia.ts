import {
  BlendMode, BlurStyle, ClipOp, FilterMode, FontStyle, ImageFormat, MipmapMode, PaintStyle, Skia,
  FontHinting, StrokeCap, StrokeJoin, TileMode,
  type SkCanvas, type SkColor, type SkFont, type SkImage, type SkPath, type SkPicture, type SkShader, type SkTypeface,
} from 'react-native-skia';
import { FONTS, setPlatform, type Bounds, type FontId } from '@quickdrawjs/core';
import { setBackend } from './NativeEditor';

// Core draws every shape through a CanvasRenderingContext2D. This is the part
// of that interface core uses, recorded into Skia, so native boards run the
// web renderer instead of a copy of it.

type Matrix = [number, number, number, number, number, number];
const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const invert = ([a, b, c, d, e, f]: Matrix): Matrix => {
  const det = a * d - b * c || 1;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
};

const colors = new Map<string, SkColor>();
function color(css: string, alpha: number): SkColor {
  let parsed = colors.get(css);
  if (!parsed) colors.set(css, parsed = Skia.Color(css));
  if (alpha === 1) return parsed;
  const faded = Float32Array.from(parsed);
  faded.set([(parsed[3] ?? 1) * alpha], 3);
  return faded;
}

class SkiaPath {
  private builder = Skia.PathBuilder.Make();
  private built: SkPath | null = null;
  get path(): SkPath { return this.built ??= this.builder.build(); }
  private edit() { this.built = null; return this.builder; }
  moveTo(x: number, y: number) { this.edit().moveTo(x, y); }
  lineTo(x: number, y: number) { this.edit().lineTo(x, y); }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number) { this.edit().quadTo(cx, cy, x, y); }
  bezierCurveTo(ax: number, ay: number, bx: number, by: number, x: number, y: number) { this.edit().cubicTo(ax, ay, bx, by, x, y); }
  closePath() { this.edit().close(); }
  rect(x: number, y: number, w: number, h: number) { this.edit().addRect(Skia.XYWHRect(x, y, w, h)); }
  roundRect(x: number, y: number, w: number, h: number, r: number) {
    this.edit().addRRect({ rect: Skia.XYWHRect(x, y, w, h), rx: r, ry: r });
  }
  /** Core only draws whole circles and ellipses. */
  arc(x: number, y: number, r: number) { this.edit().addCircle(x, y, r); }
  ellipse(x: number, y: number, rx: number, ry: number) { this.edit().addOval(Skia.XYWHRect(x - rx, y - ry, rx * 2, ry * 2)); }
}

// ---- fonts -----------------------------------------------------------------

const typefaces = new Map<FontId, SkTypeface>();
const fonts = new Map<string, SkFont>();
let fallbackFaces: SkTypeface[] | null = null;

const SYSTEM_FAMILIES: Record<FontId, string[]> = {
  draw: ['Baskerville', 'Georgia', 'serif'],
  sans: ['System', '.AppleSystemUIFont', 'Roboto', 'sans-serif'],
  serif: ['Iowan Old Style', 'Palatino', 'Georgia', 'serif'],
  mono: ['Menlo', 'monospace'],
};
/** Asked for characters the chosen face lacks: emoji first, then other scripts. */
const FALLBACK_FAMILIES = [
  'Apple Color Emoji', 'Noto Color Emoji', 'PingFang SC', 'Hiragino Sans', 'Apple SD Gothic Neo',
  'Noto Sans CJK SC', 'Geeza Pro', 'Noto Naskh Arabic', '.AppleSystemUIFont', 'sans-serif',
];

function systemFace(families: string[]): SkTypeface | null {
  try {
    const manager = Skia.FontMgr.System();
    for (const family of families) {
      const face = manager.matchFamilyStyle(family, FontStyle.Normal);
      if (face) return face;
    }
  } catch {
    // CanvasKit has no system fonts; registered ones are all there is.
  }
  return null;
}

function typefaceFor(id: FontId): SkTypeface | null {
  let face = typefaces.get(id) ?? systemFace(SYSTEM_FAMILIES[id]);
  face ??= typefaces.values().next().value ?? null;
  if (face) typefaces.set(id, face);
  return face;
}

function fontOf(face: SkTypeface, key: string, size: number): SkFont {
  const cacheKey = `${key}|${size}`;
  let font = fonts.get(cacheKey);
  if (!font) {
    // Zooming never changes these sizes, but resizing text does.
    if (fonts.size > 200) fonts.clear();
    font = Skia.Font(face, size);
    // Unrounded glyph advances, so spacing holds at every zoom and matches the text field.
    font.setSubpixel(true);
    font.setLinearMetrics(true);
    font.setHinting(FontHinting.None);
    fonts.set(cacheKey, font);
  }
  return font;
}

/** Parses the only form core writes: `500 20px <family list>`. */
function parseFont(css: string): { id: FontId; size: number } {
  const size = parseFloat(css.slice(css.indexOf(' ') + 1));
  const family = css.slice(css.indexOf('px ') + 3);
  const id = (Object.keys(FONTS) as FontId[]).find((key) => FONTS[key] === family) ?? 'draw';
  return { id, size };
}

interface Run { text: string; font: SkFont; width: number }

function textRuns(text: string, css: string): Run[] {
  const { id, size } = parseFont(css);
  const face = typefaceFor(id);
  if (!face || !text) return [];
  const main = fontOf(face, id, size);
  if (!main.getGlyphIDs(text).includes(0)) return [{ text, font: main, width: main.getTextWidth(text) }];

  fallbackFaces ??= FALLBACK_FAMILIES.map((family) => systemFace([family])).filter((f): f is SkTypeface => !!f);
  const runs: Run[] = [];
  for (const char of text) {
    let font = main;
    if (main.getGlyphIDs(char)[0] === 0) {
      const at = fallbackFaces.findIndex((candidate, i) => fontOf(candidate, `fallback${i}`, size).getGlyphIDs(char)[0] !== 0);
      const face = fallbackFaces[at];
      if (face) font = fontOf(face, `fallback${at}`, size);
    }
    const last = runs[runs.length - 1];
    if (last?.font === font) last.text += char;
    else runs.push({ text: char, font, width: 0 });
  }
  for (const run of runs) run.width = run.font.getTextWidth(run.text);
  return runs;
}

export interface QuickDrawFont {
  /** TTF or OTF bytes. */
  data: ArrayBuffer | Uint8Array;
}

const families: Partial<Record<FontId, string>> = {};
/** The React Native font family that matches a board font, for the text field. */
export const fontFamilyOf = (id: FontId): string | undefined => families[id];

/**
 * Give the board a typeface. `family` is the name the same font is loaded
 * under in React Native, so text looks alike while it is being typed.
 * Fonts you do not register use the closest system face.
 */
export function registerQuickDrawFont(id: FontId, { data }: QuickDrawFont, family?: string): void {
  let face: SkTypeface;
  try {
    face = Skia.Typeface.MakeFromData(Skia.Data.fromBytes(data instanceof Uint8Array ? data : new Uint8Array(data)));
  } catch (cause) {
    throw new Error(`QuickDraw could not read the font for "${id}". It must be TTF or OTF.`, { cause });
  }
  typefaces.set(id, face);
  fonts.clear();
  if (family) families[id] = family;
}

// ---- context ---------------------------------------------------------------

interface Pattern { shader: SkShader }
type Style = string | Pattern;

const CAPS = { butt: StrokeCap.Butt, round: StrokeCap.Round, square: StrokeCap.Square };
const JOINS = { miter: StrokeJoin.Miter, round: StrokeJoin.Round, bevel: StrokeJoin.Bevel };
const BLENDS: Record<string, BlendMode> = {
  'source-over': BlendMode.SrcOver, multiply: BlendMode.Multiply, lighten: BlendMode.Lighten,
};

const initial = {
  matrix: [1, 0, 0, 1, 0, 0] as Matrix,
  fillStyle: '#000' as Style,
  strokeStyle: '#000' as Style,
  lineWidth: 1,
  lineCap: 'butt' as keyof typeof CAPS,
  lineJoin: 'miter' as keyof typeof JOINS,
  dash: [] as number[],
  globalAlpha: 1,
  globalCompositeOperation: 'source-over',
  font: '500 10px sans-serif',
  textAlign: 'left' as 'left' | 'center' | 'right',
  textBaseline: 'alphabetic',
  shadowColor: 'transparent',
  shadowBlur: 0,
  shadowOffsetY: 0,
};

/** The state fields are assigned from outside, as on a real 2d context. */
export class SkiaContext2D {
  private stack: (typeof initial)[] = [];
  private current = new SkiaPath();
  private paint = Skia.Paint();
  matrix = initial.matrix;
  fillStyle = initial.fillStyle;
  strokeStyle = initial.strokeStyle;
  lineWidth = initial.lineWidth;
  lineCap = initial.lineCap;
  lineJoin = initial.lineJoin;
  dash = initial.dash;
  globalAlpha = initial.globalAlpha;
  globalCompositeOperation = initial.globalCompositeOperation;
  font = initial.font;
  textAlign = initial.textAlign;
  textBaseline = initial.textBaseline;
  shadowColor = initial.shadowColor;
  shadowBlur = initial.shadowBlur;
  shadowOffsetY = initial.shadowOffsetY;

  /** `outerScale` is what the canvas will later be scaled by, for sizes kept in device pixels. */
  constructor(private readonly canvas: SkCanvas, private readonly outerScale = 1) {
    this.paint.setAntiAlias(true);
  }

  save() {
    const state = {} as Record<string, unknown>;
    for (const key of Object.keys(initial) as (keyof typeof initial)[]) state[key] = this[key];
    this.stack.push(state as typeof initial);
    this.canvas.save();
  }
  restore() {
    const state = this.stack.pop();
    if (!state) return;
    Object.assign(this, state);
    this.canvas.restore();
  }

  private concat(m: Matrix) {
    this.matrix = multiply(this.matrix, m);
    this.canvas.concat([m[0], m[2], m[4], m[1], m[3], m[5], 0, 0, 1]);
  }
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number) {
    this.concat(multiply(invert(this.matrix), [a, b, c, d, e, f]));
    this.matrix = [a, b, c, d, e, f];
  }
  translate(x: number, y: number) { this.concat([1, 0, 0, 1, x, y]); }
  scale(x: number, y: number) { this.concat([x, 0, 0, y, 0, 0]); }
  rotate(angle: number) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    this.concat([cos, sin, -sin, cos, 0, 0]);
  }

  beginPath() { this.current = new SkiaPath(); }
  moveTo(x: number, y: number) { this.current.moveTo(x, y); }
  lineTo(x: number, y: number) { this.current.lineTo(x, y); }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number) { this.current.quadraticCurveTo(cx, cy, x, y); }
  closePath() { this.current.closePath(); }
  rect(x: number, y: number, w: number, h: number) { this.current.rect(x, y, w, h); }
  roundRect(x: number, y: number, w: number, h: number, r: number) { this.current.roundRect(x, y, w, h, r); }
  arc(x: number, y: number, r: number) { this.current.arc(x, y, r); }
  clip() { this.canvas.clipPath(this.current.path, ClipOp.Intersect, true); }
  setLineDash(dash: number[]) { this.dash = dash; }

  private prepare(style: Style, stroked: boolean) {
    const { paint } = this;
    paint.setStyle(stroked ? PaintStyle.Stroke : PaintStyle.Fill);
    if (typeof style === 'string') {
      paint.setShader(null);
      paint.setColor(color(style, this.globalAlpha));
    } else {
      paint.setColor(color('#000', this.globalAlpha));
      paint.setShader(style.shader);
    }
    paint.setBlendMode(BLENDS[this.globalCompositeOperation] ?? BlendMode.SrcOver);
    if (stroked) {
      paint.setStrokeWidth(this.lineWidth);
      paint.setStrokeCap(CAPS[this.lineCap]);
      paint.setStrokeJoin(JOINS[this.lineJoin]);
    }
    paint.setPathEffect(stroked && this.dash.length ? Skia.PathEffect.MakeDash(this.dash) : null);
    return paint;
  }
  private drawPath(path: SkPath, style: Style, stroked: boolean) {
    if (this.shadowBlur > 0 && this.shadowColor !== 'transparent') {
      // A 2d context sizes shadows in device pixels, whatever the transform.
      const unit = Math.hypot(this.matrix[0], this.matrix[1]) * this.outerScale || 1;
      const shadow = this.prepare(this.shadowColor, stroked);
      shadow.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, this.shadowBlur / 2 / unit, true));
      this.canvas.save();
      this.canvas.translate(0, this.shadowOffsetY / unit);
      this.canvas.drawPath(path, shadow);
      this.canvas.restore();
      shadow.setMaskFilter(null);
    }
    this.canvas.drawPath(path, this.prepare(style, stroked));
  }
  fill(path?: SkiaPath) { this.drawPath((path ?? this.current).path, this.fillStyle, false); }
  stroke(path?: SkiaPath) { this.drawPath((path ?? this.current).path, this.strokeStyle, true); }
  fillRect(x: number, y: number, w: number, h: number) {
    this.canvas.drawRect(Skia.XYWHRect(x, y, w, h), this.prepare(this.fillStyle, false));
  }
  strokeRect(x: number, y: number, w: number, h: number) {
    this.canvas.drawRect(Skia.XYWHRect(x, y, w, h), this.prepare(this.strokeStyle, true));
  }
  /** Every recording starts empty. */
  clearRect() {}

  measureText(text: string) {
    const runs = textRuns(text, this.font);
    const { id, size } = parseFont(this.font);
    const face = typefaceFor(id);
    const metrics = face ? fontOf(face, id, size).getMetrics() : { ascent: -size * 0.8, descent: size * 0.2 };
    return {
      width: runs.reduce((sum, run) => sum + run.width, 0),
      fontBoundingBoxAscent: -metrics.ascent,
      fontBoundingBoxDescent: metrics.descent,
    };
  }
  fillText(text: string, x: number, y: number) {
    const runs = textRuns(text, this.font);
    const width = runs.reduce((sum, run) => sum + run.width, 0);
    let left = x - (this.textAlign === 'center' ? width / 2 : this.textAlign === 'right' ? width : 0);
    const paint = this.prepare(this.fillStyle, false);
    for (const run of runs) {
      this.canvas.drawText(run.text, left, y, paint, run.font);
      left += run.width;
    }
  }

  drawImage(image: SkImage, x: number, y: number, w: number, h: number) {
    this.canvas.drawImageRectOptions(
      image, Skia.XYWHRect(0, 0, image.width(), image.height()), Skia.XYWHRect(x, y, w, h),
      FilterMode.Linear, MipmapMode.None, this.prepare('#000', false),
    );
  }
  /** Not in the 2d API: replay shapes recorded by `recordShapes`. */
  drawPicture(picture: SkPicture) { this.canvas.drawPicture(picture); }
  createPattern(tile: SkiaTile): Pattern { return { shader: tile.shader() }; }
}

type Paint2D = (ctx: CanvasRenderingContext2D) => void;
const as2D = (canvas: SkCanvas, scale?: number) => new SkiaContext2D(canvas, scale) as unknown as CanvasRenderingContext2D;

/** A small recorded surface, for repeating patterns. */
class SkiaTile {
  private recorder = Skia.PictureRecorder();
  private bounds;
  private ctx: CanvasRenderingContext2D;
  constructor(width: number, height: number) {
    this.bounds = Skia.XYWHRect(0, 0, width, height);
    this.ctx = as2D(this.recorder.beginRecording(this.bounds));
  }
  getContext() { return this.ctx; }
  shader() {
    return this.recorder.finishRecordingAsPicture()
      .makeShader(TileMode.Repeat, TileMode.Repeat, FilterMode.Linear, undefined, this.bounds);
  }
}

function record(width: number, height: number, pixelRatio: number, draw: Paint2D): SkPicture {
  const recorder = Skia.PictureRecorder();
  const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, width, height));
  // Core works in device pixels so hairlines stay crisp; the view is in points.
  canvas.scale(1 / pixelRatio, 1 / pixelRatio);
  draw(as2D(canvas));
  return recorder.finishRecordingAsPicture();
}

function recordShapes(bounds: Bounds, scale: number, draw: Paint2D): SkPicture {
  const recorder = Skia.PictureRecorder();
  draw(as2D(recorder.beginRecording(Skia.XYWHRect(bounds.x, bounds.y, bounds.w, bounds.h)), scale));
  return recorder.finishRecordingAsPicture();
}
const drawPicture = (ctx: CanvasRenderingContext2D, picture: unknown) =>
  (ctx as unknown as SkiaContext2D).drawPicture(picture as SkPicture);

export const EMPTY_PICTURE = record(1, 1, 1, () => {});

/** Throws when the data is not an image Skia can read. */
const decode = (src: string) => Skia.Image.MakeFromEncoded(Skia.Data.fromBase64(src.slice(src.indexOf(',') + 1)));

async function rasterize(width: number, height: number, format: 'png' | 'jpeg', draw: Paint2D): Promise<string> {
  // In memory, not on the GPU: a long board can exceed the largest texture.
  const surface = Skia.Surface.MakeRaster(width, height);
  draw(as2D(surface.getCanvas()));
  surface.flush();
  const image = surface.makeImageSnapshot();
  return format === 'png'
    ? `data:image/png;base64,${await image.encodeToBase64(ImageFormat.PNG, 100)}`
    : `data:image/jpeg;base64,${await image.encodeToBase64(ImageFormat.JPEG, 85)}`;
}

/** Images live in the document, so cap them as the web board does. */
const MAX_IMAGE = 2048;

async function importImage(src: string) {
  let image: SkImage;
  try {
    image = decode(src);
  } catch (cause) {
    throw new Error('This image format is not supported.', { cause });
  }
  const [width, height] = [image.width(), image.height()];
  const k = Math.min(1, MAX_IMAGE / Math.max(width, height));
  if (k === 1) return { src, w: width, h: height };
  const [w, h] = [Math.round(width * k), Math.round(height * k)];
  const opaque = src.startsWith('data:image/jpeg');
  return {
    src: await rasterize(w, h, opaque ? 'jpeg' : 'png', (ctx) => ctx.drawImage(image as unknown as CanvasImageSource, 0, 0, w, h)),
    w, h,
  };
}

setPlatform({
  createPath: () => new SkiaPath(),
  createCanvas: (width, height) => new SkiaTile(width, height),
  createMeasurer: () => new SkiaTile(1, 1).getContext(),
  loadImage(src, onReady) {
    try {
      const image = decode(src);
      onReady();
      return image;
    } catch {
      return null; // Core keeps drawing the placeholder.
    }
  },
});
setBackend({ record, recordShapes, drawPicture, rasterize, importImage });
