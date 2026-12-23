import '../global.css';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Uniwind } from 'uniwind';
import { useStore } from 'zustand';
import { QuickDrawNativeCanvas } from '@quickdrawjs/react-native-native';
import { Banner } from '@nyc-tron/ui/components/feedback/Banner';
import { board, reportFailure, shell } from './board';
import { BoardActions } from './BoardActions';
import { Dock } from './Dock';
import { loadBoardFonts } from './fonts';
import { Shortcuts } from './Shortcuts';
import { STYLE_PANEL_WIDTH, StylePanel } from './StylePanel';
import { useHardwareInput } from './useHardwareInput';

Uniwind.setTheme(board.getState().theme);

const EDGE = 12;
const fill = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const;

function Board() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const theme = useStore(board, (state) => state.theme);
  const failure = useStore(shell, (state) => state.failure);
  const strip = useStore(shell, (state) => state.strip);
  const styleOpen = useStore(shell, (state) => state.styleOpen);
  useHardwareInput();
  useEffect(() => { loadBoardFonts().catch(reportFailure); }, []);

  const room = width - insets.left - insets.right - EDGE * 2;
  // Beside the drawing when there is space for it; over it, on demand, otherwise.
  const side = room >= 740 && height >= 640;
  const panel = styleOpen ?? side;
  const short = height < 520;
  const covered = strip !== null || (panel && !side);

  return (
    <View className="flex-1 bg-surface">
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <QuickDrawNativeCanvas store={board} style={fill} watermark={!covered}
        watermarkInset={{ bottom: insets.bottom + (room < 760 ? 74 : 16), right: insets.right + 16 }} />
      <View pointerEvents="box-none" style={{
        ...fill,
        paddingTop: insets.top + EDGE, paddingBottom: insets.bottom + EDGE,
        paddingLeft: insets.left + EDGE, paddingRight: insets.right + EDGE,
      }}>
        <BoardActions stacked={room < 460} />
        {failure ? (
          <Banner tone="danger" live="alert" title="That didn’t work" description={failure}
            onDismiss={() => shell.setState({ failure: null })} style={{ marginTop: 8 }} />
        ) : null}
        <View pointerEvents="box-none" style={{
          flex: 1, paddingBottom: 8,
          alignItems: side ? 'flex-start' : 'center',
          justifyContent: side ? 'center' : 'flex-end',
        }}>
          {panel ? <StylePanel wide={short && room >= STYLE_PANEL_WIDTH * 2} /> : null}
        </View>
        <Dock width={room} styleOpen={panel} />
      </View>
      <Shortcuts />
    </View>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <Board />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
