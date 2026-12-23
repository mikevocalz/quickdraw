// The few things drawing needs from its host besides a 2d context. Browsers
// use the defaults; a native renderer swaps in its own with setPlatform().

export const platform = {
  /** An empty path with Path2D's methods. */
  createPath: () => new Path2D(),
  /** A canvas-like surface with width, height and getContext('2d'). */
  createCanvas(width, height) {
    const c = document.createElement('canvas')
    c.width = width
    c.height = height
    return c
  },
  /** A 2d context used only for `font` and measureText(). */
  createMeasurer: () =>
    (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas')).getContext('2d'),
  /** Start decoding an image; `onReady` fires once it can be drawn. */
  loadImage(src, onReady) {
    const img = new Image()
    img.onload = onReady
    img.src = src
    return img
  },
}

export function setPlatform(overrides) {
  Object.assign(platform, overrides)
}
