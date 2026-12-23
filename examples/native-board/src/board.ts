import { createStore } from 'zustand/vanilla';
import { createQuickDrawNativeStore } from '@quickdrawjs/react-native-native';

export const board = createQuickDrawNativeStore({ color: 'blue', size: 'm', grid: 'dots' });

/** App state that is not part of the board. */
export const shell = createStore(() => ({ confirmingClear: false }));
