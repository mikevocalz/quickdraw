import {
  GRID_MAJOR, GRID_STEP, HIGHLIGHT_ALPHA, HIGHLIGHT_SCALE, INK_SIZES, SIZES,
  dashFor, inkOptions, localBounds, strokeOutline, themeOf, traceSmooth,
  type ColorId, type DashId, type ShapeRecord,
} from '@quickdrawjs/core';
import type { QuickDrawGrid, QuickDrawSize, QuickDrawTheme, QuickDrawTool } from './store';

// What to draw, with no renderer in it: SVG path data plus paint. Skia draws
// the board from it, and app chrome can draw ink samples with it.

/** Collects path calls as SVG path data. */
class PathData {
  private out = '';
  moveTo(x: number, y: number) { this.out += `M${n(x)} ${n(y)}`; }
  lineTo(x: number, y: number) { this.out += `L${n(x)} ${n(y)}`; }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number) { this.out += `Q${n(cx)} ${n(cy)} ${n(x)} ${n(y)}`; }
  closePath() { this.out += 'Z'; }
  toString() { return this.out; }
}
const n = (value: number) => Math.round(value * 100) / 100;

/** A stroke's geometry in its own space. `width: null` means a filled outline. */
export interface StrokeGeometry {
  d: string;
  width: number | null;
  dash: [number, number] | null;
}

export interface StrokeMark extends StrokeGeometry {
  id: string;
  highlight: boolean;
  color: string;
  opacity: number;
  /** Highlighter soaks into light paper and glows on dark paper. */
  blendMode: 'srcOver' | 'multiply' | 'lighten';
  x: number;
  y: number;
  rotation: { angle: number; cx: number; cy: number } | null;
}

export function inkColor(color: string, theme: QuickDrawTheme): string {
  return themeOf(theme).colors[color as ColorId]?.stroke ?? color;
}

// Records are immutable, so a stroke's outline is computed once per props object.
const geometries = new WeakMap<object, StrokeGeometry>();

export function strokeGeometry(shape: ShapeRecord): StrokeGeometry {
  const cached = geometries.get(shape.props);
  if (cached) return cached;
  const { pts, isPen, done } = shape.props;
  const size = shape.props.size as QuickDrawSize;
  const dash = shape.props.dash as DashId | undefined;
  const path = new PathData();
  let geometry: StrokeGeometry;
  if (shape.type === 'draw' && (!dash || dash === 'draw')) {
    traceSmooth(path, strokeOutline(pts, inkOptions(INK_SIZES[size], { isPen: !!isPen, done: !!done })), true);
    geometry = { d: path.toString(), width: null, dash: null };
  } else {
    const line: number[] = [];
    for (let i = 0; i < pts.length; i += 3) line.push(pts[i], pts[i + 1]);
    // A tap is one point; give the round cap a segment to sit on.
    if (line.length === 2) line.push(line[0] + 0.01, line[1]);
    traceSmooth(path, line);
    const width = shape.type === 'highlight' ? SIZES[size] * HIGHLIGHT_SCALE : SIZES[size];
    geometry = { d: path.toString(), width, dash: shape.type === 'highlight' ? null : dashFor(dash, width) };
  }
  geometries.set(shape.props, geometry);
  return geometry;
}

export function strokeMark(shape: ShapeRecord, theme: QuickDrawTheme): StrokeMark {
  const highlight = shape.type === 'highlight';
  let rotation: StrokeMark['rotation'] = null;
  if (shape.rot) {
    const b = localBounds(shape);
    rotation = { angle: shape.rot, cx: b.x + b.w / 2, cy: b.y + b.h / 2 };
  }
  return {
    ...strokeGeometry(shape),
    id: shape.id,
    highlight,
    color: inkColor(shape.props.color, theme),
    opacity: (shape.props.opacity ?? 1) * (highlight ? HIGHLIGHT_ALPHA : 1),
    blendMode: !highlight ? 'srcOver' : theme === 'dark' ? 'lighten' : 'multiply',
    x: shape.x,
    y: shape.y,
    rotation,
  };
}

/** Freehand marks in paint order: highlighter lies under the ink, as on paper. */
export function strokeMarks(shapes: ShapeRecord[], theme: QuickDrawTheme): StrokeMark[] {
  return shapes
    .filter((shape) => shape.type === 'draw' || shape.type === 'highlight')
    .sort((a, b) =>
      Number(b.type === 'highlight') - Number(a.type === 'highlight') || a.z - b.z || (a.id < b.id ? -1 : 1))
    .map((shape) => strokeMark(shape, theme));
}

export interface BackdropLayer {
  d: string;
  color: string;
  /** Stroke width in points. Dots are zero-length segments with round caps. */
  width: number;
}

/**
 * The paper's print at zoom 1, matching the web board: spacing, emphasis and
 * ink are core's. Rules land on device pixels so hairlines stay crisp.
 */
export function backdropLayers(
  grid: QuickDrawGrid, width: number, height: number, theme: QuickDrawTheme, pixelRatio = 1,
): BackdropLayer[] {
  if (grid === 'none' || !(width > 0) || !(height > 0)) return [];
  const ink = themeOf(theme).grid[grid === 'dots' || grid === 'crosses' ? 'dot' : 'line'];
  const hairline = 1 / pixelRatio;
  const snap = (v: number) => (Math.round(v * pixelRatio) + 0.5) / pixelRatio;
  const minor = new PathData();
  const major = new PathData();
  const cols = Math.floor(width / GRID_STEP);
  const rows = Math.floor(height / GRID_STEP);
  const isMajor = (i: number) => i % GRID_MAJOR === 0;

  if (grid === 'lines' || grid === 'ruled') {
    if (grid === 'lines') {
      for (let i = 0; i <= cols; i++) {
        const path = isMajor(i) ? major : minor;
        path.moveTo(snap(i * GRID_STEP), 0);
        path.lineTo(snap(i * GRID_STEP), height);
      }
    }
    for (let j = 0; j <= rows; j++) {
      const path = isMajor(j) ? major : minor;
      path.moveTo(0, snap(j * GRID_STEP));
      path.lineTo(width, snap(j * GRID_STEP));
    }
  } else if (grid === 'iso') {
    const slope = Math.tan(Math.PI / 6);
    for (const sign of [slope, -slope]) {
      const rise = sign * width;
      const first = Math.ceil(Math.min(0, -rise) / GRID_STEP);
      const last = Math.floor(Math.max(height, height - rise) / GRID_STEP);
      for (let k = first; k <= last; k++) {
        minor.moveTo(0, k * GRID_STEP);
        minor.lineTo(width, k * GRID_STEP + rise);
      }
    }
  } else {
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const x = i * GRID_STEP;
        const y = j * GRID_STEP;
        if (grid === 'dots') {
          minor.moveTo(x, y);
          minor.lineTo(x + 0.01, y);
          continue;
        }
        const strong = isMajor(i) && isMajor(j);
        const path = strong ? major : minor;
        const arm = strong ? 4.5 : 3;
        path.moveTo(snap(x) - arm, snap(y));
        path.lineTo(snap(x) + arm, snap(y));
        path.moveTo(snap(x), snap(y) - arm);
        path.lineTo(snap(x), snap(y) + arm);
      }
    }
  }

  const stroke = grid === 'dots' ? 3.2 : hairline;
  return [
    { d: minor.toString(), color: ink.minor, width: stroke },
    { d: major.toString(), color: ink.major, width: stroke },
  ].filter((layer) => layer.d);
}

/**
 * A short stroke of real ink that fits a `width` by `height` box, for tool,
 * color and size controls. It comes from the same engine as the board, so a
 * swatch looks like the line it will draw.
 */
export function inkSample(
  width: number, height: number, { size = 'm', tool = 'draw' }: { size?: QuickDrawSize; tool?: QuickDrawTool } = {},
): StrokeGeometry {
  // Pressure below peaks at 0.5, where a pen's ink reaches 0.85 of its size from the centerline.
  const inset = (tool === 'highlight' ? (SIZES[size] * HIGHLIGHT_SCALE) / 2 : INK_SIZES[size] * 0.85) + 1;
  const spanX = Math.max(0, width - inset * 2);
  const spanY = tool === 'highlight' ? 0 : Math.max(0, height - inset * 2);
  const steps = 24;
  const pts: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // One upward flick with a slight bend, pressed hardest through the middle.
    const rise = t - Math.sin(t * Math.PI * 2) / 9;
    pts.push(
      inset + spanX * t,
      height / 2 + spanY * (0.5 - rise),
      0.15 + 0.35 * Math.sin(t * Math.PI),
    );
  }
  return strokeGeometry({
    id: 'sample', typeName: 'shape', type: tool, x: 0, y: 0, rot: 0, z: 0,
    props: { pts, size, isPen: true, done: true },
  });
}
