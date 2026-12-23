import { describe, expect, it } from 'vitest';
import { HIGHLIGHT_SCALE, SIZES } from '@quickdrawjs/core';
import { inkSample } from '../src/inkSample';

describe('ink samples', () => {
  it('fits every ink sample inside its box', () => {
    for (const size of ['s', 'm', 'l', 'xl'] as const) {
      const { d, width } = inkSample(32, 24, { size });
      expect(width).toBeNull();
      const xy = d.match(/-?[\d.]+/g)!.map(Number);
      const xs = xy.filter((_, i) => i % 2 === 0);
      const ys = xy.filter((_, i) => i % 2 === 1);
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...xs)).toBeLessThanOrEqual(32);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...ys)).toBeLessThanOrEqual(24);
    }
  });

  it('draws a highlighter band at its real width', () => {
    expect(inkSample(60, 52, { size: 'l', tool: 'highlight' }).width).toBe(SIZES.l * HIGHLIGHT_SCALE);
  });
});
