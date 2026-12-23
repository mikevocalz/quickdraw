import React, { useMemo } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Canvas, Path, Skia, useSharedValue } from '@shopify/react-native-skia';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useStore } from 'zustand';
import { INK_SIZES, SIZES, inkOptions, strokeOutline, themeOf } from '@quickdrawjs/core';
import type { QuickDrawNativeStore, QuickDrawShapeRecord, QuickDrawPointerType } from './store';

export interface QuickDrawNativeCanvasProps {
  store: QuickDrawNativeStore;
  style?: StyleProp<ViewStyle>;
  enabled?: boolean;
  readonly?: boolean;
  pointerType?: QuickDrawPointerType;
  onStrokeCommitted?: (stroke: QuickDrawShapeRecord) => void;
}

interface RenderedStroke {
  id: string;
  path: ReturnType<typeof Skia.Path.Make>;
  color: string;
  opacity: number;
}

function outlinePath(shape: QuickDrawShapeRecord): RenderedStroke {
  const size = shape.props.size;
  const baseWidth = shape.type === 'highlight'
    ? (SIZES[size] ?? SIZES.m) * 4.5
    : (INK_SIZES[size] ?? INK_SIZES.m);
  const outline = strokeOutline(
    shape.props.pts,
    inkOptions(baseWidth, { isPen: !!shape.props.isPen, done: true }),
  );
  const path = Skia.Path.Make();
  if (outline.length >= 4) {
    path.moveTo(shape.x + outline[0], shape.y + outline[1]);
    for (let i = 2; i < outline.length; i += 2) {
      path.lineTo(shape.x + outline[i], shape.y + outline[i + 1]);
    }
    path.close();
  }
  return {
    id: shape.id,
    path,
    color: themeOf('light').colors[shape.props.color]?.stroke ?? shape.props.color,
    opacity: shape.props.opacity ?? (shape.type === 'highlight' ? 0.32 : 1),
  };
}

export function QuickDrawNativeCanvas({
  store,
  style,
  enabled = true,
  readonly = false,
  pointerType = 'touch',
  onStrokeCommitted,
}: QuickDrawNativeCanvasProps) {
  const revision = useStore(store, (state) => state.revision);
  const theme = useStore(store, (state) => state.theme);
  const color = useStore(store, (state) => state.color);
  const size = useStore(store, (state) => state.size);
  const tool = useStore(store, (state) => state.tool);

  const activePath = useSharedValue(Skia.Path.Make());
  const activeColor = themeOf(theme).colors[color]?.stroke ?? color;
  const activeWidth = tool === 'highlight'
    ? (SIZES[size] ?? SIZES.m) * 4.5
    : (INK_SIZES[size] ?? INK_SIZES.m);
  const activeOpacity = tool === 'highlight' ? 0.32 : 1;

  const rendered = useMemo(() => {
    const records = store.getState().document.shapes() as QuickDrawShapeRecord[];
    return records
      .filter((shape) => shape.typeName === 'shape' && (shape.type === 'draw' || shape.type === 'highlight'))
      .map((shape) => ({
        ...outlinePath(shape),
        color: themeOf(theme).colors[shape.props.color]?.stroke ?? shape.props.color,
      }));
  }, [revision, store, theme]);

  const gesture = useMemo(
    () => Gesture.Pan()
      .enabled(enabled && !readonly)
      .runOnJS(true)
      .minDistance(0)
      .maxPointers(1)
      .onBegin((event) => {
        const pressure = Math.max(0.05, Math.min(1, Number((event as typeof event & { pressure?: number }).pressure ?? 0.5)));
        activePath.value = Skia.Path.Make();
        activePath.value.moveTo(event.x, event.y);
        store.getState().beginStroke({ x: event.x, y: event.y, pressure }, pointerType);
      })
      .onUpdate((event) => {
        const pressure = Math.max(0.05, Math.min(1, Number((event as typeof event & { pressure?: number }).pressure ?? 0.5)));
        const next = activePath.value.copy();
        next.lineTo(event.x, event.y);
        activePath.value = next;
        store.getState().appendPoint({ x: event.x, y: event.y, pressure });
      })
      .onEnd(() => {
        const stroke = store.getState().finishStroke();
        activePath.value = Skia.Path.Make();
        if (stroke) onStrokeCommitted?.(stroke);
      })
      .onFinalize((_event, success) => {
        if (!success) {
          store.getState().cancelStroke();
          activePath.value = Skia.Path.Make();
        }
      }),
    [activePath, enabled, onStrokeCommitted, pointerType, readonly, store],
  );

  return (
    <GestureDetector gesture={gesture}>
      <Canvas style={[{ flex: 1 }, style]}>
        {rendered.map((stroke) => (
          <Path key={stroke.id} path={stroke.path} color={stroke.color} opacity={stroke.opacity} style="fill" />
        ))}
        <Path
          path={activePath}
          color={activeColor}
          opacity={activeOpacity}
          style="stroke"
          strokeWidth={activeWidth}
          strokeCap="round"
          strokeJoin="round"
        />
      </Canvas>
    </GestureDetector>
  );
}
