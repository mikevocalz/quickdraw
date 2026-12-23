import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Uniwind } from 'uniwind';
import { useStore } from 'zustand';
import type { GridId } from '@quickdrawjs/core';
import { IconButton } from '@nyc-tron/ui/components/IconButton';
import { AlertDialog } from '@nyc-tron/ui/components/overlays/AlertDialog';
import { MenuButton } from '@nyc-tron/ui/components/shell/MenuButton';
import { board, shell } from './board';
import { Glyph } from './Glyph';

const papers: { id: GridId; label: string }[] = [
  { id: 'none', label: 'Plain' },
  { id: 'lines', label: 'Grid' },
  { id: 'ruled', label: 'Ruled' },
  { id: 'dots', label: 'Dots' },
  { id: 'crosses', label: 'Crosses' },
  { id: 'iso', label: 'Isometric' },
];

function Cluster({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View role="group" aria-label={label} className="flex-row rounded-card border border-border bg-surface-raised"
      style={{ padding: 4, gap: 4 }}>
      {children}
    </View>
  );
}

export function BoardActions() {
  const theme = useStore(board, (state) => state.theme);
  const grid = useStore(board, (state) => state.grid);
  const canUndo = useStore(board, (state) => state.canUndo);
  const canRedo = useStore(board, (state) => state.canRedo);
  const empty = useStore(board, (state) => state.revision >= 0 && state.document.size === 0);
  const confirming = useStore(shell, (state) => state.confirmingClear);
  const { undo, redo, clear, setGrid, setTheme } = board.getState();
  const nextTheme = theme === 'light' ? 'dark' : 'light';

  return (
    <View pointerEvents="box-none" style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Cluster label="History">
        <IconButton size="sm" aria-label="Undo" disabled={!canUndo} onPress={undo} icon={<Glyph name="undo" />} />
        <IconButton size="sm" aria-label="Redo" disabled={!canRedo} onPress={redo} icon={<Glyph name="redo" />} />
      </Cluster>
      <Cluster label="Board">
        <MenuButton label="Paper" menuWidth={200} onSelect={(id) => setGrid(id as GridId)}
          items={papers.map((paper) => ({ ...paper, ...(paper.id === grid ? { description: 'In use' } : {}) }))}>
          <Glyph name="paper" />
        </MenuButton>
        <IconButton size="sm" aria-label={`Use ${nextTheme} paper`} icon={<Glyph name={theme === 'light' ? 'moon' : 'sun'} />}
          onPress={() => { setTheme(nextTheme); Uniwind.setTheme(nextTheme); }} />
        <IconButton size="sm" aria-label="Clear board" disabled={empty} icon={<Glyph name="trash" />}
          onPress={() => shell.setState({ confirmingClear: true })} />
      </Cluster>
      <AlertDialog
        open={confirming}
        onOpenChange={(open) => shell.setState({ confirmingClear: open })}
        title="Clear the board?"
        description="Every stroke is removed. You can undo this."
        confirmLabel="Clear board"
        tone="danger"
        colorScheme={theme}
        onConfirm={clear}
      />
    </View>
  );
}
