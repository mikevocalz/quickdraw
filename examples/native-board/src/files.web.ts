import type { QuickDrawClipboard } from '@quickdrawjs/react-native-native';

const toDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

export const clipboard: QuickDrawClipboard = {
  getStringAsync: () => navigator.clipboard.readText(),
  setStringAsync: (text) => navigator.clipboard.writeText(text),
  async getImageAsync() {
    for (const item of await navigator.clipboard.read()) {
      const type = item.types.find((candidate) => candidate.startsWith('image/'));
      if (type) return toDataUrl(await item.getType(type));
    }
    return null;
  },
};

export function pickImages(): Promise<string[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = true;
    input.onchange = () => resolve(Promise.all(Array.from(input.files ?? [], toDataUrl)));
    input.oncancel = () => resolve([]);
    input.click();
  });
}

export async function copyImage(dataUrl: string): Promise<void> {
  const blob = await (await fetch(dataUrl)).blob();
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}

export async function saveImage(dataUrl: string, name: string): Promise<void> {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = name;
  link.click();
}
