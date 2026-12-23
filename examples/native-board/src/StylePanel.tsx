import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { useStore } from 'zustand';
import { COLOR_IDS, DASH_IDS, FILL_IDS, SIZE_IDS, themeOf, type DashId, type FillId, type FontId, type SizeId } from '@quickdrawjs/core';
import { inkColor, type StyleKey } from '@quickdrawjs/react-native-native';
import { IconButton } from '@nyc-tron/ui/components/IconButton';
import { SliderField } from '@nyc-tron/ui/components/shell/SliderField';
import { board } from './board';
import { familyOf } from './fonts';
import { DashSample, FillSample, Ink } from './Ink';
import { CELL, Surface } from './Surface';

const GAP = 4;
const COLUMNS = 4;
const ROW = CELL * COLUMNS + GAP * (COLUMNS - 1);
/** Outer width of the panel when its groups stack in one column. */
export const STYLE_PANEL_WIDTH = ROW + 16 + 2;

const sizeNames: Record<SizeId, string> = { s: 'Small', m: 'Medium', l: 'Large', xl: 'Extra large' };
const dashNames: Record<DashId, string> = { draw: 'Hand-drawn line', solid: 'Solid line', dashed: 'Dashed line', dotted: 'Dotted line' };
const fillNames: Record<FillId, string> = { none: 'No fill', semi: 'Paper fill', solid: 'Solid fill', pattern: 'Hatched fill' };
const fontNames: Record<FontId, string> = { draw: 'Baskerville', sans: 'Sans serif', serif: 'Serif', mono: 'Monospace' };
const FONT_IDS = Object.keys(fontNames) as FontId[];
const colorName = (id: string) => (id[0].toUpperCase() + id.slice(1)).replace('-', ' ');

/** The pen's settings, shown while the tool in hand has none of its own. */
const PEN: StyleKey[] = ['color', 'size', 'dash', 'opacity'];

function Choices<T extends string>({ label, ids, value, nameOf, draw, onPick }: {
  label: string; ids: readonly T[]; value: T | null; nameOf: (id: T) => string; draw: (id: T) => ReactNode; onPick: (id: T) => void;
}) {
  return (
    <View role="group" aria-label={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP, width: ROW }}>
      {ids.map((id) => (
        <IconButton key={id} size="sm" targetSize={CELL} aria-label={nameOf(id)} selected={id === value} icon={draw(id)} onPress={() => onPick(id)} />
      ))}
    </View>
  );
}

/**
 * Color and style on a four-column grid. Only styles the current tool or
 * selection uses are shown, and every sample is drawn with the others applied.
 */
export function StylePanel({ wide }: { wide: boolean }) {
  const theme = useStore(board, (state) => state.theme);
  const tool = useStore(board, (state) => state.tool);
  const styles = useStore(board, (state) => state.styles);
  const active = useStore(board, (state) => state.activeStyles);
  const { setStyle } = board.getState();

  const shown = active.length ? active : PEN;
  const has = (key: StyleKey) => shown.includes(key);
  const color = styles.color ?? 'black';
  const ink = inkColor(color, theme);
  const highlighter = tool === 'highlight';

  return (
    <Surface label="Color and style" style={{ padding: 8, gap: wide ? 12 : 8, flexDirection: wide ? 'row' : 'column' }}>
      <Choices label="Color" ids={COLOR_IDS} value={styles.color} nameOf={colorName} onPick={(id) => setStyle('color', id)}
        draw={(id) => <Ink color={inkColor(id, theme)} size="l" highlighter={highlighter} />} />
      <View className="bg-border" style={wide ? { width: 1 } : { height: 1 }} />
      <View style={{ gap: GAP }}>
        {has('size') ? (
          <Choices label="Size" ids={SIZE_IDS} value={styles.size} nameOf={(id) => sizeNames[id]} onPick={(id) => setStyle('size', id)}
            draw={(id) => <Ink color={ink} size={id} highlighter={highlighter} />} />
        ) : null}
        {has('dash') ? (
          <Choices label="Line" ids={DASH_IDS} value={styles.dash} nameOf={(id) => dashNames[id]} onPick={(id) => setStyle('dash', id)}
            draw={(id) => <DashSample color={ink} dash={id} />} />
        ) : null}
        {has('fill') ? (
          <Choices label="Fill" ids={FILL_IDS} value={styles.fill} nameOf={(id) => fillNames[id]} onPick={(id) => setStyle('fill', id)}
            draw={(id) => <FillSample color={ink} wash={themeOf(theme).colors[color].fill} fill={id} />} />
        ) : null}
        {has('font') ? (
          <Choices label="Font" ids={FONT_IDS} value={styles.font} nameOf={(id) => fontNames[id]} onPick={(id) => setStyle('font', id)}
            draw={(id) => <Text style={{ fontFamily: familyOf(id), fontSize: 17, color: ink }}>Ag</Text>} />
        ) : null}
        {has('opacity') ? (
          <SliderField label={styles.opacity === null ? 'Opacity, mixed' : 'Opacity'} unit="%" min={10} max={100} step={5}
            value={Math.round((styles.opacity ?? 1) * 100)} onCommit={(value) => setStyle('opacity', value / 100)}
            style={{ width: ROW }} />
        ) : null}
      </View>
    </Surface>
  );
}
