import {
  memo,
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { ActivityIndicator, PixelRatio, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { ClipPath, Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  FadeOut,
  LayoutAnimationConfig,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { HideView } from '../../modules/muse-audio-metadata/views';
import { setBarMinimized, useBarMinimized, useDockHidden } from '../motion/barScroll';
import { usePreferences } from '../settings/preferences';
import type { MusicTrack, Tab } from '../types';
import { useAppStyles } from '../theme/styles';
import { EASE_OUT } from '../motion/motion';
import { hapticSelection } from '../utils/haptics';
import { whenLeftAlone } from '../utils/useBuiltInSteps';
import { AlbumArtwork } from './AlbumArtwork';
import { Glass, useGlassColors } from './Glass';
import { opticalSize, PlaybackGlyph } from './icons';
import { PressableScale } from './PressableScale';
import { JOINED_MINI_HEIGHT, JOINED_RADIUS, MINI_ART_RADIUS, MiniProgressLine, SETTLED_MS } from '../player/MiniPlayer';
import { SHEET_OPAQUE_AT, type PlayerTransition } from '../player/playerTransition';
import { useTrackSwipe } from '../player/useTrackSwipe';
import { SearchInput } from './SearchInput';

type IconName = ComponentProps<typeof Ionicons>['name'];
type BlurTarget = RefObject<ComponentRef<typeof View> | null>;
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const AnimatedHideView = Animated.createAnimatedComponent(HideView);

/**
 * Each glyph names a place, not an action: Library is your songs,
 * Collections the ways your songs are grouped (playlists, favorites,
 * albums, artists, smart lists). Outline at rest; the selected tab fills
 * in and takes the accent, on the glass bar and Solid alike. The Collections tab's id stays 'more', so saved
 * start-tab choices keep working; so does Home's ('home'). Equalizer lives in Settings.
 */
export const TABS: { id: Tab; label: string; icon: IconName; iconSelected: IconName }[] = [
  { id: 'home', label: 'Home', icon: 'home-outline', iconSelected: 'home' },
  { id: 'library', label: 'Library', icon: 'musical-notes-outline', iconSelected: 'musical-notes' },
  { id: 'more', label: 'Collections', icon: 'albums-outline', iconSelected: 'albums' },
  { id: 'settings', label: 'Settings', icon: 'settings-outline', iconSelected: 'settings' },
];

/** A soft spring, so the pill glides and settles like a drop of liquid. */
const CAPSULE_SPRING = { damping: 18, stiffness: 200, mass: 0.8 };
/** The pill's place before the row is measured. */
const NOT_PLACED = -1000;
/** Quick and a little bouncy: the lens popping up under the finger. */
const LENS_POP_SPRING = { damping: 14, stiffness: 320, mass: 0.6 };
/** Close behind the finger without lag. */
const FOLLOW_SPRING = { damping: 26, stiffness: 520, mass: 0.5 };
/** The search glyph: no label under it, so a touch smaller than the tab icons. */
const SEARCH_GLYPH = 22;
/** The cover in the shrunk bar's song. */
const SONG_ART = 40;
/** Glass circles pop in and out from this size; uniform scale keeps them round. */
const SHRUNK = 0.6;
const POP_IN_SPRING = { damping: 15, stiffness: 260, mass: 0.7 };
const SLIDE_SPRING = { damping: 20, stiffness: 230, mass: 0.8 };

// Swaps in the bar move only transform and opacity, the fast path that never
// waits on React. (A glass size change rebuilds its blur every frame.)
/** How each form of the bar comes (`here`) and goes: see BarForm. The whole bar rises in and sinks away. */
const RISE = (here: boolean) => {
  'worklet';
  return {
    opacity: withTiming(here ? 1 : 0, { duration: here ? 240 : 160 }),
    transform: [
      {
        translateY: here
          ? withTiming(0, { duration: 300, easing: EASE_OUT })
          : withSequence(withTiming(6, { duration: 200, easing: EASE_OUT }), withTiming(10, { duration: 0 })),
      },
    ],
  };
};
/** The folded bar's glass circles pop in and out. */
const POP = (here: boolean) => {
  'worklet';
  return {
    opacity: withTiming(here ? 1 : 0, { duration: here ? 140 : 120 }),
    transform: [{ scale: here ? withSpring(1, POP_IN_SPRING) : withTiming(SHRUNK, { duration: 140, easing: EASE_OUT }) }],
  };
};
/** The song joins the folded bar from beside the tab circle, and fades where it is. */
const JOIN = (here: boolean) => {
  'worklet';
  return {
    opacity: withTiming(here ? 1 : 0, here ? { duration: 160 } : { duration: 120, easing: EASE_OUT }),
    transform: [{ translateX: here ? withSpring(0, SLIDE_SPRING) : withDelay(120, withTiming(-20, { duration: 0 })) }],
  };
};
/** Search, and a song starting or ending, cross-fade one fixed layout into the next, with a small rise. */
const LAYOUT_IN = () => {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ translateY: 10 }] },
    animations: {
      opacity: withTiming(1, { duration: 240 }),
      transform: [{ translateY: withTiming(0, { duration: 300, easing: EASE_OUT }) }],
    },
  };
};
const LAYOUT_OUT = () => {
  'worklet';
  return {
    initialValues: { opacity: 1, transform: [{ translateY: 0 }] },
    animations: {
      opacity: withTiming(0, { duration: 160 }),
      transform: [{ translateY: withTiming(6, { duration: 200, easing: EASE_OUT }) }],
    },
  };
};
/** Text and caret appear once the field has mostly faded in. */
const FIELD_CONTENT_IN = FadeIn.delay(110).duration(160).easing(EASE_OUT);
/** Tab icons: a quick sink under the finger, a soft bounce back. */
const PRESSED_SCALE = 0.86;
const PRESS_SPRING = { damping: 20, stiffness: 500, mass: 0.5 };
const POP_SPRING = { damping: 9, stiffness: 260, mass: 0.6 };
const SWAP_IN = FadeIn.duration(180).easing(EASE_OUT);
const SWAP_OUT = FadeOut.duration(120).easing(EASE_OUT);

/** Every round glass piece and the bar share this height. */
const SLOT = 56;
const GAP = 8;
const SIDE = 14;
/** The pill's inner padding around the tab row; the joined card's is a touch more. */
const PILL_PAD = 3;
const JOINED_PAD = 4;
const ROW_HEIGHT = SLOT - PILL_PAD * 2;
/** The pill under the tab glyph at a capsule's end, while pressed. */
const END_PILL = 46;
/** The pressed lens: a droplet wider than a tab and taller than the row. */
const LENS_WIDE = 1.4;
const LENS_HEIGHT = 70;
/** It pops up from this size, and shrinks to the other as it fades on release. */
const LENS_FROM = 0.72;
const LENS_GONE = 0.8;
/** The folded form is built this long after the bar, unseen: on Home past its entrance (about 1.65 s), elsewhere once the page has its rows. */
const foldAheadMs = (tab: Tab) => (tab === 'home' ? 1700 : 700);
/** How much the icon right under the lens grows; less the farther it is. */
const MAGNIFY = 0.3;

type NowPlaying = {
  track: MusicTrack;
  isPlaying: boolean;
  isBuffering: boolean;
  onTogglePlayback: () => void;
  onNext: () => void;
  onPrevious: () => void;
  /** The song a skip would land on, or null when Previous would restart. */
  trackAfterSkip: (direction: 1 | -1) => MusicTrack | null;
  onOpenPlayer: () => void;
  /** A swipe up pulled the full player open (or let it go). */
  onOpenChange: (open: boolean) => void;
  /** The mini <-> full player morph, which this song in the bar takes part in. */
  transition: PlayerTransition;
  /** The full player covers the bar: the progress line rests instead of gliding unseen. */
  isCovered: boolean;
};

type BarProps = {
  activeTab: Tab;
  onSelectTab: (tab: Tab) => void;
  onSearch: () => void;
  blurTarget: BlurTarget;
  /** The tabs turn into a search field, and search into a way out. */
  isSearching: boolean;
  query: string;
  onChangeQuery: (text: string) => void;
  onCloseSearch: () => void;
  /** The phone's navigation bar height, which the bar pads below itself. */
  bottomInset: number;
  /** The song in the mini player, which joins the shrunk bar's row. */
  nowPlaying: NowPlaying | null;
  /** The mini player sits on the bar's glass as one card: the bar draws that card. */
  joined?: boolean;
};

/** Frosted and Full blur float as glass; Solid is a classic bar on the edge. */
export const BottomTabs = memo(function BottomTabs(props: BarProps) {
  const glass = useGlassColors();
  return glass.style === 'solid' ? <SolidBar {...props} /> : <GlassBar {...props} />;
});

/** Equalizer lives in Settings, so Settings stays lit while it is open. */
const shownTabFor = (activeTab: Tab) => (activeTab === 'equalizer' ? 'settings' : activeTab);

const clamp = (value: number, low: number, high: number) => {
  'worklet';
  return Math.min(high, Math.max(low, value));
};

// ---------- Solid: one opaque bar, Android style ----------

function SolidBar({
  activeTab,
  onSelectTab,
  onSearch,
  isSearching,
  query,
  onChangeQuery,
  onCloseSearch,
  bottomInset,
}: BarProps) {
  const styles = useAppStyles();
  const shownTab = shownTabFor(activeTab);

  return (
    <View style={[styles.solidBar, { paddingBottom: bottomInset }]}>
      {isSearching ? (
        <Animated.View key="field" entering={SWAP_IN} exiting={SWAP_OUT} style={styles.solidSearchRow}>
          <View style={[styles.searchPill, styles.dockSlot]}>
            <SearchInput query={query} onChangeQuery={onChangeQuery} autoFocus />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close search"
            onPress={onCloseSearch}
            style={styles.solidSearchCancel}
          >
            <Text style={styles.solidSearchCancelText}>Cancel</Text>
          </Pressable>
        </Animated.View>
      ) : (
        <Animated.View
          key="tabs"
          entering={SWAP_IN}
          exiting={SWAP_OUT}
          accessibilityRole="tablist"
          style={styles.solidTabRow}
        >
          {TABS.map((tab) => (
            <SolidItem
              key={tab.id}
              label={tab.label}
              icon={tab.icon}
              iconSelected={tab.iconSelected}
              selected={tab.id === shownTab}
              role="tab"
              onPress={() => onSelectTab(tab.id)}
            />
          ))}
          <SolidItem
            label="Search"
            icon="search"
            iconSelected="search"
            selected={false}
            role="button"
            onPress={onSearch}
          />
        </Animated.View>
      )}
    </View>
  );
}

function SolidItem({
  label,
  icon,
  iconSelected,
  selected,
  role,
  onPress,
}: {
  label: string;
  icon: IconName;
  iconSelected: IconName;
  selected: boolean;
  role: 'tab' | 'button';
  onPress: () => void;
}) {
  const styles = useAppStyles();
  // No pill behind the icon: the filled glyph and accent color mark the tab.
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={role === 'tab' ? { selected } : undefined}
      onPress={onPress}
      style={styles.solidItem}
    >
      <View style={styles.solidIconWrap}>
        <TabGlyph
          name={selected ? iconSelected : icon}
          size={opticalSize(selected ? iconSelected : icon, 24)}
          style={[styles.solidIcon, selected && styles.solidIconActive]}
        />
      </View>
      <Text numberOfLines={1} style={[styles.solidLabel, selected && styles.solidLabelActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

// ---------- Frosted and Full blur: floating glass ----------

/**
 * Fixed layouts, cross-faded when the bar changes. (Resizing glass on every
 * frame made Android rebuild its blur every frame, which was slow.) Each is
 * as few pieces of glass as it can be, so as few blurs:
 * - at rest: the tab pill, with Search as its fifth item or a circle beside it.
 *   Joined, one card: the mini player sits on its top shelf, the song's
 *   progress is the seam, the tabs below;
 * - scrolled down: the current tab's circle, the playing song, a search circle;
 * - searching: one capsule, the current tab (tap to leave) and the field.
 */
function GlassBar({
  activeTab,
  onSelectTab,
  onSearch,
  blurTarget,
  isSearching,
  query,
  onChangeQuery,
  onCloseSearch,
  bottomInset,
  nowPlaying,
  joined = false,
}: BarProps) {
  const styles = useAppStyles();
  // Read here, not in the app root, so a fold redraws only the bar.
  const minimized = useBarMinimized() && !isSearching;
  const [foldBuilt, setFoldBuilt] = useState(false);
  if (minimized && !foldBuilt) {
    setFoldBuilt(true);
  }
  useEffect(
    () => (foldBuilt ? undefined : whenLeftAlone(() => setFoldBuilt(true), foldAheadMs(activeTab))),
    [foldBuilt, activeTab],
  );
  const tab = TABS.find((item) => item.id === shownTabFor(activeTab)) ?? TABS[0];
  // Joined keeps Search in the tab row; Floating keeps the round button beside it, as before.
  // Read from the setting, so Search never moves when a song starts or stops.
  const searchInRow = usePreferences().miniDock === 'joined';
  const unfoldLabel = `Show all tabs, now on ${tab.label}`;
  const isOpen = !minimized && !isSearching;

  return (
    <View style={[localStyles.dock, { paddingBottom: 10 + bottomInset }]}>
      <View style={localStyles.slot}>
        <View {...reachable(isOpen)} style={localStyles.layout}>
          <BarForm shown={isOpen} move={RISE} style={StyleSheet.absoluteFill}>
            {/* The form's own rise is enough when it first shows. */}
            <LayoutAnimationConfig skipEntering>
              {joined && nowPlaying ? (
                <Animated.View key="joined" entering={LAYOUT_IN} exiting={LAYOUT_OUT} style={localStyles.layout}>
                  {/* Reaches up behind the mini player, which sits on it as the card's top shelf. */}
                  <Glass blurTarget={blurTarget} radius={JOINED_RADIUS} style={localStyles.slab}>
                    <SeamLine track={nowPlaying.track} isPlaying={nowPlaying.isPlaying} live={isOpen && !nowPlaying.isCovered} />
                    <TabPill activeTab={activeTab} onSelectTab={onSelectTab} onSearch={onSearch} />
                  </Glass>
                </Animated.View>
              ) : (
                <Animated.View key="full" entering={LAYOUT_IN} exiting={LAYOUT_OUT} style={localStyles.layout}>
                  <Glass blurTarget={blurTarget} radius={SLOT / 2} style={localStyles.pill}>
                    <TabPill activeTab={activeTab} onSelectTab={onSelectTab} onSearch={searchInRow ? onSearch : null} />
                  </Glass>
                  {!searchInRow && <View style={localStyles.searchSpace} />}
                </Animated.View>
              )}
            </LayoutAnimationConfig>
          </BarForm>
        </View>
        {foldBuilt && (
          // Three pieces with the page between them: the tab's circle, the song, the search circle.
          <View {...reachable(minimized)} style={localStyles.layout}>
            <BarForm shown={minimized} move={POP}>
              <Glass blurTarget={blurTarget} radius={SLOT / 2} style={styles.bottomSearch}>
                <TabEnd tab={tab} label={unfoldLabel} onPress={unfoldBar} />
              </Glass>
            </BarForm>
            {nowPlaying ? (
              <BarForm shown={minimized} move={JOIN} style={localStyles.songPill}>
                <Glass blurTarget={blurTarget} radius={SLOT / 2} style={localStyles.songPill}>
                  <SongInBar {...nowPlaying} isShown={minimized} />
                </Glass>
              </BarForm>
            ) : (
              <View style={localStyles.songPill} />
            )}
            <View style={localStyles.searchSpace} />
          </View>
        )}
        {(foldBuilt || !searchInRow) && (
          <View {...reachable(!isSearching && (minimized || !searchInRow))} style={localStyles.searchCircle}>
            <BarForm shown={!isSearching && (minimized || !searchInRow)} move={POP}>
              <Glass blurTarget={blurTarget} radius={SLOT / 2} style={styles.bottomSearch}>
                <SearchEnd onSearch={onSearch} />
              </Glass>
            </BarForm>
          </View>
        )}
        {isSearching && (
          <Animated.View key="search" entering={LAYOUT_IN} exiting={LAYOUT_OUT} style={localStyles.layout}>
            <Glass blurTarget={blurTarget} radius={SLOT / 2} style={localStyles.capsule}>
              <TabEnd tab={tab} label="Close search" onPress={onCloseSearch} />
              <Divider />
              <Animated.View entering={FIELD_CONTENT_IN} style={styles.searchFieldRow}>
                <SearchInput query={query} onChangeQuery={onChangeQuery} autoFocus />
              </Animated.View>
              <Divider />
              {/* Said in words, as on the solid bar: the tab icon at the start also leaves, but nothing says so. */}
              <Animated.View entering={FIELD_CONTENT_IN} style={localStyles.cancelEnd}>
                <Pressable accessibilityRole="button" accessibilityLabel="Close search" onPress={onCloseSearch} style={localStyles.cancelPress}>
                  <Text style={styles.solidSearchCancelText}>Cancel</Text>
                </Pressable>
              </Animated.View>
            </Glass>
          </Animated.View>
        )}
      </View>
    </View>
  );
}

/**
 * One form of the bar: all its tabs, or a piece of the folded one. Each stays built while another shows. Built anew
 * at every turn of a scroll, the next form was one 20 to 25 ms frame under the finger. Away, it is see-through and out
 * of the drawing (HideView). It starts away, so a form built where it shows still plays its way in.
 */
function BarForm({
  shown,
  move,
  style,
  children,
}: {
  shown: boolean;
  move: typeof RISE | typeof POP | typeof JOIN;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const here = useSharedValue(false);
  // In the commit itself, as TabLayer does: a plain effect let the way in start that much later.
  useLayoutEffect(() => {
    here.set(shown);
  }, [here, shown]);
  const moving = useAnimatedStyle(() => move(here.get()));
  return (
    <AnimatedHideView hidden={false} hideAtZeroAlpha clip={false} style={[style, moving]}>
      {children}
    </AnimatedHideView>
  );
}

/**
 * A form that is away takes no touches and is not read out. Never collapsed: React Native drops a plain view while it
 * takes touches and makes it when it does not, and each time moved the whole form over, which then was drawn again.
 */
const reachable = (shown: boolean) =>
  ({
    collapsable: false,
    pointerEvents: shown ? 'auto' : 'none',
    importantForAccessibility: shown ? 'auto' : 'no-hide-descendants',
    accessibilityElementsHidden: !shown,
  }) as const;

const unfoldBar = () => setBarMinimized(false);

/**
 * The current tab at a capsule's start: tap to unfold the bar or to leave
 * search. Only the accent icon at rest: it is the one tab shown, so a
 * "selected" pill under it would only add a layer. The pill shows while
 * pressed, as touch feedback.
 */
function TabEnd({ tab, label, onPress }: { tab: (typeof TABS)[number]; label: string; onPress: () => void }) {
  const styles = useAppStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={localStyles.end}>
      {({ pressed }) => (
        <>
          <PressPill pressed={pressed} />
          <PressScale pressed={pressed}>
            <TabGlyph
              name={tab.iconSelected}
              size={opticalSize(tab.iconSelected, 24)}
              style={styles.bottomTabIconActive}
            />
          </PressScale>
        </>
      )}
    </Pressable>
  );
}

function SearchEnd({ onSearch }: { onSearch: () => void }) {
  const styles = useAppStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Search your music" onPress={onSearch} style={localStyles.end}>
      {({ pressed }) => (
        <PressScale pressed={pressed}>
          <Ionicons
            accessible={false}
            name="search"
            size={opticalSize('search', SEARCH_GLYPH)}
            style={styles.bottomTabIcon}
          />
        </PressScale>
      )}
    </Pressable>
  );
}

/** A thin line engraved in the glass between a capsule's parts: a groove with a light edge beside it. */
function Divider() {
  const glass = useGlassColors();
  return <View style={[localStyles.divider, { borderLeftColor: glass.groove, borderRightColor: glass.grooveHi }]} />;
}

/** Joined: the song's progress is the seam between the card's two shelves, engraved like the dividers. */
function SeamLine({ track, isPlaying, live }: Pick<NowPlaying, 'track' | 'isPlaying'> & { live: boolean }) {
  const glass = useGlassColors();
  return (
    <View pointerEvents="box-none" style={localStyles.seam}>
      <View style={[localStyles.seamEdge, { backgroundColor: glass.grooveHi }]} />
      <MiniProgressLine
        fallbackDuration={track.duration}
        isPlaying={isPlaying}
        live={live}
        trackStyle={{ backgroundColor: glass.groove }}
      />
    </View>
  );
}

/** The selected pill under the finger: quick in, a soft fade out on release. Opacity only. */
function PressPill({ pressed }: { pressed: boolean }) {
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.set(withTiming(pressed ? 1 : 0, { duration: pressed ? 90 : 220 }));
  }, [pressed, shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.get() }));
  return (
    <Animated.View pointerEvents="none" style={[localStyles.endPill, style]}>
      <SelectedPill width={END_PILL} height={END_PILL} />
    </Animated.View>
  );
}

/** Sinks a little under the finger and springs back. Scale only. */
function PressScale({ pressed, children }: { pressed: boolean; children: ReactNode }) {
  const scale = useSharedValue(1);
  useEffect(() => {
    scale.set(withSpring(pressed ? PRESSED_SCALE : 1, pressed ? PRESS_SPRING : POP_SPRING));
  }, [pressed, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/**
 * Down to whole screen pixels. An SVG is cut to its view's pixels, so a
 * fractional size (75 dp is 196.9 px) loses the outline's last sliver on the right.
 */
const wholePixels = (size: number) => Math.floor(size * PixelRatio.get()) / PixelRatio.get();

/** A rounded rectangle as an SVG path, for the pill's and lens's offset copies. */
const roundRect = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}` +
  `H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;

/**
 * The selected tab's pill: white with a 1 dp top rim in Light; in Dark, a
 * faint body lit the way the lens is. A static drawing that only ever moves
 * by transform, so it costs nothing per frame.
 */
function SelectedPill(size: { width: number; height: number }) {
  const glass = useGlassColors();
  const width = wholePixels(size.width);
  const height = wholePixels(size.height);
  const r = height / 2;
  const shape = roundRect(0, 0, width, height, r);
  return (
    <View style={[localStyles.shadowShape, { width, height, borderRadius: r, boxShadow: glass.pillShadow }]}>
      <Svg width={width} height={height} style={localStyles.shadowDrawing}>
        <Defs>
          <LinearGradient id="pill" x1="0" y1="0" x2="0" y2="1">
            {glass.pill.map(([color, alpha], at) => (
              <Stop key={at} offset={at / 2} stopColor={color} stopOpacity={alpha} />
            ))}
          </LinearGradient>
          <ClipPath id="pillShape">
            <Path d={shape} />
          </ClipPath>
        </Defs>
        <Path d={shape} fill="url(#pill)" />
        {glass.pillLens ? (
          lensLight(width, height, glass.pillLens)
        ) : (
          <>
            {/* The pill minus itself 1 dp lower: a crescent along the top. */}
            <Path
              d={shape + roundRect(0, 1, width, height, r)}
              fill={glass.pillRim}
              fillRule="evenodd"
              clipPath="url(#pillShape)"
            />
            <Path
              d={roundRect(0.5, 0.5, width - 1, height - 1, r - 0.5)}
              fill="none"
              stroke={glass.pillEdge}
              strokeWidth={1}
            />
          </>
        )}
      </Svg>
    </View>
  );
}

/**
 * The lens's light: a highlight inside the top, a caustic inside the bottom,
 * and a line that is bright along the top and bottom and fades at the sides,
 * the way a curved drop catches light. Shared by the lens and the Dark pill.
 */
function lensLight(
  width: number,
  height: number,
  lens: { spec: number; caustic: number; line: number; line2: number; edge: string },
) {
  const r = height / 2;
  const inset = (by: number, dy = 0) => roundRect(by, by + dy, width - by * 2, height - by * 2, r - by);
  return (
    <>
      <Defs>
        <LinearGradient id="light" x1="0" y1="0" x2="0" y2={height} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={lens.spec} />
          <Stop offset="0.22" stopColor="#FFFFFF" stopOpacity={0} />
          <Stop offset="0.78" stopColor="#FFFFFF" stopOpacity={0} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={lens.caustic} />
        </LinearGradient>
        <LinearGradient id="line" x1="0" y1="0" x2="0" y2={height} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={lens.line} />
          <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={lens.line2} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={lens.line} />
        </LinearGradient>
        <ClipPath id="drop">
          <Path d={inset(0)} />
        </ClipPath>
      </Defs>
      <G clipPath="url(#drop)">
        <Path d={inset(1.5) + inset(1.5, 4)} fill="url(#light)" fillRule="evenodd" />
        <Path d={inset(1.5, -4) + inset(1.5)} fill="url(#light)" fillRule="evenodd" opacity={0.8} />
      </G>
      <Path d={inset(1.25)} fill="none" stroke="url(#line)" strokeWidth={1.5} />
      <Path d={inset(0.25)} fill="none" stroke={lens.edge} strokeWidth={0.5} />
    </>
  );
}

/**
 * The pressed lens: a clear droplet with a thin bright edge, a soft band
 * where its edge bends the light, a highlight along the top and a caustic
 * along the bottom. In Dark its body stays fainter than the pill's. No blur,
 * and drawn once: it pops, moves and stretches by transform only.
 */
function LensDrop(size: { width: number; height: number }) {
  const lens = useGlassColors().lens;
  const width = wholePixels(size.width);
  const height = wholePixels(size.height);
  const r = height / 2;
  return (
    <View style={[localStyles.shadowShape, { width, height, borderRadius: r, boxShadow: lens.shadow }]}>
      <Svg width={width} height={height} style={localStyles.shadowDrawing}>
        <Path d={roundRect(0, 0, width, height, r)} fill={lens.fill} />
        {/* The band where the edge bends the light: a 7 dp stroke that ends at the edge. */}
        <Path d={roundRect(3.5, 3.5, width - 7, height - 7, r - 3.5)} fill="none" stroke={lens.band} strokeWidth={7} />
        {lensLight(width, height, lens)}
      </Svg>
    </View>
  );
}

/**
 * The mini player inside the shrunk bar: cover, title and artist, play or
 * pause, next, and the progress line. While it shows, it is where the full
 * player grows from and closes back into, so it reports its place the same
 * way the floating card does (`transition.miniCard` / `miniArt`).
 */
function SongInBar({
  track,
  isPlaying,
  isBuffering,
  onTogglePlayback,
  onNext,
  onPrevious,
  trackAfterSkip,
  onOpenPlayer,
  onOpenChange,
  transition,
  isCovered,
  isShown,
}: NowPlaying & { isShown: boolean }) {
  const styles = useAppStyles();
  // The floating card's swipes: sideways to skip, up to pull the player out.
  const swipe = useTrackSwipe({
    track,
    onNext,
    onPrevious,
    trackAfterSkip,
    openDrag: { transition, onOpenChange },
  });
  // Trails `track` during a song change, so the swap happens out of sight.
  const shown = swipe.shownTrack;
  const cardRef = useRef<ComponentRef<typeof Animated.View>>(null);
  const artRef = useRef<ComponentRef<typeof Animated.View>>(null);
  // Only while the player is closed: with it open the app behind is shrunk.
  const measure = useCallback(() => {
    if (transition.progress.get() !== 0) {
      return;
    }
    cardRef.current?.measureInWindow((x, y, width, height) => transition.miniCard.set({ x, y, width, height }));
    artRef.current?.measureInWindow((x, y, width, height) => transition.miniArt.set({ x, y, width, height }));
  }, [transition]);
  // Hands over to the player sheet as it opens, as the floating card does,
  // and hides its cover while the big one is in flight.
  const handOffStyle = useAnimatedStyle(() => ({
    opacity: transition.progress.get() < SHEET_OPAQUE_AT ? 1 : 0,
  }));
  // Minimal type flies no cover, so this one stays.
  const fliesCover = usePreferences().playerSkin !== 'minimal';
  const artStyle = useAnimatedStyle(() => ({ opacity: fliesCover && transition.progress.get() > 0.001 ? 0 : 1 }));
  // Once it has slid in, it is the spot the player opens from and closes into,
  // even when the player is opened from elsewhere (a Home card).
  useEffect(() => {
    if (!isShown) {
      return;
    }
    const timer = setTimeout(measure, SETTLED_MS);
    return () => clearTimeout(timer);
  }, [isShown, measure]);
  const artist = shown.artist || shown.albumArtist || shown.album || shown.folderTitle || 'Unknown artist';
  return (
    <Animated.View ref={cardRef} collapsable={false} style={[localStyles.songRoot, handOffStyle]}>
      <View style={localStyles.song}>
        <GestureDetector gesture={swipe.gesture}>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={`Open full music player for ${shown.title} by ${artist}`}
            accessibilityHint="Swipe left or right to change the song"
            onPress={() => {
              measure();
              onOpenPlayer();
            }}
            style={[localStyles.songInfo, swipe.style]}
          >
            {/* Same corners as the floating card's cover, so the flying cover lands exactly. */}
            <Animated.View ref={artRef} collapsable={false} style={artStyle}>
              <AlbumArtwork track={shown} size={SONG_ART} radius={MINI_ART_RADIUS} />
            </Animated.View>
            <View style={localStyles.songCopy}>
              <Text numberOfLines={1} style={[styles.miniPlayerTitle, localStyles.songTitle]}>
                {shown.title}
              </Text>
              <Text numberOfLines={1} style={[styles.miniPlayerHint, localStyles.songArtist]}>
                {artist}
              </Text>
            </View>
          </AnimatedPressable>
        </GestureDetector>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? 'Pause song' : 'Play song'}
          accessibilityState={{ busy: isBuffering }}
          onPress={onTogglePlayback}
          style={localStyles.songButton}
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
          // Through the swipe, so a tap slides the song out like a swipe does.
          onPress={() => swipe.skip(1)}
          style={localStyles.songButton}
        >
          <PlaybackGlyph mode="next" color="text" size={16} />
        </PressableScale>
      </View>
      <MiniProgressLine fallbackDuration={track.duration} isPlaying={isPlaying} live={isShown && !isCovered} />
    </Animated.View>
  );
}

/**
 * The tab row. A tap is a plain press: the selected pill glides to the new tab.
 * Dragging sideways pops a clear lens up under the icons: it follows the
 * finger, stretches a little with speed and swells the icons near it, while
 * the pill steps aside. Let go to open the tab under it; the pill glides
 * there from where you let go. The lens and pill are static drawings that
 * move by transform and opacity only.
 */
function TabPillBase({
  activeTab,
  onSelectTab,
  onSearch,
}: {
  activeTab: Tab;
  onSelectTab: (tab: Tab) => void;
  /** Search as the row's fifth item; null when it is the round button beside the pill. */
  onSearch: (() => void) | null;
}) {
  const styles = useAppStyles();
  const shownTab = shownTabFor(activeTab);
  const index = Math.max(0, TABS.findIndex((item) => item.id === shownTab));
  const [rowWidth, setRowWidth] = useState(0);
  const tabWidth = rowWidth / TABS.length;
  const lensWidth = Math.round(tabWidth * LENS_WIDE);

  /** Left edge of the pill. While dragging, half a tab left of the finger. Its spring swings a little past Home, below 0. */
  const capsuleX = useSharedValue(NOT_PLACED);
  /** The lens: 0 gone, 1 up. The pill fades the other way. */
  const lensShown = useSharedValue(0);
  const lensScale = useSharedValue(LENS_FROM);
  /** How far the lens stretches with the finger's speed. */
  const stretch = useSharedValue(0);
  const dragging = useSharedValue(false);
  const under = useSharedValue(index);
  /** The tab under the lens while dragging, lit in place of the open one. */
  const [lensTab, setLensTab] = useState<number | null>(null);

  /** Where the pill was last sent, so the same target is never restarted. */
  const placed = useRef<number | null>(null);
  // Called straight from a tap, so the pill glides on the UI thread at
  // once, while the new page is still rendering, instead of waiting for it.
  const moveCapsule = useCallback(
    (next: number) => {
      const target = next * tabWidth;
      if (tabWidth === 0 || target === placed.current) {
        return;
      }
      // The first placement jumps, so nothing slides in on launch.
      capsuleX.set(placed.current === null ? target : withSpring(target, CAPSULE_SPRING));
      placed.current = target;
    },
    [capsuleX, tabWidth],
  );
  // Page swipes and other tab changes that did not come from a tap.
  useEffect(() => {
    if (!dragging.get()) {
      moveCapsule(index);
    }
  }, [dragging, index, moveCapsule]);

  // The tapped tab lights at once; the new page renders as a transition
  // right after, so the bar never waits for the page. Forgotten as soon as
  // the real tab changes, so no effect is needed to clear it.
  const [pending, setPending] = useState<{ from: number; to: number } | null>(null);
  if (pending && pending.from !== index) {
    // Kept, it lit the tapped tab again once Back or a swipe returned to the page it was tapped on.
    setPending(null);
  }
  const litIndex = lensTab ?? pending?.to ?? index;
  const select = useCallback(
    (next: number) => {
      setPending({ from: index, to: next });
      startTransition(() => onSelectTab(TABS[next].id));
    },
    [index, onSelectTab],
  );
  // After a drag the pill already glides to `next` on the UI thread. -1: the
  // drag was cancelled, so it glides back to the open tab.
  const endDrag = useCallback(
    (next: number) => {
      setLensTab(null);
      if (next < 0) {
        placed.current = index * tabWidth;
        capsuleX.set(withSpring(placed.current, CAPSULE_SPRING));
        return;
      }
      placed.current = next * tabWidth;
      select(next);
    },
    [capsuleX, index, select, tabWidth],
  );
  const follow = (x: number) => {
    'worklet';
    capsuleX.set(withSpring(clamp(x - tabWidth / 2, 0, rowWidth - tabWidth), FOLLOW_SPRING));
    const next = clamp(Math.floor(x / tabWidth), 0, TABS.length - 1);
    if (next === under.get()) {
      return false;
    }
    under.set(next);
    scheduleOnRN(setLensTab, next);
    return true;
  };
  // Only a real sideways drag starts it, so taps stay plain presses.
  const lens = usePanGesture({
    enabled: tabWidth > 0,
    // Wide enough that a slightly sliding tap stays a tap.
    activeOffsetX: [-14, 14],
    onActivate: (event) => {
      'worklet';
      dragging.set(true);
      lensShown.set(withTiming(1, { duration: 130 }));
      lensScale.set(LENS_FROM);
      lensScale.set(withSpring(1, LENS_POP_SPRING));
      under.set(-1);
      follow(event.x);
    },
    onUpdate: (event) => {
      'worklet';
      stretch.set(Math.min(Math.abs(event.velocityX) / 2400, 0.1));
      if (follow(event.x)) {
        scheduleOnRN(hapticSelection);
      }
    },
    onDeactivate: (event) => {
      'worklet';
      dragging.set(false);
      const next = event.canceled ? -1 : under.get();
      lensShown.set(withTiming(0, { duration: 200 }));
      lensScale.set(withTiming(LENS_GONE, { duration: 240, easing: EASE_OUT }));
      stretch.set(withTiming(0, { duration: 200 }));
      if (next >= 0) {
        capsuleX.set(withSpring(next * tabWidth, CAPSULE_SPRING));
      }
      scheduleOnRN(endDrag, next);
    },
  });

  // Smoothness rule: anything that moves on a tab change animates only
  // transform and opacity. Those reach the screen straight from the UI
  // thread (ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS in package.json), while
  // size or position props wait behind React drawing the new page, which
  // made the pill jump instead of glide.
  const capsuleStyle = useAnimatedStyle(() => ({
    // Not before it is placed: a row built anew (search closed) showed it on Home for a frame.
    opacity: capsuleX.get() === NOT_PLACED ? 0 : 1 - lensShown.get(),
    transform: [{ translateX: Math.max(0, capsuleX.get()) }],
  }));
  // The tabs swell only under the lens: a pill gliding on its own leaves them still.
  const lensX = useDerivedValue(() => (lensShown.get() === 0 ? -1 : capsuleX.get()));
  const lensStyle = useAnimatedStyle(() => {
    const scale = lensScale.get();
    const speed = stretch.get();
    return {
      opacity: lensShown.get(),
      transform: [
        { translateX: Math.max(0, capsuleX.get()) + tabWidth / 2 - lensWidth / 2 },
        { scaleX: scale * (1 + speed) },
        { scaleY: scale * (1 - speed * 0.6) },
      ],
    };
  });

  return (
    <View style={localStyles.pillRow}>
      {/* The four tabs, where the pill and the lens live; Search sits after them. */}
      <GestureDetector gesture={lens}>
        <View
          accessibilityRole="tablist"
          style={[styles.bottomTabRow, localStyles.tabsArea]}
          onLayout={(event) => setRowWidth(event.nativeEvent.layout.width)}
        >
          {tabWidth > 0 && (
            <>
              <Animated.View pointerEvents="none" style={[localStyles.pillSpot, capsuleStyle]}>
                <SelectedPill width={tabWidth} height={ROW_HEIGHT} />
              </Animated.View>
              {/* Under the icons, so they stay sharp and only swell. */}
              <Animated.View pointerEvents="none" style={[localStyles.lens, lensStyle]}>
                <LensDrop width={lensWidth} height={LENS_HEIGHT} />
              </Animated.View>
            </>
          )}
          {TABS.map((item, tabIndex) => {
            const selected = tabIndex === litIndex;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="tab"
                accessibilityLabel={item.label}
                accessibilityState={{ selected }}
                onPress={() => {
                  moveCapsule(tabIndex);
                  select(tabIndex);
                }}
                style={styles.bottomTab}
              >
                {({ pressed }) => (
                  <Magnify
                    index={tabIndex}
                    tabWidth={tabWidth}
                    lensWidth={lensWidth}
                    lensX={lensX}
                    lensShown={lensShown}
                  >
                    <TabFace tab={item} lit={selected} pressed={pressed} />
                  </Magnify>
                )}
              </Pressable>
            );
          })}
        </View>
      </GestureDetector>
      {onSearch && (
        <Pressable accessibilityRole="button" accessibilityLabel="Search your music" onPress={onSearch} style={styles.bottomTab}>
          {({ pressed }) => <TabFace tab={SEARCH_ITEM} lit={false} pressed={pressed} />}
        </Pressable>
      )}
    </View>
  );
}

/** Swells a tab's face as the lens passes: most right under its middle, none past about half its width. */
function Magnify({
  index,
  tabWidth,
  lensWidth,
  lensX,
  lensShown,
  children,
}: {
  index: number;
  tabWidth: number;
  lensWidth: number;
  lensX: SharedValue<number>;
  lensShown: SharedValue<number>;
  children: ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const shown = lensShown.get();
    if (shown === 0) {
      return { transform: [{ scale: 1 }] };
    }
    const middle = Math.max(0, lensX.get()) + tabWidth / 2;
    const distance = Math.abs((index + 0.5) * tabWidth - middle) / (lensWidth * 0.55);
    return { transform: [{ scale: 1 + MAGNIFY * Math.max(0, 1 - distance * distance) * shown }] };
  });
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** Search, drawn like a tab so the row reads as five equal places. */
const SEARCH_ITEM: TabItem = { label: 'Search', icon: 'search-outline', iconSelected: 'search' };

/**
 * Icon and label. Sinks a little under the finger and pops back with a
 * small bounce when it lights up. Scale only, so it never waits on React.
 */
type TabItem = { label: string; icon: IconName; iconSelected: IconName };

function TabFace({ tab, lit, pressed = false }: { tab: TabItem; lit: boolean; pressed?: boolean }) {
  const styles = useAppStyles();
  // Outline at rest; the selected tab fills in and takes the accent.
  const name = lit ? tab.iconSelected : tab.icon;
  const scale = useSharedValue(1);
  const wasLit = useRef(lit);
  useEffect(() => {
    if (pressed) {
      scale.set(withSpring(PRESSED_SCALE, PRESS_SPRING));
    } else if (lit && !wasLit.current) {
      // Lit without a press (a swipe, or the lens crossing it): pop anyway.
      scale.set(withSequence(withTiming(PRESSED_SCALE, { duration: 70 }), withSpring(1, POP_SPRING)));
    } else {
      scale.set(withSpring(1, POP_SPRING));
    }
    wasLit.current = lit;
  }, [lit, pressed, scale]);
  const scaleStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Animated.View style={[localStyles.face, scaleStyle]}>
      <TabGlyph
        name={name}
        size={opticalSize(name, 24)}
        style={[styles.bottomTabIcon, lit && styles.bottomTabIconActive]}
      />
      <Text numberOfLines={1} style={[styles.bottomTabLabel, lit && styles.bottomTabLabelActive]}>
        {tab.label}
      </Text>
    </Animated.View>
  );
}

/**
 * Hides the floating mini player while the bar is shrunk (the song sits in
 * the bar then). Its own component, so a fold redraws only this.
 */
// Home's own glyph: a soft rounded house with the Muse level bars as its door.
const HOUSE = 'M4.5 10.6 11 5a1.6 1.6 0 0 1 2 0l6.5 5.6c.3.3.5.7.5 1.1V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19v-7.3c0-.4.2-.8.5-1.1z';
const levelBar = (x: number, top: number, height: number) =>
  `M${x} ${top}a.8.8 0 0 1 .8.8v${height - 1.6}a.8.8 0 0 1-1.6 0v${1.6 - height}a.8.8 0 0 1 .8-.8z`;
const HOME_BARS = levelBar(9.4, 14.2, 3.4) + levelBar(12, 12.4, 5.2) + levelBar(14.6, 13.6, 4);

/** A tab icon: Home draws its own house, the rest are Ionicons. Color comes from `style`. */
export function TabGlyph({ name, size, style }: { name: IconName; size: number; style: StyleProp<TextStyle> }) {
  if (name !== 'home' && name !== 'home-outline') {
    return <Ionicons accessible={false} name={name} size={size} style={style} />;
  }
  const color = String(StyleSheet.flatten(style)?.color ?? '#000');
  return (
    // Cropped so the house's ink matches the Ionicons tabs (~0.8 of the box); the
    // outline's stroke already adds width, so it crops less than the fill.
    <Svg
      width={size}
      height={size}
      viewBox={name === 'home' ? '2 2.55 20 20' : '0.95 1.5 22.1 22.1'}
    >
      {name === 'home' ? (
        // Selected: a filled house with the bars cut out, so the bar's glass shows through.
        <Path d={HOUSE + HOME_BARS} fill={color} fillRule="evenodd" />
      ) : (
        <>
          <Path d={HOUSE} fill="none" stroke={color} strokeWidth={1.9} strokeLinejoin="round" />
          <Path d={HOME_BARS} fill={color} />
        </>
      )}
    </Svg>
  );
}

export function HideWhenBarFolded({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const hidden = useBarMinimized() && enabled;
  const style = useAnimatedStyle(() => ({
    opacity: withTiming(hidden ? 0 : 1, { duration: 160 }),
    transform: [{ translateY: withTiming(hidden ? 16 : 0, { duration: 200 }) }],
  }));
  return (
    <Animated.View style={style} pointerEvents={hidden ? 'none' : 'auto'}>
      {children}
    </Animated.View>
  );
}

/**
 * The dock (mini player and tab bar) slides away while Library picks songs,
 * so its selection bar can sit there. Transform and opacity only: the dock's
 * measured height stays the same, so nothing below relays out.
 */
export function HideForSelection({ style: layout, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const hidden = useDockHidden();
  const style = useAnimatedStyle(() => ({
    opacity: withTiming(hidden ? 0 : 1, { duration: hidden ? 160 : 220 }),
    transform: [{ translateY: withTiming(hidden ? 72 : 0, { duration: 260, easing: EASE_OUT }) }],
  }));
  return (
    // `layout` carries the dock's spacing, since this wrapper is now its only child.
    <Animated.View style={[layout, style]} pointerEvents={hidden ? 'none' : 'box-none'}>
      {children}
    </Animated.View>
  );
}

const localStyles = StyleSheet.create({
  dock: {
    paddingHorizontal: SIDE,
  },
  // Every layout fills this one slot, so the fade swaps them in place.
  slot: {
    height: SLOT,
  },
  layout: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: SLOT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: GAP,
  },
  // The folded row keeps room for the search circle, which floats over it.
  searchSpace: {
    width: SLOT,
  },
  pillRow: {
    flexDirection: 'row',
  },
  tabsArea: {
    flex: TABS.length,
  },
  searchCircle: {
    position: 'absolute',
    right: 0,
    top: 0,
  },
  face: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  /** The tab pill at rest: the row of tabs, centred in the slot. */
  pill: {
    flex: 1,
    height: SLOT,
    justifyContent: 'center',
    paddingHorizontal: PILL_PAD,
  },
  /** Folded and searching: one capsule, its parts side by side. */
  capsule: {
    flex: 1,
    height: SLOT,
    flexDirection: 'row',
    alignItems: 'center',
  },
  /** Joined: one card, from the top of the mini player down to the bar's bottom edge. */
  slab: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: JOINED_MINI_HEIGHT + SLOT,
    justifyContent: 'flex-end',
    padding: JOINED_PAD,
  },
  /** The top shelf plus 2 dp: the progress line, 5 dp up from this box's bottom, lands 63 dp down. */
  seam: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: JOINED_MINI_HEIGHT + 2,
  },
  /** The groove's light edge, 1 dp under it. */
  seamEdge: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 4,
    height: 1,
  },
  divider: {
    width: 2,
    alignSelf: 'stretch',
    marginVertical: 14,
    borderLeftWidth: 1,
    borderRightWidth: 1,
  },
  /** A capsule's round end (or a whole circle): the current tab, or Search. */
  end: {
    width: SLOT,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelEnd: {
    height: '100%',
  },
  cancelPress: {
    flex: 1,
    justifyContent: 'center',
    paddingLeft: 12,
    paddingRight: 18,
  },
  endPill: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /**
   * React Native on Android drew a shadow as a square around the rounded
   * pill: with no border, the view's corner radius never reached its shadow.
   * A clear hairline border fixes that; the drawing inside covers the border.
   */
  shadowShape: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
  },
  /** Over the border too, so the drawing lines up with the shadow. */
  shadowDrawing: {
    position: 'absolute',
    left: -StyleSheet.hairlineWidth,
    top: -StyleSheet.hairlineWidth,
  },
  pillSpot: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  /** Centred on the row, so it reaches past it above and below. */
  lens: {
    position: 'absolute',
    left: 0,
    top: (ROW_HEIGHT - LENS_HEIGHT) / 2,
  },
  songRoot: {
    flex: 1,
    alignSelf: 'stretch',
  },
  songPill: {
    flex: 1,
    height: SLOT,
  },
  song: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 8,
    paddingRight: 2,
    // Room under the cover for the progress line.
    paddingBottom: 2,
  },
  songInfo: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  songCopy: {
    flex: 1,
    minWidth: 0,
  },
  songTitle: {
    fontSize: 14,
  },
  songArtist: {
    fontSize: 12,
    marginTop: 0,
  },
  songButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
});

// The bar re-renders on every play, pause and song change; the tabs only when the tab or layout changes.
const TabPill = memo(TabPillBase);
