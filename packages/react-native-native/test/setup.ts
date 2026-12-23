import { setPlatform } from '@quickdrawjs/core';

// React Native provides these; Node does not.
globalThis.requestAnimationFrame ??= (callback) => setTimeout(() => callback(performance.now()), 0) as unknown as number;
globalThis.cancelAnimationFrame ??= (handle) => clearTimeout(handle);

/** Every character is 10 wide, so text layout is predictable. */
setPlatform({
  createMeasurer: () => ({
    font: '',
    measureText: (text: string) => ({ width: text.length * 10, fontBoundingBoxAscent: 8, fontBoundingBoxDescent: 2 }),
  }),
});
