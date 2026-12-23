import '../global.css';
import { StatusBar } from 'expo-status-bar';
import { useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Uniwind } from 'uniwind';
import { useStore } from 'zustand';
import { QuickDrawNativeCanvas } from '@quickdrawjs/react-native-native';
import { board } from './board';
import { BoardActions } from './BoardActions';
import { InkTray, SIDE_TRAY_WIDTH } from './InkTray';

Uniwind.setTheme(board.getState().theme);

const EDGE = 12;
/** From here the tray fits beside the drawing instead of under it. */
const SIDE_TRAY_FROM = 700;

function Board() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const theme = useStore(board, (state) => state.theme);
  const side = width >= SIDE_TRAY_FROM;
  // A landscape phone is too short to stack them, so the actions move beside the tray.
  const beside = side && height < 460;
  return (
    <View className="flex-1 bg-surface">
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <QuickDrawNativeCanvas store={board} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
      <View pointerEvents="box-none" style={{
        flex: 1,
        paddingTop: insets.top + EDGE, paddingBottom: insets.bottom + EDGE,
        paddingLeft: insets.left + EDGE, paddingRight: insets.right + EDGE,
      }}>
        <View pointerEvents="box-none" style={{ zIndex: 1, marginLeft: beside ? SIDE_TRAY_WIDTH + EDGE : 0 }}>
          <BoardActions />
        </View>
        <View pointerEvents="box-none" style={{
          ...(beside ? { position: 'absolute', top: 0, bottom: 0, left: insets.left + EDGE } : { flex: 1 }),
          alignItems: side ? 'flex-start' : 'center',
          justifyContent: side ? 'center' : 'flex-end',
        }}>
          <InkTray vertical={side} />
        </View>
      </View>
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
