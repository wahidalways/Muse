import { startTransition, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { MAX_LISTENING_EVENTS } from '../constants';
import type { PlaybackController } from '../playback/PlaybackController';
import { getPreferences, subscribePreferences } from '../settings/preferences';
import type { ListeningEvent } from '../types';
import { loadListeningHistory, saveListeningHistory } from './history';
import { withListenedSeconds } from './stats';

/** In a burst of quick skips the history is written at most this often. */
const HISTORY_SAVE_GAP_MS = 3000;

type Listens = { history: ListeningEvent[]; isLoaded: boolean; error: string };

/** The listening history, newest first. It belongs to the player, not to Muse's screen, which may be closed while music plays. */
let listens: Listens = { history: [], isLoaded: false, error: '' };
const listeners = new Set<() => void>();
/** Only after a good load: a history that could not be read must not be written over. */
let canSave = false;
let lastSaveAt = 0;
/** A save waiting for a burst of changes to settle, if any. */
let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** `playedAt` of the play that is still being heard. */
let currentListenAt: number | null = null;

export const getListens = () => listens;

export function subscribeListens(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useListens(): Listens {
  const [shown, setShown] = useState(listens);
  useEffect(() => {
    const show = () => setShown(listens);
    show();
    return subscribeListens(show);
  }, []);
  return shown;
}

function update(change: Partial<Listens>) {
  listens = { ...listens, ...change };
  listeners.forEach((listener) => listener());
}

function save() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  lastSaveAt = Date.now();
  saveListeningHistory(listens.history).catch((error: unknown) => {
    update({ error: error instanceof Error ? error.message : 'Could not save your listening history.' });
  });
}

/**
 * Writing the whole history takes real work, so quick skips are saved once
 * after they settle instead of on every song. In the background (screen off,
 * music on) Android pauses timers, so saves happen at once there.
 */
function saveSoon() {
  if (!canSave) {
    return;
  }
  const wait = HISTORY_SAVE_GAP_MS - (Date.now() - lastSaveAt);
  if (wait <= 0 || AppState.currentState !== 'active') {
    save();
  } else {
    saveTimer ??= setTimeout(save, wait);
  }
}

/** The song itself is shown first: its place in the stats is drawn right after (startTransition). */
function setHistory(history: ListeningEvent[]) {
  if (history !== listens.history) {
    startTransition(() => update({ history }));
    saveSoon();
  }
}

function setSeconds(seconds: number) {
  if (currentListenAt !== null) {
    setHistory(withListenedSeconds(listens.history, currentListenAt, seconds));
  }
}

/** Settings › Listening › Clear listening history. */
export function clearListens() {
  currentListenAt = null;
  update({ history: [] });
  saveSoon();
}

async function load() {
  try {
    const saved = await loadListeningHistory();
    canSave = true;
    // Songs played while it loaded stay on top.
    const early = listens.history;
    update({ history: [...early, ...saved].slice(0, MAX_LISTENING_EVENTS), isLoaded: true });
    if (early.length > 0) {
      saveSoon();
    }
  } catch (error) {
    update({ error: error instanceof Error ? error.message : 'Could not load your listening history.', isLoaded: true });
  }
}

/**
 * Loads the history and writes down what is played, for the player's whole
 * life: songs also count while Muse's screen is closed.
 */
export function recordListens(controller: PlaybackController) {
  /** The listen the player counted last (its playRequestId), and its song. */
  let request = 0;
  let requestTrackId: string | undefined;
  let recordedRequest = 0;
  let wasPlaying = false;
  let isQueued = false;

  const record = () => {
    isQueued = false;
    const { currentTrack, isPlaying } = controller.getSnapshot();
    // Settings › Listening › Pause history: plays are not written down. Turning
    // it back on mid-song records that song from then on.
    if (
      isPlaying &&
      recordedRequest !== request &&
      // Another tap may have moved on already: that song's own listen follows.
      currentTrack?.id === requestTrackId &&
      currentTrack &&
      !getPreferences().historyPaused
    ) {
      recordedRequest = request;
      currentListenAt = Date.now();
      setHistory(
        [
          {
            trackId: currentTrack.id,
            title: currentTrack.title,
            artist: currentTrack.artist,
            folderTitle: currentTrack.folderTitle,
            playedAt: currentListenAt,
            album: currentTrack.album,
            genre: currentTrack.genre,
            duration: currentTrack.duration,
            // Nothing heard yet. Left out, stats would count the whole song the moment it starts.
            listenedSeconds: 0,
          },
          ...listens.history,
        ].slice(0, MAX_LISTENING_EVENTS),
      );
    }
    if (wasPlaying && !isPlaying) {
      setSeconds(controller.getListenSeconds());
    }
    wasPlaying = isPlaying;
  };

  const follow = () => {
    const { currentTrack, playRequestId } = controller.getSnapshot();
    if (playRequestId !== request) {
      // A new listen starts, maybe before the player even reports "playing":
      // the last one gets its time now, not the few seconds of a skipped song.
      request = playRequestId;
      requestTrackId = currentTrack?.id;
      setSeconds(controller.getFinishedListenSeconds());
      if (getPreferences().historyPaused) {
        // This play is not recorded, so its time must not land on the last one.
        currentListenAt = null;
      }
    }
    // Once the tap's own work is done: a skip ended by a pause in the same moment was never heard.
    if (!isQueued) {
      isQueued = true;
      queueMicrotask(record);
    }
  };

  void load();
  follow();
  controller.subscribe(follow);
  subscribePreferences(follow);
  AppState.addEventListener('change', (state) => {
    if (state !== 'active') {
      // A closed app keeps most of the current listen. A save still waiting is written now: timers stop once Muse is hidden.
      setSeconds(controller.getListenSeconds());
      if (saveTimer) {
        save();
      }
    }
  });
}
