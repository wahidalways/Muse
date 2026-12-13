import { memo, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { Pressable } from '../../../components/Pressable';
import { usePlaybackProgress } from '../../../playback/usePlayback';
import { useFillStyle, useSmoothProgress } from '../../progress';
import { formatTrackDuration } from '../../../utils/format';
import { hapticImpact } from '../../../utils/haptics';
import type { VolumeBar } from '../../../settings/preferences';
import { FaderRail, LampRow, Speaker, speakerLevel, WithVolume, type VolumeControl } from '../../volumeControl';
import type { Kit } from './kit';

/** Instrument's own volume looks: Bar is a fader, Lamps a lamp ladder (Line is the shared one, in its colours). */
export const InstrumentVolume = memo(function InstrumentVolume({ kit, look, active, still }: { kit: Kit; look: Exclude<VolumeBar, 'line'>; active: boolean; still?: number }) {
  return (
    <WithVolume active={active} still={still}>
      {(control) => (look === 'bar' ? <Fader kit={kit} control={control} /> : <LampLadder kit={kit} control={control} />)}
    </WithVolume>
  );
});

/**
 * Bar: a fader. The slot is sunk like the key tray, the level a thin line lit in the accent, and a key cap rides
 * it; under a finger the cap presses in and its index lights. A tick every 10%, the number in a small well.
 */
function Fader({ kit, control }: { kit: Kit; control: VolumeControl }) {
  const { s } = kit;
  return (
    <View style={s.volume}>
      <Text style={[s.volumeUnit, s.faderSide]}>VOL</Text>
      <FaderRail
        control={control}
        look={{ slot: s.faderSlot, level: s.faderLevel, tick: s.faderTick, tickLong: s.faderTickLong, cap: s.faderCap, index: s.faderIndex, indexLit: s.faderIndexLit }}
      />
      <View style={s.faderCell}>
        <Text style={s.wellNum}>{control.percent}</Text>
      </View>
    </View>
  );
}

function LampLadder({ kit, control }: { kit: Kit; control: VolumeControl }) {
  const { s } = kit;
  const { percent } = control;
  return (
    <View style={[s.volume, s.volumeWell]}>
      <Speaker level={speakerLevel(percent)} size={18} color={String(s.ladderUnit.color)} />
      <LampRow control={control} lamp={s.ladderLamp} lit={s.ladderLampLit} />
      <View style={s.volumeReadout}>
        <Text style={s.ladderUnit}>VOL</Text>
        <Text style={s.ladderNum}>{percent}</Text>
      </View>
    </View>
  );
}

/** An indicator lamp: unlit, lit, or (in a well) the bright shade. */
export function Lamp({ kit, style }: { kit: Kit; style?: StyleProp<ViewStyle> }) {
  return <View style={[kit.s.lamp, style]} />;
}

const FILLED = {
  // Its weight (a third of the way from the flat side) on the centre, so it looks centred on its key.
  play: 'M8.4 5.3v13.4L19.2 12z',
  pause: 'M7 5.2h3.5v13.6H7zm6.5 0H17v13.6h-3.5z',
  previous: 'M6 5.6h2.2v12.8H6zM9.4 12l9.6 6.4V5.6z',
  next: 'M15.8 5.6H18v12.8h-2.2zM14.6 12 5 18.4V5.6z',
} as const;
const STROKED = {
  shuffle:
    'M3.5 7.5h3.2c2 0 3 .9 4.2 2.7l1.9 3.6c1.2 1.8 2.2 2.7 4.2 2.7h3.4M17.6 14l2.8 2.5-2.8 2.5M3.5 16.5h3.2c1.3 0 2.1-.4 2.9-1.2M14.3 8.7c.8-.8 1.6-1.2 2.7-1.2h3.4M17.6 5l2.8 2.5-2.8 2.5',
  repeat: 'M4.5 11V9.5a2.5 2.5 0 0 1 2.5-2.5h12M16.5 4.5 19 7l-2.5 2.5M19.5 13v1.5a2.5 2.5 0 0 1-2.5 2.5H5M7.5 19.5 5 17l2.5-2.5',
} as const;
export type GlyphName = keyof typeof FILLED | keyof typeof STROKED;

/** The keys' engraved symbols, drawn once (static). */
export function Glyph({ name, size, color }: { name: GlyphName; size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name in FILLED ? (
        <Path d={FILLED[name as keyof typeof FILLED]} fill={color} />
      ) : (
        <Path d={STROKED[name as keyof typeof STROKED]} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      )}
    </Svg>
  );
}

/**
 * A key that presses down (a 1 dp drop and a flatter shadow, no scale), with an
 * optional indicator lamp in its corner and the repeat-one "1".
 */
export function Key({
  kit,
  style,
  play = false,
  label,
  state,
  lamp,
  one = false,
  onPress,
  children,
}: {
  kit: Kit;
  style?: StyleProp<ViewStyle>;
  /** The silver (dark) or black (light) play key. */
  play?: boolean;
  label: string;
  state?: { selected?: boolean; busy?: boolean };
  /** Undefined: no lamp. */
  lamp?: boolean;
  one?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const { s } = kit;
  return (
    <Pressable
      feedback="none"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={state}
      onPressIn={() => hapticImpact()}
      onPress={onPress}
      style={({ pressed }) => [s.key, play && s.playKey, style, pressed && s.keyDown]}
    >
      {lamp !== undefined && <View style={[s.keyLamp, lamp && s.keyLampOn]} />}
      {one && <Text style={s.keyOne}>1</Text>}
      {children}
    </Pressable>
  );
}

/** Play, pause, or the loading spinner, in the play key's glyph colour. */
export function PlayGlyph({ kit, isPlaying, isBuffering, size }: { kit: Kit; isPlaying: boolean; isBuffering: boolean; size: number }) {
  return isBuffering ? (
    <ActivityIndicator color={kit.p.playGlyph} size="small" />
  ) : (
    <Glyph name={isPlaying ? 'pause' : 'play'} size={size} color={kit.p.playGlyph} />
  );
}

const ROLL = { duration: 320, easing: Easing.bezier(0.3, 0.7, 0.2, 1) };

/**
 * A readout value that ticks over when it changes: the old one rolls up and
 * out, the new one rolls in from below (transform and opacity only). Values
 * that stay the same do not move. With `animate` off it just changes.
 */
export function Roll({
  text,
  style,
  height,
  delay = 0,
  animate,
}: {
  text: string;
  style: StyleProp<TextStyle>;
  /** The line height, the distance it rolls. */
  height: number;
  delay?: number;
  animate: boolean;
}) {
  const [state, setState] = useState({ now: text, old: null as string | null, id: 0 });
  if (state.now !== text) {
    // A new key only when it rolls: a still change just updates the text, instead of a fresh native view every second.
    setState({ now: text, old: animate ? state.now : null, id: animate ? state.id + 1 : state.id });
  }
  // Each change mounts fresh pieces, so the new value starts hidden below on its first frame.
  return (
    <View style={{ height, overflow: 'hidden' }}>
      {state.old !== null && <RollPiece key={`o${state.id}`} text={state.old} style={style} height={height} delay={delay} mode="out" />}
      <RollPiece key={`n${state.id}`} text={state.now} style={style} height={height} delay={delay} mode={state.old !== null ? 'in' : 'still'} />
    </View>
  );
}

function RollPiece({
  text,
  style,
  height,
  delay,
  mode,
}: {
  text: string;
  style: StyleProp<TextStyle>;
  height: number;
  delay: number;
  mode: 'still' | 'in' | 'out';
}) {
  const t = useSharedValue(mode === 'still' ? 1 : 0);
  useEffect(() => {
    if (mode !== 'still') {
      t.set(withDelay(delay, withTiming(1, ROLL)));
    }
  }, [delay, mode, t]);
  const moving = useAnimatedStyle(() => {
    const v = t.get();
    return mode === 'out'
      ? { opacity: 1 - v, transform: [{ translateY: -height * v }] }
      : { opacity: v, transform: [{ translateY: height * (1 - v) }] };
  });
  return (
    <Animated.Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={[style, mode === 'out' && rollStyles.over, moving]}>
      {text}
    </Animated.Text>
  );
}

const rollStyles = StyleSheet.create({
  over: { position: 'absolute', left: 0, top: 0 },
  clip: { overflow: 'hidden', backgroundColor: 'transparent' },
});

/**
 * A thin progress line with a tick at each minute; the fill dims while paused.
 * While `live` the fill glides on the UI thread (no JS per frame), kept to whole
 * screen pixels so a frame is drawn only when it moves; hidden, it steps.
 */
export function ProgressLine({
  kit,
  fallbackDuration,
  isPlaying,
  live,
  style,
}: {
  kit: Kit;
  fallbackDuration: number;
  isPlaying: boolean;
  live: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { s } = kit;
  const { currentTime, duration } = usePlaybackProgress(live);
  const length = duration > 0 ? duration : fallbackDuration;
  const elapsed = Math.min(currentTime, length);
  const { ratio } = useSmoothProgress(fallbackDuration, undefined, live);
  const width = useSharedValue(0);
  // A full-width fill slid in from the left, in whole screen pixels (redrawn only when it moves a pixel).
  const fillStyle = useFillStyle(ratio, width);
  return (
    <View
      accessible
      accessibilityLabel={length > 0 ? `${formatTrackDuration(elapsed)} played, ${formatTrackDuration(length - elapsed)} left` : 'Song position'}
      pointerEvents="none"
      onLayout={(event) => width.set(event.nativeEvent.layout.width)}
      style={[s.line, style]}
    >
      <View style={s.lineTrack} />
      <View style={[s.lineTrack, rollStyles.clip]}>
        <Animated.View style={[s.lineFill, !isPlaying && s.dim, fillStyle]} />
      </View>
      <MinuteTicks kit={kit} length={Math.floor(length)} />
    </View>
  );
}

/** One tick a minute (every 10 or 30 minutes on long recordings), redrawn only when the length changes. */
const MinuteTicks = memo(function MinuteTicks({ kit, length }: { kit: Kit; length: number }) {
  const every = length <= 1800 ? 60 : length <= 7200 ? 600 : 1800;
  const ticks: number[] = [];
  for (let at = every; at < length; at += every) {
    ticks.push(at);
  }
  return ticks.map((at) => <View key={at} style={[kit.s.lineTick, { left: `${(at / length) * 100}%` }]} />);
});

/** The elapsed time in mono, once a second while `live`. */
export function Clock({ style, live }: { style: StyleProp<TextStyle>; live: boolean }) {
  const { currentTime } = usePlaybackProgress(live);
  return (
    <Text maxFontSizeMultiplier={1.2} style={style} importantForAccessibility="no">
      {formatTrackDuration(currentTime)}
    </Text>
  );
}
