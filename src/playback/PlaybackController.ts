import AsyncStorage from '@react-native-async-storage/async-storage';
import { isRunningInExpoGo } from 'expo';
import {
  createAudioPlaylist,
  setAudioModeAsync,
  type AudioMetadata,
  type AudioPlaylist,
  type AudioPlaylistStatus,
} from 'expo-audio';
import { AppState, type AppStateStatus } from 'react-native';

import {
  addAudioBecomingNoisyListener,
  addHeadphonesConnectedListener,
  clearImageMemory,
} from '../../modules/muse-audio-metadata';
import { lockScreenArtwork, lockScreenCoverKey } from './lockScreenArtwork';
import { syncNotificationButtons } from './notificationButtons';
import { recordListens } from '../history/listens';
import { subscribeSongCovers } from '../library/covers';
import { getPreferences, SLEEP_FADE_SECONDS, subscribePreferences } from '../settings/preferences';
import { getTrackSpeed, subscribeTrackSpeeds } from '../library/trackSpeeds';
import { getStartSpot, keepSpot, loadTrackSpots } from '../library/trackSpots';
import { startEqualizer } from '../equalizer/equalizerStore';
import { isBitPerfectEngaged, subscribeOutput } from './output';
import type { MusicTrack, RepeatMode } from '../types';
import { savedSpot, withQueued } from './queueOrder';

export const PLAYBACK_STATE_KEY = '@muse/playback-state/v1';
/** The position alone, saved every few seconds while playing so the whole queue is not rewritten each time. Backups skip it (playback-state prefix). */
const PLAYBACK_POSITION_KEY = '@muse/playback-state-position/v1';

/**
 * The native player only ever holds a small window of the queue: a couple of
 * songs behind the current one and a few ahead. The full queue lives here in
 * JS. Every native playlist call blocks the JS thread on the UI thread and
 * emits a status event, so loading a 600-song queue one `add()` at a time
 * froze the app. A window keeps every queue change to a handful of calls,
 * while lock-screen next/previous still work natively and playback carries
 * on for several songs even if JS is slow to respond.
 */
/**
 * Expo Go is a prebuilt app, so Muse's app.json plugins never reach it and
 * expo-audio's playback service is missing there. Turning on lock-screen
 * controls would only log "service binding failed" on every play. Songs
 * still play in Expo Go; lock-screen controls and background play need a
 * real build.
 */
const CAN_USE_LOCK_SCREEN = !isRunningInExpoGo();

// Every add or remove is a blocking call, so a tap on a song costs one per
// slot. Three ahead still carries the lock screen's Next while JS is slow.
const TRACKS_BEHIND = 1;
const TRACKS_AHEAD = 3;
/**
 * After this controller edits the native queue, reports already on their way
 * describe the old layout. For this long they are skipped without asking the
 * player (each question is another blocking call); a fresh report follows.
 */
const STALE_REPORT_MS = 1000;
/** Next / Previous taps closer than this make a burst: the native player follows only the last one. */
const SKIP_BURST_MS = 600;
/** In a burst, the native player follows this long after the last tap. */
const SKIP_SETTLE_MS = 300;
/** From a skip until its slide is at rest (SongStage's longest is 520 ms). */
const SKIP_SLIDE_MS = 600;
const SAVE_INTERVAL_MS = 10_000;
const STATUS_INTERVAL_MS = 1000;
/** Loading shows only when the player has been buffering at least this long. */
const SLOW_LOAD_MS = 900;
/** How long a tap's play or pause wins over reports that were already sent. */
const EXPECTED_STATE_MS = 1500;

export type PlaybackSnapshot = {
  queue: MusicTrack[];
  queueIndex: number;
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  isBuffering: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  error: string;
  /** Increases each time a song starts as a new listen. */
  playRequestId: number;
  /** When the sleep timer pauses playback, as a Date.now() time, or null. */
  sleepTimerEndsAt: number | null;
  /** The sleep timer pauses when the current song ends, instead of at a time. */
  sleepAtTrackEnd: boolean;
  /** Where the queue came from ("Library", an album, a playlist), for "Playing from". */
  queueSource: string | null;
  /** The saved song has been looked for (restore finished), found or not. */
  restored: boolean;
};

export type PlaybackProgress = {
  currentTime: number;
  duration: number;
};

type SavedPlaybackState = {
  trackIds: string[];
  currentTrackId: string;
  position: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  /** Queue order before shuffling, so turning shuffle off restores it. */
  originalTrackIds?: string[];
  queueSource?: string;
  /** The current song's spot, since a song can be in the queue twice. Missing in older saves. */
  queueIndex?: number;
};

type Listener = () => void;

const INITIAL_SNAPSHOT: PlaybackSnapshot = {
  queue: [],
  queueIndex: 0,
  currentTrack: null,
  isPlaying: false,
  isBuffering: false,
  shuffle: false,
  repeatMode: 'none',
  error: '',
  playRequestId: 0,
  sleepTimerEndsAt: null,
  sleepAtTrackEnd: false,
  queueSource: null,
  restored: false,
};

export class PlaybackController {
  private readonly player: AudioPlaylist;
  private subscriptions: { remove: () => void }[] = [];
  private snapshot: PlaybackSnapshot = INITIAL_SNAPSHOT;
  private progress: PlaybackProgress = { currentTime: 0, duration: 0 };
  private readonly snapshotListeners = new Set<Listener>();
  private readonly progressListeners = new Set<Listener>();
  /** Queue index of each song loaded in the native player, in native order. */
  private window: number[] = [];
  /** Native index of the current song, as this controller last left it. */
  private nativeIndex = 0;
  private originalQueue: MusicTrack[] = [];
  private isLockScreenActive = false;
  /** The song the lock screen shows, so a resume does not resend it. */
  private lockScreenTrack: MusicTrack | null = null;
  /** What picked the lock screen's current picture (lockScreenCoverKey). */
  private lockScreenCover = '';
  private artworkRequest = 0;
  /** When this controller last changed the native queue or its position. */
  private windowEditedAt = 0;
  private hasCountedCurrentListen = false;
  /**
   * After a play or pause, the state the player was told to reach. Until it
   * reports that state (or a short while passes), older reports that were
   * already on their way are not allowed to flip the button back.
   */
  private expectedPlaying: { playing: boolean; until: number } | null = null;
  private expectedPlayingTimer: ReturnType<typeof setTimeout> | null = null;
  /** When the player started reporting "buffering", or null. */
  private bufferingSince: number | null = null;
  /** Seconds heard of the current listen, and of the one before it. */
  private listenSeconds = 0;
  private finishedListenSeconds = 0;
  private lastStatusAt = 0;
  /** When `progress` last changed (a report or a seek), for estimates between reports. */
  private progressAt = 0;
  private audioModeReady: Promise<void> | null = null;
  private canPersist = false;
  private lastSavedAt = 0;
  /** What the last full save wrote; while it still matches, a save writes only the position. */
  private savedShape: readonly unknown[] = [];
  /**
   * Restored position, applied once the song has loaded. A seek sent before
   * that is dropped, and the first report of 0:00 would then be saved.
   */
  private pendingSeek: number | null = null;
  private isApplyingSeek = false;
  /** Last report that said playing, to tell a disconnect mid-song from one while paused. */
  private lastPlayingAt = 0;
  /** When Muse paused because headphones went away, or null. Cleared by any play or pause since. */
  private pausedForDisconnectAt: number | null = null;
  /** Playback speed; 1 is normal. */
  private speed = 1;
  // Fade between songs (Settings › Playback › Crossfade).
  /** The song started by a faded ending, so it fades in. */
  private fadeInCurrent = false;
  /** The song is in its fade-out, so the next one should fade in. */
  private isFadingOut = false;
  private appliedVolume = 1;
  /** Muse's part of the volume slider's 1-100, between two of the phone's steps (fineVolume.ts); every fade scales it. */
  private fineGain = 1;
  /** A skip burst is waiting to load its last song: the old song stays muted until then (resetFade ends it). */
  private isSkipSilent = false;
  private fadeTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    void loadTrackSpots();
    this.player = createAudioPlaylist({
      sources: [],
      updateInterval: STATUS_INTERVAL_MS,
      loop: 'none',
    });
    // Equalizer effects ride on this player's audio session.
    startEqualizer(this.player);
    // The controller lives for the whole app session. These are only removed
    // by `dispose`, when development code reloads replace it.
    this.subscriptions = [
      this.player.addListener('playlistStatusUpdate', this.handleStatus),
      this.player.addListener('trackChanged', this.handleTrackChanged),
      AppState.addEventListener('change', this.handleAppStateChange),
      // A song's saved speed can change (or load) at any time.
      { remove: subscribeTrackSpeeds(this.applyTrackSpeed) },
      // A new cover for the playing song reaches the lock screen at once.
      { remove: subscribeSongCovers(this.refreshLockScreenCover) },
      { remove: subscribePreferences(this.refreshLockScreenCover) },
      // Bit-perfect output plays at 1x (speed would resample the song).
      { remove: subscribeOutput(this.applyTrackSpeed) },
      // Here, not in Muse's screen: music also plays with that closed.
      addAudioBecomingNoisyListener(() => this.handleDisconnect(!getPreferences().pauseOnDisconnect)),
      // Settings › Sound › Resume on reconnect.
      addHeadphonesConnectedListener(() => {
        const { pauseOnDisconnect, resumeOnConnect } = getPreferences();
        if (pauseOnDisconnect && resumeOnConnect) {
          this.resumeAfterReconnect();
        }
      }),
    ];
  }

  /** Stops and releases the native player. Development reloads only. */
  dispose() {
    this.pendingLoad = null;
    this.subscriptions.forEach((subscription) => subscription.remove());
    this.subscriptions = [];
    if (this.expectedPlayingTimer) {
      clearTimeout(this.expectedPlayingTimer);
    }
    if (this.fadeTimer) {
      clearInterval(this.fadeTimer);
    }
    if (this.lookAfterEditTimer) {
      clearTimeout(this.lookAfterEditTimer);
    }
    this.snapshotListeners.clear();
    this.progressListeners.clear();
    try {
      this.player.pause();
      this.player.release();
    } catch {
      // Already released.
    }
  }

  // ---------------------------------------------------------------------------
  // Store plumbing for useSyncExternalStore

  subscribe = (listener: Listener) => {
    this.snapshotListeners.add(listener);
    return () => {
      this.snapshotListeners.delete(listener);
    };
  };

  getSnapshot = () => this.snapshot;

  subscribeProgress = (listener: Listener) => {
    this.progressListeners.add(listener);
    return () => {
      this.progressListeners.delete(listener);
    };
  };

  getProgress = () => this.progress;

  /** The position now: the last report moved on by the time since, while playing (reports come once a second). */
  getEstimatedTime = () => {
    const { currentTime, duration } = this.progress;
    if (!this.snapshot.isPlaying) {
      return currentTime;
    }
    const since = Math.min(1.5, (Date.now() - this.progressAt) / 1000) * this.speed;
    return duration > 0 ? Math.min(duration, currentTime + since) : currentTime + since;
  };

  /** Seconds heard so far of the current listen. */
  getListenSeconds = () => this.listenSeconds;

  /** Seconds heard of the listen that ended when the current one started. */
  getFinishedListenSeconds = () => this.finishedListenSeconds;

  private update(partial: Partial<PlaybackSnapshot>) {
    if (partial.isPlaying !== undefined && partial.isPlaying !== this.snapshot.isPlaying) {
      // The estimate counts from here: no time passed in the song while paused.
      this.progressAt = Date.now();
      // Paused while away (notification, headphones, sleep timer): covers go, as on leaving paused.
      if (!partial.isPlaying && AppState.currentState !== 'active') {
        clearImageMemory();
      }
    }
    this.snapshot = { ...this.snapshot, ...partial };
    this.snapshotListeners.forEach((listener) => listener());
  }

  private updateProgress(next: PlaybackProgress) {
    if (
      next.currentTime === this.progress.currentTime &&
      next.duration === this.progress.duration
    ) {
      return;
    }
    this.progress = next;
    this.progressAt = Date.now();
    // Only screens read it, and none shows in the background: they catch up on return.
    if (AppState.currentState === 'active') {
      this.progressListeners.forEach((listener) => listener());
    }
  }

  /**
   * Shows play or pause right away instead of waiting up to a second for the
   * player's next report, so the button and progress bar respond on tap.
   */
  private expectPlaying(playing: boolean) {
    this.expectedPlaying = { playing, until: Date.now() + EXPECTED_STATE_MS };
    if (this.snapshot.isPlaying !== playing || this.snapshot.isBuffering) {
      this.update({ isPlaying: playing, isBuffering: false });
    }
    // A failed play (missing file, a phone call holding audio) can send its
    // last report inside the window, or none at all. Ask the player after.
    if (this.expectedPlayingTimer) {
      clearTimeout(this.expectedPlayingTimer);
    }
    this.expectedPlayingTimer = setTimeout(() => {
      this.expectedPlayingTimer = null;
      this.expectedPlaying = null;
      const actual = this.player.playing;
      if (actual !== this.snapshot.isPlaying) {
        this.update({ isPlaying: actual, isBuffering: false });
      }
    }, EXPECTED_STATE_MS + 100);
  }

  /**
   * Switches the current song, with its position reset to the start at once.
   * Otherwise the progress bar keeps the old song's position until the
   * player's next report and jumps back a moment later. A track left halfway
   * goes on from there (Settings, Start over or continue): its start is that
   * spot, and `seekToStart` takes the native player to it.
   */
  private showTrack(partial: Partial<PlaybackSnapshot> & { currentTrack: MusicTrack | null }) {
    const isNewSong = partial.currentTrack?.id !== this.snapshot.currentTrack?.id;
    if (isNewSong) {
      const next = partial.currentTrack;
      const start = next ? getStartSpot(next.id, next.duration) : 0;
      this.pendingSeek = start > 0 ? start : null;
      this.updateProgress({ currentTime: start, duration: next?.duration ?? 0 });
    }
    this.update(partial);
    if (isNewSong) {
      this.applyTrackSpeed();
    }
  }

  /** Call before the player is touched: clearing it can report 0 seconds for the song being left. */
  private keepCurrentSpot() {
    const { currentTrack } = this.snapshot;
    if (currentTrack) {
      keepSpot(currentTrack.id, this.progress.currentTime, this.progress.duration || currentTrack.duration);
    }
  }

  /** At once, so a continued track is not heard from its beginning first. handleStatus seeks again if this came too early. */
  private seekToStart() {
    if (this.pendingSeek !== null) {
      void this.player.seekTo(this.pendingSeek).catch(() => undefined);
    }
  }

  // ---------------------------------------------------------------------------
  // Public actions

  /** Sets the audio session once. Background play depends on it. */
  ensureAudioMode = (): Promise<void> => {
    if (!this.audioModeReady) {
      this.audioModeReady = setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: 'doNotMix',
        allowsRecording: false,
        shouldPlayInBackground: true,
        shouldRouteThroughEarpiece: false,
      }).catch((error: unknown) => {
        this.audioModeReady = null;
        throw error;
      });
    }
    return this.audioModeReady;
  };

  /**
   * Plays `track`, queueing the other playable songs after it. Tapping the
   * current song resumes it where it left off and never pauses it (the list
   * opens the full player instead), unless `freshQueue` is set: Play and
   * Shuffle buttons always start the new list, even on the current song.
   */
  playTrack = async (
    track: MusicTrack,
    playableTracks: MusicTrack[],
    {
      freshQueue = false,
      source,
    }: {
      freshQueue?: boolean;
      /** Where this list is from, shown as "Playing from" in the full player. */
      source?: string;
    } = {},
  ) => {
    if (!track.uri) {
      this.setError('This song is not available on your device.');
      return;
    }

    this.setError('');
    if (!freshQueue && this.snapshot.currentTrack?.id === track.id) {
      this.flushPendingLoad();
    } else {
      // A quick second tap replaces the first one's load, still waiting for
      // its frame, instead of paying for both.
      this.pendingLoad = null;
    }
    try {
      await this.ensureAudioMode();

      if (!freshQueue && this.snapshot.currentTrack?.id === track.id) {
        if (!this.snapshot.isPlaying) {
          await this.resume();
        }
        return;
      }

      // The songs after the tapped one come next, then the ones before it,
      // as in a music app's list (and Next still wraps to the start).
      const start = playableTracks.findIndex((item) => item.id === track.id);
      const fromTapped =
        start < 0
          ? playableTracks
          : [...playableTracks.slice(start + 1), ...playableTracks.slice(0, start)];
      const orderedTracks = [
        track,
        ...fromTapped.filter((item) => item.id !== track.id && item.uri),
      ];
      this.originalQueue = orderedTracks;
      const queue = this.snapshot.shuffle
        ? [track, ...shuffleTracks(orderedTracks.slice(1))]
        : orderedTracks;

      // Sound first, then the screen: only the tapped song goes to the player
      // now (four quick native calls), so it starts about 100 ms sooner than
      // when the whole queue waited for the new screen's frame. The songs
      // around it and the lock screen, a longer run of blocking calls, load
      // once that frame is up, so a tap still never looks stuck. Reports until
      // then are skipped (windowEditedAt).
      this.keepCurrentSpot();
      this.startTappedSong(track);
      this.showTrack({ queue, queueIndex: 0, currentTrack: track, queueSource: source ?? null });
      this.hasCountedCurrentListen = false;
      this.expectPlaying(true);
      this.deferLoad(() => {
        this.refillWindow();
        this.startPlayback(true);
      });
    } catch (error) {
      this.setError(
        error instanceof Error ? error.message : 'Could not play this song.',
      );
    }
  };

  /**
   * The tapped song alone in the player, playing: it becomes queue index 0,
   * and refillWindow adds the songs behind and ahead of it later.
   */
  private startTappedSong(track: MusicTrack) {
    this.clearExpiredSleepTimer();
    this.pendingSeek = null;
    this.player.clear();
    this.player.add({ uri: track.uri ?? '', name: track.title });
    this.window = [0];
    this.nativeIndex = 0;
    this.player.skipTo(0);
    const start = getStartSpot(track.id, track.duration);
    if (start > 0 && track.id !== this.snapshot.currentTrack?.id) {
      void this.player.seekTo(start).catch(() => undefined);
    }
    this.resetFade();
    this.windowEditedAt = Date.now();
    this.player.play();
  }

  /** A timer that ran out while already paused must not stop the next play. */
  private clearExpiredSleepTimer() {
    const { sleepTimerEndsAt } = this.snapshot;
    if (sleepTimerEndsAt !== null && Date.now() >= sleepTimerEndsAt) {
      this.update({ sleepTimerEndsAt: null });
    }
  }

  /** A queue load waiting for the frame that shows its song. */
  private pendingLoad: (() => void) | null = null;
  /** The waiting load is a skip's: the next skip replaces it rather than running it first. */
  private pendingIsSkip = false;
  private skipTimer: ReturnType<typeof setTimeout> | undefined;
  private lastSkipAt = 0;

  private deferLoad(load: () => void) {
    this.pendingLoad = load;
    this.pendingIsSkip = false;
    // Two frames: the first mounts the new screen, the second has drawn it.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (this.pendingLoad === load) {
          this.flushPendingLoad();
        }
      }),
    );
  }

  /**
   * Runs a load still waiting for its frame. Every other action calls this
   * first, so nothing ever acts on a half-loaded queue.
   */
  private flushPendingLoad() {
    const load = this.pendingLoad;
    if (!load) {
      return;
    }
    this.pendingLoad = null;
    this.pendingIsSkip = false;
    clearTimeout(this.skipTimer);
    try {
      load();
    } catch (error) {
      // Never left muted by a skip burst whose load failed.
      this.resetFade();
      this.setError(error instanceof Error ? error.message : 'Could not play this song.');
    }
  }

  /**
   * Android pauses by itself when headphones or Bluetooth audio disconnect.
   * With "Pause on disconnect" off (`keepPlaying`), this plays on, through the
   * speaker. Either way it only acts if music was actually playing.
   */
  handleDisconnect = (keepPlaying: boolean) => {
    this.flushPendingLoad();
    if (!this.snapshot.currentTrack || Date.now() - this.lastPlayingAt > 2000) {
      return;
    }
    if (!keepPlaying) {
      // Remembered for Resume on reconnect.
      this.pausedForDisconnectAt = Date.now();
      // Android paused the player, but a skip or tapped song just run above may have started it again, on the speaker.
      this.player.pause();
      this.expectPlaying(false);
      return;
    }
    // Plays again after the player's own pause lands, so it does not undo
    // this: on that pause's report (reports still arrive in the background),
    // or on this timer when the pause landed first.
    this.keepPlayingUntil = Date.now() + 2000;
    setTimeout(this.keepPlayingAfterDisconnect, 400);
  };

  /** Until when a pause is the headphones' and should be played through; 0 when not. */
  private keepPlayingUntil = 0;

  private keepPlayingAfterDisconnect = () => {
    // Timers wait while Muse is in the background. Hours later, this must not
    // start the speaker.
    if (Date.now() < this.keepPlayingUntil && !this.player.playing) {
      this.keepPlayingUntil = 0;
      this.startPlayback();
    }
  };

  /**
   * Headphones came back. Plays again only when Muse paused because they
   * went away, and nothing has played or been paused by hand since.
   */
  resumeAfterReconnect = () => {
    const pausedForDisconnect = this.pausedForDisconnectAt !== null;
    this.pausedForDisconnectAt = null;
    if (pausedForDisconnect && !this.snapshot.isPlaying && this.snapshot.currentTrack) {
      this.togglePlayback();
    }
  };

  /**
   * Plays the current song at its own saved speed (1x unless set in the
   * player). Pitch stays natural (ExoPlayer's speed setting); the progress
   * bar reads it.
   */
  private applyTrackSpeed = () => {
    const track = this.snapshot.currentTrack;
    const speed = track && !isBitPerfectEngaged() ? getTrackSpeed(track.id) : 1;
    if (speed !== this.speed) {
      this.speed = speed;
      this.player.playbackRate = speed;
      // The progress bar re-times its glide for the new speed right away.
      this.progressListeners.forEach((listener) => listener());
    }
  };

  getPlaybackSpeed = () => this.speed;

  togglePlayback = () => {
    this.flushPendingLoad();
    // A tap of your own replaces any pause the headphones caused.
    this.pausedForDisconnectAt = null;
    this.keepPlayingUntil = 0;
    if (this.snapshot.isPlaying) {
      this.player.pause();
      this.expectPlaying(false);
      return;
    }
    if (!this.snapshot.currentTrack) {
      return;
    }
    this.setError('');
    this.ensureAudioMode()
      .then(() => this.resume())
      .catch((error: unknown) => {
        this.setError(
          error instanceof Error ? error.message : 'Could not play this song.',
        );
      });
  };

  pause = () => {
    this.flushPendingLoad();
    this.pausedForDisconnectAt = null;
    this.keepPlayingUntil = 0;
    this.player.pause();
    this.expectPlaying(false);
  };

  // A tap on next or previous always moves, wrapping around the ends of the
  // queue, so two songs never strand you on the last one. Only a song ending
  // by itself stops at the end, unless repeat is on (see `neighbour`).
  /**
   * The song Next (1) or Previous (-1) would move to, or null when it would
   * not move: Previous restarts the song instead once it is past 3 seconds.
   * The mini player reads it to show the next title before the skip lands.
   */
  trackAfterSkip = (direction: 1 | -1): MusicTrack | null => {
    const { queue, queueIndex } = this.snapshot;
    const restartsFirst = getPreferences().previousButton === 'restart';
    // A skip's song that has not started yet is at its start: the time read is still the song left behind, so
    // Next then Previous restarted the wrong song instead of going back.
    const playedTime = this.pendingIsSkip ? 0 : this.progress.currentTime;
    if (queue.length < 2 || (direction === -1 && restartsFirst && playedTime > 3)) {
      return null;
    }
    return queue[(queueIndex + direction + queue.length) % queue.length] ?? null;
  };

  /** Whether the player has this song's file open, or may open it any moment: the one playing and those beside it. */
  isHeld = (trackId: string): boolean =>
    this.snapshot.currentTrack?.id === trackId || this.window.some((index) => this.snapshot.queue[index]?.id === trackId);

  skipNext = () => {
    this.flushUnlessSkip();
    const { queue, queueIndex } = this.snapshot;
    if (!this.trackAfterSkip(1)) {
      return;
    }
    this.skipShown((queueIndex + 1) % queue.length);
  };

  skipPrevious = () => {
    this.flushUnlessSkip();
    const { queue, queueIndex } = this.snapshot;
    if (!this.trackAfterSkip(-1)) {
      this.flushPendingLoad();
      this.pendingSeek = null;
      // At once, not at the next report: the sleep check reads a jump from the end to 0 as a loop.
      this.updateProgress({ currentTime: 0, duration: this.progress.duration });
      void this.player.seekTo(0).catch(() => undefined);
      return;
    }
    this.skipShown((queueIndex - 1 + queue.length) % queue.length);
  };

  /** Runs any waiting load but a skip's, which the next skip replaces. */
  private flushUnlessSkip() {
    if (!this.pendingIsSkip) {
      this.flushPendingLoad();
    }
  }

  /**
   * Next / Previous, screen first: the song shows at once and the native player (a run of blocking calls)
   * follows on the frame after, as for a tapped song. Taps in quick succession make a burst: each only moves
   * the screen, and the player follows once, to the last one, a moment after the taps stop. A song that already
   * sounds has only the rest to do (its neighbours, the lock screen, the listen count): that waits for the slide
   * to end, as those calls came in its middle. Paused stays paused: Next and Previous move, they do not press play.
   */
  private skipShown(queueIndex: number) {
    const track = this.snapshot.queue[queueIndex];
    if (!track) {
      return;
    }
    this.keepCurrentSpot();
    const play = this.snapshot.isPlaying;
    const now = Date.now();
    const burst = now - this.lastSkipAt < SKIP_BURST_MS;
    this.lastSkipAt = now;
    // Sound first, as for a tapped song: a lone skip while playing, to a song the player already holds, switches
    // now with one quick native call (~80 ms sooner); only the window refill and the lock screen wait.
    const heldAt =
      play && !burst && AppState.currentState === 'active' ? this.findInWindow(queueIndex) : null;
    if (heldAt !== null) {
      this.player.skipTo(heldAt);
      this.resetFade();
      this.nativeIndex = heldAt;
      // The new song buffers for a moment: not a pause to show.
      this.expectPlaying(true);
    }
    // Reports from the song still playing describe the old one until the player follows.
    this.windowEditedAt = Date.now();
    this.showTrack({ queueIndex, currentTrack: track });
    if (heldAt !== null) {
      this.seekToStart();
    }
    this.hasCountedCurrentListen = false;
    this.setError('');
    const load =
      heldAt === null
        ? () => {
            // As it is by then, not as at the tap: a headset or the lock screen can have paused the song still playing,
            // and its report may still be on the way.
            const isOn = this.snapshot.isPlaying && (this.player.playing || this.player.isBuffering);
            this.skipToQueueIndex(queueIndex, isOn, isOn);
          }
        : () => {
            this.refillWindow();
            // Reports since the skip are about this song: counting from the refill would hold its time back.
            this.windowEditedAt = now;
            this.startPlayback(true);
          };
    if (AppState.currentState !== 'active') {
      // No screen to show first (a widget's Next), and no frame would ever come to run it.
      this.flushPendingLoad();
      load();
      return;
    }
    if (burst || heldAt !== null) {
      // Silent until the player follows: the song still playing is one the screen left several taps ago.
      if (burst && play) {
        this.isSkipSilent = true;
        if (this.appliedVolume !== 0) {
          this.appliedVolume = 0;
          this.player.volume = 0;
        }
      }
      this.pendingLoad = load;
      clearTimeout(this.skipTimer);
      this.skipTimer = setTimeout(() => {
        if (this.pendingLoad === load) {
          this.flushPendingLoad();
        }
      }, burst ? SKIP_SETTLE_MS : SKIP_SLIDE_MS);
    } else {
      this.deferLoad(load);
    }
    this.pendingIsSkip = true;
  }

  /** `play` false loads the song at its start and leaves it paused. `sounding`: the music is on already. */
  skipToQueueIndex = (queueIndex: number, play = true, sounding = false) => {
    this.flushPendingLoad();
    const track = this.snapshot.queue[queueIndex];
    if (!track) {
      this.resetFade();
      return;
    }

    // A skip already showing its song (skipShown) does not tell every screen again.
    const shown = this.snapshot.queueIndex === queueIndex && this.snapshot.currentTrack?.id === track.id;
    if (!shown) {
      this.keepCurrentSpot();
    }
    const nativePosition = this.findInWindow(queueIndex);
    if (nativePosition === null) {
      if (!shown) {
        this.showTrack({ queueIndex, currentTrack: track });
      }
      this.loadWindowAt(queueIndex);
    } else {
      this.player.skipTo(nativePosition);
      // A skip you chose cuts over at once (only a song ending on its own fades). After the skip, not before:
      // a skip burst's silence lasts until the old song is gone. loadWindowAt does the same.
      this.resetFade();
      this.nativeIndex = nativePosition;
      this.windowEditedAt = Date.now();
      if (!shown) {
        this.showTrack({ queueIndex, currentTrack: track });
      }
      this.seekToStart();
      this.refillWindow();
    }
    this.hasCountedCurrentListen = false;
    this.setError('');
    // The player keeps its paused state across a skip; only the lock
    // screen and the saved spot need the new song.
    const stayPaused = () => {
      this.updateLockScreen(track);
      this.save();
    };
    if (!play) {
      stayPaused();
      return;
    }
    this.expectPlaying(true);
    this.ensureAudioMode()
      // Pause runs a waiting skip first, so it lands before this: it must not be undone. Nor must a headset's pause
      // landing just now, so music that is on is not told to play: it goes on by itself, unless loadWindowAt stopped it.
      .then(() =>
        this.expectedPlaying?.playing === false ? stayPaused() : this.startPlayback(sounding && nativePosition !== null),
      )
      .catch((error: unknown) => {
        this.setError(
          error instanceof Error ? error.message : 'Could not play this song.',
        );
      });
  };

  toggleShuffle = () => {
    this.flushPendingLoad();
    this.syncWithNativeTrack();
    const { queue, queueIndex, currentTrack, shuffle } = this.snapshot;
    const nextShuffle = !shuffle;
    if (queue.length < 2 || !currentTrack) {
      this.update({ shuffle: nextShuffle });
      this.save();
      return;
    }

    let nextQueue: MusicTrack[];
    let nextIndex: number;
    if (nextShuffle) {
      nextQueue = [
        currentTrack,
        ...shuffleTracks(queue.filter((_, index) => index !== queueIndex)),
      ];
      nextIndex = 0;
    } else {
      const originalIndex = this.originalQueue.findIndex(
        (track) => track.id === currentTrack.id,
      );
      if (originalIndex >= 0) {
        nextQueue = this.originalQueue;
        nextIndex = originalIndex;
      } else {
        nextQueue = [
          currentTrack,
          ...queue.filter((_, index) => index !== queueIndex),
        ];
        nextIndex = 0;
      }
    }

    this.update({ queue: nextQueue, queueIndex: nextIndex, shuffle: nextShuffle });
    this.resetWindowAroundCurrent();
    this.save();
  };

  cycleRepeatMode = () => {
    this.flushPendingLoad();
    this.syncWithNativeTrack();
    const { repeatMode } = this.snapshot;
    const nextMode: RepeatMode =
      repeatMode === 'none' ? 'all' : repeatMode === 'all' ? 'single' : 'none';
    // Repeat-all wraps the queue in JS (see `neighbour`), so the native player
    // only needs to know about single-song looping. Changing the property in
    // place never interrupts the current song.
    this.player.loop = nextMode === 'single' ? 'single' : 'none';
    this.update({ repeatMode: nextMode });
    this.resetWindowAroundCurrent();
    this.save();
  };

  seekToRatio = (ratio: number) => {
    this.flushPendingLoad();
    const { duration } = this.progress;
    if (duration <= 0) {
      return;
    }
    const position = Math.max(0, Math.min(1, ratio)) * duration;
    this.pendingSeek = null;
    this.updateProgress({ currentTime: position, duration });
    void this.player.seekTo(position).catch(() => undefined);
  };

  /**
   * Pauses playback after `minutes`. Checked on each native status update,
   * not with a JS timer: Android stops JS timers while the app is in the
   * background, which is exactly when a sleep timer runs.
   */
  startSleepTimer = (minutes: number) => {
    this.update({
      sleepTimerEndsAt: Date.now() + minutes * 60 * 1000,
      sleepAtTrackEnd: false,
      error: '',
    });
  };

  /**
   * Pauses when the current song ends. Caught on the native song change
   * (and on a repeat-one loop), so it works in the background too.
   */
  sleepAtTrackEnd = () => {
    this.update({ sleepTimerEndsAt: null, sleepAtTrackEnd: true, error: '' });
  };

  clearSleepTimer = () => {
    if (this.snapshot.sleepTimerEndsAt !== null || this.snapshot.sleepAtTrackEnd) {
      this.update({ sleepTimerEndsAt: null, sleepAtTrackEnd: false });
    }
  };

  /** The end-of-song timer fired: stop on the song that just started, at its start. */
  private sleepNow() {
    this.player.pause();
    this.expectPlaying(false);
    // A continued track's start is its spot, already on its way.
    if (this.pendingSeek === null) {
      void this.player.seekTo(0).catch(() => undefined);
    }
    // A timer ending is a plain pause, not an error (no notice, no Skip).
    this.update({ sleepAtTrackEnd: false });
    this.save();
  }

  /**
   * Play next (`next`) or Add to queue (`end`). A song already coming up
   * moves instead of playing twice; the current song is never added. Returns
   * how many songs were queued. With nothing playing, the songs just play.
   */
  enqueue = (tracks: MusicTrack[], position: 'next' | 'end'): number => {
    const playable = tracks.filter((track) => track.uri);
    if (playable.length === 0) {
      return 0;
    }
    if (!this.snapshot.currentTrack) {
      void this.playTrack(playable[0], playable, { freshQueue: true });
      return playable.length;
    }
    this.flushPendingLoad();
    this.syncWithNativeTrack();
    const { queue, queueIndex, currentTrack, shuffle } = this.snapshot;
    const adds = playable.filter((track) => track.id !== currentTrack?.id);
    if (adds.length === 0) {
      return 0;
    }
    const ids = new Set(adds.map((track) => track.id));
    const nextQueue = withQueued(queue, queueIndex, adds, position);
    if (shuffle) {
      // Turning shuffle off later keeps them, right after the current song or at the end.
      const original = this.originalQueue.filter((track) => !ids.has(track.id));
      const at = original.findIndex((track) => track.id === currentTrack?.id);
      this.originalQueue =
        position === 'next' && at >= 0
          ? [...original.slice(0, at + 1), ...adds, ...original.slice(at + 1)]
          : [...original, ...adds];
    } else {
      this.originalQueue = nextQueue;
    }
    this.update({ queue: nextQueue });
    this.resetWindowAroundCurrent();
    this.save();
    return adds.length;
  };

  /** Plays a song now (a past song tapped in Up Next) without dropping the rest of the queue. */
  playNow = (track: MusicTrack) => {
    if (track.id === this.snapshot.currentTrack?.id) {
      return;
    }
    if (this.enqueue([track], 'next') > 0) {
      this.skipToQueueIndex(this.snapshot.queueIndex + 1);
    }
  };

  /** Empties Up Next. What already played and the current song stay. */
  clearUpNext = () => {
    this.flushPendingLoad();
    this.syncWithNativeTrack();
    const { queue, queueIndex, currentTrack, shuffle } = this.snapshot;
    if (queueIndex >= queue.length - 1) {
      return;
    }
    const nextQueue = queue.slice(0, queueIndex + 1);
    if (shuffle) {
      const kept = new Set(nextQueue.map((track) => track.id));
      this.originalQueue = this.originalQueue.filter(
        (track) => kept.has(track.id) || track.id === currentTrack?.id,
      );
    } else {
      this.originalQueue = nextQueue;
    }
    this.update({ queue: nextQueue });
    this.resetWindowAroundCurrent();
    this.save();
  };

  setError = (message: string) => {
    if (message !== this.snapshot.error) {
      this.update({ error: message });
    }
  };

  /**
   * Swaps in the library's latest copies of queued songs, keeping the order
   * and the current position. Without this the player keeps showing the
   * details (title, artwork) a song had when it was queued, even after a
   * rescan updates them.
   */
  syncTracks = (libraryTracks: MusicTrack[]) => {
    const { queue, currentTrack } = this.snapshot;
    if (queue.length === 0) {
      return;
    }
    const latest = new Map(libraryTracks.map((track) => [track.id, track]));
    const refresh = (track: MusicTrack) => latest.get(track.id) ?? track;
    const nextQueue = queue.map(refresh);
    this.originalQueue = this.originalQueue.map(refresh);
    if (nextQueue.every((track, index) => track === queue[index])) {
      return;
    }
    const nextCurrent = currentTrack ? refresh(currentTrack) : null;
    this.update({ queue: nextQueue, currentTrack: nextCurrent });
    if (nextCurrent && nextCurrent !== currentTrack) {
      this.updateLockScreen(nextCurrent);
    }
  };

  /**
   * Moves an upcoming song to another upcoming spot (Up Next drag). The
   * current song never moves, so playback is not interrupted.
   */
  moveQueueItem = (from: number, to: number) => {
    this.flushPendingLoad();
    this.syncWithNativeTrack();
    const { queue, queueIndex, shuffle } = this.snapshot;
    const isUpcoming = (index: number) => index > queueIndex && index < queue.length;
    if (from === to || !isUpcoming(from) || !isUpcoming(to)) {
      return;
    }
    const nextQueue = [...queue];
    const [moved] = nextQueue.splice(from, 1);
    nextQueue.splice(to, 0, moved);
    // A hand-made order becomes the order to return to when shuffle is off.
    if (!shuffle) {
      this.originalQueue = nextQueue;
    }
    this.update({ queue: nextQueue });
    this.resetWindowAroundCurrent();
    this.save();
  };

  /** Takes one upcoming song out of the queue. It stays in the library. */
  removeFromQueue = (index: number) => {
    this.flushPendingLoad();
    this.syncWithNativeTrack();
    const { queue, queueIndex, shuffle } = this.snapshot;
    if (index <= queueIndex || index >= queue.length) {
      return;
    }
    const removed = queue[index];
    const nextQueue = queue.filter((_, position) => position !== index);
    this.originalQueue = shuffle
      ? this.originalQueue.filter((track) => track.id !== removed.id)
      : nextQueue;
    this.update({ queue: nextQueue });
    this.resetWindowAroundCurrent();
    this.save();
  };

  /**
   * Takes deleted songs out of the queue, all in one go: one native rebuild
   * and one save, however many went (a removed SD card can take hundreds).
   * If the playing song went, the next one takes its place, and keeps
   * playing if music was on.
   */
  removeTracks = (trackIds: ReadonlySet<string>) => {
    this.flushPendingLoad();
    this.syncWithNativeTrack();
    const { queue, queueIndex, currentTrack, isPlaying } = this.snapshot;
    this.originalQueue = this.originalQueue.filter((track) => !trackIds.has(track.id));
    const nextQueue = queue.filter((track) => !trackIds.has(track.id));
    if (nextQueue.length === queue.length) {
      return;
    }
    // Where the current spot lands once the songs before it are gone.
    const kept = queue.slice(0, queueIndex).filter((track) => !trackIds.has(track.id)).length;
    if (!currentTrack || !trackIds.has(currentTrack.id)) {
      this.update({ queue: nextQueue, queueIndex: kept });
      this.resetWindowAroundCurrent();
      this.save();
      return;
    }
    if (nextQueue.length === 0) {
      this.player.pause();
      this.player.clear();
      this.windowEditedAt = Date.now();
      this.window = [];
      this.nativeIndex = 0;
      this.pendingSeek = null;
      if (this.isLockScreenActive) {
        // Otherwise the media notification keeps showing a song that is gone.
        this.artworkRequest += 1;
        this.player.setActiveForLockScreen(false);
        this.isLockScreenActive = false;
        this.lockScreenTrack = null;
      }
      this.update({ queue: [], queueIndex: 0, currentTrack: null, isPlaying: false });
      this.updateProgress({ currentTime: 0, duration: 0 });
      return;
    }
    // The next song still there takes the spot (or the last one, at the end).
    const nextIndex = Math.min(kept, nextQueue.length - 1);
    this.showTrack({ queue: nextQueue, queueIndex: nextIndex, currentTrack: nextQueue[nextIndex] });
    this.loadWindowAt(nextIndex);
    this.hasCountedCurrentListen = false;
    if (isPlaying) {
      this.startPlayback();
    } else {
      this.updateLockScreen(nextQueue[nextIndex]);
      this.save();
    }
  };

  /** Allows saving once there is nothing left to restore. */
  enablePersistence = () => {
    this.canPersist = true;
  };

  /** Restores the saved queue, paused, from the given library. */
  restore = async (libraryTracks: MusicTrack[], blockedFolderIds: string[]) => {
    try {
      // Both read before the check below: a tap during a second read would be overwritten.
      const [savedValue, positionValue] = await Promise.all([
        AsyncStorage.getItem(PLAYBACK_STATE_KEY),
        AsyncStorage.getItem(PLAYBACK_POSITION_KEY).catch(() => null),
      ]);
      if (!savedValue) {
        return;
      }

      if (this.snapshot.currentTrack) {
        // Something started playing while the library was loading.
        return;
      }
      const savedState = parseSavedPlaybackState(savedValue);
      const savedPosition = parseSavedPosition(positionValue);
      Object.assign(savedState, savedSpot(savedState, savedPosition));
      const blocked = new Set(blockedFolderIds);
      const availableTracks = new Map(
        libraryTracks
          .filter((track) => track.uri && !blocked.has(track.folderId))
          .map((track) => [track.id, track]),
      );
      const toTracks = (ids: string[]) =>
        ids
          .map((trackId) => availableTracks.get(trackId))
          .filter((track): track is MusicTrack => track !== undefined);
      const queue = toTracks(savedState.trackIds);
      // The saved spot, not the first match: a song played again from Up Next
      // is in the queue twice.
      const savedIndex =
        savedState.queueIndex !== undefined &&
        savedState.trackIds[savedState.queueIndex] === savedState.currentTrackId
          ? savedState.queueIndex
          : savedState.trackIds.indexOf(savedState.currentTrackId);
      if (savedIndex < 0 || !availableTracks.has(savedState.currentTrackId)) {
        return;
      }
      // Songs gone since the save shift the spot back.
      const queueIndex = toTracks(savedState.trackIds.slice(0, savedIndex)).length;

      const track = queue[queueIndex];
      // A song that had played to its end starts over: seeking to its end
      // would end it again on the first Play.
      const position =
        track.duration > 0 && savedState.position >= track.duration - 0.5
          ? 0
          : savedState.position;
      this.originalQueue =
        savedState.shuffle && savedState.originalTrackIds
          ? toTracks(savedState.originalTrackIds)
          : queue;
      this.player.loop = savedState.repeatMode === 'single' ? 'single' : 'none';
      this.update({
        queue,
        queueIndex,
        currentTrack: track,
        shuffle: savedState.shuffle,
        repeatMode: savedState.repeatMode,
        queueSource: savedState.queueSource ?? null,
      });
      this.loadWindowAt(queueIndex);
      this.applyTrackSpeed();
      this.hasCountedCurrentListen = false;
      this.pendingSeek = position > 0 ? position : null;
      this.updateProgress({ currentTime: position, duration: track.duration });
    } catch (error) {
      this.setError(
        error instanceof Error
          ? error.message
          : 'Could not restore your player settings.',
      );
    } finally {
      this.canPersist = true;
      if (!this.snapshot.restored) {
        this.update({ restored: true });
      }
    }
  };

  // ---------------------------------------------------------------------------
  // Native player events

  private handleStatus = (status: AudioPlaylistStatus) => {
    const { sleepTimerEndsAt } = this.snapshot;
    if (
      sleepTimerEndsAt !== null &&
      Date.now() >= sleepTimerEndsAt &&
      !this.snapshot.isPlaying
    ) {
      // Ran out while already paused: this play came from the lock screen or
      // a headset, so it must not be stopped.
      this.update({ sleepTimerEndsAt: null });
    } else if (sleepTimerEndsAt !== null && Date.now() >= sleepTimerEndsAt) {
      this.player.pause();
      this.expectPlaying(false);
      this.update({ sleepTimerEndsAt: null });
    }

    if (!status.playing && Date.now() < this.keepPlayingUntil) {
      // The headphones' pause landed: play on through the speaker.
      this.keepPlayingAfterDisconnect();
    }

    if (
      this.snapshot.sleepAtTrackEnd &&
      !status.playing &&
      status.duration > 0 &&
      status.currentTime >= status.duration - 0.5 &&
      status.currentIndex === this.nativeIndex
    ) {
      // The last song ended with nothing after it: no song change will come
      // to fire "End of this song", and it must not stay armed for later.
      this.update({ sleepAtTrackEnd: false });
    }

    if (
      this.snapshot.sleepAtTrackEnd &&
      this.snapshot.repeatMode === 'single' &&
      status.currentIndex === this.nativeIndex &&
      this.progress.duration > 0 &&
      this.progress.currentTime >= this.progress.duration - 3 &&
      status.currentTime < 2
    ) {
      // Repeat one looped back to the start: that was the end of the song.
      this.sleepNow();
      return;
    }

    if (status.currentIndex !== this.nativeIndex) {
      // Queued while this controller edited the queue: about the old layout.
      if (this.isStaleReport()) {
        this.lastReportDropped = true;
        this.lookAfterEdit();
        return;
      }
      this.syncWithNativeTrack();
      // Still about another song while the player agrees with us: a report
      // from before a skip. A fresh one follows within a second.
      if (status.currentIndex !== this.nativeIndex) {
        return;
      }
    }

    // Sent before this controller's last queue edit: its time can belong to
    // the song that was playing before (both often sit at the same native
    // index, and a tapped song's load waits two frames).
    const isStale = this.isStaleReport();

    // Count steady playback only. A seek or song change moves the position by
    // a different amount than the clock did, so it is left out. Comparing with
    // the clock, not a fixed step, keeps slower background updates counted.
    const now = Date.now();
    const step = status.currentTime - this.progress.currentTime;
    const clockStep = (now - this.lastStatusAt) / 1000;
    this.lastStatusAt = now;
    this.lastReportDropped = false;
    if (
      !isStale &&
      status.playing &&
      this.snapshot.isPlaying &&
      step > 0 &&
      Math.abs(step - clockStep) < 1.5
    ) {
      this.listenSeconds += step;
    }

    if (
      !isStale &&
      this.pendingSeek !== null &&
      !this.isApplyingSeek &&
      status.currentIndex === this.nativeIndex &&
      status.currentTime >= this.pendingSeek - 1
    ) {
      // seekToStart got there: a second seek would be heard as a jump back.
      this.pendingSeek = null;
    }
    const pendingSeek = this.pendingSeek;
    if (isStale) {
      // Keep the fade going on the position this controller knows.
      this.applyFade(this.progress.currentTime, status.playing);
    } else if (pendingSeek === null) {
      this.updateProgress({
        currentTime: status.currentTime,
        duration: status.duration,
      });
      this.applyFade(status.currentTime, status.playing);
    } else if (
      status.isLoaded &&
      status.currentIndex === this.nativeIndex &&
      !this.isApplyingSeek
    ) {
      // Keep showing (and saving) the restored time until the seek lands.
      this.isApplyingSeek = true;
      void this.player
        .seekTo(pendingSeek)
        .catch(() => undefined)
        .finally(() => {
          this.isApplyingSeek = false;
          if (this.pendingSeek === pendingSeek) {
            this.pendingSeek = null;
          }
        });
    }

    const wasPlaying = this.snapshot.isPlaying;
    // While a song loads the player repeats what it was doing before, and a pause that landed during a load is never
    // noted there. So a loading report does not say a paused Muse plays: a real start reports again once it has loaded.
    const reportsPlaying = status.playing && !(status.isBuffering && !wasPlaying);
    if (reportsPlaying) {
      this.lastPlayingAt = now;
      // Playing again from anywhere (lock screen, headset button) ends the
      // headphone pause. Reports from just before the pause landed do not.
      if (this.pausedForDisconnectAt !== null && now - this.pausedForDisconnectAt > 2000) {
        this.pausedForDisconnectAt = null;
      }
    }
    let playing = reportsPlaying;
    const nativeError = (status as { error?: { message?: string } }).error;
    const expected = nativeError ? null : this.expectedPlaying;
    if (nativeError) {
      this.expectedPlaying = null;
    }
    if (expected) {
      if (status.playing === expected.playing || Date.now() > expected.until) {
        this.expectedPlaying = null;
      } else {
        // A report from before the tap. Keep what the tap asked for.
        playing = expected.playing;
      }
    }
    // Local files buffer for milliseconds, but the flag can sit in a report
    // for a whole second. Only show loading once it lasts past one report.
    if (!status.isBuffering) {
      this.bufferingSince = null;
    } else if (this.bufferingSince === null) {
      this.bufferingSince = now;
    }
    const isBuffering =
      this.bufferingSince !== null && now - this.bufferingSince >= SLOW_LOAD_MS;
    if (playing !== wasPlaying || isBuffering !== this.snapshot.isBuffering) {
      this.update({ isPlaying: playing, isBuffering });
    }

    if (nativeError) {
      this.setError('This song could not be played.');
    }

    if (playing && !wasPlaying) {
      // Play from a headset or the lock screen (Muse's own has said so before this report). Right after Muse opened
      // no notification came with it, so Android could end Muse in the background, and the listen was not counted.
      // Not while a skip waits to load: that starts and counts its own song, and this one would be counted twice.
      if (!this.pendingLoad) {
        this.startPlayback(true);
      }
    } else if (
      (wasPlaying && !playing) ||
      (playing && Date.now() - this.lastSavedAt >= SAVE_INTERVAL_MS)
    ) {
      this.save();
    }
  };

  /**
   * Reconciles with the song the native player is actually on. Event payloads
   * can be stale (they are queued while this controller edits the window, and
   * the native `trackChanged` check misses changes after the window shifts),
   * so this always reads the live index.
   */
  private syncWithNativeTrack = () => {
    if (this.window.length === 0) {
      return;
    }
    const liveIndex = this.player.currentIndex;
    if (liveIndex === this.nativeIndex) {
      return;
    }
    const queueIndex = this.window[liveIndex];
    const track =
      queueIndex === undefined ? undefined : this.snapshot.queue[queueIndex];
    if (queueIndex === undefined || !track) {
      return;
    }

    this.nativeIndex = liveIndex;
    // The player moved by itself (skips set the native index themselves), so
    // a song ended. Another queue spot is a new song even with the same id,
    // and a one-song queue on repeat-all plays the same spot again.
    const isNewSong = queueIndex !== this.snapshot.queueIndex || this.snapshot.queue.length === 1;
    this.keepCurrentSpot();
    this.showTrack({ queueIndex, currentTrack: track });
    this.seekToStart();
    this.refillWindow();
    if (isNewSong && this.snapshot.sleepAtTrackEnd && this.snapshot.isPlaying) {
      // The song ended on its own (skips move the native index themselves, so they never land here).
      this.hasCountedCurrentListen = false;
      this.updateLockScreen(track);
      this.sleepNow();
      return;
    }
    if (isNewSong) {
      this.fadeInCurrent = this.isFadingOut;
      this.isFadingOut = false;
      this.hasCountedCurrentListen = false;
      // A broken song the player skipped by itself: the next one plays fine.
      this.setError('');
      this.updateLockScreen(track);
      // As it is now, as for a skip: a headset can have paused this song before it sounded, its report still on the way.
      if (this.snapshot.isPlaying && (this.player.playing || this.player.isBuffering)) {
        this.countListen();
      }
    }
    this.save();
  };

  /** Clears, adds and skips fire these too; only a real song change needs a look. */
  private handleTrackChanged = () => {
    if (!this.isStaleReport()) {
      this.syncWithNativeTrack();
    }
  };

  private isStaleReport() {
    return Date.now() - this.windowEditedAt < STALE_REPORT_MS;
  }

  private lookAfterEditTimer: ReturnType<typeof setTimeout> | null = null;
  /** The last report was dropped as old, and none has got through since. */
  private lastReportDropped = false;

  /**
   * A report dropped as old can be a real one, and the player's last: it sends none while paused. Two quick Nexts and
   * a Pause from a headset left the song in between on the screen, with a Pause sign. So ask the player once the
   * edit's own reports are past. Only then: asking blocks, and Muse's own edits end with a report that gets through.
   */
  private lookAfterEdit() {
    if (this.lookAfterEditTimer) {
      return;
    }
    this.lookAfterEditTimer = setTimeout(() => {
      this.lookAfterEditTimer = null;
      if (!this.lastReportDropped) {
        return;
      }
      if (this.isStaleReport()) {
        // Edited again since.
        this.lookAfterEdit();
      } else {
        this.handleStatus(this.player.currentStatus);
      }
    }, STALE_REPORT_MS - (Date.now() - this.windowEditedAt) + 20);
  }

  private handleAppStateChange = (state: AppStateStatus) => {
    if (state === 'active') {
      this.progressListeners.forEach((listener) => listener());
      // A picture the background could not make (Muse art) is made now.
      this.refreshLockScreenCover();
    } else {
      // Frames stop in the background, so a waiting load runs now.
      this.flushPendingLoad();
      this.save();
      // Away and paused, the covers held in memory go, as in Poweramp: React Native keeps them until the app closes.
      if (!this.snapshot.isPlaying) {
        clearImageMemory();
      }
    }
  };

  // ---------------------------------------------------------------------------
  // Window management

  /** Queue index one step away, wrapping only when repeating all. */
  private neighbour(queueIndex: number, step: 1 | -1): number | null {
    const { queue, repeatMode } = this.snapshot;
    const target = queueIndex + step;
    if (target >= 0 && target < queue.length) {
      return target;
    }
    if (repeatMode === 'all' && queue.length > 0) {
      return (target + queue.length) % queue.length;
    }
    return null;
  }

  private findInWindow(queueIndex: number): number | null {
    for (let index = this.nativeIndex + 1; index < this.window.length; index += 1) {
      if (this.window[index] === queueIndex) {
        return index;
      }
    }
    for (let index = this.nativeIndex; index >= 0; index -= 1) {
      if (this.window[index] === queueIndex) {
        return index;
      }
    }
    return null;
  }

  /** Replaces the native playlist with a fresh window centred on a song. */
  private loadWindowAt(queueIndex: number) {
    const indices = [queueIndex];
    for (let count = 0; count < TRACKS_BEHIND; count += 1) {
      const previous = this.neighbour(indices[0], -1);
      if (previous === null) {
        break;
      }
      indices.unshift(previous);
    }
    const currentPosition = indices.length - 1;
    for (let count = 0; count < TRACKS_AHEAD; count += 1) {
      const next = this.neighbour(indices[indices.length - 1], 1);
      if (next === null) {
        break;
      }
      indices.push(next);
    }

    this.player.clear();
    this.window = [];
    indices.forEach((index) => {
      const track = this.snapshot.queue[index];
      if (track?.uri) {
        this.player.add({ uri: track.uri, name: track.title });
        this.window.push(index);
      }
    });
    const nativePosition = this.window.lastIndexOf(
      queueIndex,
      Math.min(currentPosition, this.window.length - 1),
    );
    this.nativeIndex = Math.max(0, nativePosition);
    this.player.skipTo(this.nativeIndex);
    this.seekToStart();
    // Only now: a skip burst's silence lasts until the old song is gone.
    this.resetFade();
    this.windowEditedAt = Date.now();
  }

  /** Keeps the current song playing and rebuilds the songs around it. */
  private resetWindowAroundCurrent() {
    if (this.window.length === 0) {
      return;
    }
    for (let index = this.window.length - 1; index > this.nativeIndex; index -= 1) {
      this.player.remove(index);
    }
    for (let count = 0; count < this.nativeIndex; count += 1) {
      this.player.remove(0);
    }
    this.window = [this.snapshot.queueIndex];
    this.nativeIndex = 0;
    this.refillWindow();
    this.windowEditedAt = Date.now();
  }

  /** Trims played songs and tops the window up behind and ahead. */
  private refillWindow() {
    const { queue } = this.snapshot;
    if (queue.length === 0 || this.window.length === 0) {
      return;
    }

    while (this.nativeIndex > TRACKS_BEHIND) {
      this.player.remove(0);
      this.window.shift();
      this.nativeIndex -= 1;
    }

    while (this.nativeIndex < TRACKS_BEHIND) {
      const previous = this.neighbour(this.window[0], -1);
      const track = previous === null ? undefined : queue[previous];
      if (previous === null || !track?.uri) {
        break;
      }
      this.player.insert({ uri: track.uri, name: track.title }, 0);
      this.window.unshift(previous);
      this.nativeIndex += 1;
    }

    while (this.window.length - 1 - this.nativeIndex < TRACKS_AHEAD) {
      const next = this.neighbour(this.window[this.window.length - 1], 1);
      const track = next === null ? undefined : queue[next];
      if (next === null || !track?.uri) {
        break;
      }
      this.player.add({ uri: track.uri, name: track.title });
      this.window.push(next);
    }
    this.windowEditedAt = Date.now();
  }

  // ---------------------------------------------------------------------------
  // Fade between songs. The engine plays one song at a time, so this is a
  // fade-out at the end and a fade-in at the start, not an overlap. Reports
  // arrive once a second, which keeps it going in the background; while the
  // app is open a short timer smooths the steps.

  /** Volume for `position` seconds into the current song: crossfade times the sleep fade. */
  private fadeVolume(position: number): { volume: number; fadingOut: boolean } {
    // Bit-perfect: no fades, the samples go out as they are (the sleep timer still stops on time).
    if (isBitPerfectEngaged()) {
      return { volume: 1, fadingOut: false };
    }
    const between = this.crossfadeVolume(position);
    const sleep = this.sleepFadeVolume(position);
    return { volume: Math.min(between.volume, sleep), fadingOut: between.fadingOut };
  }

  /** Settings › Sound › Fade out before sleep: the last SLEEP_FADE_SECONDS get quieter. */
  private sleepFadeVolume(position: number): number {
    if (!getPreferences().sleepFade) {
      return 1;
    }
    const { sleepTimerEndsAt, sleepAtTrackEnd } = this.snapshot;
    const { duration } = this.progress;
    const left =
      sleepTimerEndsAt !== null
        ? (sleepTimerEndsAt - Date.now()) / 1000
        : sleepAtTrackEnd && duration > 0
          ? (duration - position) / this.speed
          : Infinity;
    return Math.min(1, Math.max(0, left / SLEEP_FADE_SECONDS));
  }

  private crossfadeVolume(position: number): { volume: number; fadingOut: boolean } {
    const fade = getPreferences().crossfadeSeconds;
    const { duration } = this.progress;
    if (fade <= 0 || duration <= 0) {
      return { volume: 1, fadingOut: false };
    }
    // Short songs fade over a third of their length at most.
    const span = Math.min(fade, duration / 3);
    const hasNext =
      this.snapshot.repeatMode !== 'single' &&
      this.neighbour(this.snapshot.queueIndex, 1) !== null;
    const out = hasNext ? Math.min(1, Math.max(0, (duration - position) / span)) : 1;
    const into = this.fadeInCurrent ? Math.min(1, Math.max(0, position / span)) : 1;
    return { volume: Math.min(out, into), fadingOut: out < 1 };
  }

  private applyFade(position: number, playing: boolean) {
    if (this.isSkipSilent) {
      return;
    }
    const { volume, fadingOut } = this.fadeVolume(position);
    this.isFadingOut = fadingOut;
    if (this.fadeInCurrent && volume >= 1 && !fadingOut) {
      this.fadeInCurrent = false;
    }
    if (Math.abs(volume - this.appliedVolume) > 0.005) {
      this.appliedVolume = volume;
      this.player.volume = volume * this.fineGain;
    }
    const shouldTick = volume < 1 && playing;
    if (shouldTick && !this.fadeTimer) {
      this.fadeTimer = setInterval(this.tickFade, 50);
    } else if (!shouldTick && this.fadeTimer) {
      clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
  }

  /** Between reports, estimates the position from the clock. */
  private tickFade = () => {
    const sinceReport = Math.min(1.5, (Date.now() - this.lastStatusAt) / 1000);
    this.applyFade(this.progress.currentTime + sinceReport * this.speed, this.snapshot.isPlaying);
  };

  private resetFade() {
    this.fadeInCurrent = false;
    this.isFadingOut = false;
    this.isSkipSilent = false;
    if (this.fadeTimer) {
      clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    if (this.appliedVolume !== 1) {
      this.appliedVolume = 1;
      this.player.volume = this.fineGain;
    }
  }

  /** Sets Muse's part of the volume (0 to 1): the volume slider's level between two of the phone's steps. */
  setFineGain(gain: number) {
    if (gain === this.fineGain) {
      return;
    }
    this.fineGain = gain;
    this.player.volume = this.appliedVolume * gain;
  }

  // ---------------------------------------------------------------------------
  // Playback helpers

  private async resume() {
    const { currentTime, duration } = this.progress;
    if (this.pendingSeek !== null) {
      // Played before the player reported the song loaded.
      await this.player.seekTo(this.pendingSeek);
      this.pendingSeek = null;
    } else if (duration > 0 && currentTime >= duration - 0.5) {
      await this.player.seekTo(0);
      this.hasCountedCurrentListen = false;
    }
    this.startPlayback();
  }

  /** `sounding`: the player already plays this song, so a pause it got since (headset, headphones out) stays. */
  private startPlayback(sounding = false) {
    const track = this.snapshot.currentTrack;
    if (!track) {
      return;
    }
    if (!sounding) {
      this.clearExpiredSleepTimer();
    }
    if (this.isLockScreenActive) {
      this.updateLockScreen(track);
    } else if (CAN_USE_LOCK_SCREEN) {
      this.player.setActiveForLockScreen(true, lockScreenMetadata(track), {
        showNextTrack: true,
        showPreviousTrack: true,
      });
      this.isLockScreenActive = true;
      this.loadLockScreenArtwork(track);
    }
    if (!sounding) {
      this.player.play();
      this.expectPlaying(true);
    }
    this.countListen();
    this.save();
  }

  /** Counts one listen per song, not one per pause and resume. */
  private countListen() {
    if (this.hasCountedCurrentListen) {
      return;
    }
    this.hasCountedCurrentListen = true;
    this.finishedListenSeconds = this.listenSeconds;
    this.listenSeconds = 0;
    this.update({ playRequestId: this.snapshot.playRequestId + 1 });
  }

  /** Only when the song (or its details) changed: a resume needs nothing new. */
  private updateLockScreen(track: MusicTrack) {
    if (this.isLockScreenActive && track !== this.lockScreenTrack) {
      this.loadLockScreenArtwork(track);
    }
  }

  /**
   * The playing song's cover was changed (Change cover), or a setting that
   * picks it (Muse art, Best cover in the file): the lock screen gets the
   * new picture now instead of at the next song.
   */
  private refreshLockScreenCover = () => {
    const track = this.lockScreenTrack;
    if (this.isLockScreenActive && track && lockScreenCoverKey(track) !== this.lockScreenCover) {
      this.loadLockScreenArtwork(track);
    }
  };

  /**
   * One update per song, title and cover together, once the cover file is
   * ready. Sent after the tap's own work, not during it: each update is a
   * blocking call and rebuilds the media notification, and a title-only
   * update first would clear the cover and make it decode again. Library
   * artwork uses content:// uris, which the lock screen cannot load, so it
   * gets a file:// picture instead: the cover the app shows (lockScreenArtwork).
   */
  private loadLockScreenArtwork(track: MusicTrack) {
    this.lockScreenTrack = track;
    this.lockScreenCover = lockScreenCoverKey(track);
    const request = ++this.artworkRequest;
    void lockScreenArtwork(track)
      .catch(() => null)
      .then((artworkUrl) => {
        if (request !== this.artworkRequest || !this.isLockScreenActive) {
          return;
        }
        if (!artworkUrl) {
          // No picture yet (Muse art waits for the foreground): try again when Muse comes back.
          this.lockScreenCover = '';
        }
        try {
          this.player.updateLockScreenMetadata(
            artworkUrl ? { ...lockScreenMetadata(track), artworkUrl } : lockScreenMetadata(track),
          );
        } catch {
          // The controls are already showing; the details catch up next song.
        }
      });
  }

  private save() {
    const { queue, queueIndex, currentTrack, shuffle, repeatMode } = this.snapshot;
    if (!this.canPersist || !currentTrack || queue.length === 0) {
      return;
    }
    this.lastSavedAt = Date.now();
    this.keepCurrentSpot();
    const position = Math.max(0, this.progress.currentTime);
    const positionValue = JSON.stringify({ currentTrackId: currentTrack.id, queueIndex, position });
    // The song and its spot are in the position key; the queue is rewritten only when it changes.
    const shape = [queue, this.originalQueue, shuffle, repeatMode, this.snapshot.queueSource];
    const onError = (error: unknown) => {
      this.setError(error instanceof Error ? error.message : 'Could not save your player settings.');
    };
    if (shape.length === this.savedShape.length && shape.every((part, index) => part === this.savedShape[index])) {
      AsyncStorage.setItem(PLAYBACK_POSITION_KEY, positionValue).catch(onError);
      return;
    }
    this.savedShape = shape;
    const savedState: SavedPlaybackState = {
      trackIds: queue.map((track) => track.id),
      currentTrackId: currentTrack.id,
      queueIndex,
      position,
      shuffle,
      repeatMode,
      ...(shuffle
        ? { originalTrackIds: this.originalQueue.map((track) => track.id) }
        : {}),
      ...(this.snapshot.queueSource ? { queueSource: this.snapshot.queueSource } : {}),
    };
    AsyncStorage.multiSet([
      [PLAYBACK_STATE_KEY, JSON.stringify(savedState)],
      [PLAYBACK_POSITION_KEY, positionValue],
    ]).catch((error: unknown) => {
      this.savedShape = [];
      onError(error);
    });
  }
}

/** Text-only lock-screen details. Artwork is added by `loadLockScreenArtwork`. */
function lockScreenMetadata(track: MusicTrack): AudioMetadata {
  return {
    title: track.title,
    artist: track.artist || 'Unknown artist',
    albumTitle: track.album || track.folderTitle,
  };
}

export function shuffleTracks(tracksToShuffle: MusicTrack[]): MusicTrack[] {
  const shuffled = [...tracksToShuffle];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

/** The position save, or null when missing or not valid (the full save's position is used then). */
function parseSavedPosition(value: string | null): { currentTrackId: string; queueIndex: number; position: number } | null {
  try {
    const parsed = value ? (JSON.parse(value) as Record<string, unknown>) : null;
    return parsed &&
      typeof parsed.currentTrackId === 'string' &&
      Number.isInteger(parsed.queueIndex) &&
      typeof parsed.position === 'number' &&
      Number.isFinite(parsed.position) &&
      parsed.position >= 0
      ? { currentTrackId: parsed.currentTrackId, queueIndex: parsed.queueIndex as number, position: parsed.position }
      : null;
  } catch {
    return null;
  }
}

function parseSavedPlaybackState(value: string): SavedPlaybackState {
  const parsed: unknown = JSON.parse(value);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('Saved player settings are not valid.');
  }
  const state = parsed as Record<string, unknown>;
  const isIdList = (ids: unknown): ids is string[] =>
    Array.isArray(ids) && ids.every((trackId) => typeof trackId === 'string');
  if (
    !isIdList(state.trackIds) ||
    typeof state.currentTrackId !== 'string' ||
    typeof state.position !== 'number' ||
    !Number.isFinite(state.position) ||
    state.position < 0 ||
    typeof state.shuffle !== 'boolean' ||
    (state.repeatMode !== 'none' &&
      state.repeatMode !== 'all' &&
      state.repeatMode !== 'single')
  ) {
    throw new Error('Saved player settings are not valid.');
  }
  return {
    trackIds: state.trackIds,
    currentTrackId: state.currentTrackId,
    position: state.position,
    shuffle: state.shuffle,
    repeatMode: state.repeatMode,
    ...(isIdList(state.originalTrackIds)
      ? { originalTrackIds: state.originalTrackIds }
      : {}),
    ...(typeof state.queueSource === 'string' ? { queueSource: state.queueSource } : {}),
    ...(Number.isInteger(state.queueIndex) && (state.queueIndex as number) >= 0
      ? { queueIndex: state.queueIndex as number }
      : {}),
  };
}

type PlaybackGlobal = typeof globalThis & {
  __musePlaybackController?: unknown;
};

/**
 * One player for the whole app session. It is never tied to a component, so
 * nothing in the UI can release it or rebuild it mid-song.
 */
export function getPlaybackController(): PlaybackController {
  const store = globalThis as PlaybackGlobal;
  const existing = store.__musePlaybackController;
  if (existing instanceof PlaybackController) {
    return existing;
  }
  if (existing) {
    // Development only: Fast Refresh re-ran this file, so the stored
    // controller was built from the previous code and lacks any new methods.
    // Release its player and start a fresh one from the current code.
    releaseStaleController(existing);
  }
  const controller = new PlaybackController();
  store.__musePlaybackController = controller;
  syncNotificationButtons(controller);
  recordListens(controller);
  return controller;
}

function releaseStaleController(stale: unknown) {
  const old = stale as {
    dispose?: () => void;
    pause?: () => void;
    player?: { release?: () => void };
  };
  try {
    if (old.dispose) {
      old.dispose();
    } else {
      // Built before `dispose` existed.
      old.pause?.();
      old.player?.release?.();
    }
  } catch {
    // Already released.
  }
}
