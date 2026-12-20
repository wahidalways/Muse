import { memo, useCallback, useEffect, useRef, type ComponentProps, type ComponentRef, type RefObject } from 'react';
import { ActivityIndicator, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Pressable } from '../components/Pressable';
import { Glass } from '../components/Glass';
import { useGlassStyle } from '../theme/glassStyle';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { NO_RECT, SHEET_OPAQUE_AT, type PlayerTransition } from './playerTransition';
import { setPlayerWarm } from './playerWarm';
import type { MusicTrack } from '../types';
import { AlbumArtwork } from '../components/AlbumArtwork';
import { MiniPlayerProgress } from './progress';
import { PlaybackGlyph } from '../components/icons';
import { MarqueeText } from '../components/MarqueeText';
import { PressableScale } from '../components/PressableScale';
import { useTrackSwipe } from './useTrackSwipe';
import { useAppStyles } from '../theme/styles';
import { useBarMinimized } from '../motion/barScroll';
import { usePlaybackProgress } from '../playback/usePlayback';
import { formatTrackDuration } from '../utils/format';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
/** How often a lifted touch checks whether a drag still holds the player part-way open. */
const COOL_CHECK_MS = 400;
/** The cover's size and corners; the full player's morph starts from these. */
export const MINI_ART_SIZE = 48;
export const MINI_ART_RADIUS = 12;
/** The joined card's outer corners: the tab pill's own, so the two read as one piece. */
export const JOINED_RADIUS = 28;
/** Joined: the card's top shelf, where this player sits on the bar's glass (its seam line is the bar's). */
export const JOINED_MINI_HEIGHT = 68;
/** A floating card's corners, and the full player sheet's, which grows out of the card. */
export const CARD_RADIUS = 22;
/** Long enough for a card or pill to finish sliding in before it is measured. */
export const SETTLED_MS = 320;

export const MiniPlayer = memo(function MiniPlayer({
  track,
  isPlaying,
  isBuffering,
  error,
  onPrevious,
  onNext,
  trackAfterSkip,
  onTogglePlayback,
  onOpenPlayer,
  onOpenChange,
  onOpenMenu,
  isCovered,
  transition,
  blurTarget,
  joined = false,
}: {
  blurTarget: RefObject<ComponentRef<typeof View> | null>;
  /**
   * Joined: the top shelf of one glass card with the tabs (Settings › Appearance › Mini player).
   * The bar draws that glass and the progress seam, so this draws neither.
   */
  joined?: boolean;
  track: MusicTrack;
  isPlaying: boolean;
  /** Loading the song: the play button spins, so a tap never looks ignored. */
  isBuffering: boolean;
  /** Why the song cannot play, shown in place of the artist. Empty when fine. */
  error: string;
  onPrevious: () => void;
  onNext: () => void;
  /** The song a skip would land on, or null when Previous would restart. */
  trackAfterSkip: (direction: 1 | -1) => MusicTrack | null;
  onTogglePlayback: () => void;
  onOpenPlayer: () => void;
  /** A swipe up pulled the full player open. */
  onOpenChange: (open: boolean) => void;
  /** Long press: the song menu (add to playlist, go to album). */
  onOpenMenu: () => void;
  /** The full player is over it, so the title stops scrolling unseen. */
  isCovered: boolean;
  transition: PlayerTransition;
}) {
  const styles = useAppStyles();
  const swipe = useTrackSwipe({
    track,
    onNext,
    onPrevious,
    trackAfterSkip,
    openDrag: { transition, onOpenChange },
  });
  // Where the card and cover sit on screen, for the full player to grow out of.
  const cardRef = useRef<ComponentRef<typeof Animated.View>>(null);
  const artRef = useRef<ComponentRef<typeof Animated.View>>(null);
  // Only while fully closed: with the player open, the app behind is shrunk,
  // and a position read then would send the closing morph to the wrong spot.
  const measure = useCallback(() => {
    if (transition.progress.get() !== 0) {
      return;
    }
    cardRef.current?.measureInWindow((x, y, width, height) =>
      transition.miniCard.set({ x, y, width, height }),
    );
    artRef.current?.measureInWindow((x, y, width, height) =>
      transition.miniArt.set({ x, y, width, height }),
    );
  }, [transition]);
  // It hands over to the morphing sheet once the sheet is opaque over it.
  const handOffStyle = useAnimatedStyle(() => ({
    opacity: transition.progress.get() < SHEET_OPAQUE_AT ? 1 : 0,
  }));
  // Gone from the screen: the next open rises from the bottom edge instead.
  useEffect(
    () => () => {
      transition.miniCard.set(NO_RECT);
      transition.miniArt.set(NO_RECT);
    },
    [transition],
  );
  // The flying cover stands in for this one while the player is not closed,
  // so there is never a second cover on screen.
  const artStyle = useAnimatedStyle(() => ({
    opacity: transition.progress.get() > 0.001 ? 0 : 1,
  }));
  // Trails `track` during a song change, so the swap happens out of sight.
  const shown = swipe.shownTrack;
  const openPlayer = () => {
    measure();
    onOpenPlayer();
  };
  // A finger on the card: the closed player keeps its drawing, so the open that may follow does not record the whole
  // player in its first frame (playerWarm.ts). A tap opens after the finger lifts and a drag opens under it, so it
  // only turns off once nothing opened; an opened player turns it off when it closes.
  const coolTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warmUp = () => {
    if (coolTimer.current) {
      clearTimeout(coolTimer.current);
    }
    setPlayerWarm(true);
  };
  const coolDown = () => {
    const check = () => {
      if (transition.target.get() === 1) {
        return;
      }
      if (transition.progress.get() > 0) {
        coolTimer.current = setTimeout(check, COOL_CHECK_MS);
        return;
      }
      setPlayerWarm(false);
    };
    coolTimer.current = setTimeout(check, COOL_CHECK_MS);
  };
  useEffect(
    () => () => {
      if (coolTimer.current) {
        clearTimeout(coolTimer.current);
      }
    },
    [],
  );
  // Back from the shrunk bar, where the song sat in the bar itself: the
  // player must grow from (and close into) this card again.
  const isBarFolded = useBarMinimized();
  useEffect(() => {
    if (isBarFolded) {
      return;
    }
    // After it has slid back into place, so the spot is exact.
    const timer = setTimeout(measure, SETTLED_MS);
    return () => clearTimeout(timer);
  }, [isBarFolded, measure]);
  // Solid sits flush on the bar as one block; glass styles float as a card.
  const isSolid = useGlassStyle() === 'solid';
  const Shell = isSolid ? SolidShell : joined ? BareShell : Glass;
  return (
    <Animated.View ref={cardRef} onLayout={measure} collapsable={false} style={handOffStyle}>
    <Shell blurTarget={blurTarget} radius={CARD_RADIUS} style={[styles.miniPlayer, joined && joinedStyle]}>
      <View style={styles.miniPlayerTop}>
        <GestureDetector gesture={swipe.gesture}>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={`Open full music player for ${shown.title}${shown.artist ? ` by ${shown.artist}` : ''}`}
            onPress={openPlayer}
            onPressIn={warmUp}
            onPressOut={coolDown}
            onLongPress={onOpenMenu}
            style={[styles.miniPlayerInfo, swipe.style]}
          >
            <Animated.View ref={artRef} collapsable={false} style={artStyle}>
              <AlbumArtwork track={shown} size={MINI_ART_SIZE} radius={MINI_ART_RADIUS} />
            </Animated.View>
            <View style={styles.miniPlayerCopy}>
              {/* Long titles scroll instead of cutting off, which matters on
                  narrow phones with three buttons. The card's label reads it. */}
              <View importantForAccessibility="no-hide-descendants">
                <MarqueeText
                  text={shown.title}
                  style={styles.miniPlayerTitle}
                  // Also while a folded glass bar hides this card (HideWhenBarFolded).
                  paused={!isPlaying || isCovered || (isBarFolded && !isSolid)}
                  // Then "…": under the glass blur a scrolling title redraws the whole screen every frame.
                  passes={2}
                />
              </View>
              {error.length > 0 ? (
                <Text
                  numberOfLines={1}
                  accessibilityLiveRegion="polite"
                  style={[styles.miniPlayerHint, styles.miniPlayerError]}
                >
                  {error}
                </Text>
              ) : (
                <Text numberOfLines={1} style={styles.miniPlayerHint}>
                  {/* Local files often lack an artist; the album or folder says more than "Unknown". */}
                  {shown.artist || shown.albumArtist || shown.album || shown.folderTitle || 'Unknown artist'}
                </Text>
              )}
            </View>
          </AnimatedPressable>
        </GestureDetector>
        <View style={styles.miniPlayerControls}>
          {/* A plain glyph: the filled button belongs to the full player, so
              this card does not outshout the page under it. */}
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Previous song"
            onPress={() => swipe.skip(-1)}
            style={styles.miniPlayerSkipButton}
          >
            <PlaybackGlyph mode="previous" color="text" size={16} />
          </PressableScale>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={isPlaying ? 'Pause song' : 'Play song'}
            accessibilityState={{ busy: isBuffering }}
            onPress={onTogglePlayback}
            style={styles.miniPlayerButton}
          >
            {isBuffering ? (
              <ActivityIndicator color={styles.miniPlayerTitle.color} size="small" />
            ) : (
              <PlaybackGlyph mode={isPlaying ? 'pause' : 'play'} color="text" size={20} />
            )}
          </PressableScale>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Next song"
            onPress={() => swipe.skip(1)}
            style={styles.miniPlayerSkipButton}
          >
            <PlaybackGlyph mode="next" color="text" size={16} />
          </PressableScale>
        </View>
      </View>
      {!joined && (
        <MiniProgressLine
          fallbackDuration={track.duration}
          isPlaying={isPlaying}
          // Hidden under the player or the folded bar: steps once a second instead of every frame.
          live={!isCovered && !(isBarFolded && !isSolid)}
        />
      )}
    </Shell>
    </Animated.View>
  );
});

/**
 * A thin progress line along the card's bottom edge. The times live in the
 * full player; here they are only read out to screen readers. Its own
 * component: it re-renders every second, so the rest of the card does not.
 */
export function MiniProgressLine({
  fallbackDuration,
  isPlaying,
  live,
  trackStyle,
}: {
  fallbackDuration: number;
  isPlaying: boolean;
  live?: boolean;
  /** The unplayed part, over the default border color (the joined card's groove). */
  trackStyle?: StyleProp<ViewStyle>;
}) {
  const styles = useAppStyles();
  // Not live: covered by the full player (hidden from screen readers then) or folded away.
  const { currentTime, duration } = usePlaybackProgress(live !== false);
  const length = duration > 0 ? duration : fallbackDuration;
  const elapsed = Math.min(currentTime, length);
  const left = Math.max(0, length - elapsed);
  return (
    <View
      accessible
      accessibilityLabel={
        length > 0 ? `${formatTrackDuration(elapsed)} played, ${formatTrackDuration(left)} left` : 'Song position'
      }
      // Dimmed while paused, so paused reads at a glance, not only from the glyph.
      style={[styles.miniPlayerLine, !isPlaying && styles.miniPlayerLinePaused]}
    >
      <MiniPlayerProgress fallbackDuration={fallbackDuration} isPlaying={isPlaying} live={live} trackStyle={trackStyle} />
    </View>
  );
}

function SolidShell({ style, children }: Pick<ComponentProps<typeof Glass>, 'style' | 'children'>) {
  const styles = useAppStyles();
  return <View style={[style, styles.miniPlayerSolid]}>{children}</View>;
}

/** Joined: no glass of its own, it sits on the bar's. */
function BareShell({ style, children }: Pick<ComponentProps<typeof Glass>, 'style' | 'children'>) {
  return <View style={style}>{children}</View>;
}

/** A fixed height, so the bar's glass reaches exactly up to the top of it. */
const joinedStyle = { height: JOINED_MINI_HEIGHT, paddingTop: 8, paddingBottom: 12 } as const;
