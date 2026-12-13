import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  SlideInDown,
  SlideInLeft,
  SlideInRight,
  SlideInUp,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { Pressable } from '../../../components/Pressable';
import { toggleFavorite, useIsFavorite } from '../../../library/favorites';
import { POP_SPRING, PRESS_IN_SPRING, PRESS_OUT_SPRING } from '../../../motion/motion';
import type { MusicTrack } from '../../../types';
import type { SongMotion } from '../../SongStage';
import type { PlayerBodyProps } from '../types';
import { useCoverColor } from '../useCoverColor';
import { editionFor, type Edition } from './edition';

/** A cover colour still being read reads as "none" for a moment; hold the last edition this long before going neutral. */
const NEUTRAL_AFTER_MS = 300;
/**
 * The next edition's board comes in with its sleeve: from the side a swipe brings it, and for a skip from below
 * as the old sleeve is lifted away (from above for Previous, as the last one is put back).
 */
const PULL = Easing.bezier(0.6, 0, 0.2, 1);
const BOARD_MS = 460;
const BOARD_IN = {
  next: SlideInRight.duration(BOARD_MS).easing(PULL),
  previous: SlideInLeft.duration(BOARD_MS).easing(PULL),
  lifted: SlideInDown.duration(BOARD_MS).easing(PULL),
  putBack: SlideInUp.duration(BOARD_MS).easing(PULL),
  still: FadeIn.duration(300),
};
const boardIn = ({ direction, swiped, fadeOnly }: SongMotion) =>
  fadeOnly ? BOARD_IN.still : swiped ? (direction === 1 ? BOARD_IN.next : BOARD_IN.previous) : direction === 1 ? BOARD_IN.lifted : BOARD_IN.putBack;

/**
 * The song's edition colours. `readOwn` also reads the cover's colour here
 * (the full player's own read only runs while it is open), so the edition
 * is right the moment the player opens.
 */
export function useEdition(
  track: MusicTrack,
  coverColor: PlayerBodyProps['coverColor'],
  theme: 'light' | 'dark',
  readOwn: boolean,
): Edition {
  const own = useCoverColor(track, readOwn);
  const color = coverColor ?? own;
  const key = color ? `${Math.round(color.hue)}|${color.saturation}|${color.secondHue}` : null;
  const [kept, setKept] = useState({ key, color });
  if (key !== null && key !== kept.key) {
    setKept({ key, color });
  }
  // A song change reads its colour afresh: keep the last edition through that beat, so it never flashes grey.
  useEffect(() => {
    if (key !== null || kept.key === null) {
      return;
    }
    const timer = setTimeout(() => setKept({ key: null, color: null }), NEUTRAL_AFTER_MS);
    return () => clearTimeout(timer);
  }, [key, kept.key]);
  const keptColor = kept.color;
  return useMemo(() => editionFor(keptColor, theme), [keptColor, theme]);
}

/**
 * The board: a flat colour that, when the edition changes, slides the new one
 * in over the old from the side the song came from. A layout animation
 * (transform only, on the UI thread) that starts off screen on its first frame.
 * The full player's card does not clip, so the resting colour rounds its own
 * corners. The sliding one stays square (a straight leading edge) and, once it
 * has landed, becomes the resting colour.
 */
export function Board({ color, radius, animate, motion }: { color: string; radius: number; animate: boolean; motion: SongMotion }) {
  const [layers, setLayers] = useState<{ under: string; over: string; enter: ReturnType<typeof boardIn> }>({ under: color, over: color, enter: BOARD_IN.still });
  if (color !== layers.over) {
    // The way the song changed, read as the new colour arrives (the player only moves to a skip's song after it shows).
    setLayers({ under: layers.over, over: color, enter: boardIn(motion) });
  }
  const isSliding = layers.under !== layers.over;
  useEffect(() => {
    if (!isSliding) {
      return;
    }
    // A little after the slide's last frame, so the hand-over never shows a step.
    const landed = setTimeout(() => setLayers((now) => ({ ...now, under: now.over })), BOARD_MS + 100);
    return () => clearTimeout(landed);
  }, [isSliding, layers.over]);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip]}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: layers.under, borderRadius: radius }]} />
      {isSliding && (
        <Animated.View key={layers.over} entering={animate ? layers.enter : undefined} style={[StyleSheet.absoluteFill, { backgroundColor: layers.over }]} />
      )}
    </View>
  );
}

export type GlyphName =
  | 'chev'
  | 'more'
  | 'heart'
  | 'heartFull'
  | 'shuffle'
  | 'repeat'
  | 'repeatOne'
  | 'previous'
  | 'next'
  | 'play'
  | 'pause'
  | 'lyrics'
  | 'moon'
  | 'queue';

const LINE = { fill: 'none', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const HEART = 'M20.4 5.1a5.2 5.2 0 0 0-7.4 0l-1 1-1-1a5.2 5.2 0 0 0-7.4 7.4l1 1L12 20.9l7.4-7.4 1-1a5.2 5.2 0 0 0 0-7.4z';
const REPEAT = 'M17 2.5l3.5 3.5L17 9.5M3.5 11v-1A4 4 0 0 1 7.5 6h13M7 21.5 3.5 18 7 14.5M20.5 13v1a4 4 0 0 1-4 4h-13';

/** The mock's own glyphs: drawn once, in the edition's ink. */
export function Glyph({ name, size, color }: { name: GlyphName; size: number; color: string }) {
  const line = { ...LINE, stroke: color };
  let body;
  switch (name) {
    case 'chev':
      body = <Path d="M6 9.5l6 6 6-6" {...line} strokeWidth={2} />;
      break;
    case 'more':
      body = [5, 12, 19].map((x) => <Circle key={x} cx={x} cy={12} r={1.8} fill={color} />);
      break;
    case 'heart':
      body = <Path d={HEART} {...line} />;
      break;
    case 'heartFull':
      body = <Path d={HEART} fill={color} />;
      break;
    case 'shuffle':
      body = <Path d="M16 4h4v4M4 19 20 4M20 16v4h-4M14.6 14.6 20 20M4 5l5 5" {...line} />;
      break;
    case 'repeat':
      body = <Path d={REPEAT} {...line} />;
      break;
    case 'repeatOne':
      body = (
        <>
          <Path d={REPEAT} {...line} />
          <Path d="M11 10.6l1.6-1.1v5" {...line} strokeWidth={1.6} />
        </>
      );
      break;
    case 'previous':
      body = <Path d="M5.5 5h2.3v14H5.5zM19.5 5.7v12.6a.7.7 0 0 1-1.1.6L9.6 12.6a.7.7 0 0 1 0-1.2l8.8-6.3a.7.7 0 0 1 1.1.6z" fill={color} />;
      break;
    case 'next':
      body = <Path d="M16.2 5h2.3v14h-2.3zM4.5 5.7v12.6a.7.7 0 0 0 1.1.6l8.8-6.3a.7.7 0 0 0 0-1.2L5.6 5.1a.7.7 0 0 0-1.1.6z" fill={color} />;
      break;
    case 'play':
      body = <Path d="M7.5 4.9v14.2a.8.8 0 0 0 1.2.7l11.4-7.1a.8.8 0 0 0 0-1.4L8.7 4.2a.8.8 0 0 0-1.2.7z" fill={color} />;
      break;
    case 'pause':
      body = (
        <>
          <Rect x={6.2} y={4.8} width={4} height={14.4} rx={1.1} fill={color} />
          <Rect x={13.8} y={4.8} width={4} height={14.4} rx={1.1} fill={color} />
        </>
      );
      break;
    case 'lyrics':
      body = (
        <>
          <Path d="M4 6h11M4 11h11M4 16h6M18.2 18.3V9.4l2.8-.9" {...line} />
          <Circle cx={16.4} cy={18.3} r={1.9} {...line} />
        </>
      );
      break;
    case 'moon':
      body = <Path d="M20 14.6A8 8 0 0 1 9.4 4a8 8 0 1 0 10.6 10.6z" {...line} />;
      break;
    case 'queue':
      body = (
        <>
          <Path d="M4 6h14M4 11h14M4 16h7" {...line} />
          <Path d="M15 14.1v5.8a.5.5 0 0 0 .8.4l4.1-2.9a.5.5 0 0 0 0-.8l-4.1-2.9a.5.5 0 0 0-.8.4z" fill={color} />
        </>
      );
      break;
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" pointerEvents="none">
      {body}
    </Svg>
  );
}

/** Play, pause, or a spinner while the song loads: the glyph inside a square sleeve button. */
export function PlayState({ isPlaying, isBuffering, size, color }: { isPlaying: boolean; isBuffering: boolean; size: number; color: string }) {
  if (isBuffering) {
    return <ActivityIndicator color={color} size={size > 24 ? 'large' : 'small'} />;
  }
  return <Glyph name={isPlaying ? 'pause' : 'play'} size={size} color={color} />;
}

/** The favourite heart in the edition's ink (Muse's FavoriteButton is always in the accent). Same store, same pop. */
export function Heart({ trackId, title, color, size = 25 }: { trackId: string; title: string; color: string; size?: number }) {
  const isFavorite = useIsFavorite(trackId);
  const scale = useSharedValue(1);
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={isFavorite ? `Remove ${title} from favorites` : `Add ${title} to favorites`}
      accessibilityState={{ selected: isFavorite }}
      feedback="none"
      hitSlop={10}
      pressRetentionOffset={16}
      onPressIn={() => scale.set(withSpring(0.88, PRESS_IN_SPRING))}
      onPressOut={() => scale.set(withSpring(1, PRESS_OUT_SPRING))}
      onPress={() => {
        if (!isFavorite) {
          scale.set(0.55);
          scale.set(withSpring(1, POP_SPRING));
        }
        toggleFavorite(trackId);
      }}
      style={styles.heart}
    >
      <Animated.View style={iconStyle}>
        <Glyph name={isFavorite ? 'heartFull' : 'heart'} size={size} color={color} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  heart: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
