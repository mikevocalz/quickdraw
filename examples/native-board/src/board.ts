import { createStore } from 'zustand/vanilla';
import { createQuickDrawNativeStore } from '@quickdrawjs/react-native-native';
import { clipboard, pickImages } from './files';

export const board = createQuickDrawNativeStore({
  color: 'blue', size: 'm', grid: 'dots', clipboard, pickImages,
});

/** App state that is not part of the board. */
export interface Shell {
  /** The strip open above the dock. */
  strip: 'shapes' | 'more' | null;
  /** Unset until someone toggles it: open beside a wide board, closed over a narrow one. */
  styleOpen: boolean | undefined;
  confirmingClear: boolean;
  shortcutsOpen: boolean;
  /** What went wrong with the last command, until dismissed. */
  failure: string | null;
}
export const shell = createStore<Shell>(() => ({
  strip: null, styleOpen: undefined, confirmingClear: false, shortcutsOpen: false, failure: null,
}));

board.getState().editor.on('help', () => shell.setState((state) => ({ shortcutsOpen: !state.shortcutsOpen })));

export const reportFailure = (error: unknown) =>
  shell.setState({ failure: error instanceof Error && error.message ? error.message : 'Try again.' });
