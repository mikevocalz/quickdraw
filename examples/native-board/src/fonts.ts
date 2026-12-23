import { Asset } from 'expo-asset';
import { loadAsync } from 'expo-font';
import { registerQuickDrawFont } from '@quickdrawjs/react-native-native';
import type { FontId } from '@quickdrawjs/core';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono/500Medium';
import { LibreBaskerville_500Medium } from '@expo-google-fonts/libre-baskerville/500Medium';
import { SourceSerif4_500Medium } from '@expo-google-fonts/source-serif-4/500Medium';
import { board } from './board';

/** Libre Baskerville is the web board's own text face. */
const faces: Record<FontId, number> = {
  draw: LibreBaskerville_500Medium,
  sans: Inter_500Medium,
  serif: SourceSerif4_500Medium,
  mono: JetBrainsMono_500Medium,
};

export const familyOf = (id: FontId) => `QuickDraw-${id}`;

/** Loads each face twice: for Skia, which draws the board, and for React Native, which edits it. */
export async function loadBoardFonts(): Promise<void> {
  await Promise.all((Object.keys(faces) as FontId[]).map(async (id) => {
    const asset = await Asset.fromModule(faces[id]).downloadAsync();
    const [data] = await Promise.all([
      fetch(asset.localUri ?? asset.uri).then((response) => response.arrayBuffer()),
      loadAsync({ [familyOf(id)]: faces[id] }),
    ]);
    registerQuickDrawFont(id, { data }, familyOf(id));
  }));
  board.getState().editor.refreshFonts();
}
