import { requireOptionalNativeModule } from 'expo-modules-core';

/** One audio file from Android's media library, with its folder and tags. */
export type NativeAudioTrack = {
  id: string;
  uri: string;
  filename: string;
  folderId: string;
  folderTitle: string;
  /** Folder path relative to storage, ending in "/", when Android reports it. */
  directory: string | null;
  title: string | null;
  artist: string | null;
  album: string | null;
  albumArtist: string | null;
  year: number | null;
  trackNumber: number | null;
  /** The genre tag, as Android reports it. May hold several, split by ";". */
  genre: string | null;
  /** Seconds. */
  duration: number | null;
  /** When the file arrived in the media library, in seconds since the epoch. */
  dateAdded: number | null;
  /** The file's filesystem last-modified time, in seconds since the epoch. */
  dateModified: number | null;
  /** A content:// uri for list artwork. May point at an album with no art. */
  albumArtUri: string | null;
};

/** What the player can say about a file's audio. Any field may be unknown. */
export type AudioDetails = {
  /** The container, such as audio/mpeg or audio/flac. */
  mimeType: string | null;
  /** The audio codec, such as audio/mp4a-latm (AAC) or audio/flac. */
  codec: string | null;
  /** Bits per second; the file's average when the file records none. */
  bitrate: number | null;
  sampleRate: number | null;
  channels: number | null;
  /** Bits per sample, for lossless files (FLAC, ALAC, WAV). Missing from builds made before it was added. */
  bitDepth?: number | null;
  /** File size in bytes. Missing from builds made before it was added. */
  size?: number | null;
};

/** A cover's main hue (0-360) and how colorful it is (0 grey to 1 vivid). */
/**
 * A cover's main hue (0-360) and how colorful it is (0 grey to 1 vivid).
 * Builds made after 2026-11-11 also measure the main color's saturation,
 * the cover's brightness (both 0-1) and a clearly different second hue.
 */
export type CoverColor = { hue: number; colorfulness: number; saturation?: number; lightness?: number; secondHue?: number };

/** A cover image saved as a file, with its size in pixels. */
export type CoverFile = { uri: string; width: number; height: number };
/** One picture stored inside a song's file. `type` is the ID3/FLAC picture type (3 front, 4 back...), -1 when unknown. */
export type FilePicture = CoverFile & { type: number; best: boolean };

type MuseAudioMetadataModule = {
  getAudioLibrary(): Promise<NativeAudioTrack[]>;
  getLibraryVersion(): Promise<string | null>;
  getArtworkFile(trackId: string): Promise<string | null>;
  // Missing from builds made before the cover picker.
  getCoverThumb?(trackId: string): Promise<string | null>;
  getFullCover?(trackId: string, best: boolean): Promise<CoverFile | null>;
  getFilePictures?(trackId: string): Promise<FilePicture[]>;
  // Missing from builds made before 2.2.
  writeCover?(trackId: string, uri: string | null, remove: number): Promise<number>;
  getImageColor?(uri: string): Promise<CoverColor | null>;
  // Missing from builds made before the lock-screen size cap.
  getLockScreenCover?(uri: string): Promise<string | null>;
  // Missing from builds made before 1.5.
  getWidgetCover?(uri: string): Promise<string | null>;
  getAudioDetails(trackId: string): Promise<AudioDetails | null>;
  getArtworkColor(trackId: string): Promise<CoverColor | null>;
  addListener(event: 'onAudioBecomingNoisy' | 'onHeadphonesConnected', listener: () => void): { remove(): void };
  // Missing from builds made before app icons.
  setAppIcon?(id: string): void;
  canSetAppIcon?(): boolean;
  closeApp?(): void;
  // Missing from builds made before it.
  isSystemDark?(): boolean;
  // Missing from builds made before the start screen followed Muse's own theme.
  setNightMode?(appearance: 'light' | 'dark' | 'system'): void;
  // Missing from builds made before Home's lighter look.
  isLowEndDevice?(): boolean;
  // Missing from builds made before crash reports.
  takeLastCrash?(): string | null;
  // Missing from builds made before covers were let go in the background.
  clearImageMemory?(): boolean;
  addListener(
    event: 'onVolumeChange',
    listener: (event: { volume: number }) => void,
  ): { remove(): void };
  getVolume(): number | null;
  setVolume(volume: number): void;
  // Missing from builds made before the volume number followed the finger.
  getVolumeSteps?(): number | null;
  getLyrics(trackId: string): Promise<string | null>;
  // Missing from builds made before the Lens player.
  getWaveform?(trackId: string, bars: number, ahead: boolean): Promise<number[] | null>;
  getSavedWaveform?(trackId: string, bars: number): Promise<number[] | null>;
};

// Missing in Expo Go, which cannot load custom native modules.
const nativeModule =
  requireOptionalNativeModule<MuseAudioMetadataModule>('MuseAudioMetadata');

/** Scans every audio file on the device in one native call. */
export function getAudioLibrary(): Promise<NativeAudioTrack[]> {
  if (!nativeModule) {
    return Promise.reject(
      new Error('Install the Muse app to read the music on this phone.'),
    );
  }
  return nativeModule.getAudioLibrary();
}

/**
 * Changes whenever any media file on the phone is added, changed or removed.
 * Null when unknown (Android 10 and older, or no native module), meaning a
 * full scan is the only way to tell.
 */
export async function getLibraryVersion(): Promise<string | null> {
  try {
    return (await nativeModule?.getLibraryVersion()) ?? null;
  } catch {
    return null;
  }
}

/**
 * A cached file:// copy of the song's album art for the lock screen, or null
 * when there is none or it cannot be read.
 */
export async function getArtworkFile(trackId: string): Promise<string | null> {
  if (!nativeModule) {
    return null;
  }
  try {
    return await nativeModule.getArtworkFile(trackId);
  } catch {
    return null;
  }
}

/**
 * The list-size cover made from the best picture in the song's file (the
 * biggest front cover). Falls back to Android's own cover on older builds.
 */
export async function getCoverThumb(trackId: string): Promise<string | null> {
  if (!nativeModule?.getCoverThumb) {
    return getArtworkFile(trackId);
  }
  try {
    return await nativeModule.getCoverThumb(trackId);
  } catch {
    return null;
  }
}

/**
 * The song's cover at its full stored size: the best picture in the file
 * (`best`), or the one Android picks. Null without a cover, or on builds
 * made before the cover picker.
 */
export async function getFullCover(trackId: string, best: boolean): Promise<CoverFile | null> {
  try {
    return (await nativeModule?.getFullCover?.(trackId, best)) ?? null;
  } catch {
    return null;
  }
}

/**
 * A file:// picture sized for the lock screen: a cached copy at most 1440 px
 * on its longest side, or the picture itself when it is already that small.
 * expo-audio decodes the lock screen's picture at full size (a 4000 px cover
 * is 64 MB), and Android shows it at about 1000 px anyway. Null when no copy
 * could be made; the picture itself on builds without this.
 */
export async function getLockScreenCover(uri: string): Promise<string | null> {
  if (!nativeModule?.getLockScreenCover) {
    return uri;
  }
  try {
    return await nativeModule.getLockScreenCover(uri);
  } catch {
    return null;
  }
}

/** A file:// copy at most 320 px for the home-screen widgets, which decode it at full size. Null when none could be made. */
export async function getWidgetCover(uri: string): Promise<string | null> {
  try {
    return (await nativeModule?.getWidgetCover?.(uri)) ?? null;
  } catch {
    return null;
  }
}

/** Every picture inside the song's file, full size, in file order. */
export async function getFilePictures(trackId: string): Promise<FilePicture[]> {
  try {
    return (await nativeModule?.getFilePictures?.(trackId)) ?? [];
  } catch {
    return [];
  }
}

/** The main hue of an image file (file:// uri), or null when unknown. */
export async function getImageColor(uri: string): Promise<CoverColor | null> {
  try {
    return (await nativeModule?.getImageColor?.(uri)) ?? null;
  } catch {
    return null;
  }
}

/** Format, bitrate, sample rate and channels of a song, or null when unknown. */
export async function getAudioDetails(trackId: string): Promise<AudioDetails | null> {
  try {
    return (await nativeModule?.getAudioDetails(trackId)) ?? null;
  } catch {
    return null;
  }
}

/**
 * Calls `listener` when headphones or Bluetooth audio disconnect (Android's
 * "audio becoming noisy"). Does nothing without the native module.
 */
export function addAudioBecomingNoisyListener(listener: () => void): { remove(): void } {
  return nativeModule?.addListener('onAudioBecomingNoisy', listener) ?? { remove: () => undefined };
}

/**
 * Calls `listener` when headphones or Bluetooth audio connect. Does nothing
 * without the native module, or on builds made before it was added.
 */
export function addHeadphonesConnectedListener(listener: () => void): { remove(): void } {
  try {
    return nativeModule?.addListener('onHeadphonesConnected', listener) ?? { remove: () => undefined };
  } catch {
    return { remove: () => undefined };
  }
}

/** Ends Muse's process (after a restore). False when this build cannot, such as Expo Go. */
export function closeApp(): boolean {
  if (!nativeModule?.closeApp) {
    return false;
  }
  nativeModule.closeApp();
  return true;
}

/** The phone's dark mode read fresh from Android; null in Expo Go or older builds. */
export function systemColorScheme(): 'dark' | 'light' | null {
  try {
    const dark = nativeModule?.isSystemDark?.();
    return dark === undefined ? null : dark ? 'dark' : 'light';
  } catch {
    return null;
  }
}

/** Tells Android which look Muse has, kept for the next starts: Android draws the start screen before Muse runs. */
export function setNightMode(appearance: 'light' | 'dark' | 'system'): void {
  try {
    nativeModule?.setNightMode?.(appearance);
  } catch {
    // The start screen then follows the phone.
  }
}

/** A phone with little memory (2-3 GB); false in Expo Go and older builds. */
export function isLowEndDevice(): boolean {
  try {
    return nativeModule?.isLowEndDevice?.() ?? false;
  } catch {
    return false;
  }
}

/** Empties the covers held in memory; false in Expo Go and older builds. */
export function clearImageMemory(): boolean {
  try {
    return nativeModule?.clearImageMemory?.() ?? false;
  } catch {
    return false;
  }
}

/** Why Muse crashed last time, once: reading deletes it. Null when it did not crash. */
export function takeLastCrash(): string | null {
  try {
    return nativeModule?.takeLastCrash?.() ?? null;
  } catch {
    return null;
  }
}

/** True when this build can switch its launcher icon (not Expo Go). */
export function canSetAppIcon(): boolean {
  try {
    return nativeModule?.canSetAppIcon?.() ?? false;
  } catch {
    return false;
  }
}

/** Switches the launcher icon. False when the switch did not happen. */
export function setAppIcon(id: string): boolean {
  try {
    if (!nativeModule?.setAppIcon) {
      return false;
    }
    nativeModule.setAppIcon(id);
    return true;
  } catch {
    return false;
  }
}

/** The main hue of a song's cover, or null without a cover (or native module). */
export async function getArtworkColor(trackId: string): Promise<CoverColor | null> {
  try {
    return (await nativeModule?.getArtworkColor(trackId)) ?? null;
  } catch {
    return null;
  }
}

/** The phone's media volume, 0 to 1, or null without the native module. */
export function getMediaVolume(): number | null {
  try {
    return nativeModule?.getVolume() ?? null;
  } catch {
    return null;
  }
}

/** How many steps the phone's media volume has (often 15 to 30), or null without the native module. */
export function getMediaVolumeSteps(): number | null {
  try {
    return nativeModule?.getVolumeSteps?.() ?? null;
  } catch {
    return null;
  }
}

/** Sets the phone's media volume (0 to 1), as the volume buttons do. */
export function setMediaVolume(volume: number): void {
  try {
    nativeModule?.setVolume(volume);
  } catch {
    // Some phones lock volume (fixed-volume devices); the slider just stays.
  }
}

/** Calls `listener` with the new media volume whenever it changes, from anywhere. */
export function addMediaVolumeListener(listener: (volume: number) => void): { remove(): void } {
  return (
    nativeModule?.addListener('onVolumeChange', (event) => listener(event.volume)) ?? {
      remove: () => undefined,
    }
  );
}

/** Lyrics saved inside the song file, or null when there are none. */
export async function getLyrics(trackId: string): Promise<string | null> {
  try {
    return (await nativeModule?.getLyrics(trackId)) ?? null;
  } catch {
    return null;
  }
}

/**
 * The song's loudness over time: `bars` values from 0 to 1, measured once
 * by Muse's decoder and saved on the phone. Null when the file cannot be
 * read, in Expo Go, or on builds made before it. `ahead`: for a song near the
 * one shown, so the one shown never waits behind it.
 */
export async function getWaveform(trackId: string, bars: number, ahead = false): Promise<number[] | null> {
  try {
    return (await nativeModule?.getWaveform?.(trackId, bars, ahead)) ?? null;
  } catch {
    return null;
  }
}

/** Whether this build can put covers into songs (writeCover). */
export const canWriteCovers = typeof nativeModule?.writeCover === 'function';

/**
 * Puts a picture into the song's own file as its front cover (null: none), and takes out the one Muse put there
 * before (`remove`, what this resolved then). Resolves what names the new one, 0 for none. Rejects, with the song left
 * as it was, when it cannot.
 */
export function writeCover(trackId: string, uri: string | null, remove: number): Promise<number> {
  return nativeModule?.writeCover?.(trackId, uri, remove) ?? Promise.reject(new Error('Not in this build.'));
}

/** The same for a song measured before, in a few ms; null when it was not. */
export async function getSavedWaveform(trackId: string, bars: number): Promise<number[] | null> {
  try {
    return (await nativeModule?.getSavedWaveform?.(trackId, bars)) ?? null;
  } catch {
    return null;
  }
}
