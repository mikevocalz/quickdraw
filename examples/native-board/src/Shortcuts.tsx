import { ScrollView, Text, View } from 'react-native';
import { useStore } from 'zustand';
import { SHORTCUTS } from '@quickdrawjs/core';
import { Dialog } from '@nyc-tron/ui/components/overlays/Dialog';
import { board, shell } from './board';

export function Shortcuts() {
  const open = useStore(shell, (state) => state.shortcutsOpen);
  const theme = useStore(board, (state) => state.theme);
  return (
    <Dialog open={open} onOpenChange={(shortcutsOpen) => shell.setState({ shortcutsOpen })} title="Keyboard shortcuts"
      showCloseButton closeOnBackdrop colorScheme={theme}>
      <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 16 }}>
        {SHORTCUTS.map(({ label, rows }) => (
          <View key={label} style={{ gap: 6 }}>
            <Text accessibilityRole="header" className="text-text font-semibold">{label}</Text>
            {rows.map(([name, keys]) => (
              <View key={name} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16 }}>
                <Text className="text-text-muted">{name}</Text>
                <Text className="text-text">{keys}</Text>
              </View>
            ))}
          </View>
        ))}
      </ScrollView>
    </Dialog>
  );
}
