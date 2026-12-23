import {
  HIGHLIGHT_SCALE, INK_SIZES, SIZES, inkOptions, strokeOutline, themeOf, traceSmooth,
  type ColorId, type SizeId, type ThemeId,
} from '@quickdrawjs/core';

// Ink samples for app controls: SVG path data from the board's own stroke
// engine, so a swatch looks like the line it will draw.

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

/** `width: null` means a filled outline; otherwise stroke `d` with round caps. */
export interface InkSample {
  d: string;
  width: number | null;
}

export function inkColor(color: string, theme: ThemeId): string {
  return themeOf(theme).colors[color as ColorId]?.stroke ?? color;
}

/**
 * A short stroke of real ink that fits a `width` by `height` box, for tool,
 * color and size controls.
 */
export function inkSample(
  width: number, height: number, { size = 'm', tool = 'draw' }: { size?: SizeId; tool?: 'draw' | 'highlight' } = {},
): InkSample {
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
  const path = new PathData();
  if (tool === 'highlight') {
    path.moveTo(inset, height / 2);
    path.lineTo(width - inset, height / 2);
    return { d: path.toString(), width: SIZES[size] * HIGHLIGHT_SCALE };
  }
  traceSmooth(path, strokeOutline(pts, inkOptions(INK_SIZES[size], { isPen: true, done: true })), true);
  return { d: path.toString(), width: null };
}
