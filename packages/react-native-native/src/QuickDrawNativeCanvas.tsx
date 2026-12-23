import React, { useEffect, useMemo, useRef, type ComponentRef } from 'react';
import {
  Keyboard, Linking, PixelRatio, Platform, Pressable, StyleSheet, Text, TextInput, View,
  type StyleProp, type ViewStyle,
} from 'react-native';
import { Canvas, Picture } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, PointerType, type GestureTouchEvent } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { useStore } from 'zustand';
import type { NativePointer } from './NativeEditor';
import { EMPTY_PICTURE, fontFamilyOf } from './skia';
import type { QuickDrawNativeStore, QuickDrawPointerType, QuickDrawShapeRecord } from './store';

export interface QuickDrawNativeCanvasProps {
  store: QuickDrawNativeStore;
  style?: StyleProp<ViewStyle>;
  enabled?: boolean;
  /** View only. Sets the board's `readonly`, so controls can follow it. */
  readonly?: boolean;
  /** Pointer to assume when the platform does not report one. A detected stylus always wins. */
  pointerType?: QuickDrawPointerType;
  /** Draw the paper and its backdrop. Set false to lay ink over your own view. @default true */
  background?: boolean;
  /** Fit the drawing when the board first appears and whenever it is resized. @default false */
  autoFit?: boolean;
  /** The "Quickdraw" mark in the corner. Free to turn off. @default true */
  watermark?: boolean;
  /** Distance of the mark from the bottom and right edges, to clear your controls. */
  watermarkInset?: { bottom?: number; right?: number };
  onStrokeCommitted?: (stroke: QuickDrawShapeRecord) => void;
}

const kindOf = (type: PointerType, assumed: QuickDrawPointerType): NativePointer['kind'] =>
  type === PointerType.STYLUS ? 'pen'
    : type === PointerType.MOUSE ? 'mouse'
      : assumed === 'stylus' ? 'pen' : 'touch';

/** The text being edited, typed into a native field set like the board's text. */
function TextField({ store }: { store: QuickDrawNativeStore }) {
  const field = useStore(store, (state) => state.textField);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const { editor } = store.getState();

  useEffect(() => {
    if (!field) return;
    // Slide the board up when the keyboard would cover the text.
    const shown = Keyboard.addListener('keyboardDidShow', ({ endCoordinates }) => {
      input.current?.measureInWindow((_x, y, _width, height) => {
        const hidden = y + height + 16 - endCoordinates.screenY;
        if (hidden > 0) editor.pan(0, -hidden);
      });
    });
    return () => shown.remove();
  }, [editor, field?.key]);

  if (!field) return null;
  return (
    <TextInput
      key={field.key}
      ref={input}
      accessibilityLabel="Shape text"
      autoFocus
      multiline
      scrollEnabled={false}
      spellCheck={false}
      defaultValue={field.initialValue}
      selectTextOnFocus={field.selectAll}
      onChangeText={(value) => editor.inputText(value)}
      onBlur={() => editor.finishText()}
      onKeyPress={({ nativeEvent }) => { if (nativeEvent.key === 'Escape') editor.finishText(); }}
      style={[styles.field, {
        left: field.x,
        top: field.y,
        // A caret needs room past the last glyph, or the line wraps under it.
        width: field.w + (field.align === 'center' ? 0 : field.fontSize),
        minHeight: field.h,
        paddingTop: field.paddingTop,
        fontFamily: fontFamilyOf(field.fontId),
        fontSize: field.fontSize,
        lineHeight: field.lineHeight,
        textAlign: field.align,
        color: field.color,
        opacity: field.opacity,
      }]}
    />
  );
}

function Watermark({ store, bottom = 12, right = 14 }: { store: QuickDrawNativeStore; bottom?: number; right?: number }) {
  const theme = useStore(store, (state) => state.theme);
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel="Made with Quickdraw"
      hitSlop={12}
      onPress={() => { void Linking.openURL('https://tryquickdraw.com'); }}
      style={[styles.mark, { bottom, right }]}
    >
      <View style={styles.markDot} />
      <Text style={[styles.markText, { color: theme === 'dark' ? '#b0a999' : '#6a6457' }]}>Quickdraw</Text>
    </Pressable>
  );
}

export function QuickDrawNativeCanvas({
  store,
  style,
  enabled = true,
  readonly,
  pointerType = 'touch',
  background = true,
  autoFit = false,
  watermark = true,
  watermarkInset,
  onStrokeCommitted,
}: QuickDrawNativeCanvasProps) {
  const { editor } = store.getState();

  // Frames go straight to Skia; React renders only when a prop changes.
  const scene = useSharedValue(EMPTY_PICTURE);
  const overlay = useSharedValue(EMPTY_PICTURE);
  useEffect(() => {
    const stop = editor.on('frame', (nextScene, nextOverlay) => {
      scene.value = nextScene;
      overlay.value = nextOverlay;
    });
    editor.requestRender();
    return stop;
  }, [editor, overlay, scene]);
  useEffect(() => {
    editor.paper = background;
    editor.requestRender();
  }, [background, editor]);
  useEffect(() => {
    if (readonly !== undefined) store.getState().setReadonly(readonly);
  }, [readonly, store]);

  const gesture = useMemo(() => {
    const kinds = new Map<number, NativePointer['kind']>();
    // Touches carry no pressure, so a pan running alongside supplies it.
    let pressure: number | undefined;
    const forEachTouch = (event: GestureTouchEvent, visit: (pointer: NativePointer) => void) => {
      for (const { id, x, y } of event.changedTouches) {
        const kind = kinds.get(id) ?? kindOf(event.pointerType, pointerType);
        kinds.set(id, kind);
        visit({ id, x, y, kind, pressure: kind === 'pen' ? pressure : undefined });
      }
    };
    const lift = (cancelled: boolean) => (event: GestureTouchEvent) => forEachTouch(event, (pointer) => {
      kinds.delete(pointer.id);
      if (pointer.kind === 'pen') pressure = undefined;
      const stroke = editor.pointerUp(pointer, cancelled);
      if (stroke) onStrokeCommitted?.(stroke);
    });

    const touches = Gesture.Manual()
      .enabled(enabled)
      .runOnJS(true)
      .shouldCancelWhenOutside(false)
      .onTouchesDown((event, manager) => {
        manager.activate();
        forEachTouch(event, (pointer) => editor.pointerDown(pointer));
      })
      .onTouchesMove((event) => forEachTouch(event, (pointer) => editor.pointerMove(pointer)))
      .onTouchesUp((event, manager) => {
        lift(false)(event);
        if (event.numberOfTouches === 0) manager.end();
      })
      .onTouchesCancelled(lift(true));
    const stylus = Gesture.Pan()
      .enabled(enabled)
      .runOnJS(true)
      .minDistance(0)
      .onBegin(({ stylusData }) => {
        if (!stylusData) return;
        pressure = stylusData.pressure;
        editor.seedPressure(pressure);
      })
      .onUpdate(({ stylusData }) => { if (stylusData) pressure = stylusData.pressure; });
    return Gesture.Simultaneous(stylus, touches);
  }, [editor, enabled, onStrokeCommitted, pointerType]);

  return (
    <View style={[styles.board, style]}>
      <GestureDetector gesture={gesture}>
        <View
          style={styles.fill}
          onLayout={({ nativeEvent: { layout } }) => {
            editor.setView(layout.width, layout.height, PixelRatio.get());
            if (autoFit) editor.fitContent();
          }}
        >
          <Canvas style={styles.fill}>
            <Picture picture={scene} />
            <Picture picture={overlay} />
          </Canvas>
        </View>
      </GestureDetector>
      {watermark ? <Watermark store={store} {...watermarkInset} /> : null}
      <TextField store={store} />
    </View>
  );
}

const styles = StyleSheet.create({
  board: { flex: 1, overflow: 'hidden' },
  fill: { flex: 1 },
  field: {
    position: 'absolute',
    padding: 0,
    margin: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    textAlignVertical: 'top',
    includeFontPadding: false,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none', overflow: 'hidden', resize: 'none' } as object : {}),
  },
  mark: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 5 },
  markDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#2f6fed' },
  markText: { fontSize: 12, fontWeight: '600' },
});
