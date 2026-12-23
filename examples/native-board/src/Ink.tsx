import Svg, { Path, Rect } from 'react-native-svg';
import { HIGHLIGHT_ALPHA, type DashId, type FillId, type SizeId } from '@quickdrawjs/core';
import { inkSample } from '@quickdrawjs/react-native-native';

const SAMPLE = { width: 30, height: 26 };

/** A stroke from the board's ink engine, as this tool, size and color would draw it. */
export function Ink({ color, size, highlighter }: { color: string; size: SizeId; highlighter: boolean }) {
  // Samples are reduced so the widest still reads as a stroke. Sizes keep their true ratio.
  const scale = highlighter ? 2 : 1.7;
  const box = { width: SAMPLE.width * scale, height: SAMPLE.height * scale };
  const { d, width } = inkSample(box.width, box.height, { size, tool: highlighter ? 'highlight' : 'draw' });
  return (
    <Svg {...SAMPLE} viewBox={`0 0 ${box.width} ${box.height}`}>
      <Path
        d={d}
        fill={width === null ? color : 'none'}
        stroke={width === null ? 'none' : color}
        strokeWidth={width ?? 0}
        strokeLinecap="round"
        opacity={highlighter ? HIGHLIGHT_ALPHA : 1}
      />
    </Svg>
  );
}

const dashes: Record<Exclude<DashId, 'draw'>, number[] | undefined> = {
  solid: undefined, dashed: [6.4, 5.2], dotted: [0.01, 5.4],
};

export function DashSample({ color, dash }: { color: string; dash: DashId }) {
  if (dash === 'draw') return <Ink color={color} size="m" highlighter={false} />;
  return (
    <Svg {...SAMPLE} viewBox="0 0 30 26">
      <Path d="M4 20C11 18 19 8 26 6" fill="none" stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeDasharray={dashes[dash]} />
    </Svg>
  );
}

export function FillSample({ color, wash, fill }: { color: string; wash: string; fill: FillId }) {
  return (
    <Svg {...SAMPLE} viewBox="0 0 30 26">
      <Rect x={5} y={4} width={20} height={18} rx={3} stroke={color} strokeWidth={2.2}
        fill={fill === 'solid' ? wash : fill === 'semi' ? color : 'none'} fillOpacity={fill === 'semi' ? 0.1 : 1} />
      {fill === 'pattern'
        ? <Path d="M7 13l7-7M7 19L20 6M12 20L23 9M18 20l5-5" stroke={color} strokeWidth={1.3} strokeLinecap="round" opacity={0.6} />
        : null}
    </Svg>
  );
}
