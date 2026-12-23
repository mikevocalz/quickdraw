import { View } from 'react-native';
import { useStore } from 'zustand';
import { GEO_IDS } from '@quickdrawjs/core';
import { inkColor } from '@quickdrawjs/react-native-native';
import { IconButton } from '@nyc-tron/ui/components/IconButton';
import { ToolRail } from '@nyc-tron/ui/components/shell/ToolRail';
import { board, reportFailure, shell } from './board';
import { Glyph, type GlyphName } from './Glyph';
import { Ink } from './Ink';
import { CELL, Surface } from './Surface';
import { fitDock, isTool, shapeNames, shortcuts, toolNames, type DockTool } from './tools';

const FRAME = 10; // padding and border of the dock

function choose(id: DockTool) {
  const state = board.getState();
  if (!isTool(id)) {
    shell.setState({ strip: null });
    state.editor.pickImage().catch(reportFailure);
    return;
  }
  // With shapes selected, the shape tool changes their kind and keeps the selection.
  if (id !== 'geo' || state.selectedGeoKind === undefined) state.setTool(id);
  shell.setState(({ strip }) => ({ strip: id === 'geo' && strip !== 'shapes' ? 'shapes' : null }));
}

export function Dock({ width, styleOpen }: { width: number; styleOpen: boolean }) {
  const tool = useStore(board, (state) => state.tool);
  const kind = useStore(board, (state) => state.selectedGeoKind || state.geoKind);
  const selectedKind = useStore(board, (state) => state.selectedGeoKind);
  const styles = useStore(board, (state) => state.styles);
  const theme = useStore(board, (state) => state.theme);
  const strip = useStore(shell, (state) => state.strip);

  const slots = Math.floor((width - FRAME) / CELL);
  const full = fitDock(slots - 1);
  const { shown, hidden } = full.hidden.length ? fitDock(slots - 2) : full;
  const glyphOf = (id: DockTool): GlyphName => id === 'geo' ? kind : id;
  const spec = (id: DockTool) => ({
    id, label: id === 'geo' ? `Shape: ${shapeNames[kind]}` : toolNames[id], shortcut: shortcuts[id],
    icon: ({ active }: { active: boolean }) => <Glyph name={glyphOf(id)} on={active ? 'on-primary' : 'text'} />,
  });
  const tucked = hidden.find((id) => id === tool);
  const bare = { backgroundColor: 'transparent', padding: 0, gap: 0, borderWidth: 0, borderTopWidth: 0, flexWrap: 'nowrap' } as const;

  return (
    <View pointerEvents="box-none" style={{ alignItems: 'center', gap: 8 }}>
      {strip === 'shapes' ? (
        <Surface label="Shapes" style={{ gap: 0 }}>
          {GEO_IDS.map((id) => (
            <IconButton key={id} size="sm" targetSize={CELL} aria-label={shapeNames[id]}
              selected={id === (selectedKind === undefined ? kind : selectedKind)} icon={<Glyph name={id} />}
              onPress={() => { board.getState().setGeoKind(id); shell.setState({ strip: null }); }} />
          ))}
        </Surface>
      ) : null}
      {strip === 'more' && hidden.length ? (
        <Surface label="More tools">
          <ToolRail tools={hidden.map(spec)} activeToolId={tool} onSelectTool={(id) => choose(id as DockTool)}
            label="More tools" edge="bottom" style={bare} />
        </Surface>
      ) : null}
      <Surface label="Dock" style={{ gap: 0 }}>
        <ToolRail tools={shown.map(spec)} activeToolId={tool} onSelectTool={(id) => choose(id as DockTool)}
          label="Tools" edge="bottom" style={bare} />
        {hidden.length ? (
          <IconButton size="sm" targetSize={CELL} selected={strip === 'more' || !!tucked}
            aria-label={tucked ? `More tools, ${toolNames[tucked]} in use` : 'More tools'}
            icon={<Glyph name={tucked ? glyphOf(tucked) : 'more'} />}
            onPress={() => shell.setState({ strip: strip === 'more' ? null : 'more' })} />
        ) : null}
        <IconButton size="sm" targetSize={CELL} aria-label="Color and style" selected={styleOpen}
          icon={<View style={{ opacity: Math.max(0.25, styles.opacity ?? 1) }}>
            <Ink color={inkColor(styles.color ?? 'black', theme)} size={styles.size ?? 'm'} highlighter={tool === 'highlight'} />
          </View>}
          onPress={() => shell.setState({ styleOpen: !styleOpen })} />
      </Surface>
    </View>
  );
}
