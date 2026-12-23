import { View } from 'react-native';
import { Uniwind } from 'uniwind';
import { useStore } from 'zustand';
import type { GridId } from '@quickdrawjs/core';
import { IconButton } from '@nyc-tron/ui/components/IconButton';
import { AlertDialog } from '@nyc-tron/ui/components/overlays/AlertDialog';
import { MenuButton, type CommandMenuItem } from '@nyc-tron/ui/components/shell/MenuButton';
import { board, reportFailure, shell } from './board';
import { copyImage, saveImage } from './files';
import { Glyph } from './Glyph';
import { Surface } from './Surface';

const papers: { id: GridId; label: string }[] = [
  { id: 'none', label: 'Plain' },
  { id: 'lines', label: 'Grid' },
  { id: 'ruled', label: 'Ruled' },
  { id: 'dots', label: 'Dots' },
  { id: 'crosses', label: 'Crosses' },
  { id: 'iso', label: 'Isometric' },
];

async function exportBoard(how: 'save' | 'copy', { background = true, selection = false } = {}) {
  const { editor } = board.getState();
  const png = await editor.exportPng({ background, ids: selection ? new Set(editor.selection) : null });
  if (!png) return;
  if (how === 'copy') await copyImage(png);
  else await saveImage(png, `quickdraw-${new Date().toISOString().slice(0, 19).replaceAll(':', '.')}.png`);
}

export function BoardActions({ stacked }: { stacked: boolean }) {
  const theme = useStore(board, (state) => state.theme);
  const grid = useStore(board, (state) => state.grid);
  const zoom = useStore(board, (state) => state.zoom);
  const penMode = useStore(board, (state) => state.penMode);
  const canUndo = useStore(board, (state) => state.canUndo);
  const canRedo = useStore(board, (state) => state.canRedo);
  const selected = useStore(board, (state) => state.selection.length > 0);
  const empty = useStore(board, (state) => state.revision >= 0 && state.document.size === 0);
  const confirming = useStore(shell, (state) => state.confirmingClear);
  const { editor, undo, redo, clear, setGrid, setPenMode, setTheme } = board.getState();
  const nextTheme = theme === 'light' ? 'dark' : 'light';

  const commands: (CommandMenuItem & { run: () => unknown })[] = [
    { id: 'export', label: 'Export as PNG', disabled: empty, run: () => exportBoard('save') },
    { id: 'export-clear', label: 'Export without paper', disabled: empty, run: () => exportBoard('save', { background: false }) },
    ...(selected ? [{ id: 'export-selection', label: 'Export selection', run: () => exportBoard('save', { selection: true }) }] : []),
    { id: 'copy-image', label: selected ? 'Copy selection as image' : 'Copy as image', disabled: empty, run: () => exportBoard('copy', { selection: selected }) },
    ...(selected ? [{ id: 'copy', label: 'Copy selection', run: () => editor.copySelection() }] : []),
    { id: 'paste', label: 'Paste', run: () => editor.pasteFromClipboard() },
    { id: 'select-all', label: 'Select all', disabled: empty, run: () => editor.selectAll() },
    { id: 'fit', label: 'Zoom to fit', disabled: empty, run: () => editor.fitContent({ animate: 220 }) },
    { id: 'zoom-reset', label: 'Zoom to 100%', description: `Now ${Math.round(zoom * 100)}%`, run: () => editor.resetZoom() },
    ...(penMode ? [{ id: 'fingers', label: 'Draw with fingers', description: 'Off since a stylus was used', run: () => setPenMode(false) }] : []),
    { id: 'shortcuts', label: 'Keyboard shortcuts', run: () => shell.setState({ shortcutsOpen: true }) },
    { id: 'clear', label: 'Clear board', danger: true, disabled: empty, run: () => shell.setState({ confirmingClear: true }) },
  ];

  const selectionActions = selected ? (
    <Surface label="Selection" style={{ alignSelf: 'flex-start' }}>
      <IconButton size="sm" aria-label="Duplicate" onPress={() => editor.duplicateSelection()} icon={<Glyph name="copy" />} />
      <IconButton size="sm" aria-label="Bring to front" onPress={() => editor.bringToFront()} icon={<Glyph name="front" />} />
      <IconButton size="sm" aria-label="Send to back" onPress={() => editor.sendToBack()} icon={<Glyph name="back" />} />
      <IconButton size="sm" aria-label="Delete" onPress={() => editor.deleteSelection()} icon={<Glyph name="trash" />} />
    </Surface>
  ) : null;

  return (
    <View pointerEvents="box-none" style={{ gap: 8 }}>
      <View pointerEvents="box-none" style={{ flexDirection: 'row', gap: 8 }}>
        <Surface label="History">
          <IconButton size="sm" aria-label="Undo" disabled={!canUndo} onPress={undo} icon={<Glyph name="undo" />} />
          <IconButton size="sm" aria-label="Redo" disabled={!canRedo} onPress={redo} icon={<Glyph name="redo" />} />
        </Surface>
        {stacked ? null : selectionActions}
        <View pointerEvents="none" style={{ flex: 1 }} />
        <Surface label="Board">
          <MenuButton label="Paper" menuWidth={200} onSelect={(id) => setGrid(id as GridId)}
            items={papers.map((paper) => ({ ...paper, ...(paper.id === grid ? { description: 'In use' } : {}) }))}>
            <Glyph name="paper" />
          </MenuButton>
          <IconButton size="sm" aria-label={`Use ${nextTheme} paper`} icon={<Glyph name={theme === 'light' ? 'moon' : 'sun'} />}
            onPress={() => { setTheme(nextTheme); Uniwind.setTheme(nextTheme); }} />
          <MenuButton label="Board menu" menuWidth={240}
            items={commands.map(({ run: _run, ...item }) => item)}
            onSelect={(id) => {
              Promise.resolve(commands.find((command) => command.id === id)?.run())
                .catch(reportFailure);
            }}>
            <Glyph name="menu" />
          </MenuButton>
        </Surface>
      </View>
      {stacked ? selectionActions : null}
      <AlertDialog
        open={confirming}
        onOpenChange={(open) => shell.setState({ confirmingClear: open })}
        title="Clear the board?"
        description="Everything on it is removed. You can undo this."
        confirmLabel="Clear board"
        tone="danger"
        colorScheme={theme}
        onConfirm={clear}
      />
    </View>
  );
}
