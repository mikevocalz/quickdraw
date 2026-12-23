import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';

export const CELL = 44;

/** The raised card every group of controls sits on. */
export function Surface({ label, children, style }: { label: string; children: ReactNode; style?: ViewStyle }) {
  return (
    <View role="group" aria-label={label} className="rounded-card border border-border bg-surface-raised"
      style={[{ padding: 4, gap: 4, flexDirection: 'row' }, style]}>
      {children}
    </View>
  );
}
