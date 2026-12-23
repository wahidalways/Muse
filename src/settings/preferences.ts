import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { createSavedStore } from '../library/savedStore';
import type { GlassChoice } from '../theme/glassStyle';
import type { ContinueTracks } from '../library/continueRules';
import { LEAVE_OUT_IDS, type LeaveOutId } from '../library/leaveOut';

/** Which tab Muse opens on. 'last' reopens where you left off. */
export type StartTab = 'last' | 'home' | 'library' | 'more';

/** Real covers (Muse art only where a song has none), or Muse art everywhere. */
export type ArtworkStyle = 'covers' | 'generated';
/** Which Muse art design (components/MuseArt.tsx). */
export type ArtSet = 'shapes' | 'bauhaus' | 'stripes' | 'orbit' | 'letter';
const ART_SET_IDS: ArtSet[] = ['shapes', 'bauhaus', 'stripes', 'orbit', 'letter'];
/** How the full player is laid out (Settings › Appearance › Player skin). */
export type PlayerSkin = 'classic' | 'bleed' | 'vinyl' | 'minimal' | 'sleeve' | 'instrument' | 'lens';
const PLAYER_SKIN_IDS: PlayerSkin[] = ['classic', 'bleed', 'vinyl', 'minimal', 'sleeve', 'instrument', 'lens'];
/** The seek bar (Settings › Player › Seek bar), chosen per skin. Waveform is the song's own shape (LensSeek). */
export type SeekBar = 'wave' | 'straight' | 'waveform';
const SEEK_BAR_IDS: SeekBar[] = ['wave', 'straight', 'waveform'];
/** Each skin's seek bar until one is picked for it: the one it was designed with (Sleeve's ruler and Instrument's tape are their Straight). */
export const SKIN_SEEK_BAR: Record<PlayerSkin, SeekBar> = {
  classic: 'wave',
  bleed: 'wave',
  vinyl: 'wave',
  minimal: 'straight',
  sleeve: 'straight',
  instrument: 'straight',
  lens: 'waveform',
};
/** The volume slider (Settings › Player › Volume slider), chosen per skin like the seek bar. Line is Sleeve's printed rule, Bar Instrument's fader. */
export type VolumeBar = 'line' | 'bar' | 'lamps';
// A saved 'capsule' (a style that was dropped) is not listed, so it reads as the skin's own.
const VOLUME_BAR_IDS: VolumeBar[] = ['line', 'bar', 'lamps'];
/** Each skin's volume slider until one is picked for it: Instrument its lamps, the rest the line. */
export const SKIN_VOLUME_BAR: Record<PlayerSkin, VolumeBar> = {
  classic: 'line',
  bleed: 'line',
  vinyl: 'line',
  minimal: 'line',
  sleeve: 'line',
  instrument: 'lamps',
  lens: 'line',
};
/** The player's play button (Settings › Player): in the accent, or neutral, off-white in dark mode and near-black in light (in Sleeve, the sleeve's ink). */
export type PlayButtonColor = 'accent' | 'neutral';
/** Glass bar only: the mini player sits on the tabs as one piece, or floats above them. */
export type MiniDock = 'joined' | 'floating';
/** Previous: restart the song once past 3 seconds (then go back), or always go back. */
export type PreviousButton = 'restart' | 'back';
/** The launcher icon (Settings › Look & feel › App icon). Matches plugins/app-icons.json. */
export type AppIconId = 'muse' | 'light' | 'lime' | 'mono' | 'paper' | 'ocean';
const APP_ICON_IDS: AppIconId[] = ['muse', 'light', 'lime', 'mono', 'paper', 'ocean'];

/** Library's two tabs after Songs: the pair shown, named by both views. */
export type LibraryTabs = 'albums-artists' | 'albums-folders' | 'artists-folders';
export type LibraryGroupView = 'albums' | 'artists' | 'folders';
export const LIBRARY_TAB_CHOICES: { id: LibraryTabs; label: string; views: [LibraryGroupView, LibraryGroupView] }[] = [
  { id: 'albums-artists', label: 'Albums and Artists', views: ['albums', 'artists'] },
  { id: 'albums-folders', label: 'Albums and Folders', views: ['albums', 'folders'] },
  { id: 'artists-folders', label: 'Artists and Folders', views: ['artists', 'folders'] },
];
/** The two views after Songs in Library. */
export const libraryTabViews = (tabs: LibraryTabs) =>
  (LIBRARY_TAB_CHOICES.find((choice) => choice.id === tabs) ?? LIBRARY_TAB_CHOICES[0]).views;

export type Preferences = {
  startTab: StartTab;
  /** Hide files shorter than shortAudioSeconds (voice notes, ringtones). */
  skipShortAudio: boolean;
  /** Kinds of audio left out by the folder they sit in (WhatsApp, recordings...), library/leaveOut.ts. */
  leaveOut: LeaveOutId[];
  /** Pause when headphones or Bluetooth audio disconnect. */
  pauseOnDisconnect: boolean;
  haptics: boolean;
  /** Format, bitrate and sample rate under the song in the full player. */
  showAudioDetails: boolean;
  showPlayCount: boolean;
  /** Seconds a song fades out over at its end (and the next fades in); 0 is off. */
  crossfadeSeconds: number;
  /** The accent follows the playing song's cover (Appearance › Dynamic). */
  dynamicAccent: boolean;
  /** A phone-volume slider in the full player. */
  showVolumeSlider: boolean;
  /** A soft gradient from the cover's color behind the full player. */
  coverBackground: boolean;
  /** The full player's end time shows time left instead of length (tap it). */
  showTimeRemaining: boolean;
  /** The full player's cover shrinks a little while paused, as in Apple Music. */
  shrinkArtworkOnPause: boolean;
  /** Muse art instead of every cover, including photos picked for playlists and mixes. */
  artworkStyle: ArtworkStyle;
  /** When a song file holds several pictures, show the biggest front cover (Muse reads every picture). */
  bestFileCover: boolean;
  artSet: ArtSet;
  playerSkin: PlayerSkin;
  /** Only the skins someone picked a seek bar for; the rest use SKIN_SEEK_BAR. */
  seekBars: Partial<Record<PlayerSkin, SeekBar>>;
  /** Only the skins someone picked a volume slider for; the rest use SKIN_VOLUME_BAR. */
  volumeBars: Partial<Record<PlayerSkin, VolumeBar>>;
  playButton: PlayButtonColor;
  miniDock: MiniDock;
  libraryTabs: LibraryTabs;
  /** Files shorter than this many seconds are left out when skipShortAudio is on. */
  shortAudioSeconds: number;
  previousButton: PreviousButton;
  /** Which tracks go on where they were left (library/continueRules.ts). */
  continueTracks: ContinueTracks;
  /** The sleep timer lowers the volume over its last SLEEP_FADE_SECONDS. */
  sleepFade: boolean;
  /** Play again when headphones come back, if Muse paused because they went away. */
  resumeOnConnect: boolean;
  /** Nothing is added to listening history (stats, play counts, goal, recap, mixes). */
  historyPaused: boolean;
  appIcon: AppIconId;
  /** File types left out of a folder (Choose your folders), by folder id: "MP3", "WAV"... */
  hiddenFormats: Record<string, string[]>;
};

export const SHORT_AUDIO_OPTIONS = [15, 30, 60, 120];
export const CROSSFADE_OPTIONS = [0, 2, 4, 6, 8, 12];
export const SLEEP_FADE_SECONDS = 30;

/** Save battery turns these off (with the solid bar); the Muse look turns them back on. */
export const SAVER_LOOK = { bestFileCover: false, coverBackground: false, dynamicAccent: false } as const;
export const MUSE_LOOK = { bestFileCover: true, coverBackground: true, dynamicAccent: false } as const;

/** Save battery is on: the solid bar with the saver look (Settings › Battery). */
export function isSaveBattery(glass: GlassChoice, preferences: Preferences): boolean {
  return glass === 'solid' && (Object.keys(SAVER_LOOK) as (keyof typeof SAVER_LOOK)[]).every((key) => preferences[key] === SAVER_LOOK[key]);
}

const DEFAULTS: Preferences = {
  startTab: 'last',
  skipShortAudio: false,
  leaveOut: [],
  pauseOnDisconnect: true,
  haptics: true,
  showAudioDetails: true,
  showPlayCount: true,
  crossfadeSeconds: 0,
  dynamicAccent: false,
  // Off for new installs: the phone's buttons do the same, and the cover gets the room.
  showVolumeSlider: false,
  coverBackground: true,
  showTimeRemaining: false,
  shrinkArtworkOnPause: false,
  artworkStyle: 'covers',
  bestFileCover: true,
  artSet: 'shapes',
  playerSkin: 'classic',
  seekBars: {},
  volumeBars: {},
  playButton: 'accent',
  // Floating for people who set up Muse before Joined existed; MuseApp saves Joined for new installs, just before setup.
  miniDock: 'floating',
  libraryTabs: 'albums-artists',
  shortAudioSeconds: 30,
  previousButton: 'restart',
  continueTracks: 'never',
  sleepFade: true,
  resumeOnConnect: false,
  historyPaused: false,
  appIcon: 'muse',
  hiddenFormats: {},
};

const START_TABS: StartTab[] = ['last', 'home', 'library', 'more'];

/** Keeps every known field that has the right type; the rest fall back to defaults. */
function parsePreferences(value: unknown): Preferences | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const saved = value as Record<string, unknown>;
  const flag = (key: keyof Preferences) =>
    typeof saved[key] === 'boolean' ? (saved[key] as boolean) : (DEFAULTS[key] as boolean);
  return {
    startTab: START_TABS.includes(saved.startTab as StartTab)
      ? (saved.startTab as StartTab)
      : DEFAULTS.startTab,
    skipShortAudio: flag('skipShortAudio'),
    pauseOnDisconnect: flag('pauseOnDisconnect'),
    haptics: flag('haptics'),
    showAudioDetails: flag('showAudioDetails'),
    showPlayCount: flag('showPlayCount'),
    dynamicAccent: flag('dynamicAccent'),
    showVolumeSlider: flag('showVolumeSlider'),
    coverBackground: flag('coverBackground'),
    showTimeRemaining: flag('showTimeRemaining'),
    shrinkArtworkOnPause: flag('shrinkArtworkOnPause'),
    artworkStyle: saved.artworkStyle === 'generated' ? 'generated' : DEFAULTS.artworkStyle,
    bestFileCover: flag('bestFileCover'),
    artSet: ART_SET_IDS.includes(saved.artSet as ArtSet) ? (saved.artSet as ArtSet) : DEFAULTS.artSet,
    playerSkin: PLAYER_SKIN_IDS.includes(saved.playerSkin as PlayerSkin)
      ? (saved.playerSkin as PlayerSkin)
      : DEFAULTS.playerSkin,
    seekBars: perSkin(saved.seekBars, SEEK_BAR_IDS),
    volumeBars: perSkin(saved.volumeBars, VOLUME_BAR_IDS),
    playButton: saved.playButton === 'neutral' ? 'neutral' : 'accent',
    miniDock: saved.miniDock === 'joined' ? 'joined' : 'floating',
    libraryTabs: LIBRARY_TAB_CHOICES.some((choice) => choice.id === saved.libraryTabs)
      ? (saved.libraryTabs as LibraryTabs)
      : DEFAULTS.libraryTabs,
    crossfadeSeconds: CROSSFADE_OPTIONS.includes(saved.crossfadeSeconds as number)
      ? (saved.crossfadeSeconds as number)
      : DEFAULTS.crossfadeSeconds,
    shortAudioSeconds: SHORT_AUDIO_OPTIONS.includes(saved.shortAudioSeconds as number)
      ? (saved.shortAudioSeconds as number)
      : DEFAULTS.shortAudioSeconds,
    previousButton: saved.previousButton === 'back' ? 'back' : 'restart',
    continueTracks: saved.continueTracks === 'all' || saved.continueTracks === 'long' ? saved.continueTracks : DEFAULTS.continueTracks,
    sleepFade: flag('sleepFade'),
    resumeOnConnect: flag('resumeOnConnect'),
    historyPaused: flag('historyPaused'),
    appIcon: APP_ICON_IDS.includes(saved.appIcon as AppIconId) ? (saved.appIcon as AppIconId) : DEFAULTS.appIcon,
    hiddenFormats:
      typeof saved.hiddenFormats === 'object' && saved.hiddenFormats !== null
        ? Object.fromEntries(
            Object.entries(saved.hiddenFormats).flatMap(([folderId, formats]) => {
              const kept = Array.isArray(formats) ? formats.filter((format): format is string => typeof format === 'string') : [];
              return kept.length > 0 ? [[folderId, kept]] : [];
            }),
          )
        : DEFAULTS.hiddenFormats,
    leaveOut: Array.isArray(saved.leaveOut) ? LEAVE_OUT_IDS.filter((id) => (saved.leaveOut as unknown[]).includes(id)) : DEFAULTS.leaveOut,
  };
}

/** A saved per-skin choice, keeping only known skins and choices. */
function perSkin<T extends string>(saved: unknown, ids: T[]): Partial<Record<PlayerSkin, T>> {
  if (typeof saved !== 'object' || saved === null) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(saved).filter(([skin, choice]) => PLAYER_SKIN_IDS.includes(skin as PlayerSkin) && ids.includes(choice as T)),
  );
}

const store = createSavedStore<Preferences>(
  AsyncStorage,
  '@muse/preferences/v1',
  DEFAULTS,
  parsePreferences,
);

export function usePreferences(): Preferences {
  return useSyncExternalStore(store.subscribe, store.get);
}

/** The current value outside React, such as in the playback or haptics code. */
export function getPreferences(): Preferences {
  return store.get();
}

/** Settles once the saved copy has loaded, for decisions made at launch. */
export const preferencesReady = store.ready;

/** The seek bar `skin` shows. */
export function useSeekBar(skin: PlayerSkin): SeekBar {
  return usePreferences().seekBars[skin] ?? SKIN_SEEK_BAR[skin];
}

/** The volume slider `skin` shows. */
export function useVolumeBar(skin: PlayerSkin): VolumeBar {
  return usePreferences().volumeBars[skin] ?? SKIN_VOLUME_BAR[skin];
}

/** Calls `listener` whenever any preference changes (or the saved copy loads). */
export const subscribePreferences = store.subscribe;

export function setPreference<K extends keyof Preferences>(key: K, value: Preferences[K]) {
  store.update((current) => ({ ...current, [key]: value }));
}

/** Several at once, such as the Save battery bundle. */
export function setPreferences(values: Partial<Preferences>) {
  store.update((current) => ({ ...current, ...values }));
}

/** Settings › Reset settings. Pause history is a privacy choice, so a reset leaves it as it is. */
export function resetPreferences() {
  store.update((current) => ({ ...DEFAULTS, historyPaused: current.historyPaused }));
}
