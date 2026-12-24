import { File } from 'expo-file-system';
import { useEffect, useMemo, useRef } from 'react';
import { AppState } from 'react-native';
import { requestWidgetUpdate } from 'react-native-android-widget';

import { getWidgetCover } from '../../modules/muse-audio-metadata';
import { getListens, subscribeListens } from '../history/listens';
import { getGoalSummary, getStreaks, visibleListens } from '../history/stats';
import { getPlaybackController } from '../playback/PlaybackController';
import { lockScreenArtwork, lockScreenCoverKey } from '../playback/lockScreenArtwork';
import { accentOption, type Accent } from '../theme/theme';
import type { ListeningEvent, MusicTrack } from '../types';
import { renderMuseWidget, WIDGET_NAMES } from './MuseWidgets';
import { saveWidgetState, setWidgetPlayer, type WidgetState } from './state';
import { localDay } from './today';

/** Changes this close together redraw the widgets once. */
const SETTLE_MS = 400;

/** The last cover handed to the widgets, so play and pause do not make it again. */
let lastCover: { key: string; data: string } | null = null;

/**
 * A song's cover as a data URI for the widgets (they cannot read files): the
 * cover Muse shows, Muse art included (the lock screen's picture), as a small
 * copy. Widgets decode it at full size once per redraw, and a picked cover
 * can be 3000 px (36 MB). Muse art drawn with Muse in the background comes
 * back null (lockScreenArtwork); it is tried again at the next redraw.
 */
async function coverData(track: MusicTrack): Promise<string | null> {
  try {
    const key = `${track.id}|${lockScreenCoverKey(track)}`;
    if (lastCover?.key === key) {
      return lastCover.data;
    }
    const uri = await lockScreenArtwork(track);
    const small = uri?.startsWith('file://') ? await getWidgetCover(uri) : null;
    if (!small) {
      return null;
    }
    const data = `data:image/${small.toLowerCase().endsWith('.png') ? 'png' : 'jpeg'};base64,${await new File(small).base64()}`;
    lastCover = { key, data };
    return data;
  } catch {
    return null;
  }
}

type Look = { goalMinutes: number; accent: Accent; dark: boolean };
type Song = { track: MusicTrack | null; isPlaying: boolean };
type Numbers = { todayMinutes: number; streak: number };
type Plays = { history: ListeningEvent[]; tracksById: Map<string, MusicTrack>; hiddenFolderIds: string[] };

function countListening(history: ListeningEvent[], tracksById: Map<string, MusicTrack>, goalMinutes: number): Numbers {
  const summary = getGoalSummary(history, (id) => tracksById.get(id), goalMinutes * 60);
  return { todayMinutes: Math.floor(summary.todaySeconds / 60), streak: getStreaks(history).current };
}

/** Saves what the widgets show and redraws them. `isWanted`: nothing newer has come since. */
async function drawWidgets(
  { track, isPlaying, goalMinutes, accent, dark, todayMinutes, streak }: Look & Song & Numbers,
  isWanted: () => boolean,
) {
  // The app's play button colours (icons.tsx accentPlay) and accent words.
  const option = accentOption(accent);
  const hex = (color: string) => color as `#${string}`;
  const day = localDay();
  const state: WidgetState = {
    hasTrack: track !== null,
    title: track?.title ?? 'Nothing playing',
    artist: track ? track.artist ?? 'Unknown artist' : 'Open Muse to play',
    isPlaying: track !== null && isPlaying,
    album: track?.album ?? '',
    cover: track ? await coverData(track) : null,
    accent: hex(dark ? option.darkText : option.lightFill),
    onAccent: hex(dark ? option.darkSurface : option.onLightFill),
    accentText: hex(dark ? option.darkText : option.lightText),
    dark,
    todayMinutes,
    goalMinutes,
    streak,
    day,
  };
  if (!isWanted()) {
    return;
  }
  await saveWidgetState(state);
  for (const name of WIDGET_NAMES) {
    // Quietly does nothing when that widget is not on the home screen.
    requestWidgetUpdate({ widgetName: name, renderWidget: (info) => renderMuseWidget(name, state, info, true) }).catch(() => undefined);
  }
}

/**
 * With Muse's screen closed (swiped away in the recent apps) the music may play
 * on: the widgets then follow the player itself, in the look they had. Returns
 * how to stop.
 */
function followPlayer({ goalMinutes, accent, dark, tracksById, hiddenFolderIds }: Look & Plays) {
  const player = getPlaybackController();
  let drawn = '';
  let count = 0;
  const update = () => {
    const { currentTrack, isPlaying } = player.getSnapshot();
    const plays = visibleListens(getListens().history, tracksById, hiddenFolderIds);
    const numbers = countListening(plays, tracksById, goalMinutes);
    const next = [currentTrack?.id, isPlaying, numbers.todayMinutes, numbers.streak, localDay()].join();
    if (next !== drawn) {
      drawn = next;
      count += 1;
      const id = count;
      void drawWidgets({ track: currentTrack ?? null, isPlaying, goalMinutes, accent, dark, ...numbers }, () => id === count);
    }
  };
  update();
  const stops = [player.subscribe(update), subscribeListens(update)];
  return () => {
    count += 1;
    stops.forEach((stop) => stop());
  };
}

let stopFollowing: (() => void) | null = null;

/**
 * Keeps the home-screen widgets in step with Muse: the song and play state,
 * and today's minutes, goal and streak. Saves what they show for when Muse is
 * closed, and lends them the player while it runs. Mounted only in Muse's own
 * build (the widget library is not in Expo Go).
 */
export function WidgetSync(props: Look & Song & Plays) {
  const { track, isPlaying, history, tracksById, goalMinutes, accent, dark } = props;
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  }, [props]);
  useEffect(() => {
    stopFollowing?.();
    // For good: the player outlives this screen.
    setWidgetPlayer(getPlaybackController());
    return () => {
      stopFollowing = followPlayer(latest.current);
    };
  }, []);

  // The numbers, not the object: most history changes leave them as they were, and the widgets need no redraw then.
  const { todayMinutes, streak } = useMemo(
    () => countListening(history, tracksById, goalMinutes),
    [goalMinutes, history, tracksById],
  );
  const day = localDay();

  useEffect(() => {
    let isActive = true;
    const update = () =>
      void drawWidgets({ track, isPlaying, goalMinutes, accent, dark, todayMinutes, streak }, () => isActive);
    // Timers stop while Muse is in the background (screen off, another app in
    // front), so songs changing there update the widgets at once.
    if (AppState.currentState !== 'active') {
      update();
      return () => {
        isActive = false;
      };
    }
    const timer = setTimeout(update, SETTLE_MS);
    return () => {
      isActive = false;
      clearTimeout(timer);
    };
  }, [accent, dark, day, goalMinutes, isPlaying, streak, todayMinutes, track]);

  return null;
}
