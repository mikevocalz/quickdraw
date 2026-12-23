import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useStore } from 'zustand';
import { COLOR_IDS, HIGHLIGHT_ALPHA, SIZE_IDS, type ColorId } from '@quickdrawjs/core';
import { inkColor, inkSample, type QuickDrawSize, type QuickDrawTool } from '@quickdrawjs/react-native-native';
import { IconButton } from '@nyc-tron/ui/components/IconButton';
import { ToolRail } from '@nyc-tron/ui/components/shell/ToolRail';
import { board } from './board';
import { Glyph } from './Glyph';

const CELL = 44;
const GAP = 4;
const SAMPLE = { width: 30, height: 26 };
/** Width of the tray when it stands on its side: three cells, their gaps, the rule, padding and border. */
export const SIDE_TRAY_WIDTH = CELL * 3 + GAP * 5 + 1 + 16 + 2;

const sizeNames: Record<QuickDrawSize, string> = { s: 'Fine', m: 'Medium', l: 'Bold', xl: 'Extra bold' };
const colorName = (id: ColorId) => (id[0].toUpperCase() + id.slice(1)).replace('-', ' ');

const tools = (['draw', 'highlight'] as const).map((id) => ({
  id,
  label: id === 'draw' ? 'Pen' : 'Highlighter',
  icon: ({ active }: { active: boolean }) => <Glyph name={id} on={active ? 'on-primary' : 'text'} />,
}));

function Ink({ color, size, tool }: { color: string; size: QuickDrawSize; tool: QuickDrawTool }) {
  // Samples are reduced so the widest still reads as a stroke. Sizes keep their true ratio.
  const scale = tool === 'highlight' ? 2 : 1.7;
  const box = { width: SAMPLE.width * scale, height: SAMPLE.height * scale };
  const { d, width } = inkSample(box.width, box.height, { size, tool });
  return (
    <Svg {...SAMPLE} viewBox={`0 0 ${box.width} ${box.height}`}>
      <Path
        d={d}
        fill={width === null ? color : 'none'}
        stroke={width === null ? 'none' : color}
        strokeWidth={width ?? 0}
        strokeLinecap="round"
        opacity={tool === 'highlight' ? HIGHLIGHT_ALPHA : 1}
      />
    </Svg>
  );
}

/**
 * Tools, sizes and colors on one 6 by 3 grid, turned on its side when it docks
 * to the left of a wide board. Every sample is drawn by the ink engine with
 * the tool and color in hand, so the tray shows the next stroke.
 */
export function InkTray({ vertical }: { vertical: boolean }) {
  const theme = useStore(board, (state) => state.theme);
  const tool = useStore(board, (state) => state.tool);
  const color = useStore(board, (state) => state.color);
  const size = useStore(board, (state) => state.size);
  const { setColor, setSize, setTool } = board.getState();

  const run = { flexDirection: vertical ? 'column' : 'row', gap: GAP } as const;
  const stack = { flexDirection: vertical ? 'row' : 'column', gap: GAP } as const;
  const rule = vertical ? { width: 1, marginHorizontal: GAP } : { height: 1, marginVertical: GAP };

  return (
    <View className="rounded-card border border-border bg-surface-raised" style={[stack, { padding: 8 }]}>
      <View style={run}>
        <ToolRail
          tools={tools}
          activeToolId={tool}
          onSelectTool={(id) => setTool(id as QuickDrawTool)}
          label="Drawing tools"
          edge={vertical ? 'left' : 'bottom'}
          style={{ padding: 0, borderWidth: 0, borderTopWidth: 0, borderRightWidth: 0 }}
        />
        <View role="group" aria-label="Stroke size" style={run}>
          {SIZE_IDS.map((id) => (
            <IconButton key={id} size="sm" targetSize={CELL} aria-label={sizeNames[id]} selected={id === size}
              icon={<Ink color={inkColor(color, theme)} size={id} tool={tool} />} onPress={() => setSize(id)} />
          ))}
        </View>
      </View>
      <View className="bg-border" style={rule} />
      <View role="group" aria-label="Ink color" style={stack}>
        {[COLOR_IDS.slice(0, 6), COLOR_IDS.slice(6)].map((ids) => (
          <View key={ids[0]} style={run}>
            {ids.map((id) => (
              <IconButton key={id} size="sm" targetSize={CELL} aria-label={colorName(id)} selected={id === color}
                icon={<Ink color={inkColor(id, theme)} size="l" tool={tool} />} onPress={() => setColor(id)} />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}
