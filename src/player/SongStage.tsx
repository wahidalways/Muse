import { Component, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

import { artworkReady, preloadArtwork } from '../components/AlbumArtwork';
import { EASE_OUT, SNAP_BACK_SPRING, project } from '../motion/motion';
import type { MusicTrack } from '../types';
import { hapticImpact } from '../utils/haptics';

/** How far a swipe must be heading, after momentum, to change the song. */
const CHANGE_SONG_DISTANCE = 70;
/**
 * A skip leans the song on screen at once and keeps it drifting, slower and slower, until the next one is
 * ready: a busy moment reads as the start of the change, never as a stop.
 */
const LEAN = 30;
const LEAN_TIMING = { duration: 600, easing: Easing.out(Easing.quad) };
/** A song thrown by a swipe drifts this much further while the next one gets ready. */
const THROW = 32;
const NUDGE_TIMING = { duration: 140, easing: EASE_OUT };
/** The old song travels this much further as it fades; the new one comes from this far on the other side. */
const SONG_EXIT = 56;
const SONG_ENTER = 40;
const SONG_OUT = { duration: 240, easing: EASE_OUT };
const SONG_FADE = { duration: 200, easing: EASE_OUT };
const SONG_IN = { duration: 320, easing: EASE_OUT };
const SONG_SHOW = { duration: 240, easing: EASE_OUT };
/** 'lift': Next pulls the sleeve up this far as it fades; the one under it comes forward from this scale. */
const LIFT = 110;
const LIFT_SCALE = 0.94;
const LIFT_OUT = { duration: 320, easing: Easing.bezier(0.3, 0, 0.1, 1) };
const LIFT_FADE = { duration: 220, easing: Easing.in(Easing.quad) };
const LIFT_FADE_DELAY = 80;
const LIFT_IN = { duration: 380, easing: EASE_OUT };
const LIFT_SHOW = { duration: 180, easing: EASE_OUT };
/** 'rise': words leave this far up (down for Previous) and the new ones rise from this far below. */
const RISE_OUT = 8;
const RISE_IN = 14;
const WORDS_OUT = { duration: 150, easing: Easing.in(Easing.quad) };
const WORDS_IN = { duration: 360, easing: EASE_OUT };
const WORDS_SHOW = { duration: 260, easing: EASE_OUT };
const WORDS_DELAY = 70;
/** 'deck' (Lens): the old cover sinks this far as it shrinks and fades; the new one rises from this far below, a touch past its place and back. */
const DECK_SINK = 29;
const DECK_RISE = 52;
const DECK_SCALE = 0.93;
const DECK_OUT = { duration: 220, easing: Easing.bezier(0.4, 0, 1, 1) };
const DECK_IN = { duration: 520, easing: Easing.bezier(0.22, 1.18, 0.36, 1) };
const DECK_SHOW = { duration: 230, easing: EASE_OUT };
const DECK_DELAY = 80;
/** 'window' (Instrument): the picture advances through its window, the new one edge to edge behind it. */
const WINDOW_MOVE = { duration: 420, easing: Easing.bezier(0.2, 0.8, 0.2, 1) };
/** The longest the new cover may hold up the change. */
const ARTWORK_WAIT_MS = 100;
/** Safety net: a skip's song shows before the player gets there; if the player never does by then, its song comes back. */
const SONG_WAIT_MS = 2000;
/** Songs skipped faster than they leave: only the last few stay on their way out. */
const MAX_LEAVING = 2;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A skip (or a song ending) leans the song on screen away at once, before the next one is ready. */
function leanAway(drag: SharedValue<number>, isChanging: SharedValue<boolean>, skipping: SharedValue<boolean>, direction: 1 | -1) {
  'worklet';
  isChanging.set(true);
  skipping.set(true);
  drag.set(withTiming(-direction * LEAN, LEAN_TIMING));
}

/** What every <SongStage> of the player shares: the finger, and how the change goes. */
export type SongMotion = {
  /** The finger's pull (or a skip's lean) on the song on screen. */
  drag: SharedValue<number>;
  /** The pull is a skip's lean, not a finger: a stage with its own look leans its own way. */
  skipping: SharedValue<boolean>;
  /** 1 next, -1 previous: the new song comes from that side, the old one leaves the other way. */
  direction: 1 | -1;
  /** The change came from a swipe: it slides under the finger, whatever the stage's own look. */
  swiped: boolean;
  /** Swap with no motion: the player is closed, or Lyrics / Up Next cover the song. */
  still: boolean;
  /** Reduce Motion: a fade, no travel. */
  fadeOnly: boolean;
};

/**
 * Song changes in the full player, as a hand-off: the song on screen stays
 * there (a skip leans it at once, a swipe throws it) until the next one is
 * ready, then the old song slides out and fades while the new one slides in,
 * in one motion on the UI thread. Nothing ever goes blank: a busy JS thread
 * only holds the old song a little longer.
 *
 * Every song change goes through it, from a swipe, the skip buttons, a song
 * ending or a pick elsewhere. The skins wrap their song's picture and words in
 * <SongStage motion={…} songKey={song id}>, which does the moving.
 */
export function useSongChange({
  track,
  onNext,
  onPrevious,
  trackAfterSkip,
  still,
  fadeOnly,
}: {
  track: MusicTrack;
  onNext: () => void;
  onPrevious: () => void;
  /** The song a skip would land on, or null when Previous would restart. */
  trackAfterSkip: (direction: 1 | -1) => MusicTrack | null;
  still: boolean;
  fadeOnly: boolean;
}) {
  const drag = useSharedValue(0);
  /** Between a swipe's release and the hand-off: drags wait, so one throw is one skip. */
  const isChanging = useSharedValue(false);
  const skipping = useSharedValue(false);
  /** The song on screen, which trails `track` while the next one gets ready. */
  const [shown, setShown] = useState<{ track: MusicTrack; direction: 1 | -1; swiped: boolean }>({ track, direction: 1, swiped: false });
  const shownId = shown.track.id;
  /** The song on screen, as the last commit showed it. */
  const handedOff = useRef(shownId);
  /** A change on its way: its song, the side that song comes from, and for a skip the song the player was on. */
  const pending = useRef<{ id: string; direction: 1 | -1; swiped: boolean; from?: string } | null>(null);
  const token = useRef(0);
  const restoreTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** A skip whose song shows first: the player is told once that change has committed. */
  const deferredSkip = useRef<(() => void) | null>(null);
  /** The player's song, for a skip it never made. */
  const live = useRef(track);
  useEffect(() => {
    live.current = track;
  });
  /**
   * From a skip until the player is on its song. Taps meanwhile only add up (Next +1, Previous -1): a burst
   * makes one more change, straight to where it leads, instead of a render and a change for every song between.
   */
  const busy = useRef(false);
  /** Counts those waits, so a landing never ends the one that started after it. */
  const waits = useRef(0);
  /** Null: none came. */
  const queued = useRef<number | null>(null);
  /** The way the last burst went, for the change it makes. */
  const burst = useRef<1 | -1 | null>(null);
  const busyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** The song on screen settles back where it was. */
  const restore = useCallback(() => {
    pending.current = null;
    clearTimeout(restoreTimer.current);
    isChanging.set(false);
    drag.set(withSpring(0, SNAP_BACK_SPRING));
  }, [drag, isChanging]);

  /**
   * A change has landed: the taps that came meanwhile move the player in one go (which renders once), and that
   * change in turn collects the taps that come during it.
   */
  const settle = useCallback(() => {
    clearTimeout(busyTimer.current);
    busy.current = false;
    const steps = queued.current;
    queued.current = null;
    if (steps === null) {
      return;
    }
    if (steps === 0) {
      // As many back as on: the song stays, and a swipe among them had pushed it aside.
      restore();
      return;
    }
    busy.current = true;
    waits.current += 1;
    // The player moves on past the skip's song (or back to the one it left): that wait is over, and this is a
    // change like any other. Kept, a burst that nets back would hold the wrong song on screen until the timer.
    pending.current = null;
    clearTimeout(restoreTimer.current);
    // Safety net: a change that never shows (the player did not move) must not hold the next taps for good.
    busyTimer.current = setTimeout(() => {
      busy.current = false;
      restore();
    }, SONG_WAIT_MS);
    const direction = steps > 0 ? 1 : -1;
    burst.current = direction;
    const step = steps > 0 ? onNext : onPrevious;
    let landing: MusicTrack | null = null;
    for (let i = 0; i < Math.abs(steps); i += 1) {
      landing = trackAfterSkip(direction) ?? landing;
      step();
    }
    if (landing === null || landing.id === live.current.id) {
      // Previous only restarted the song, or the moves led back to the one the player had before the skip (Next
      // then Previous): the player's song never changed, so no change will come to end this one.
      burst.current = null;
      if (landing === null || landing.id === handedOff.current) {
        // It is on screen already, pushed aside by the swipe that asked: left there, it took no swipe any more.
        clearTimeout(busyTimer.current);
        busy.current = false;
        restore();
      } else {
        setShown({ track: landing, direction, swiped: false });
      }
    }
  }, [onNext, onPrevious, restore, trackAfterSkip]);

  useEffect(() => {
    if (pending.current?.from === track.id) {
      // A skip's song shows (or is about to) before the player gets there: wait for the player.
      return;
    }
    if (track.id === shown.track.id) {
      if (pending.current?.id === track.id) {
        // The player caught up with the skip's song.
        pending.current = null;
        clearTimeout(restoreTimer.current);
      } else if (pending.current) {
        // Back on the song shown, before the change landed: it settles where it was.
        token.current += 1;
        restore();
      }
      if (busy.current && !deferredSkip.current) {
        // A burst that led back to the song shown: no change will land to end it.
        settle();
      }
      return;
    }
    const direction = pending.current?.id === track.id ? pending.current.direction : (burst.current ?? 1);
    burst.current = null;
    const swiped = pending.current?.id === track.id && pending.current.swiped;
    if (pending.current?.id !== track.id && !still) {
      // A song ending, or a pick elsewhere: the same lean as a skip.
      scheduleOnUI(leanAway, drag, isChanging, skipping, direction);
    }
    pending.current = { id: track.id, direction, swiped };
    clearTimeout(restoreTimer.current);
    const mine = ++token.current;
    void Promise.race([preloadArtwork(track), wait(ARTWORK_WAIT_MS)]).then(() => {
      if (mine === token.current) {
        pending.current = null;
        setShown({ track, direction, swiped });
      }
    });
  }, [drag, isChanging, restore, settle, shown.track.id, skipping, still, track]);

  // The hand-off has started: the stages took over the old song's pull (their layout effects run first), so the new one starts clean.
  useLayoutEffect(() => {
    if (shownId === handedOff.current) {
      return;
    }
    handedOff.current = shownId;
    scheduleOnUI(() => {
      'worklet';
      drag.set(0);
      isChanging.set(false);
    });
    // A skip's song is on screen and moving: now the player goes there, then on through any taps since.
    const skipNow = deferredSkip.current;
    deferredSkip.current = null;
    const landed = waits.current;
    setTimeout(() => {
      skipNow?.();
      if (landed === waits.current) {
        settle();
      }
    }, 0);
  }, [drag, isChanging, settle, shownId]);

  // Covers of the songs either side, read ahead, so a skip rarely waits on one.
  useEffect(() => {
    for (const neighbour of [trackAfterSkip(1), trackAfterSkip(-1)]) {
      if (neighbour) {
        void preloadArtwork(neighbour);
      }
    }
  }, [shownId, trackAfterSkip]);

  useEffect(
    () => () => {
      clearTimeout(restoreTimer.current);
      clearTimeout(busyTimer.current);
      deferredSkip.current?.();
    },
    [],
  );

  /** A skip whose lean (or throw) has already started on the UI thread. */
  const commitSkip = (direction: 1 | -1, swiped: boolean) => {
    if (busy.current) {
      queued.current = (queued.current ?? 0) + direction;
      return;
    }
    const move = () => (direction === 1 ? onNext : onPrevious)();
    const next = trackAfterSkip(direction);
    if (!next) {
      // Previous is about to restart this song: it comes straight back.
      move();
      restore();
      return;
    }
    busy.current = true;
    waits.current += 1;
    pending.current = { id: next.id, direction, swiped, from: live.current.id };
    clearTimeout(restoreTimer.current);
    /** The player did not get there: back to the song it is on. */
    const goBack = () => {
      token.current += 1;
      busy.current = false;
      restore();
      setShown({ track: live.current, direction: direction === 1 ? -1 : 1, swiped });
    };
    restoreTimer.current = setTimeout(() => {
      if (pending.current?.id === next.id) {
        // The taps since are dropped.
        queued.current = null;
        goBack();
      }
    }, SONG_WAIT_MS);
    const mine = ++token.current;
    if (handedOff.current === next.id) {
      // On screen already (the skip before it only restarted the player's song): the player follows, and what the
      // swipe pushed aside comes back, as no change will come to end it.
      move();
      restore();
      return;
    }
    if (artworkReady(next)) {
      // The skip's song takes over first and the player follows: the player's own work (every screen it updates)
      // would hold up the hand-off, and the leaning song would stop, wait, then go.
      deferredSkip.current = () => {
        // Asked again: a long song opens at its start and jumps to where it was left, and Previous then restarts it.
        // The song shown would stand there until the timer, taking no taps.
        const moves = trackAfterSkip(direction) !== null;
        move();
        if (!moves) {
          goBack();
        }
      };
      setShown({ track: next, direction, swiped });
      return;
    }
    move();
    void Promise.race([preloadArtwork(next), wait(ARTWORK_WAIT_MS)]).then(() => {
      if (mine === token.current) {
        setShown({ track: next, direction, swiped });
      }
    });
  };

  /** For the skip buttons: the same motion as a swipe. */
  const skip = (direction: 1 | -1) => {
    if (busy.current) {
      // The song on screen is already on its way out: this tap counts toward the next change.
      queued.current = (queued.current ?? 0) + direction;
      return;
    }
    if (!trackAfterSkip(direction)) {
      // A restart: the progress line jumping to the start says enough.
      (direction === 1 ? onNext : onPrevious)();
      return;
    }
    if (!still) {
      scheduleOnUI(leanAway, drag, isChanging, skipping, direction);
    }
    commitSkip(direction, false);
  };

  const gesture = usePanGesture({
    // Clearly sideways only, so the drag down to close still works around it.
    activeOffsetX: [-12, 12],
    failOffsetY: [-12, 12],
    onUpdate: (event) => {
      'worklet';
      if (!isChanging.get()) {
        skipping.set(false);
        drag.set(event.translationX);
      }
    },
    onDeactivate: (event) => {
      'worklet';
      if (isChanging.get()) {
        return;
      }
      const projected = event.translationX + project(event.velocityX);
      if (!event.canceled && Math.abs(projected) > CHANGE_SONG_DISTANCE) {
        const direction = projected < 0 ? 1 : -1;
        isChanging.set(true);
        drag.set(withTiming(drag.get() - direction * THROW, NUDGE_TIMING));
        scheduleOnRN(hapticImpact);
        scheduleOnRN(commitSkip, direction, true);
        return;
      }
      drag.set(withSpring(0, { ...SNAP_BACK_SPRING, velocity: event.velocityX }));
    },
  });

  // Same song with fresh details (a tag edit): show them without a change.
  const shownTrack = shownId === track.id ? track : shown.track;
  const motion: SongMotion = { drag, skipping, direction: shown.direction, swiped: shown.swiped, still, fadeOnly };
  return { gesture, skip, shownTrack, motion };
}

type Layer = { key: string; element: ReactNode };

/**
 * How a stage's part changes songs:
 * - 'slide' (the default) travels sideways.
 * - 'fade' stays put, for a picture as wide as the screen.
 * - 'lift' is Sleeve's record: Next pulls the sleeve up and away off the one under it, Previous puts the last
 *   one back on top.
 * - 'rise' is for words: the old ones fade up and out, the new ones rise into place (the other way for Previous).
 * - 'deck' is Lens's cover: the old one sinks away, the new one rises out of the deck.
 * - 'window' is Instrument's cover: it advances through its window (`span` wide), the next one right behind it.
 * A swipe slides the old part off under the finger, and Reduce Motion only fades.
 */
export type StageLook = 'slide' | 'fade' | 'lift' | 'rise' | 'deck' | 'window';

type StageProps = {
  motion: SongMotion;
  /** The song shown (its id): a new one takes over from the old. */
  songKey: string;
  look?: StageLook;
  /** Rolls like a wheel of this radius as it travels: Vinyl's record turns. */
  roll?: number;
  /** For 'window': the window's width, the distance a picture travels. */
  span?: number;
  style?: StyleProp<ViewStyle>;
  /** On each song's layer, for content laid out against the stage's whole box. */
  layerStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
};

/** The move a part plays, leaving or coming in, from the stage's look and how the change came. */
function moveFor(look: StageLook, { swiped, fadeOnly }: SongMotion, leaving: boolean): StageLook {
  if (look === 'fade' || (fadeOnly && look === 'window')) {
    // A window's dark back would show through two half-faded pictures: the new one fades in over the old instead.
    return 'fade';
  }
  if (fadeOnly) {
    return 'slide';
  }
  // A swipe throws the old part off sideways; Lens's next cover still rises out of the deck, and a window's still
  // comes in edge to edge.
  return swiped && look !== 'window' && (leaving || look !== 'deck') ? 'slide' : look;
}

/**
 * One part of the song on screen (its picture, or its words). When the song
 * changes, the part as it last showed stays, untouched, and leaves; the new
 * song's part comes in. A class, so the last shown part can be kept as it was
 * and read while rendering.
 */
export class SongStage extends Component<StageProps, { leaving: Layer[] }> {
  state: { leaving: Layer[] } = { leaving: [] };
  /** The part as the last commit showed it: what leaves when the song changes. */
  private shown: Layer = { key: this.props.songKey, element: this.props.children };

  componentDidUpdate() {
    const { songKey, children, motion } = this.props;
    const gone = this.shown;
    this.shown = { key: songKey, element: children };
    if (gone.key !== songKey && !motion.still) {
      // Kept in state for the renders to come; this render already showed it leaving.
      this.setState(({ leaving }) => ({
        leaving: [...leaving.filter((layer) => layer.key !== songKey && layer.key !== gone.key), gone].slice(-MAX_LEAVING),
      }));
    }
  }

  private drop = (key: string) => {
    this.setState(({ leaving }) => ({ leaving: leaving.filter((layer) => layer.key !== key) }));
  };

  render() {
    const { motion, songKey, look = 'slide', roll, span = 0, style, layerStyle, children } = this.props;
    const changed = songKey !== this.shown.key && !motion.still;
    const leaving = [...this.state.leaving, ...(changed ? [this.shown] : [])].filter((layer) => layer.key !== songKey);
    // A fade redraws both songs' pictures every frame, and a generated cover (many rounded, clipped shapes) at the
    // screen's width costs more than a 120 Hz frame: while it runs, each is drawn once into a GPU texture instead.
    // Fades only: a texture clips to the view, so a sliding cover's shadow would be cut off.
    const cached = look === 'fade' && leaving.length > 0;
    // Next's lift pulls the old sleeve off the top of the new one.
    const leavingOnTop = moveFor(look, motion, true) === 'lift' && motion.direction === 1;
    const layers = [...leaving, { key: songKey, element: children }];
    // One keyed list, leaving songs first and the one on screen last (so on top): a song that starts leaving keeps
    // its view, its place and wherever its lean took it. In a list of its own it would be a new view: back at rest
    // for a frame (a jump), and its entering animations replayed.
    return (
      <View style={style}>
        {layers.map((layer) => {
          const isLeaving = layer.key !== songKey;
          return (
            <SongLayer
              key={layer.key}
              layerKey={layer.key}
              motion={motion}
              enters={!isLeaving && changed}
              leaving={isLeaving}
              look={look}
              roll={roll}
              span={span}
              cached={cached}
              style={isLeaving ? [layerStyle, StyleSheet.absoluteFill, leavingOnTop && styles.onTop] : layerStyle}
              onGone={this.drop}
            >
              {layer.element}
            </SongLayer>
          );
        })}
      </View>
    );
  }
}

type Pose = { x: number; y: number; scale: number; opacity: number };
const AT_REST: Pose = { x: 0, y: 0, scale: 1, opacity: 1 };

/** Where a new song's part starts, unseen (or, for Next's lift, under the old sleeve). */
function entrance(move: StageLook, direction: 1 | -1, fadeOnly: boolean, span: number): Pose {
  switch (move) {
    case 'deck':
      return { ...AT_REST, y: DECK_RISE, scale: DECK_SCALE, opacity: 0 };
    case 'window':
      return { ...AT_REST, x: direction * span };
    case 'slide':
      return { ...AT_REST, x: fadeOnly ? 0 : direction * SONG_ENTER, opacity: 0 };
    case 'lift':
      return direction === 1 ? { ...AT_REST, scale: LIFT_SCALE } : { ...AT_REST, y: -LIFT, opacity: 0 };
    case 'rise':
      return { ...AT_REST, y: direction * RISE_IN, opacity: 0 };
    default:
      return { ...AT_REST, opacity: 0 };
  }
}

function SongLayer({
  layerKey,
  motion,
  enters = false,
  leaving = false,
  look,
  roll,
  span,
  cached = false,
  style,
  onGone,
  children,
}: {
  layerKey: string;
  motion: SongMotion;
  /** Mounted by a song change: comes in. Read on mount only. */
  enters?: boolean;
  leaving?: boolean;
  look: StageLook;
  roll?: number;
  span: number;
  /** Drawn once into a GPU texture, for a fade. */
  cached?: boolean;
  style?: StyleProp<ViewStyle>;
  onGone?: (key: string) => void;
  children: ReactNode;
}) {
  const { drag, skipping, direction, fadeOnly } = motion;
  const move = moveFor(look, motion, leaving);
  const start = enters ? entrance(move, direction, fadeOnly, span) : AT_REST;
  const x = useSharedValue(start.x);
  const y = useSharedValue(start.y);
  const scale = useSharedValue(start.scale);
  const opacity = useSharedValue(start.opacity);
  /** Follows the finger; a leaving song lets go, keeping where the finger left it. A fading picture never moves: it fills the screen's width, so any shift bares an edge. */
  const attached = useSharedValue(!leaving && look !== 'fade');
  /** How a skip's lean shows (a finger always pulls sideways). */
  const skipLean = (lean: number): [number, number] => {
    'worklet';
    switch (look) {
      case 'lift':
        return [0, lean];
      case 'rise':
        return [0, lean * 0.4];
      case 'deck':
        // Sinks into the deck, whichever way.
        return [0, Math.abs(lean) * 0.5];
      case 'window':
        // Any lean would bare the window's dark back.
        return [0, 0];
      default:
        return [lean, 0];
    }
  };

  const gone = () => onGone?.(layerKey);
  const leave = () => {
    'worklet';
    if (attached.get()) {
      const [dx, dy] = skipping.get() ? skipLean(drag.get()) : [drag.get(), 0];
      x.set(x.get() + dx);
      y.set(y.get() + dy);
      attached.set(false);
    }
    const done = (finished?: boolean) => {
      'worklet';
      // Cut short only by the song coming back, which keeps it.
      if (finished) {
        scheduleOnRN(gone);
      }
    };
    if (move === 'fade') {
      // A fading picture stays whole under the new one fading in over it (two half-faded pictures would show the
      // page through them), and goes once covered.
      opacity.set(withDelay(SONG_SHOW.duration, withTiming(0, { duration: 1 }, done)));
    } else if (move === 'lift' && direction === 1) {
      // Pulled up and away, on top: the next sleeve is under it.
      y.set(withTiming(-LIFT, LIFT_OUT));
      opacity.set(withDelay(LIFT_FADE_DELAY, withTiming(0, LIFT_FADE, done)));
    } else if (move === 'lift') {
      // Previous: the last sleeve comes down over this one, which sinks back and goes once covered.
      y.set(withTiming(0, LIFT_IN));
      scale.set(withTiming(LIFT_SCALE, LIFT_IN));
      opacity.set(withDelay(LIFT_IN.duration, withTiming(0, { duration: 1 }, done)));
    } else if (move === 'rise') {
      y.set(withTiming(y.get() - direction * RISE_OUT, WORDS_OUT));
      opacity.set(withTiming(0, WORDS_OUT, done));
    } else if (move === 'deck') {
      y.set(withTiming(Math.max(y.get(), DECK_SINK), DECK_OUT));
      scale.set(withTiming(0.94, DECK_OUT));
      opacity.set(withTiming(0, DECK_OUT, done));
    } else if (move === 'window') {
      // Whole all the way: the window's edge hides it.
      x.set(withTiming(-direction * span, WINDOW_MOVE, done));
    } else {
      x.set(withTiming(x.get() - direction * (fadeOnly ? 0 : SONG_EXIT), SONG_OUT));
      opacity.set(withTiming(0, SONG_FADE, done));
    }
  };
  const arrive = (fresh: boolean) => {
    'worklet';
    attached.set(look !== 'fade');
    if (move === 'window' && fresh) {
      // Right behind the old picture, wherever the finger left it (the stage's pull still holds it here).
      x.set(direction * span + (skipping.get() ? 0 : drag.get()));
    }
    const [travel, show, delay] =
      move === 'lift'
        ? [LIFT_IN, LIFT_SHOW, 0]
        : move === 'rise'
          ? [WORDS_IN, WORDS_SHOW, WORDS_DELAY]
          : move === 'deck'
            ? [DECK_IN, DECK_SHOW, DECK_DELAY]
            : move === 'window'
              ? [WINDOW_MOVE, { duration: 1 }, 0]
              : [SONG_IN, SONG_SHOW, 0];
    x.set(withDelay(delay, withTiming(0, travel)));
    y.set(withDelay(delay, withTiming(0, travel)));
    scale.set(withDelay(delay, withTiming(1, travel)));
    opacity.set(withDelay(delay, withTiming(1, show)));
  };

  // Runs on each commit, acting only when the layer's part changes: leaving, or (back) on screen.
  const role = leaving ? 'leaving' : 'shown';
  const seen = useRef<'leaving' | 'shown' | null>(null);
  useLayoutEffect(() => {
    const first = seen.current === null;
    if (seen.current === role) {
      return;
    }
    seen.current = role;
    if (role === 'leaving') {
      scheduleOnUI(leave);
    } else if (!first || enters) {
      scheduleOnUI(arrive, first);
    }
  });

  const animated = useAnimatedStyle(() => {
    const lean = attached.get() ? drag.get() : 0;
    const [dx, dy] = skipping.get() ? skipLean(lean) : [lean, 0];
    const at = x.get() + dx;
    const transform = [{ translateX: at }, { translateY: y.get() + dy }, { scale: scale.get() }];
    return {
      opacity: opacity.get(),
      transform: roll ? [...transform, { rotate: `${at / roll}rad` }] : transform,
    };
  });
  return (
    <Animated.View
      pointerEvents={leaving ? 'none' : 'box-none'}
      importantForAccessibility={leaving ? 'no-hide-descendants' : 'auto'}
      renderToHardwareTextureAndroid={cached}
      style={[style, animated]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  onTop: { zIndex: 1 },
});
