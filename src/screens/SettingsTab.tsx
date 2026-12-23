import { isRunningInExpoGo } from 'expo';
import {
  createContext,
  memo,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { ActivityIndicator, BackHandler, Linking, Platform, ScrollView, Text, View } from 'react-native';
import { Pressable } from '../components/Pressable';
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { ACCENT_OPTIONS, ThemeContext, accentOption, type Accent, type Appearance, type Theme } from '../theme/theme';
import { opticalSize } from '../components/icons';
import { GoalPicker } from '../components/GoalPicker';
import { SearchInput } from '../components/SearchInput';
import { setWeekStart, usePulse } from '../settings/pulse';
import type { WeekStart } from '../history/stats';
import { WEEK_STARTS } from './pulse/CustomizeSheet';
import {
  Segmented,
  SettingsBlock,
  SettingsInfoRow,
  SettingsRow,
  SettingsSection,
  SettingsSwitchRow,
  TILE,
} from '../components/SettingsList';
import { formatBytes, formatSongCount } from '../utils/format';
import { useAppStyles } from '../theme/styles';
import { GLASS_CHOICES, setGlassChoice, useGlassChoice } from '../theme/glassStyle';
import {
  CROSSFADE_OPTIONS,
  LIBRARY_TAB_CHOICES,
  MUSE_LOOK,
  SAVER_LOOK,
  isSaveBattery,
  SHORT_AUDIO_OPTIONS,
  SLEEP_FADE_SECONDS,
  setPreference,
  setPreferences,
  usePreferences,
  useSeekBar,
  useVolumeBar,
  type ArtworkStyle,
  type MiniDock,
  type PlayButtonColor,
  type PreviousButton,
  type StartTab,
} from '../settings/preferences';
import { cacheBytes as readCacheBytes, clearCache } from '../library/appCache';
import { coverColor } from '../library/covers';
import { hapticSelection } from '../utils/haptics';
import { ArtStyleSheet } from '../components/ArtStyleSheet';
import { AppIconMark, AppIconSheet, appIconName } from '../components/AppIconSheet';
import { PaletteSheet, PaletteSwatch } from '../components/PaletteSheet';
import { PageBar } from '../components/PageBar';
import { PLAYER_SKINS, PlayerSkinSheet, SEEK_BARS, SKIN_SAMPLE, SkinPreview, seekBarHint } from '../player/PlayerSkinSheet';
import { MIN_TINT_COLORFULNESS } from '../player/FullPlayer';
import { tintTones, type CoverColor } from '../theme/dynamicAccent';
import { generatedArtHue } from '../components/AlbumArtwork';
import { getPlaybackController } from '../playback/PlaybackController';
import type { MusicTrack } from '../types';
import { ART_SETS } from '../components/MuseArt';
import { VOLUME_BARS, canShowVolumeSlider, volumeBarHint, volumeSwitchNote } from '../player/VolumeSlider';
import { POP_IN, useNavDirection } from '../motion/motion';
import { openFromTouch } from '../motion/origin';
import { APP_VERSION, BrandMark, CREDIT_NAME, LICENSE_URL, MakerCredit, MUSE_MOTTO } from '../components/Brand';
import { ConfirmSheet, type ConfirmRequest } from '../components/ConfirmSheet';
import { HomePreview } from '../onboarding/previews';
import { SkipAudioFrom } from '../components/FolderPicker';
import { pickBackup, previewBackup, restoreBackup, saveBackup, savedDataSizes } from '../settings/backup';
import { LONG_TRACK_SECONDS, type ContinueTracks } from '../library/continueRules';
import { checkForUpdate, isNewer, shortVersion, type UpdateCheck } from '../settings/updates';
import { changeUpdatePrompt, isSnoozed, useUpdatePrompt } from '../settings/updatePrompt';
import { DEMO_UPDATE, DEMO_WHATS_NEW, UpdatePopup, type AvailableUpdate } from '../components/UpdatePrompt';
import { LibraryTabsSheet } from '../components/LibraryTabsSheet';
import { THIRD_PARTY_NOTICES } from '../settings/notices';
import { closeApp } from '../../modules/muse-audio-metadata';
import { showToast } from '../components/Toast';
import { bitPerfectSupported, describeOutput, setOutput, useOutput } from '../playback/output';
import {
  filesSupported,
  getMusicFolders,
  getOutputOptions,
  getUsbDacName,
  openAllFilesAccess,
  pickMusicFolder,
  removeMusicFolder,
  useAllFilesAccess,
} from '../../modules/muse-audio-metadata/files';

/** Expo Go and the web preview run on demo songs, so they also get the preview rows. */
const IS_PREVIEW = isRunningInExpoGo() || Platform.OS === 'web';

/** The pages under the main Settings list. `search` finds a setting on any of them. */
export type SettingsPage = 'look' | 'player' | 'sound' | 'library' | 'listening' | 'app' | 'about' | 'search';

const PAGES: Record<Exclude<SettingsPage, 'search'>, { title: string; subtitle: string }> = {
  look: { title: 'Look & feel', subtitle: 'How Muse looks, everywhere' },
  player: { title: 'Player', subtitle: 'The full-screen player' },
  sound: { title: 'Sound', subtitle: 'What you hear, and when' },
  library: { title: 'Library', subtitle: 'Where your songs come from' },
  listening: { title: 'Listening', subtitle: 'Your goal, your week, your history' },
  app: { title: 'App & data', subtitle: 'Backup, storage and help' },
  about: { title: 'About & updates', subtitle: 'Your version, new versions and credits' },
};

const APPEARANCES: { id: Appearance; label: string; accessibilityLabel: string }[] = [
  { id: 'system', label: 'System', accessibilityLabel: 'Match the phone' },
  { id: 'light', label: 'Light', accessibilityLabel: 'Always light' },
  { id: 'dark', label: 'Dark', accessibilityLabel: 'Always dark' },
];
const ARTWORK_STYLES: { id: ArtworkStyle; label: string; accessibilityLabel: string }[] = [
  { id: 'covers', label: 'Covers', accessibilityLabel: 'Real covers, Muse art when a song has none' },
  { id: 'generated', label: 'Muse art', accessibilityLabel: 'Muse art for every song' },
];
const PLAY_BUTTONS: { id: PlayButtonColor; label: string }[] = [
  { id: 'accent', label: 'Accent' },
  { id: 'neutral', label: 'Neutral' },
];
const MINI_DOCKS: { id: MiniDock; label: string; accessibilityLabel: string }[] = [
  { id: 'joined', label: 'Joined', accessibilityLabel: 'Joined to the tabs' },
  { id: 'floating', label: 'Floating', accessibilityLabel: 'Floating above the tabs' },
];
const START_TABS: { id: StartTab; label: string; accessibilityLabel: string }[] = [
  { id: 'last', label: 'Last used', accessibilityLabel: 'Where you left off' },
  { id: 'home', label: 'Home', accessibilityLabel: 'Home' },
  { id: 'library', label: 'Library', accessibilityLabel: 'Library' },
  { id: 'more', label: 'Collections', accessibilityLabel: 'Collections' },
];
const CONTINUE: { id: ContinueTracks; label: string }[] = [
  { id: 'never', label: 'Start over' },
  { id: 'long', label: `Over ${LONG_TRACK_SECONDS / 60} min` },
  { id: 'all', label: 'Every song' },
];
const PREVIOUS: { id: PreviousButton; label: string }[] = [
  { id: 'restart', label: 'Restart first' },
  { id: 'back', label: 'Always go back' },
];
// Segmented controls take string ids; these map back to the stored numbers.
const CROSSFADES = CROSSFADE_OPTIONS.map((seconds) => ({
  id: String(seconds),
  label: seconds === 0 ? 'Off' : `${seconds}s`,
  accessibilityLabel: seconds === 0 ? 'No fade' : `${seconds} seconds`,
}));
const shortLabel = (seconds: number) => (seconds < 60 ? `${seconds}s` : `${seconds / 60} min`);
const SHORT_LIMITS = SHORT_AUDIO_OPTIONS.map((seconds) => ({
  id: String(seconds),
  label: shortLabel(seconds),
  accessibilityLabel: seconds < 60 ? `${seconds} seconds` : `${seconds / 60} minutes`,
}));

const END_TIMES = [
  { id: 'length', label: 'Song length' },
  { id: 'left', label: 'Time left' },
];

/** Every setting search can find: [id, title, page, extra words]. */
const SEARCH_INDEX: [string, string, Exclude<SettingsPage, 'search'>, string][] = [
  ['theme', 'Light or dark', 'look', 'theme dark light system appearance night mode'],
  ['amoled', 'AMOLED black', 'look', 'black oled pure battery'],
  ['accent', 'Accent color', 'look', 'colour color tint green blue'],
  ['dynamicAccent', 'Match cover art', 'look', 'accent color dynamic'],
  ['glass', 'Bar style', 'look', 'glass blur solid tab bar frosted'],
  ['miniDock', 'Mini player', 'look', 'joined floating dock'],
  ['artworkStyle', 'Cover art', 'look', 'covers muse art artwork album'],
  ['artSet', 'Muse art style', 'look', 'shapes bauhaus stripes orbit letter generated'],
  ['bestCover', 'Best cover in the file', 'look', 'picture artwork quality front'],
  ['appIcon', 'App icon', 'look', 'logo launcher home screen icon'],
  ['fullScreen', 'Full screen', 'look', 'status bar immersive hide'],
  ['saver', 'Save battery', 'look', 'battery saver low power simple old phone'],
  ['skin', 'Player skin', 'player', 'classic vinyl minimal full-bleed layout'],
  ['seekBar', 'Seek bar', 'player', 'slider progress wave straight waveform line scrub'],
  ['coverBackground', 'Cover color wash', 'player', 'gradient colour tint background'],
  ['shrink', 'Shrink cover when paused', 'player', 'artwork pause'],
  ['audioDetails', 'Audio details', 'player', 'bitrate format flac sample rate quality'],
  ['playCount', 'Play count', 'player', 'plays times'],
  ['endTime', 'End time', 'player', 'remaining time left length duration'],
  ['playButton', 'Play button', 'player', 'accent neutral colour color black white pause'],
  ['volume', 'Volume slider', 'player', 'loudness media line bar style'],
  ['equalizer', 'Equalizer', 'sound', 'bass treble eq preset'],
  ['crossfade', 'Crossfade', 'sound', 'fade gap between songs gapless'],
  ['continueTracks', 'Start over or continue', 'sound', 'where I stopped resume remember position start over podcast audiobook story long'],
  ['pauseOnDisconnect', 'Pause on disconnect', 'sound', 'bluetooth unplug headphones'],
  ['resumeOnConnect', 'Resume on reconnect', 'sound', 'bluetooth headphones connect'],
  ['previous', 'Previous button', 'player', 'back restart rewind'],
  ['sleepFade', 'Fade out before sleep', 'sound', 'sleep timer fade bedtime night'],
  ['hiRes', 'Hi-Res audio', 'sound', '24-bit lossless quality flac wav high resolution'],
  ['bitPerfect', 'Bit-perfect USB', 'sound', 'dac usb bit perfect audiophile exclusive output'],
  ['dop', 'DSD over PCM (DoP)', 'sound', 'dsd dsf dff dop dac'],
  ['rescan', 'Rescan now', 'library', 'scan refresh new songs'],
  ['libraryTabs', 'Library tabs', 'library', 'tabs albums artists folders songs sections'],
  ['folders', 'Included folders', 'library', 'folder whatsapp telegram block exclude include'],
  ['pickedFolders', 'APE, WavPack and DSD folders', 'library', 'ape wv wavpack dsd dsf dff formats lossless folder'],
  ['skipFrom', 'Skip audio from', 'library', 'whatsapp telegram voice notes call recordings ringtones alarms notifications exclude'],
  ['skipShort', 'Skip short audio', 'library', 'voice notes ringtones short recordings'],
  ['shortLimit', 'Short audio limit', 'library', 'seconds voice notes'],
  ['startTab', 'Open on launch', 'app', 'start tab home'],
  ['permission', 'Audio permission', 'library', 'access allow'],
  ['goal', 'Daily goal', 'listening', 'minutes target streak'],
  ['weekStart', 'Week starts on', 'listening', 'saturday sunday monday recap'],
  ['historyPaused', 'Pause history', 'listening', 'incognito private stats tracking'],
  ['clearHistory', 'Clear listening history', 'listening', 'delete stats reset'],
  ['backup', 'Back up now', 'app', 'export save new phone transfer'],
  ['restore', 'Restore from a backup', 'app', 'import new phone transfer'],
  ['cache', 'Cache', 'app', 'storage space clear covers waveforms'],
  ['haptics', 'Haptic feedback', 'app', 'vibration vibrate'],
  ['setup', 'Set up Muse again', 'app', 'tour onboarding guide help'],
  ['reset', 'Reset settings', 'app', 'defaults'],
  ['update', 'Check for updates', 'about', 'new version upgrade latest'],
  ['updateReminders', 'Tell me about updates', 'about', 'automatic update reminder popup changelog whats new'],
  ['about', 'About Muse', 'about', 'version credits license'],
];
/** Shown before you type. */
const POPULAR = ['equalizer', 'crossfade', 'sleepFade', 'backup', 'historyPaused', 'theme'];
/** Rows that only show in some states point at the setting that reveals them. */
const REVEALED_BY: Record<string, string> = { shortLimit: 'skipShort', miniDock: 'glass', dop: 'bitPerfect' };
const BACKUP_MADE_KEY = '@muse/backup-made/v1';
/** When Check for updates last got an answer from GitHub. */
const UPDATE_CHECKED_KEY = '@muse/update-checked/v1';

type Props = {
  page: SettingsPage | null;
  onOpenPage: (page: SettingsPage) => void;
  onBack: () => void;
  isLoading: boolean;
  /** The theme in effect, after System is resolved. */
  theme: Theme;
  appearance: Appearance;
  accent: Accent;
  isAmoled: boolean;
  themeError: string;
  amoledError: string;
  onSelectAppearance: (appearance: Appearance) => void;
  onSelectAccent: (accent: Accent) => void;
  onToggleAmoled: () => void;
  isFullScreen: boolean;
  fullScreenError: string;
  onToggleFullScreen: () => void;
  onManageFolders: () => void;
  goalMinutes: number;
  onChangeGoal: (minutes: number) => void;
  onRefresh: () => void;
  onOpenPermissionSettings: () => void;
  /** Name of the chosen sound preset, shown on the Equalizer row. */
  equalizerPreset: string;
  onOpenEqualizer: () => void;
  /** Replays setup's look, player, battery, you and tour steps. Folders are left alone. */
  onSetUpAgain: () => void;
  /** Expo Go only: setup from Welcome, closing back to Home without saving anything about folders. */
  onPreviewOnboarding: () => void;
  /** Songs in included folders, the count Home and Library show. */
  trackCount: number;
  /** The library, for the Look & feel preview and backups. */
  tracks: MusicTrack[];
  /** Every song found, skipped ones included: Skip audio from counts each kind from these. */
  deviceTracks: MusicTrack[];
  /** How many plays listening history holds. */
  listenCount: number;
  onClearHistory: () => void;
  /** Look, player, sound, library and listening settings go back to how Muse starts. */
  onResetSettings: () => void;
  /** The scroll view Settings lives in, so search can scroll a setting into view. */
  scrollRef: RefObject<SettingsScroll | null>;
};

type SettingsScroll = ComponentRef<typeof ScrollView>;

// ---------------------------------------------------------------------------
// Search lands on a setting: its page opens, it scrolls into view and glows.

const FindContext = createContext<{
  target: string | null;
  glow: string;
  scrollRef: RefObject<SettingsScroll | null> | null;
  onFound: () => void;
}>({ target: null, glow: 'transparent', scrollRef: null, onFound: () => undefined });

/** Wraps one setting so search can find it. */
function Find({ id, children }: { id: string; children: ReactNode }) {
  const { target, glow, scrollRef, onFound } = useContext(FindContext);
  const ref = useRef<ComponentRef<typeof View>>(null);
  const shine = useSharedValue(0);
  const shineStyle = useAnimatedStyle(() => ({ opacity: shine.get() }));
  const isTarget = target === id;
  useEffect(() => {
    if (!isTarget) {
      return;
    }
    // After the page has slid in and laid out.
    const timer = setTimeout(() => {
      const scroll = scrollRef?.current;
      const content = scroll?.getInnerViewRef();
      if (scroll && content && ref.current) {
        ref.current.measureLayout(content, (_x: number, y: number) => scroll.scrollTo({ y: Math.max(0, y - 160), animated: true }));
      }
      shine.set(withSequence(withTiming(1, { duration: 220 }), withDelay(700, withTiming(0, { duration: 900 }))));
      onFound();
    }, 380);
    return () => clearTimeout(timer);
  }, [isTarget, onFound, scrollRef, shine]);
  return (
    <View ref={ref}>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', inset: 0, backgroundColor: glow }, shineStyle]} />
      {children}
    </View>
  );
}

/**
 * Settings: a short list of pages, like iOS Settings, each opening its own
 * page. Pages slide in from the right; back slides the list back in.
 */
function SettingsTabBase(props: Props) {
  const styles = useAppStyles();
  const { page, onOpenPage } = props;
  const direction = useNavDirection(page ? 1 : 0);
  const [target, setTarget] = useState<string | null>(null);
  const preferences = usePreferences();
  const glassChoice = useGlassChoice();
  const swatch = accentOption(props.accent).swatch;
  const find = useMemo(
    () => ({ target, glow: `${swatch}33`, scrollRef: props.scrollRef, onFound: () => setTarget(null) }),
    [props.scrollRef, swatch, target],
  );
  const goTo = (id: string) => {
    const entry = SEARCH_INDEX.find(([key]) => key === id);
    if (!entry) {
      return;
    }
    // A row hidden right now glows its parent, the setting that reveals it.
    const hidden =
      (id === 'shortLimit' && !preferences.skipShortAudio) ||
      (id === 'miniDock' && glassChoice === 'solid') ||
      (id === 'dop' && !getOutputOptions()?.bitPerfect);
    setTarget(hidden ? REVEALED_BY[id] : id);
    onOpenPage(entry[2]);
  };
  return (
    <FindContext.Provider value={find}>
      <Animated.View
        key={page ?? 'list'}
        entering={direction === 'forward' ? openFromTouch() : direction === 'back' ? POP_IN : undefined}
        style={[styles.tabBody, styles.settingsEdge]}
      >
        {page === 'search' ? (
          <SearchPage onBack={props.onBack} onPick={goTo} />
        ) : page ? (
          <>
            <PageBar
              title={PAGES[page].title}
              subtitle={PAGES[page].subtitle}
              onBack={props.onBack}
              backLabel="Back to Settings"
              style={styles.settingsPageHeader}
            />
            <PageBody {...props} page={page} />
          </>
        ) : (
          <MainList onOpenPage={onOpenPage} onPreviewOnboarding={props.onPreviewOnboarding} />
        )}
      </Animated.View>
    </FindContext.Provider>
  );
}

function RoundButton({ icon, label, onPress }: { icon: 'search'; label: string; onPress: () => void }) {
  const styles = useAppStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={4} onPress={onPress} style={styles.settingsRoundButton}>
      <Ionicons accessible={false} name={icon} size={opticalSize(icon, 22)} color={String(styles.title.color)} />
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// The main list: one row per page, saying what it holds.

function MainList({ onOpenPage, onPreviewOnboarding }: { onOpenPage: (page: SettingsPage) => void; onPreviewOnboarding: () => void }) {
  const styles = useAppStyles();
  const waiting = useUpdatePrompt().waitingVersion;
  const [isDemoOpen, setIsDemoOpen] = useState(false);
  const [isWhatsNewOpen, setIsWhatsNewOpen] = useState(false);
  return (
    <>
      <UpdatePopup update={isDemoOpen ? DEMO_UPDATE : null} onClose={() => setIsDemoOpen(false)} canSnooze demo />
      <UpdatePopup update={isWhatsNewOpen ? DEMO_WHATS_NEW : null} onClose={() => setIsWhatsNewOpen(false)} installed />
      <View style={styles.settingsHeader}>
        <View style={styles.flexSpacer}>
          <Text accessibilityRole="header" style={styles.settingsTitle}>
            Settings
          </Text>
          <Text style={styles.settingsLede}>Make Muse look, sound and play your way.</Text>
        </View>
        <RoundButton icon="search" label="Search settings" onPress={() => onOpenPage('search')} />
      </View>
      <View style={{ height: 8 }} />
      <SettingsSection large>
        <SettingsRow icon="color-palette" tint={TILE.blue} title="Look & feel" subtitle="Theme, accent, app icon, covers" onPress={() => onOpenPage('look')} />
        <SettingsRow icon="play-circle" tint={TILE.purple} title="Player" subtitle="Skin, cover, song details, controls" onPress={() => onOpenPage('player')} />
        <SettingsRow icon="volume-high" tint={TILE.pink} title="Sound" subtitle="Equalizer, crossfade, sleep timer" onPress={() => onOpenPage('sound')} />
      </SettingsSection>
      <SettingsSection large>
        <SettingsRow icon="musical-notes" tint={TILE.orange} title="Library" subtitle="Folders, rescan, short audio" onPress={() => onOpenPage('library')} />
        <SettingsRow icon="headset" tint={TILE.green} title="Listening" subtitle="Daily goal, week, history" onPress={() => onOpenPage('listening')} />
      </SettingsSection>
      <SettingsSection large>
        <SettingsRow icon="phone-portrait" tint={TILE.slate} title="App & data" subtitle="Backup, storage, start page, help" onPress={() => onOpenPage('app')} />
        <SettingsRow
          icon="information-circle"
          tint={TILE.gray}
          title="About & updates"
          subtitle={waiting && isNewer(waiting, APP_VERSION) ? `Version ${shortVersion(APP_VERSION)} · Muse ${shortVersion(waiting)} is ready` : `Version ${shortVersion(APP_VERSION)}`}
          onPress={() => onOpenPage('about')}
        />
        {IS_PREVIEW && (
          <SettingsRow
            icon="sparkles"
            tint={TILE.teal}
            title="Preview update popup"
            subtitle="Expo Go and web only: the popup people see, with a pretend download"
            onPress={() => setIsDemoOpen(true)}
          />
        )}
        {IS_PREVIEW && <SettingsRow icon="gift" tint={TILE.teal} title="Preview What's new" subtitle="Expo Go and web only: the sheet after updating" onPress={() => setIsWhatsNewOpen(true)} />}
        {IS_PREVIEW && <SettingsRow icon="rocket" tint={TILE.teal} title="Preview onboarding" subtitle="Expo Go and web only: setup from Welcome, as on a first run" onPress={onPreviewOnboarding} />}
      </SettingsSection>
    </>
  );
}

// ---------------------------------------------------------------------------
// Search

function SearchPage({ onBack, onPick }: { onBack: () => void; onPick: (id: string) => void }) {
  const styles = useAppStyles();
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length
    ? SEARCH_INDEX.filter(([, title, page, extra]) =>
        words.every((word) => `${title} ${extra} ${PAGES[page].title}`.toLowerCase().includes(word)),
      )
    : POPULAR.map((id) => SEARCH_INDEX.find(([key]) => key === id)).filter((entry) => entry !== undefined);
  return (
    <>
      <PageBar title="Search" onBack={onBack} backLabel="Back to Settings" style={styles.settingsPageHeader} />
      {/* SearchInput is only the inside of a field; the pill (a row) is supplied here, as in Library. */}
      <View
        style={[
          styles.searchPill,
          styles.librarySearchField,
          styles.settingsSearchField,
          focused && styles.librarySearchFieldFocused,
        ]}
      >
        <SearchInput
          query={query}
          onChangeQuery={setQuery}
          onFocusChange={setFocused}
          placeholder="Try sleep, dark or bluetooth"
          accessibilityLabel="Search settings"
          autoFocus
        />
      </View>
      {hits.length === 0 ? (
        <Text style={[styles.settingsPageSubtitle, { marginTop: 24, textAlign: 'center' }]}>
          {`Nothing called "${query.trim()}". Try sleep, cover or bluetooth.`}
        </Text>
      ) : (
        <SettingsSection large title={words.length ? `${hits.length} ${hits.length === 1 ? 'result' : 'results'}` : 'Popular'} inset={16}>
          {hits.map(([id, title, page]) => (
            <SettingsRow key={id} title={title} subtitle={PAGES[page].title} onPress={() => onPick(id)} />
          ))}
        </SettingsSection>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// The pages

function PageBody(props: Props & { page: Exclude<SettingsPage, 'search'> }): ReactNode {
  switch (props.page) {
    case 'look':
      return <LookPage {...props} />;
    case 'player':
      return <PlayerPage {...props} />;
    case 'sound':
      return <SoundPage {...props} />;
    case 'library':
      return <LibraryPage {...props} />;
    case 'listening':
      return <ListeningPage {...props} />;
    case 'app':
      return <AppPage {...props} />;
    case 'about':
      return <AboutPage {...props} />;
  }
}

function useSwitchColor(accent: Accent) {
  return accentOption(accent).swatch;
}

function LookPage({
  theme,
  appearance,
  accent,
  isAmoled,
  themeError,
  amoledError,
  onSelectAppearance,
  onSelectAccent,
  onToggleAmoled,
  isFullScreen,
  fullScreenError,
  onToggleFullScreen,
  tracks,
}: Props) {
  const styles = useAppStyles();
  const glassChoice = useGlassChoice();
  const preferences = usePreferences();
  const switchColor = useSwitchColor(accent);
  const selectedAccent = accentOption(accent);
  const [sheet, setSheet] = useState<'art' | 'icon' | 'palette' | null>(null);
  const isSaver = isSaveBattery(glassChoice, preferences);
  const setSaver = (on: boolean) => {
    setPreferences(on ? SAVER_LOOK : MUSE_LOOK);
    setGlassChoice(on ? 'solid' : 'blur');
  };
  return (
    <>
      <SettingsSection large title="Theme" inset={16} footer={themeError || amoledError || undefined}>
        <Find id="theme">
          <SettingsBlock title="Light or dark">
            <Segmented label="Theme" options={APPEARANCES} value={appearance} onChange={onSelectAppearance} />
          </SettingsBlock>
        </Find>
        {/* Always listed so it is easy to find; it only applies to a dark theme. */}
        <Find id="amoled">
          <SettingsSwitchRow
            title="AMOLED black"
            subtitle={theme === 'dark' ? 'Pure black. Easier on battery with OLED screens' : 'Turn on Dark to use this'}
            value={theme === 'dark' && isAmoled}
            onValueChange={onToggleAmoled}
            accent={switchColor}
            disabled={theme !== 'dark'}
          />
        </Find>
      </SettingsSection>

      <SettingsSection
        large
        title="Accent"
        inset={16}
        footer={preferences.dynamicAccent ? 'Grey covers use the color above.' : undefined}
      >
        <Find id="accent">
          <SettingsBlock title={selectedAccent.label}>
            <View accessibilityRole="radiogroup" accessibilityLabel="Accent color" style={styles.prefSwatches}>
              {ACCENT_OPTIONS.map((option) => {
                const selected = option.id === accent;
                return (
                  <Pressable
                    key={option.id}
                    accessibilityRole="radio"
                    accessibilityLabel={option.label}
                    accessibilityState={{ checked: selected }}
                    onPress={() => {
                      if (!selected) {
                        hapticSelection();
                        onSelectAccent(option.id);
                      }
                    }}
                    hitSlop={5}
                    style={[styles.prefSwatchButton, { borderColor: selected ? option.swatch : 'transparent' }]}
                  >
                    <View style={[styles.prefSwatch, { backgroundColor: option.swatch }]} />
                  </Pressable>
                );
              })}
              {/* Last: any colour from the palette, tuned by the accent engine. Shows the colour once picked. */}
              <PaletteSwatch accent={accent} onPress={() => setSheet('palette')} />
            </View>
          </SettingsBlock>
        </Find>
        <Find id="dynamicAccent">
          <SettingsSwitchRow
            title="Match cover art"
            subtitle="Takes the Muse color closest to the playing cover"
            value={preferences.dynamicAccent}
            onValueChange={(value) => setPreference('dynamicAccent', value)}
            accent={switchColor}
          />
        </Find>
      </SettingsSection>

      <SettingsSection
        large
        title="Bar"
        inset={16}
        footer={
          glassChoice === 'solid'
            ? 'No blur, easier on older phones. The mini player sits on the bar.'
            : 'See-through glass that blurs what scrolls behind it.'
        }
      >
        <Find id="glass">
          {/* The only preview here: blur, solid and the mini player are hard to picture. */}
          <View style={{ padding: 12, alignItems: 'center' }}>
            <HomePreview tracks={tracks} />
          </View>
        </Find>
        <SettingsBlock title="Style">
          <Segmented label="Bar style" options={GLASS_CHOICES} value={glassChoice} onChange={setGlassChoice} />
        </SettingsBlock>
        {/* Solid always keeps the mini player flush on the bar, so the choice only shows for glass. */}
        {glassChoice !== 'solid' && (
          <Find id="miniDock">
            <SettingsBlock title="Mini player">
              <Segmented
                label="Mini player"
                options={MINI_DOCKS}
                value={preferences.miniDock}
                onChange={(value) => setPreference('miniDock', value)}
              />
            </SettingsBlock>
          </Find>
        )}
      </SettingsSection>

      <SettingsSection large title="Covers" inset={16}>
        <Find id="artworkStyle">
          <SettingsBlock
            title="Cover art"
            subtitle={
              preferences.artworkStyle === 'generated'
                ? 'Muse art for every song, playlist and mix'
                : 'Muse art only shows when a song has no cover'
            }
          >
            <Segmented
              label="Cover art"
              options={ARTWORK_STYLES}
              value={preferences.artworkStyle}
              onChange={(value) => setPreference('artworkStyle', value)}
            />
          </SettingsBlock>
        </Find>
        <Find id="artSet">
          <SettingsRow
            title="Muse art style"
            detail={ART_SETS.find((set) => set.id === preferences.artSet)?.label}
            onPress={() => setSheet('art')}
          />
        </Find>
        <Find id="bestCover">
          <SettingsSwitchRow
            title="Best cover in the file"
            subtitle={
              preferences.artworkStyle === 'generated'
                ? 'Not used while Muse art is on'
                : 'If a song holds several pictures, show the biggest front cover'
            }
            value={preferences.bestFileCover}
            onValueChange={(value) => setPreference('bestFileCover', value)}
            accent={switchColor}
            disabled={preferences.artworkStyle === 'generated'}
          />
        </Find>
      </SettingsSection>
      <ArtStyleSheet visible={sheet === 'art'} onClose={() => setSheet(null)} />

      <SettingsSection large title="Display" inset={16} footer={fullScreenError || undefined}>
        <Find id="appIcon">
          <SettingsRow
            title="App icon"
            subtitle={appIconName(preferences.appIcon)}
            trailing={<AppIconMark id={preferences.appIcon} size={32} />}
            onPress={() => setSheet('icon')}
          />
        </Find>
        <Find id="fullScreen">
          <SettingsSwitchRow
            title="Full screen"
            subtitle="Hides the status bar while Muse is open"
            value={isFullScreen}
            onValueChange={onToggleFullScreen}
            accent={switchColor}
          />
        </Find>
      </SettingsSection>
      <AppIconSheet visible={sheet === 'icon'} onClose={() => setSheet(null)} />
      <PaletteSheet visible={sheet === 'palette'} accent={accent} onSelectAccent={onSelectAccent} onClose={() => setSheet(null)} />

      <SettingsSection
        large
        title="Battery"
        inset={16}
        footer={
          isSaver
            ? 'Turn it off to bring back the full Muse look.'
            : 'Changes the bar, covers and cover colors above, the color wash in Player, and calms Home: no entrances or spinning.'
        }
      >
        <Find id="saver">
          <SettingsSwitchRow
            title="Save battery"
            subtitle="Solid bar, simpler covers, no cover colors. Lighter on older phones"
            value={isSaver}
            onValueChange={setSaver}
            accent={switchColor}
          />
        </Find>
      </SettingsSection>
    </>
  );
}

/** The player's background tones for the preview, the same way the full player picks them. */
function usePreviewTint(track: MusicTrack, isSample: boolean): ReturnType<typeof tintTones> | null {
  const { coverBackground, artworkStyle, artSet } = usePreferences();
  const { theme } = useContext(ThemeContext);
  const museArt = isSample || artworkStyle === 'generated';
  const [cover, setCover] = useState<{ id: string; color: CoverColor | null } | null>(null);
  useEffect(() => {
    if (!coverBackground || museArt) {
      return;
    }
    let isActive = true;
    void coverColor(track.id).then((color) => {
      if (isActive) {
        setCover({ id: track.id, color: color && color.colorfulness >= MIN_TINT_COLORFULNESS ? color : null });
      }
    });
    return () => {
      isActive = false;
    };
  }, [coverBackground, museArt, track.id]);
  if (!coverBackground) {
    return null;
  }
  const color = museArt ? { hue: generatedArtHue(track, artSet) } : cover?.id === track.id ? cover.color : null;
  return color === null ? null : tintTones(color, theme);
}

/** The skin card's picture of the player, beside its name. */
const SKIN_CARD_PREVIEW = 116;

function PlayerPage({ accent }: Props) {
  const styles = useAppStyles();
  const preferences = usePreferences();
  const switchColor = useSwitchColor(accent);
  // The song playing when the page opened, or a sample.
  const [playing] = useState(() => getPlaybackController().getSnapshot().currentTrack);
  const track = playing ?? SKIN_SAMPLE;
  const tint = usePreviewTint(track, !playing);
  const skin = PLAYER_SKINS.find((item) => item.id === preferences.playerSkin) ?? PLAYER_SKINS[0];
  const seekBar = useSeekBar(preferences.playerSkin);
  const volumeBar = useVolumeBar(preferences.playerSkin);
  const barLabel = SEEK_BARS.find((item) => item.id === seekBar)?.label ?? '';
  const [choosing, setChoosing] = useState(false);
  return (
    <>
      {/* The page's one big picture is also its way in: the player in your skin, and the button to change it. */}
      <Find id="skin">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Skin: ${skin.label}, ${barLabel} seek bar`}
          accessibilityHint="Opens the skins to choose from"
          onPress={() => {
            hapticSelection();
            setChoosing(true);
          }}
          style={({ pressed }) => [styles.settingsSkinCard, pressed && styles.settingsSkinCardPressed]}
        >
          <SkinPreview skin={preferences.playerSkin} track={track} tint={tint} previewWidth={SKIN_CARD_PREVIEW} />
          <View style={styles.settingsSkinInfo}>
            <Text style={styles.settingsSkinEyebrow}>SKIN</Text>
            <Text numberOfLines={2} style={styles.settingsSkinName}>
              {skin.label}
            </Text>
            <Text numberOfLines={3} style={styles.settingsSkinHint}>
              {skin.hint}
            </Text>
            <View style={styles.settingsSkinTag}>
              <Text style={styles.settingsSkinTagText}>{`${barLabel} seek bar`}</Text>
            </View>
            <View style={[styles.primaryButton, styles.settingsSkinChange]}>
              <Text style={styles.primaryButtonLabel}>Change skin</Text>
            </View>
          </View>
        </Pressable>
      </Find>
      <Text style={styles.prefSectionFooter}>{`${PLAYER_SKINS.length} skins, all with the same controls, lyrics and Up Next.`}</Text>
      <PlayerSkinSheet visible={choosing} track={track} tint={tint} onClose={() => setChoosing(false)} />

      <SettingsSection large title="Seek bar" inset={16}>
        <Find id="seekBar">
          {/* Remembered per skin: each starts on the one it was designed with. */}
          <SettingsBlock title={`Style in ${skin.label}`} subtitle={seekBarHint(seekBar, preferences.playerSkin)}>
            <Segmented
              label="Seek bar"
              options={SEEK_BARS}
              value={seekBar}
              onChange={(value) => setPreference('seekBars', { ...preferences.seekBars, [preferences.playerSkin]: value })}
            />
          </SettingsBlock>
        </Find>
      </SettingsSection>

      <SettingsSection large title="Cover" inset={16}>
        <Find id="coverBackground">
          <SettingsSwitchRow
            title="Cover color wash"
            subtitle="A hint of the cover's color behind the player"
            value={preferences.coverBackground}
            onValueChange={(value) => setPreference('coverBackground', value)}
            accent={switchColor}
          />
        </Find>
        <Find id="shrink">
          <SettingsSwitchRow
            title="Shrink cover when paused"
            value={preferences.shrinkArtworkOnPause}
            onValueChange={(value) => setPreference('shrinkArtworkOnPause', value)}
            accent={switchColor}
          />
        </Find>
      </SettingsSection>

      <SettingsSection large title="Under the title" inset={16}>
        <Find id="audioDetails">
          <SettingsSwitchRow
            title="Audio details"
            subtitle="Format, bitrate, sample rate"
            value={preferences.showAudioDetails}
            onValueChange={(value) => setPreference('showAudioDetails', value)}
            accent={switchColor}
          />
        </Find>
        <Find id="playCount">
          <SettingsSwitchRow
            title="Play count"
            value={preferences.showPlayCount}
            onValueChange={(value) => setPreference('showPlayCount', value)}
            accent={switchColor}
          />
        </Find>
        <Find id="endTime">
          <SettingsBlock title="End time" subtitle="You can also tap it in the player">
            <Segmented
              label="End time"
              options={END_TIMES}
              value={preferences.showTimeRemaining ? 'left' : 'length'}
              onChange={(value) => setPreference('showTimeRemaining', value === 'left')}
            />
          </SettingsBlock>
        </Find>
      </SettingsSection>

      <SettingsSection large title="Controls" inset={16}>
        <Find id="playButton">
          <SettingsBlock
            title="Play button"
            subtitle={
              preferences.playButton === 'accent'
                ? 'In your accent color, so it stands out'
                : preferences.playerSkin === 'sleeve'
                  ? 'In the sleeve’s own ink'
                  : 'White in dark mode, black in light'
            }
          >
            <Segmented label="Play button" options={PLAY_BUTTONS} value={preferences.playButton} onChange={(value) => setPreference('playButton', value)} />
          </SettingsBlock>
        </Find>
        <Find id="volume">
          <SettingsSwitchRow
            title="Volume slider"
            subtitle={volumeSwitchNote()}
            value={preferences.showVolumeSlider && canShowVolumeSlider()}
            onValueChange={(value) => setPreference('showVolumeSlider', value)}
            accent={switchColor}
            disabled={!canShowVolumeSlider()}
          />
        </Find>
        {preferences.showVolumeSlider && canShowVolumeSlider() && (
          // Remembered per skin, like the seek bar.
          <SettingsBlock title={`Volume slider in ${skin.label}`} subtitle={volumeBarHint(volumeBar, preferences.playerSkin)}>
            <Segmented
              label="Volume slider"
              options={VOLUME_BARS}
              value={volumeBar}
              onChange={(value) => setPreference('volumeBars', { ...preferences.volumeBars, [preferences.playerSkin]: value })}
            />
          </SettingsBlock>
        )}
        <Find id="previous">
          <SettingsBlock
            title="Previous button"
            subtitle={
              preferences.previousButton === 'restart'
                ? 'Past 3 seconds it starts the song again. Tap again to go back'
                : 'Always goes to the song before'
            }
          >
            <Segmented
              label="Previous button"
              options={PREVIOUS}
              value={preferences.previousButton}
              onChange={(value) => setPreference('previousButton', value)}
            />
          </SettingsBlock>
        </Find>
      </SettingsSection>
    </>
  );
}

function SoundPage({ accent, equalizerPreset, onOpenEqualizer }: Props) {
  const preferences = usePreferences();
  const switchColor = useSwitchColor(accent);
  // Headphone events come from Muse's own native code, which Expo Go and web do not have.
  const canResume = !IS_PREVIEW;
  return (
    <>
      <SettingsSection large inset={16}>
        <Find id="equalizer">
          <SettingsRow title="Equalizer" detail={equalizerPreset} onPress={onOpenEqualizer} />
        </Find>
      </SettingsSection>

      <SettingsSection large title="Between songs" inset={16} footer="Skipping always cuts over at once.">
        <Find id="crossfade">
          <SettingsBlock
            title="Crossfade"
            subtitle={
              preferences.crossfadeSeconds
                ? `Each song fades out over ${preferences.crossfadeSeconds} seconds as the next fades in`
                : 'One song ends, the next starts'
            }
          >
            <Segmented
              label="Crossfade"
              options={CROSSFADES}
              value={String(preferences.crossfadeSeconds)}
              onChange={(value) => setPreference('crossfadeSeconds', Number(value))}
            />
          </SettingsBlock>
        </Find>
      </SettingsSection>

      <OutputSection accent={accent} />

      <SettingsSection large title="Headphones" inset={16}>
        <Find id="pauseOnDisconnect">
          <SettingsSwitchRow
            title="Pause on disconnect"
            subtitle="Headphones or Bluetooth"
            value={preferences.pauseOnDisconnect}
            onValueChange={(value) => setPreference('pauseOnDisconnect', value)}
            accent={switchColor}
          />
        </Find>
        <Find id="resumeOnConnect">
          <SettingsSwitchRow
            title="Resume on reconnect"
            subtitle={
              !canResume
                ? 'Needs the Muse app. Not available in Expo Go.'
                : preferences.pauseOnDisconnect
                  ? 'Plays again when they come back, if Muse paused for them'
                  : 'Needs Pause on disconnect'
            }
            value={canResume && preferences.pauseOnDisconnect && preferences.resumeOnConnect}
            onValueChange={(value) => setPreference('resumeOnConnect', value)}
            accent={switchColor}
            disabled={!canResume || !preferences.pauseOnDisconnect}
          />
        </Find>
      </SettingsSection>

      <SettingsSection large title="Coming back to a song" inset={16} footer="A finished song always starts from the beginning.">
        <Find id="continueTracks">
          <SettingsBlock
            title="Start over or continue"
            subtitle={
              preferences.continueTracks === 'long'
                ? `Songs over ${LONG_TRACK_SECONDS / 60} minutes go on where you left them`
                : preferences.continueTracks === 'all'
                  ? 'Every song goes on where you left it'
                  : 'Every song starts from the beginning'
            }
          >
            <Segmented
              label="Start over or continue"
              options={CONTINUE}
              value={preferences.continueTracks}
              onChange={(value) => setPreference('continueTracks', value)}
            />
          </SettingsBlock>
        </Find>
      </SettingsSection>

      <SettingsSection large title="Sleep timer" inset={16}>
        <Find id="sleepFade">
          <SettingsSwitchRow
            title="Fade out before sleep"
            subtitle={`Lowers the volume over the last ${SLEEP_FADE_SECONDS} seconds`}
            value={preferences.sleepFade}
            onValueChange={(value) => setPreference('sleepFade', value)}
            accent={switchColor}
          />
        </Find>
      </SettingsSection>
    </>
  );
}

/** Settings › Sound › Audio output: Hi-Res, bit-perfect USB and DoP, plus what plays right now. */
function OutputSection({ accent }: { accent: Accent }) {
  const switchColor = useSwitchColor(accent);
  const { options, state } = useOutput();
  // Read on every render (a quick native call): output changes re-render this, and a DAC can come and go.
  const dac = options.bitPerfect ? getUsbDacName() : null;
  const bitPerfectLine = !bitPerfectSupported
    ? 'Needs Android 14 or newer'
    : dac
      ? `${dac} connected`
      : 'Plug in a USB DAC to use it';
  return (
    <SettingsSection
      large
      title="Audio output"
      inset={16}
      footer={
        options.bitPerfect
          ? 'While a song plays bit-perfect, the equalizer, crossfade, speed and fades are off, and the DAC sets the volume. The first moment after play or a seek fades in.'
          : 'Bluetooth always re-encodes sound, so bit-perfect works over USB only.'
      }
    >
      <Find id="hiRes">
        <SettingsSwitchRow
          title="Hi-Res audio"
          subtitle={options.hiRes ? '24-bit songs keep every bit. Changes apply when Muse starts again' : 'Every song plays as 16-bit'}
          value={options.hiRes}
          onValueChange={(value) => setOutput({ hiRes: value })}
          accent={switchColor}
        />
      </Find>
      <Find id="bitPerfect">
        <SettingsSwitchRow
          title="Bit-perfect USB"
          subtitle={bitPerfectLine}
          value={bitPerfectSupported && options.bitPerfect}
          onValueChange={(value) => setOutput({ bitPerfect: value })}
          accent={switchColor}
          disabled={!bitPerfectSupported}
        />
      </Find>
      {options.bitPerfect && (
        <Find id="dop">
          <SettingsSwitchRow
            title="DSD over PCM (DoP)"
            subtitle={options.dop ? 'DSD reaches the DAC as it is' : 'DSD plays as PCM. Turn on if your DAC plays DSD'}
            value={options.dop}
            onValueChange={(value) => setOutput({ dop: value })}
            accent={switchColor}
          />
        </Find>
      )}
      <SettingsRow title="Playing through" subtitle={describeOutput(state)} chevron={false} onPress={() => undefined} />
    </SettingsSection>
  );
}

/**
 * Settings › Library: APE, WavPack and DSD, which Android does not list. With
 * All files access (opt-in) Muse finds them anywhere; without it, people pick
 * the folders that hold them.
 */
function PickedFolders({ accent, onRefresh }: { accent: Accent; onRefresh: () => void }) {
  const switchColor = useSwitchColor(accent);
  const automatic = useAllFilesAccess();
  const [folders, setFolders] = useState(getMusicFolders);
  const toggleAutomatic = () => {
    if (!filesSupported) {
      showToast('Needs the Muse app', { detail: 'Not available in Expo Go', icon: 'info' });
      return;
    }
    // Only Android can turn it on or off; Muse rescans by itself when you come back.
    if (!openAllFilesAccess()) {
      showToast('Already on', { detail: 'Android 10 and older let Muse find these files', icon: 'info' });
    }
  };
  const add = async () => {
    if (!filesSupported) {
      showToast('Needs the Muse app', { detail: 'Expo Go cannot open folders', icon: 'info' });
      return;
    }
    const picked = await pickMusicFolder().catch(() => null);
    if (picked) {
      setFolders(getMusicFolders());
      showToast(`Added ${picked.name}`, { detail: 'Looking for songs in it' });
      onRefresh();
    }
  };
  const remove = (uri: string, name: string) => {
    removeMusicFolder(uri);
    setFolders(getMusicFolders());
    showToast(`Removed ${name}`, { detail: 'Its songs leave Muse. The files stay on your phone' });
    onRefresh();
  };
  return (
    <Find id="pickedFolders">
      <SettingsSection
        large
        title="APE, WavPack and DSD"
        inset={16}
        footer={
          automatic
            ? 'Muse only reads these files. Folders you turned off stay off.'
            : 'Android does not list these files. Let Muse find them, or pick the folders that hold them.'
        }
      >
        <SettingsSwitchRow
          title="Find them automatically"
          subtitle={automatic ? 'Muse looks for them all over your phone' : "Uses Android's All files access"}
          value={automatic}
          onValueChange={toggleAutomatic}
          accent={switchColor}
        />
        {!automatic &&
          folders.map((folder) => (
            <SettingsRow
              key={folder.uri}
              icon="folder"
              tint={TILE.teal}
              title={folder.name}
              detail="Remove"
              chevron={false}
              onPress={() => remove(folder.uri, folder.name)}
              accessibilityHint="Stops Muse reading this folder"
            />
          ))}
        {!automatic && <SettingsRow icon="add" tint={TILE.blue} title="Pick a folder" chevron={false} onPress={() => void add()} />}
      </SettingsSection>
    </Find>
  );
}

function LibraryPage({ accent, deviceTracks, isLoading, onManageFolders, onRefresh, onOpenPermissionSettings, trackCount }: Props) {
  const preferences = usePreferences();
  const [isTabsOpen, setIsTabsOpen] = useState(false);
  const switchColor = useSwitchColor(accent);
  return (
    <>
      <SettingsSection large inset={16} footer="Muse also checks for new music each time it opens.">
        <Find id="rescan">
          <SettingsRow
            title={isLoading ? 'Scanning…' : 'Rescan now'}
            subtitle={isLoading ? 'Looking through your folders' : formatSongCount(trackCount)}
            chevron={false}
            busy={isLoading}
            onPress={onRefresh}
          />
        </Find>
        <Find id="folders">
          <SettingsRow title="Included folders" onPress={onManageFolders} />
        </Find>
      </SettingsSection>

      <LibraryTabsSheet visible={isTabsOpen} onClose={() => setIsTabsOpen(false)} />
      <SettingsSection large inset={16} footer="Songs comes first. The view you leave out is in Collections › Browse. Or hold a tab in Library.">
        <Find id="libraryTabs">
          <SettingsRow
            title="Library tabs"
            subtitle={`Songs, ${(LIBRARY_TAB_CHOICES.find((choice) => choice.id === preferences.libraryTabs) ?? LIBRARY_TAB_CHOICES[0]).label}`}
            onPress={() => setIsTabsOpen(true)}
          />
        </Find>
      </SettingsSection>

      <PickedFolders accent={accent} onRefresh={onRefresh} />

      <Find id="skipFrom">
        <SkipAudioFrom tracks={deviceTracks} large inset={16} />
      </Find>

      <SettingsSection
        large
        title="Short audio"
        inset={16}
        footer={
          preferences.skipShortAudio
            ? 'Short files stay on the phone. Muse just does not list them.'
            : 'Voice notes and ringtones are usually under 30 seconds.'
        }
      >
        <Find id="skipShort">
          <SettingsSwitchRow
            title="Skip short audio"
            subtitle="Leaves out voice notes and ringtones"
            value={preferences.skipShortAudio}
            onValueChange={(value) => setPreference('skipShortAudio', value)}
            accent={switchColor}
          />
        </Find>
        {preferences.skipShortAudio && (
          <Find id="shortLimit">
            <SettingsBlock title="Shorter than">
              <Segmented
                label="Short audio limit"
                options={SHORT_LIMITS}
                value={String(preferences.shortAudioSeconds)}
                onChange={(value) => setPreference('shortAudioSeconds', Number(value))}
              />
            </SettingsBlock>
          </Find>
        )}
      </SettingsSection>

      <SettingsSection large title="Access" inset={16} footer="Opens Android settings for Muse.">
        <Find id="permission">
          <SettingsRow
            title="Audio permission"
            onPress={onOpenPermissionSettings}
            accessibilityHint="Opens the phone's settings for Muse"
          />
        </Find>
      </SettingsSection>
    </>
  );
}

function ListeningPage({ accent, goalMinutes, onChangeGoal, listenCount, onClearHistory }: Props) {
  const styles = useAppStyles();
  const preferences = usePreferences();
  const switchColor = useSwitchColor(accent);
  const { weekStart } = usePulse();
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const confirmClear = () =>
    setConfirm({
      eyebrow: 'HISTORY',
      title: 'Clear listening history?',
      message: `This removes ${listenCount} ${listenCount === 1 ? 'play' : 'plays'}. Stats, play counts, goal streaks, the weekly recap and mixes start over. Playlists, favorites and ratings stay.`,
      confirmLabel: 'Clear history',
      destructive: true,
      onConfirm: () => {
        onClearHistory();
        showToast('Listening history cleared');
      },
    });
  return (
    <>
      <ConfirmSheet request={confirm} onClose={() => setConfirm(null)} />
      <SettingsSection large title="Daily goal" inset={16} footer="Your progress shows on Home.">
        <Find id="goal">
          <SettingsBlock title={goalMinutes > 0 ? `${goalMinutes} minutes a day` : 'No goal set'}>
            <View style={styles.goalPickerWrap}>
              <GoalPicker goalMinutes={goalMinutes} onChange={onChangeGoal} />
            </View>
          </SettingsBlock>
        </Find>
      </SettingsSection>

      <SettingsSection large inset={16} footer='Sets "This week" on Home and the day your weekly recap arrives.'>
        <Find id="weekStart">
          <SettingsBlock title="Week starts on">
            <Segmented
              label="Week starts on"
              options={WEEK_STARTS}
              value={String(weekStart)}
              onChange={(value) => setWeekStart(Number(value) as WeekStart)}
            />
          </SettingsBlock>
        </Find>
      </SettingsSection>

      <SettingsSection
        large
        title="History"
        inset={16}
        footer={
          preferences.historyPaused
            ? 'While paused, stats, play counts, your goal, the recap and mixes all stand still.'
            : 'History stays on this phone. It powers stats, play counts, your goal, the recap and mixes.'
        }
      >
        <Find id="historyPaused">
          <SettingsSwitchRow
            title="Pause history"
            subtitle={preferences.historyPaused ? 'Paused. Home reminds you' : 'Nothing gets recorded while this is on'}
            value={preferences.historyPaused}
            onValueChange={(value) => setPreference('historyPaused', value)}
            accent={switchColor}
          />
        </Find>
        <Find id="clearHistory">
          <SettingsRow
            title="Clear listening history"
            detail={`${listenCount} ${listenCount === 1 ? 'play' : 'plays'}`}
            chevron={false}
            destructive
            disabled={listenCount === 0}
            onPress={confirmClear}
          />
        </Find>
      </SettingsSection>
    </>
  );
}

const sinceLabel = (time: number) =>
  new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** "just now", "5 min ago", "3 h ago", then the date. */
const checkedAgo = (time: number) => {
  const minutes = Math.floor((Date.now() - time) / 60_000);
  if (minutes < 1) {
    return 'just now';
  }
  if (minutes < 60) {
    return `${minutes} min ago`;
  }
  return minutes < 24 * 60 ? `${Math.floor(minutes / 60)} h ago` : `on ${sinceLabel(time)}`;
};

function AppPage({ accent, onSetUpAgain, onResetSettings, tracks }: Props) {
  const preferences = usePreferences();
  const switchColor = useSwitchColor(accent);
  // Read after the page shows: it walks every cached file on the JS thread.
  const [cacheBytes, setCacheBytes] = useState<number | null>(null);
  const [sizes, setSizes] = useState<{ photos: number; history: number } | null>(null);
  const [backupMade, setBackupMade] = useState<number | null>(null);
  const [busy, setBusy] = useState<'backup' | 'restore' | null>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setCacheBytes(readCacheBytes()));
    void savedDataSizes().then(setSizes, () => undefined);
    void AsyncStorage.getItem(BACKUP_MADE_KEY).then(
      (value) => setBackupMade(value ? Number(value) || null : null),
      () => undefined,
    );
    return () => cancelAnimationFrame(frame);
  }, []);

  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const confirmClearCache = () =>
    setConfirm({
      eyebrow: 'STORAGE',
      title: 'Clear the cache?',
      message: 'Covers and waveforms are made again, one by one, as songs show up. Covers you picked and your music are not touched.',
      confirmLabel: 'Clear',
      destructive: true,
      onConfirm: () => {
        try {
          clearCache();
        } catch {
          // A throw from a press handler would close the app in a release build.
          showToast('Could not clear the cache', { icon: 'info' });
        } finally {
          setCacheBytes(readCacheBytes());
        }
      },
    });

  const backUp = async () => {
    setBusy('backup');
    try {
      const summary = await previewBackup(tracks);
      setBusy(null);
      setConfirm({
        eyebrow: 'BACKUP',
        title: 'Back up Muse',
        icon: 'cloud-upload-outline',
        message: `${summary.playlists} playlists, ${summary.favorites} favorites, ${summary.ratings} ratings, ${summary.listens} plays, ${summary.photos} photos and your settings go into one file. Next, pick where to save it.`,
        confirmLabel: 'Pick a folder',
        onConfirm: async () => {
          try {
            const name = await saveBackup(tracks);
            if (name) {
              const now = Date.now();
              setBackupMade(now);
              void AsyncStorage.setItem(BACKUP_MADE_KEY, String(now)).catch(() => undefined);
              showToast('Backup saved', { detail: name });
            }
          } catch {
            showToast('Could not save the backup', { detail: 'Try a different folder', icon: 'info' });
          }
        },
      });
    } catch {
      setBusy(null);
      showToast('Could not make the backup', { icon: 'info' });
    }
  };

  const restore = async () => {
    setBusy('restore');
    try {
      const picked = await pickBackup();
      setBusy(null);
      if (!picked) {
        return;
      }
      const { summary } = picked;
      setConfirm({
        eyebrow: 'RESTORE',
        title: 'Restore this backup?',
        message: `Made ${sinceLabel(summary.createdAt)}: ${summary.playlists} playlists, ${summary.favorites} favorites, ${summary.ratings} ratings, ${summary.listens} plays and ${summary.photos} photos.\n\nThis replaces everything Muse has saved on this phone now. Your music files are not touched. Muse closes when it is done; open it again to see everything.`,
        confirmLabel: 'Replace everything',
        destructive: true,
        onConfirm: async () => {
          // Busy until Muse closes: a change made now would be saved over the restored data.
          setBusy('restore');
          try {
            // Nothing plays (and saves history) while the saved data is swapped.
            getPlaybackController().pause();
            await restoreBackup(picked, tracks);
            // The open screens still hold the old values and would save them back,
            // so Muse ends at once. Expo Go cannot, so it only closes the screen.
            if (!closeApp()) {
              BackHandler.exitApp();
            }
          } catch {
            setBusy(null);
            showToast('Could not restore the backup', { icon: 'info' });
          }
        },
      });
    } catch (error) {
      setBusy(null);
      showToast(error instanceof Error ? error.message : 'Could not open that file', { icon: 'info' });
    }
  };

  const confirmReset = () =>
    setConfirm({
      eyebrow: 'HELP',
      title: 'Reset settings?',
      message:
        'Look, player, sound, library and listening settings go back to how Muse starts. Your music, playlists, favorites, ratings, history and equalizer stay.',
      confirmLabel: 'Reset',
      destructive: true,
      onConfirm: () => {
        onResetSettings();
        showToast('Settings reset');
      },
    });

  return (
    <>
      <ConfirmSheet request={confirm} onClose={() => setConfirm(null)} />
      <SettingsSection
        large
        title="Backup"
        inset={16}
        footer="One file with your playlists, favorites, ratings, history, photos and settings. Your music files are not included."
      >
        <Find id="backup">
          <SettingsRow
            title="Back up now"
            subtitle={backupMade ? `Last backup ${sinceLabel(backupMade)}` : 'Not backed up yet'}
            busy={busy === 'backup'}
            onPress={() => void backUp()}
          />
        </Find>
        <Find id="restore">
          <SettingsRow title="Restore from a backup" busy={busy === 'restore'} onPress={() => void restore()} />
        </Find>
      </SettingsSection>

      <SettingsSection large title="Storage" inset={16} footer="Your music files are never touched.">
        <Find id="cache">
          <SettingsRow
            title="Cache"
            subtitle={cacheBytes === 0 ? 'Empty' : 'Tap to clear. Covers and waveforms come back as songs show up'}
            detail={cacheBytes === null ? '…' : formatBytes(cacheBytes)}
            chevron={false}
            disabled={!cacheBytes}
            onPress={confirmClearCache}
          />
        </Find>
        <SettingsInfoRow title="Covers and photos you picked" detail={sizes ? formatBytes(sizes.photos) : '…'} />
        <SettingsInfoRow title="Listening history" detail={sizes ? formatBytes(sizes.history) : '…'} />
      </SettingsSection>

      <SettingsSection large title="General" inset={16}>
        <Find id="startTab">
          <SettingsBlock title="Open on launch">
            <Segmented
              label="Open on launch"
              options={START_TABS}
              value={preferences.startTab}
              onChange={(value) => setPreference('startTab', value)}
            />
          </SettingsBlock>
        </Find>
        <Find id="haptics">
          <SettingsSwitchRow
            title="Haptic feedback"
            subtitle="A light tap on buttons and switches"
            value={preferences.haptics}
            onValueChange={(value) => setPreference('haptics', value)}
            accent={switchColor}
          />
        </Find>
      </SettingsSection>

      <SettingsSection large title="Help" inset={16} footer="Your folders and music stay as they are.">
        <Find id="setup">
          <SettingsRow title="Set up Muse again" subtitle="Look, player, battery and a quick tour" onPress={onSetUpAgain} />
        </Find>
        <Find id="reset">
          <SettingsRow title="Reset settings" chevron={false} destructive onPress={confirmReset} />
        </Find>
      </SettingsSection>
    </>
  );
}

function AboutPage({ accent }: Props) {
  const styles = useAppStyles();
  const preferences = usePreferences();
  const switchColor = useSwitchColor(accent);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [update, setUpdate] = useState<UpdateCheck | 'checking' | null>(null);
  const [updateSheet, setUpdateSheet] = useState<AvailableUpdate | null>(null);
  const [updateChecked, setUpdateChecked] = useState<number | null>(null);
  useEffect(() => {
    void AsyncStorage.getItem(UPDATE_CHECKED_KEY).then(
      (value) => setUpdateChecked(value ? Number(value) || null : null),
      () => undefined,
    );
  }, []);

  // Every check ends in a Muse sheet, so there is always a clear answer.
  const showUpdate = (result: UpdateCheck) => {
    if (result.status === 'available') {
      // The same sheet the daily check shows, without "Don't remind me" (you asked).
      setUpdateSheet(result);
    } else if (result.status === 'latest') {
      setConfirm({
        eyebrow: 'UPDATES',
        title: "You're up to date",
        icon: 'checkmark-circle-outline',
        message: `Muse ${shortVersion(APP_VERSION)} is the newest version.`,
        confirmLabel: 'Done',
        cancelLabel: null,
      });
    } else if (result.status === 'none') {
      setConfirm({
        eyebrow: 'UPDATES',
        title: 'No release yet',
        icon: 'time-outline',
        message: 'Muse has not published a release on GitHub yet. Check again later.',
        confirmLabel: 'Done',
        cancelLabel: null,
      });
    } else {
      setConfirm({
        eyebrow: 'UPDATES',
        title: "Couldn't check",
        icon: 'cloud-offline-outline',
        message: 'Muse could not reach GitHub. Check your connection and try again.',
        confirmLabel: 'Try again',
        cancelLabel: 'Close',
        onConfirm: () => void runUpdateCheck(),
      });
    }
  };
  const runUpdateCheck = async () => {
    setUpdate('checking');
    const result = await checkForUpdate(APP_VERSION);
    setUpdate(result);
    if (result.status !== 'error') {
      const now = Date.now();
      changeUpdatePrompt({ lastCheck: now, waitingVersion: result.status === 'available' ? result.version : null });
      setUpdateChecked(now);
      void AsyncStorage.setItem(UPDATE_CHECKED_KEY, String(now)).catch(() => undefined);
    }
    showUpdate(result);
  };
  const prompt = useUpdatePrompt();
  // When this page opened: a pause is judged against it (render stays pure).
  const [openedAt] = useState(() => Date.now());
  // Before a check in this visit, the daily check's answer stands in, unless that version is the one now installed.
  const isWaiting = prompt.waitingVersion !== null && isNewer(prompt.waitingVersion, APP_VERSION);
  const status = update === 'checking' ? null : update === null ? (isWaiting ? 'available' : null) : update.status;
  const lastChecked = Math.max(updateChecked ?? 0, prompt.lastCheck) || null;
  const paused = isSnoozed(prompt, openedAt) ? prompt.snoozeUntil : null;
  const checkedLine = update === 'checking' ? 'Checking GitHub…' : lastChecked ? `Checked ${checkedAgo(lastChecked)}` : 'Not checked yet';

  return (
    <>
      <ConfirmSheet request={confirm} onClose={() => setConfirm(null)} />
      <UpdatePopup update={updateSheet} onClose={() => setUpdateSheet(null)} />
      <SettingsSection
        large
        title="Updates"
        inset={16}
        footer={
          prompt.autoCheck
            ? 'Muse asks GitHub for the newest version once a day. Nothing about you or your music is sent.'
            : 'Muse asks GitHub for the newest version only when you tap. Nothing about you or your music is sent.'
        }
      >
        <Find id="update">
          <View style={styles.updateCard}>
            <View style={styles.updateHead}>
              <AppIconMark id={preferences.appIcon} size={44} />
              <View style={styles.settingCopy}>
                <Text style={styles.updateTitle}>Muse {shortVersion(APP_VERSION)}</Text>
                <Text style={styles.updateSubtitle}>{checkedLine}</Text>
              </View>
              {status ? (
                <View style={styles.updateStatus}>
                  <View
                    style={[
                      styles.updateDot,
                      status === 'error' ? styles.updateDotError : status === 'none' ? styles.updateDotQuiet : null,
                    ]}
                  />
                  <Text style={styles.updateStatusText}>
                    {status === 'latest' ? 'Up to date' : status === 'available' ? 'Update ready' : status === 'none' ? 'No release' : 'Offline'}
                  </Text>
                </View>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy: update === 'checking' }}
              onPress={() => {
                if (update === 'checking') {
                  return;
                }
                // With an update found, the button reopens its sheet instead of asking again.
                if (update?.status === 'available') {
                  showUpdate(update);
                } else {
                  void runUpdateCheck();
                }
              }}
              style={[styles.primaryButton, styles.updateButton]}
            >
              {update === 'checking' ? <ActivityIndicator color={String(styles.primaryButtonLabel.color)} /> : null}
              <Text style={styles.primaryButtonLabel}>
                {update === 'checking' ? 'Checking…' : update?.status === 'available' ? `Get Muse ${update.version}` : 'Check for updates'}
              </Text>
            </Pressable>
          </View>
        </Find>
        <Find id="updateReminders">
          <SettingsSwitchRow
            title="Tell me about updates"
            subtitle={
              !prompt.autoCheck
                ? 'Off. Check here when you like'
                : paused
                  ? `Reminders paused until ${new Date(paused).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
                  : "Shows what's new when a version comes out"
            }
            value={prompt.autoCheck}
            // Either way, a pause ends: the choice is fresh.
            onValueChange={(value) => changeUpdatePrompt({ autoCheck: value, snoozeUntil: null })}
            accent={switchColor}
          />
        </Find>
      </SettingsSection>

      <Find id="about">
        <View style={styles.prefSection}>
          <View style={styles.aboutCard}>
            <BrandMark size={30} />
            <Text style={styles.aboutTagline}>{MUSE_MOTTO}</Text>
            <View style={styles.aboutMetaRow}>
              {[`Version ${shortVersion(APP_VERSION)}`, 'Works offline', 'No account'].map((fact) => (
                <View key={fact} style={styles.aboutPill}>
                  <Text style={styles.aboutPillText}>{fact}</Text>
                </View>
              ))}
            </View>
            {/* The license in one line; the full text is on GitHub. */}
            <Text style={styles.aboutTagline}>
              Muse is free for everyone. To share a changed copy, upload it somewhere else or sell it, ask {CREDIT_NAME} first.
            </Text>
            <Pressable
              accessibilityRole="link"
              accessibilityHint="Opens in your browser"
              hitSlop={10}
              onPress={() => {
                // No browser is rare; there is nothing useful to show if so.
                Linking.openURL(LICENSE_URL).catch(() => undefined);
              }}
              style={[styles.creditLinkRow]}
            >
              <Text style={styles.creditLink}>Read the license</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                setConfirm({
                  eyebrow: 'ABOUT',
                  title: 'Open-source notices',
                  message: 'Muse plays APE, WavPack and Apple Lossless with decoders from these projects.',
                  confirmLabel: 'Done',
                  cancelLabel: null,
                  children: (
                    <ScrollView style={styles.confirmNotes} contentContainerStyle={styles.confirmNotesContent}>
                      <Text selectable style={styles.confirmNotesText}>
                        {THIRD_PARTY_NOTICES}
                      </Text>
                    </ScrollView>
                  ),
                })
              }
              style={[styles.creditLinkRow]}
            >
              <Text style={styles.creditLink}>Open-source notices</Text>
            </Pressable>
            <View style={styles.aboutDivider} />
            {/* The same credit as Welcome: name, divider, X and GitHub chips. */}
            <MakerCredit
              colors={{
                text: String(styles.aboutPillText.color),
                muted: String(styles.aboutTagline.color),
                chip: String(styles.aboutPill.backgroundColor),
              }}
            />
            <Text style={styles.aboutTagline}>© {new Date().getFullYear()} Muse</Text>
          </View>
        </View>
      </Find>
    </>
  );
}

// Skips renders when its props are unchanged (the app re-renders on every play, pause and song change).
export const SettingsTab = memo(SettingsTabBase);
