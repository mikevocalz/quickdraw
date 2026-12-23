import React, { useEffect, useMemo, useRef } from 'react';
import { PixelRatio, View, type StyleProp, type ViewStyle } from 'react-native';
import { Canvas, DashPathEffect, Fill, Path, Skia, type SkPath } from '@shopify/react-native-skia';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { useStore } from 'zustand';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { HIGHLIGHT_ALPHA, HIGHLIGHT_SCALE, SIZES, themeOf } from '@quickdrawjs/core';
import { backdropLayers, inkColor, strokeMark, strokeMarks, type StrokeMark } from './scene';
import { strokeRecord, type QuickDrawNativeStore, type QuickDrawPointerType, type QuickDrawShapeRecord } from './store';

export interface QuickDrawNativeCanvasProps {
  store: QuickDrawNativeStore;
  style?: StyleProp<ViewStyle>;
  enabled?: boolean;
  readonly?: boolean;
  /** Pointer to assume when the platform does not report one. A detected stylus always wins. */
  pointerType?: QuickDrawPointerType;
  /** Draw the paper and its backdrop. Set false to lay ink over your own view. @default true */
  background?: boolean;
  onStrokeCommitted?: (stroke: QuickDrawShapeRecord) => void;
}

const toPath = (d: string): SkPath => Skia.Path.MakeFromSVGString(d) ?? Skia.Path.Make();

function Mark({ mark }: { mark: StrokeMark }) {
  const path = useMemo(() => toPath(mark.d), [mark.d]);
  const { rotation } = mark;
  return (
    <Path
      path={path}
      color={mark.color}
      opacity={mark.opacity}
      blendMode={mark.blendMode}
      style={mark.width === null ? 'fill' : 'stroke'}
      strokeWidth={mark.width ?? 0}
      strokeCap="round"
      strokeJoin="round"
      transform={[
        { translateX: mark.x + (rotation?.cx ?? 0) },
        { translateY: mark.y + (rotation?.cy ?? 0) },
        { rotate: rotation?.angle ?? 0 },
        { translateX: -(rotation?.cx ?? 0) },
        { translateY: -(rotation?.cy ?? 0) },
      ]}
    >
      {mark.dash ? <DashPathEffect intervals={mark.dash} /> : null}
    </Path>
  );
}

function Backdrop({ store, viewport }: { store: QuickDrawNativeStore; viewport: StoreApi<{ width: number; height: number }> }) {
  const theme = useStore(store, (state) => state.theme);
  const grid = useStore(store, (state) => state.grid);
  const { width, height } = useStore(viewport);
  const layers = useMemo(
    () => backdropLayers(grid, width, height, theme, PixelRatio.get())
      .map((layer) => ({ ...layer, path: toPath(layer.d) })),
    [grid, height, theme, width],
  );
  return (
    <>
      <Fill color={themeOf(theme).background} />
      {layers.map((layer, index) => (
        <Path key={index} path={layer.path} color={layer.color} style="stroke" strokeWidth={layer.width}
          strokeCap={grid === 'dots' ? 'round' : 'butt'} />
      ))}
    </>
  );
}

export function QuickDrawNativeCanvas({
  store,
  style,
  enabled = true,
  readonly = false,
  pointerType = 'touch',
  background = true,
  onStrokeCommitted,
}: QuickDrawNativeCanvasProps) {
  const revision = useStore(store, (state) => state.revision);
  const theme = useStore(store, (state) => state.theme);
  const color = useStore(store, (state) => state.color);
  const size = useStore(store, (state) => state.size);

  const viewportRef = useRef<StoreApi<{ width: number; height: number }> | null>(null);
  viewportRef.current ??= createStore(() => ({ width: 0, height: 0 }));
  const viewport = viewportRef.current;

  const marks = useMemo(
    () => strokeMarks(store.getState().document.shapes(), theme),
    [revision, store, theme],
  );
  const firstInk = marks.findIndex((mark) => !mark.highlight);
  const highlights = firstInk < 0 ? marks : marks.slice(0, firstInk);
  const inks = firstInk < 0 ? [] : marks.slice(firstInk);

  // The live stroke bypasses React: samples go straight to a Skia path. It
  // follows the store, not this gesture, so spatial styluses preview here too.
  const liveInk = useSharedValue(Skia.Path.Make());
  const liveHighlight = useSharedValue(Skia.Path.Make());
  const liveOffset = useSharedValue([{ translateX: 0 }, { translateY: 0 }]);
  useEffect(() => {
    const clear = () => {
      liveInk.value = Skia.Path.Make();
      liveHighlight.value = Skia.Path.Make();
    };
    const stop = store.subscribe((state, previous) => {
      if (state.activeStroke === previous.activeStroke) return;
      if (!state.activeStroke) {
        // A committed stroke stays up until the document render replaces it.
        if (!previous.activeStroke || !state.document.has(previous.activeStroke.id)) clear();
        return;
      }
      const mark = strokeMark(strokeRecord(state.activeStroke), state.theme);
      liveOffset.value = [{ translateX: mark.x }, { translateY: mark.y }];
      (mark.highlight ? liveHighlight : liveInk).value = toPath(mark.d);
    });
    return () => { stop(); clear(); };
  }, [liveHighlight, liveInk, liveOffset, store]);
  useEffect(() => {
    if (store.getState().activeStroke) return;
    liveInk.value = Skia.Path.Make();
    liveHighlight.value = Skia.Path.Make();
  }, [liveHighlight, liveInk, marks, store]);

  const gesture = useMemo(
    () => Gesture.Pan()
      .enabled(enabled && !readonly)
      .runOnJS(true)
      .minDistance(0)
      .maxPointers(1)
      .onBegin((event) => {
        store.getState().beginStroke(
          { x: event.x, y: event.y, pressure: event.stylusData?.pressure ?? 0.5 },
          event.stylusData ? 'stylus' : pointerType,
        );
      })
      .onUpdate((event) => {
        store.getState().appendPoint({ x: event.x, y: event.y, pressure: event.stylusData?.pressure ?? 0.5 });
      })
      .onEnd(() => {
        const stroke = store.getState().finishStroke();
        if (stroke) onStrokeCommitted?.(stroke);
      })
      .onFinalize((_event, success) => {
        if (!success) store.getState().cancelStroke();
      }),
    [enabled, onStrokeCommitted, pointerType, readonly, store],
  );

  const liveColor = inkColor(color, theme);
  return (
    <GestureDetector gesture={gesture}>
      <View
        style={[{ flex: 1 }, style]}
        onLayout={({ nativeEvent: { layout } }) => viewport.setState({ width: layout.width, height: layout.height })}
      >
        <Canvas style={{ flex: 1 }}>
          {background ? <Backdrop store={store} viewport={viewport} /> : null}
          {highlights.map((mark) => <Mark key={mark.id} mark={mark} />)}
          <Path path={liveHighlight} transform={liveOffset} color={liveColor} opacity={HIGHLIGHT_ALPHA} style="stroke"
            blendMode={theme === 'dark' ? 'lighten' : 'multiply'}
            strokeWidth={SIZES[size] * HIGHLIGHT_SCALE} strokeCap="round" strokeJoin="round" />
          {inks.map((mark) => <Mark key={mark.id} mark={mark} />)}
          <Path path={liveInk} transform={liveOffset} color={liveColor} />
        </Canvas>
      </View>
    </GestureDetector>
  );
}
