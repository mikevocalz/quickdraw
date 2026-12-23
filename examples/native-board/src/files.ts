import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import type { QuickDrawClipboard } from '@quickdrawjs/react-native-native';

const base64Of = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(',') + 1);

export const clipboard: QuickDrawClipboard = {
  getStringAsync: () => Clipboard.getStringAsync(),
  setStringAsync: (text) => Clipboard.setStringAsync(text),
  getImageAsync: async () => (await Clipboard.hasImageAsync())
    ? (await Clipboard.getImageAsync({ format: 'png' }))?.data ?? null
    : null,
};

export async function pickImages(): Promise<string[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'], allowsMultipleSelection: true, base64: true, quality: 0.85,
  });
  if (result.canceled) return [];
  return result.assets.flatMap(({ base64, mimeType }) => base64 ? [`data:${mimeType ?? 'image/jpeg'};base64,${base64}`] : []);
}

export const copyImage = (dataUrl: string) => Clipboard.setImageAsync(base64Of(dataUrl));

/** Hands the PNG to the share sheet, which offers Save Image and Files. */
export async function saveImage(dataUrl: string, name: string): Promise<void> {
  const file = new File(Paths.cache, name);
  file.write(base64Of(dataUrl), { encoding: 'base64' });
  await Sharing.shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png' });
}
