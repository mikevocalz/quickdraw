import type { GeoId, ToolId } from '@quickdrawjs/core';

/** The dock's order, as on the web board. `image` opens a picker instead of a tool. */
export const TOOLS = ['select', 'hand', 'draw', 'highlight', 'eraser', 'laser', 'line', 'arrow', 'geo', 'text', 'note', 'image'] as const;
export type DockTool = (typeof TOOLS)[number];

export const toolNames: Record<DockTool, string> = {
  select: 'Select', hand: 'Hand', draw: 'Pen', highlight: 'Highlighter', eraser: 'Eraser', laser: 'Laser pointer',
  line: 'Line', arrow: 'Arrow', geo: 'Shape', text: 'Text', note: 'Sticky note', image: 'Insert image',
};
export const shortcuts: Partial<Record<DockTool, string>> = {
  select: 'V', hand: 'H', draw: 'D', highlight: 'I', eraser: 'E', laser: 'K', line: 'L', arrow: 'A', geo: 'G', text: 'T', note: 'N',
};
export const shapeNames: Record<GeoId, string> = {
  rectangle: 'Rectangle', ellipse: 'Ellipse', triangle: 'Triangle', diamond: 'Diamond', hexagon: 'Hexagon', star: 'Star', cloud: 'Cloud',
};

/** What gives way first as the dock narrows. Select and pen always stay. */
const YIELDS: DockTool[] = ['hand', 'laser', 'line', 'note', 'image', 'highlight', 'text', 'arrow', 'eraser', 'geo'];

export function fitDock(slots: number): { shown: DockTool[]; hidden: DockTool[] } {
  const drop = new Set(YIELDS.slice(0, Math.max(0, TOOLS.length - Math.max(2, slots))));
  return { shown: TOOLS.filter((id) => !drop.has(id)), hidden: TOOLS.filter((id) => drop.has(id)) };
}

export const isTool = (id: DockTool): id is Exclude<DockTool, 'image'> & ToolId => id !== 'image';
