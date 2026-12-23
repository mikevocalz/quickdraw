import type { QuickDrawNativeStore, StrokePoint } from './store';

export type SpatialVector3 = readonly [number, number, number];
export type SpatialQuaternion = readonly [number, number, number, number];

export interface SpatialStylusSample {
  deviceId?: string;
  tracked: boolean;
  position: SpatialVector3 | null;
  orientation?: SpatialQuaternion | null;
  tipPressure?: number;
  buttonPressure?: number;
  pressure?: number;
  tipPressed?: boolean;
  primaryPressed?: boolean;
  secondaryPressed?: boolean;
  timestamp?: number;
}

export type SpatialStylusProjector = (sample: SpatialStylusSample) => Pick<StrokePoint, 'x' | 'y'> | null;

const clamp = (value: number): number =>
  Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
const finitePosition = (position: SpatialVector3 | null): position is SpatialVector3 =>
  !!position && position.length === 3 && position.every(Number.isFinite);

/**
 * Owns one stylus stroke at a time. Tracking loss or leaving the paper cancels
 * the stroke and blocks re-entry until physical release, preventing jump lines.
 */
export class QuickDrawSpatialInput {
  private held = false;
  private blocked = false;

  constructor(private readonly store: QuickDrawNativeStore) {}

  handle(sample: SpatialStylusSample, project: SpatialStylusProjector): void {
    if (!sample?.tracked || !finitePosition(sample.position)) {
      if (this.held) this.store.getState().cancelStroke();
      this.held = false;
      this.blocked = true;
      return;
    }

    const tipPressure = clamp(sample.tipPressure ?? sample.pressure ?? 0);
    const buttonPressure = clamp(sample.buttonPressure ?? 0);
    const tipDown = !!sample.tipPressed || tipPressure > 0.01;
    const buttonDown = !!sample.primaryPressed || !!sample.secondaryPressed || buttonPressure > 0.01;
    const pressed = tipDown || buttonDown;

    if (!pressed) {
      if (this.held) this.store.getState().finishStroke();
      this.held = false;
      this.blocked = false;
      return;
    }
    if (this.blocked) return;

    const projected = project(sample);
    if (!projected || !Number.isFinite(projected.x) || !Number.isFinite(projected.y)) {
      if (this.held) this.store.getState().cancelStroke();
      this.held = false;
      this.blocked = true;
      return;
    }

    const point: StrokePoint = {
      x: projected.x,
      y: projected.y,
      pressure: tipDown ? tipPressure : (buttonPressure || 0.5),
    };

    if (!this.held) {
      this.held = this.store.getState().beginStroke(point, 'stylus') !== null;
      if (!this.held) this.blocked = true;
      return;
    }
    this.store.getState().appendPoint(point);
  }

  reset(): void {
    if (this.held) this.store.getState().cancelStroke();
    this.held = false;
    this.blocked = false;
  }
}

export function createQuickDrawSpatialInput(store: QuickDrawNativeStore): QuickDrawSpatialInput {
  return new QuickDrawSpatialInput(store);
}
