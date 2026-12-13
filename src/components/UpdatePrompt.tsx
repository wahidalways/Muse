import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState, type ComponentProps, type ComponentRef } from 'react';
import { ActivityIndicator, Image, Linking, Modal, ScrollView, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { Pressable } from './Pressable';
import Animated, {
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { AppIconMark } from './AppIconSheet';
import { Appear } from './Appear';
import { APP_VERSION } from './Brand';
import { Segmented } from './SettingsList';
import { Sheet } from './Sheet';
import { showToast } from './Toast';
import {
  addUpdateProgressListener,
  addUpdateStatusListener,
  canInstallUpdates,
  cancelUpdateDownload,
  downloadUpdate,
  installUpdate,
} from '../../modules/muse-audio-metadata/files';
import { POP_IN, PUSH_IN } from '../motion/motion';
import { getPlaybackController } from '../playback/PlaybackController';
import { PLAYER_SKINS, Page, SEEK_BARS, SKIN_SAMPLE, SkinPreview, skinLabel } from '../player/PlayerSkinSheet';
import { SKIN_SEEK_BAR, setPreference, usePreferences, useSeekBar, type PlayerSkin, type SeekBar } from '../settings/preferences';
import { checkForUpdate, fetchReleaseNotes, isNewer, releaseImage, shortVersion, type UpdateCheck } from '../settings/updates';
import {
  SNOOZE_CHOICES,
  changeUpdatePrompt,
  getUpdatePrompt,
  isCheckDue,
  isSnoozed,
  updatePromptReady,
} from '../settings/updatePrompt';
import type { MusicTrack } from '../types';
import { formatBytes } from '../utils/format';
import { hapticSelection } from '../utils/haptics';
import { useAppStyles } from '../theme/styles';

export type AvailableUpdate = Extract<UpdateCheck, { status: 'available' }>;
type IconName = ComponentProps<typeof Ionicons>['name'];

const DAY_MS = 24 * 60 * 60 * 1000;
const shortDate = (time: number) => new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** The minor version before this app's: the preview shows the popup people on it get for this version. */
function previousVersion(version: string): string {
  const [major = 1, minor = 0] = version.split('.').map((part) => Number.parseInt(part, 10) || 0);
  return `${major}.${Math.max(0, minor - 1)}.0`;
}

/** This version's release as people on the version before meet it, for the Expo Go preview (Settings › Updates). */
export const DEMO_UPDATE: AvailableUpdate = {
  status: 'available',
  version: APP_VERSION,
  url: 'https://github.com/wahidalways/Muse/releases',
  apkUrl: null,
  apkName: 'Muse-next.apk',
  apkSize: 17_500_000,
  apkSha256: null,
  // Muse 2.0's notes, as the app shows them from its GitHub release (the picture line is left out: it only loads once v2.0 is tagged).
  notes: [
    'Muse 2.0, the first full release since 1.5: three new player designs, a new Home, and a smoother, lighter app.',
    '## New designs',
    '- Lens, Sleeve and Instrument join Classic, Full-bleed, Vinyl and Minimal',
    "- A Waveform seek bar with each song's real shape, and a loupe as you scrub",
    '- Pick the seek bar and the volume slider for each design',
    "- The cover's colour washes behind every design",
    '## Smoother and lighter',
    '- Scrolling, tab switches and the player are much smoother',
    '- Memory stays level instead of climbing the longer you listen',
    '- Lighter on the battery while music plays',
    '- Songs start sooner when you tap them',
    '## Also new',
    '- A new Home: Jump back in, your mixes, your week and your last 30 days',
    '- Any accent colour, with Soft and Bold presets',
    '- Skip audio from WhatsApp, Telegram, recordings and ringtones',
    '- Home screen widgets in a new look',
    '- Covers you pick stay saved for the song',
    '## Fixed',
    '- No crash or slowdown after many quick skips',
    '- Next then Previous goes back to the right song',
    '- A saved Light theme stays Light with AMOLED black on',
    '- The frosted glass no longer shifts under sheets',
  ].join('\n'),
  publishedAt: new Date().toISOString(),
};

/** The same notes as What's new after updating to this app's own version (Settings › Preview What's new). */
export const DEMO_WHATS_NEW: AvailableUpdate = { ...DEMO_UPDATE, version: APP_VERSION };

/** Player designs new in a version: its What's new leads with them (tagged NEW), to try and use. 1.6 to 1.9.3 were pre-releases, so most phones go from 1.5 straight to 2.0 and meet them there. */
const NEW_SKINS: Record<string, PlayerSkin[]> = {
  '1.6': ['lens', 'sleeve', 'instrument'],
  '1.7': ['lens', 'sleeve', 'instrument'],
  '2.0': ['lens', 'sleeve', 'instrument'],
};

/** What's new: the designs glide in from the right as the sheet rises. */
const GLIDE_IN = { from: { opacity: 0, x: 120 }, duration: 620, delay: 140 };
/** Try it: the design grows to near full size, and its controls rise under it. */
const GROW_IN = { from: { scale: 0.72 }, duration: 420 };
const RISE_IN = { from: { opacity: 0, y: 12 }, duration: 320, delay: 120 };

/** This version's notes, shown once after updating. */
const installedRelease = (notes: string): AvailableUpdate => ({
  status: 'available',
  version: APP_VERSION,
  url: '',
  apkUrl: null,
  apkName: null,
  apkSize: null,
  apkSha256: null,
  notes,
  publishedAt: null,
});

type Stage =
  | { kind: 'idle' }
  | { kind: 'downloading'; received: number; total: number }
  | { kind: 'installing' }
  | { kind: 'confirm' }
  | { kind: 'demoDone' }
  | { kind: 'failed'; message: string };

type Kind = 'new' | 'better' | 'fixed' | 'other';
type Group = { title: string | null; kind: Kind; items: string[] };

const GLYPH: Record<Kind, IconName> = { new: 'add', better: 'arrow-up', fixed: 'checkmark', other: 'ellipse' };
const kindOf = (title: string): Kind =>
  /fix/i.test(title) ? 'fixed' : /better|improv|chang/i.test(title) ? 'better' : /new|add/i.test(title) ? 'new' : 'other';

/** Release notes as groups: each "## New" heading starts one, changes before any heading make their own. */
function noteGroups(notes: string): Group[] {
  const groups: Group[] = [];
  const hasHeadings = /^#/m.test(notes);
  for (const raw of notes.split('\n')) {
    const line = raw.trim();
    // The picture line shows in the window, not as a change.
    if (!line || line === '…' || releaseImage(line)) {
      continue;
    }
    // The intro sentence above the first heading says what the window already says: not a change.
    if (hasHeadings && groups.length === 0 && !line.startsWith('#') && !/^([-*•]|\d+\.)\s/.test(line)) {
      continue;
    }
    if (line.startsWith('#')) {
      const title = line.replace(/^#+\s*/, '');
      groups.push({ title, kind: kindOf(title), items: [] });
      continue;
    }
    if (groups.length === 0) {
      groups.push({ title: null, kind: 'other', items: [] });
    }
    groups[groups.length - 1].items.push(line.replace(/^([-*•]|\d+\.)\s+/, '').replace(/\*\*/g, ''));
  }
  return groups.filter((group) => group.items.length > 0);
}

/** Saves a "Remind me" choice (the preview only says what it would do). */
function snooze(days: number | null, save: boolean) {
  if (days === null) {
    if (save) {
      changeUpdatePrompt({ autoCheck: false, snoozeUntil: null });
    }
    showToast('Update reminders are off', { detail: 'Turn them on again in Settings › Updates', icon: 'timer' });
    return;
  }
  const until = Date.now() + days * DAY_MS;
  if (save) {
    changeUpdatePrompt({ snoozeUntil: until });
  }
  showToast('No update reminders for now', { detail: `Until ${shortDate(until)}. Settings still shows it`, icon: 'timer' });
}

/** Changes shown before "See all". */
const NOTES_PREVIEW = 4;

/** The changes, grouped under New / Better / Fixed, first few then "See all". The caller scrolls it. */
function ChangeList({ notes }: { notes: string }) {
  const styles = useAppStyles();
  const [isOpen, setIsOpen] = useState(false);
  const groups = noteGroups(notes);
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  const hasMore = total > NOTES_PREVIEW + 1;
  const limit = isOpen || !hasMore ? total : NOTES_PREVIEW;
  // How many changes come before each group, so the short list stops at the limit.
  const before = groups.map((_, index) => groups.slice(0, index).reduce((sum, group) => sum + group.items.length, 0));
  const shown = groups
    .map((group, index) => ({ ...group, items: group.items.slice(0, Math.max(0, limit - before[index])), count: group.items.length }))
    .filter((group) => group.items.length > 0);
  if (total === 0) {
    return null;
  }
  return (
    <View style={styles.updateListContent}>
      {shown.map((group, groupIndex) => (
        <View key={groupIndex}>
          {group.title ? (
            <View style={styles.updateGroupHead} accessibilityRole="header">
              <Text style={styles.updateGroupTitle}>{group.title}</Text>
              <Text style={styles.updateGroupCount}>{group.count}</Text>
            </View>
          ) : null}
          {group.items.map((text, index) => (
            <View key={index} style={[styles.updateChange, index > 0 && styles.updateChangeLine]}>
              <Ionicons
                accessible={false}
                name={GLYPH[group.kind]}
                size={group.kind === 'other' ? 7 : 18}
                style={group.kind === 'other' ? styles.updateChangeDot : styles.updateChangeGlyph}
              />
              <Text style={styles.updateChangeText}>{text}</Text>
            </View>
          ))}
        </View>
      ))}
      {hasMore && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: isOpen }}
          onPress={() => setIsOpen((open) => !open)}
          style={[styles.updateMore]}
        >
          <Text style={styles.updateMoreText}>{isOpen ? 'Show less' : `See all ${total} changes`}</Text>
          <Ionicons accessible={false} name={isOpen ? 'chevron-up' : 'chevron-down'} size={16} style={styles.updateMoreGlyph} />
        </Pressable>
      )}
    </View>
  );
}

/** NEW or IN USE, on a design and beside its name. */
function SkinTag({ label, style }: { label: 'NEW' | 'IN USE'; style?: StyleProp<ViewStyle> }) {
  const styles = useAppStyles();
  const isNew = label === 'NEW';
  // IN USE is the page turned around: text colour behind, page colour for the words.
  return (
    <View style={[styles.updateTag, isNew ? styles.updateTagNew : { backgroundColor: String(styles.updateChangeText.color) }, style]}>
      <Text style={[styles.updateTagText, isNew ? styles.updateTagNewText : { color: String(styles.screen.backgroundColor) }]}>{label}</Text>
    </View>
  );
}

/**
 * What's new when this version brings player designs: the window shows each
 * design with the song playing, the new ones first. Swipe, Try it near full
 * size, then Use one or keep yours. The changes follow under the window.
 */
function Showroom({ version, notes, newSkins, onClose }: { version: string; notes: string; newSkins: PlayerSkin[]; onClose: () => void }) {
  const styles = useAppStyles();
  const { appIcon, playerSkin: current, seekBars } = usePreferences();
  const { width: screenWidth } = useWindowDimensions();
  // Read once: the window never follows playback.
  const [track] = useState(() => getPlaybackController().getSnapshot().currentTrack ?? SKIN_SAMPLE);
  const order = [...newSkins, ...PLAYER_SKINS.map((skin) => skin.id)];
  const skins = [...PLAYER_SKINS].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<PlayerSkin | null>(null);
  const [isTrying, setIsTrying] = useState(false);
  // Neighbours draw first, so the sheet rises without drawing seven players; the rest just after.
  const [allDrawn, setAllDrawn] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setAllDrawn(true), 400);
    return () => clearTimeout(timer);
  }, []);

  // The design in the middle takes about half the window; its neighbours peek in at the sides.
  const windowWidth = screenWidth - 2 * (Number(styles.sleepTimerSheet.paddingHorizontal) || 0) - 2;
  const previewWidth = Math.round(windowWidth * 0.54);
  const pageWidth = previewWidth + 14;
  const last = skins.length - 1;
  const pager = useAnimatedRef<Animated.ScrollView>();
  const offset = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      offset.set(event.contentOffset.x);
    },
  });
  useAnimatedReaction(
    () => Math.round(offset.get() / pageWidth),
    (page, previous) => {
      if (previous !== null && page !== previous) {
        scheduleOnRN(setIndex, Math.min(last, Math.max(0, page)));
      }
    },
  );
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const listY = useRef(0);

  const skin = skins[index];
  const tagOf = (id: PlayerSkin) => (id === current ? 'IN USE' : newSkins.includes(id) ? 'NEW' : null);
  const tag = tagOf(skin.id);
  const total = noteGroups(notes).reduce((sum, group) => sum + group.items.length, 0);
  // As the skin picker does it; `bar` is the seek bar picked in Try it.
  const use = (id: PlayerSkin, bar: SeekBar | null) => {
    const savedBar = seekBars[id] ?? SKIN_SEEK_BAR[id];
    if (id !== current || (bar !== null && bar !== savedBar)) {
      hapticSelection();
      if (bar !== null && bar !== savedBar) {
        setPreference('seekBars', { ...seekBars, [id]: bar });
      }
      if (id !== current) {
        setPreference('playerSkin', id);
      }
      setChosen(id);
    }
    setIsTrying(false);
  };

  return (
    <>
      <ScrollView ref={scroll} style={styles.flexSpacer} showsVerticalScrollIndicator={false}>
        <View style={styles.updateWindow}>
          <View style={styles.updateWindowHead}>
            <View style={styles.updateWindowId}>
              <AppIconMark id={appIcon} size={44} />
              <View style={styles.flexSpacer}>
                <Text style={styles.updateHeroEyebrow}>UPDATED</Text>
                <Text accessibilityRole="header" numberOfLines={1} style={styles.updateWindowTitle}>
                  Muse {version}
                </Text>
              </View>
              {total > 0 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityHint="Goes to the list of changes"
                  onPress={() => scroll.current?.scrollTo({ y: listY.current - 8, animated: true })}
                  style={styles.updateCount}
                >
                  <Text style={styles.updateFactText}>{total} changes</Text>
                  <Ionicons accessible={false} name="chevron-down" size={15} style={styles.updateFactGlyph} />
                </Pressable>
              )}
            </View>
            <Text style={styles.updateWindowLead}>Thanks for updating. Try the new designs.</Text>
          </View>

          <Appear {...GLIDE_IN} style={styles.updateRail}>
            <Animated.ScrollView
              ref={pager}
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={pageWidth}
              decelerationRate="fast"
              // A fling to the first page stopped up to 6 dp past it, off centre, and the next tap only stopped that.
              overScrollMode="never"
              onScroll={onScroll}
              contentContainerStyle={{ paddingHorizontal: (windowWidth - pageWidth) / 2 }}
              accessibilityLabel="Player designs, swipe to browse"
            >
              {skins.map((item, page) => {
                const itemTag = tagOf(item.id);
                return (
                  <Page
                    key={item.id}
                    page={page}
                    offset={offset}
                    pageWidth={pageWidth}
                    label={itemTag ? `${item.label}, ${itemTag.toLowerCase()}` : item.label}
                    onPress={page === index ? undefined : () => pager.current?.scrollTo({ x: page * pageWidth, animated: true })}
                  >
                    {(allDrawn || Math.abs(page - index) <= 1) && (
                      <>
                        <SkinPreview skin={item.id} track={track} tint={null} previewWidth={previewWidth} />
                        {itemTag && <SkinTag label={itemTag} style={styles.updateLookTag} />}
                      </>
                    )}
                  </Page>
                );
              })}
            </Animated.ScrollView>
          </Appear>

          <Appear key={`${skin.id}:${chosen === skin.id}`} from={{ opacity: 0 }} duration={200} style={styles.updateCaption}>
            <View style={styles.updateCaptionRow}>
              {chosen === skin.id ? (
                <>
                  <View style={styles.updateOkMark}>
                    <Ionicons accessible={false} name="checkmark" size={18} style={styles.updateGoGlyph} />
                  </View>
                  <Text style={styles.updateCaptionName}>Now using {skin.label}</Text>
                </>
              ) : (
                <>
                  <View style={[styles.playerSkinNameRow, styles.flexSpacer]}>
                    <Text numberOfLines={1} style={styles.updateCaptionName}>
                      {skin.label}
                    </Text>
                    {tag && <SkinTag label={tag} />}
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Try ${skin.label} full size`}
                    onPress={() => setIsTrying(true)}
                    style={styles.updateTry}
                  >
                    <Ionicons accessible={false} name="expand" size={17} style={styles.updateTextGlyph} />
                    <Text style={styles.updateTryText}>Try it</Text>
                  </Pressable>
                </>
              )}
            </View>
            <Text numberOfLines={2} style={styles.updateCaptionHint}>
              {chosen === skin.id ? 'Change any time in Settings › Player' : skin.hint}
            </Text>
          </Appear>
        </View>

        <View
          onLayout={(event) => {
            listY.current = event.nativeEvent.layout.y;
          }}
          style={styles.updateList}
        >
          <ChangeList notes={notes} />
        </View>
      </ScrollView>

      <View style={styles.updateFoot}>
        {skin.id === current ? (
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.primaryButton}>
            <Text style={styles.primaryButtonLabel}>{chosen ? 'Done' : `Keep ${skin.label}`}</Text>
          </Pressable>
        ) : (
          <View style={styles.confirmActions}>
            <Pressable accessibilityRole="button" onPress={onClose} style={[styles.confirmButton, styles.confirmSecondary]}>
              <Text style={styles.confirmSecondaryText}>Keep {skinLabel(current)}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => use(skin.id, null)} style={[styles.confirmButton, styles.primaryButton, styles.updateUse]}>
              <Text style={styles.primaryButtonLabel}>Use {skin.label}</Text>
            </Pressable>
          </View>
        )}
      </View>

      <Modal visible={isTrying} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setIsTrying(false)}>
        <FittingRoom skin={skin} track={track} current={current} onBack={() => setIsTrying(false)} onUse={(bar) => use(skin.id, bar)} />
      </Modal>
    </>
  );
}

/** Try it: the design near full size over everything, its seek bar to pick, then Use (or Save, or Keep) as the skin picker says it. */
function FittingRoom({
  skin,
  track,
  current,
  onBack,
  onUse,
}: {
  skin: { id: PlayerSkin; label: string };
  track: MusicTrack;
  current: PlayerSkin;
  onBack: () => void;
  onUse: (bar: SeekBar) => void;
}) {
  const styles = useAppStyles();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const savedBar = useSeekBar(skin.id);
  const [bar, setBar] = useState(savedBar);
  // The stage's height once laid out: the design fills it at the phone's shape.
  const [room, setRoom] = useState(0);
  return (
    <View style={[styles.updateFit, { paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 20) }]}>
      <View style={styles.updateFitStage} onLayout={(event) => setRoom(event.nativeEvent.layout.height)}>
        {room > 0 && (
          <Appear {...GROW_IN}>
            <SkinPreview skin={skin.id} track={track} tint={null} previewWidth={Math.round(room * (width / height))} seekBar={bar} />
          </Appear>
        )}
      </View>
      <Appear {...RISE_IN} style={styles.updateFitControls}>
        <Text style={styles.updateFitLabel}>Seek bar</Text>
        <Segmented label={`Seek bar in ${skin.label}`} options={SEEK_BARS} value={bar} onChange={setBar} />
        <View style={styles.confirmActions}>
          <Pressable accessibilityRole="button" onPress={onBack} style={[styles.confirmButton, styles.confirmSecondary]}>
            <Text style={styles.confirmSecondaryText}>Back</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => onUse(bar)} style={[styles.confirmButton, styles.primaryButton, styles.updateUse]}>
            <Text style={styles.primaryButtonLabel}>{skin.id !== current ? `Use ${skin.label}` : bar !== savedBar ? 'Save' : `Keep ${skin.label}`}</Text>
          </Pressable>
        </View>
      </Appear>
    </View>
  );
}

/** A quiet text button under the main action. */
function GhostButton({ label, onPress, icon }: { label: string; onPress: () => void; icon?: IconName }) {
  const styles = useAppStyles();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.updateGhost]}>
      {icon && <Ionicons accessible={false} name={icon} size={16} style={styles.updateMutedGlyph} />}
      <Text style={styles.updateGhostText}>{label}</Text>
    </Pressable>
  );
}

/** Download › Check › Install, so the wait has a shape. */
function Steps({ at }: { at: number }) {
  const styles = useAppStyles();
  return (
    <View style={styles.updateSteps} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {['Download', 'Check', 'Install'].map((label, index) => (
        <View key={label} style={styles.updateStep}>
          {index < at ? (
            <Ionicons name="checkmark" size={14} style={styles.updateStepTextDone} />
          ) : (
            <View style={[styles.updateStepDot, index === at && styles.updateStepDotOn]} />
          )}
          <Text style={[styles.updateStepText, index === at && styles.updateStepTextOn, index < at && styles.updateStepTextDone]}>{label}</Text>
          {index < 2 && <View style={styles.updateStepLine} />}
        </View>
      ))}
    </View>
  );
}

/**
 * The update sheet, for Check for updates, the daily check and What's new
 * after updating: an accent window with the version, size, date and the
 * release's picture (when the notes carry one), the changes in groups, then
 * Update. Update downloads the APK inside Muse (the button fills as it goes),
 * checks it against GitHub's fingerprint and opens Android's install prompt.
 * From the daily check, Later opens "Remind me" (tomorrow, a week, two weeks,
 * a month or never). `demo` (Expo Go) plays a pretend download and saves
 * nothing; `installed` thanks and shows Done, and when this version brings
 * player designs the window holds them instead (only the new app has them).
 */
export function UpdatePopup({
  update,
  onClose,
  canSnooze = false,
  demo = false,
  installed = false,
}: {
  update: AvailableUpdate | null;
  onClose: () => void;
  canSnooze?: boolean;
  demo?: boolean;
  installed?: boolean;
}) {
  const styles = useAppStyles();
  const { appIcon } = usePreferences();
  const [stage, setStage] = useState<Stage>({ kind: 'idle' });
  const [page, setPage] = useState<'main' | 'later'>('main');
  // Pages slide only after a switch, so the first page rises with the sheet.
  const [hasTurned, setHasTurned] = useState(false);
  const [barWidth, setBarWidth] = useState(0);
  // When "Remind me" opened, for its "Until 19 Nov" dates.
  const [laterAt, setLaterAt] = useState(0);
  // A picture that would not load leaves no empty box behind.
  const [failedImage, setFailedImage] = useState<string | null>(null);
  // The last update stays drawn while the sheet fades away; each opening starts fresh.
  const [shown, setShown] = useState(update);
  const [lastProp, setLastProp] = useState<AvailableUpdate | null>(null);
  if (update !== lastProp) {
    setLastProp(update);
    if (update) {
      setShown(update);
      setStage({ kind: 'idle' });
      setPage('main');
      setHasTurned(false);
    }
  }
  const demoTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopDemo = () => {
    if (demoTimer.current) {
      clearInterval(demoTimer.current);
      demoTimer.current = null;
    }
  };

  useEffect(() => {
    const progress = addUpdateProgressListener(({ received, total }) =>
      setStage((current) => (current.kind === 'downloading' ? { kind: 'downloading', received, total } : current)),
    );
    const status = addUpdateStatusListener(({ status: result, message }) => {
      if (result === 'confirm') {
        setStage({ kind: 'confirm' });
      } else if (result === 'cancelled') {
        setStage({ kind: 'idle' });
      } else if (result === 'failed') {
        setStage({ kind: 'failed', message: message ?? 'Android could not install it.' });
      }
      // "installed": Android replaces Muse, which closes it.
    });
    return () => {
      progress.remove();
      status.remove();
      if (demoTimer.current) {
        clearInterval(demoTimer.current);
      }
    };
  }, []);

  if (!shown) {
    return null;
  }
  const busy = stage.kind === 'downloading' || stage.kind === 'installing';
  const version = shortVersion(shown.version);
  const openGitHub = () => void Linking.openURL(shown.url).catch(() => undefined);
  const close = () => {
    stopDemo();
    onClose();
  };
  const newSkins = installed ? (NEW_SKINS[version] ?? []) : [];
  if (newSkins.length > 0) {
    return (
      // The window scrolls with the changes, so only the handle drags here.
      <Sheet visible={update !== null} tall eyebrow="UPDATED" title={`Muse ${version}`} onClose={close} header={<View />}>
        <Showroom version={version} notes={shown.notes} newSkins={newSkins} onClose={close} />
      </Sheet>
    );
  }
  const image = releaseImage(shown.notes);
  const turn = (next: 'main' | 'later') => {
    if (next === 'later') {
      setLaterAt(Date.now());
    }
    setHasTurned(true);
    setPage(next);
  };

  const start = async () => {
    const total = shown.apkSize ?? 0;
    if (demo) {
      let received = 0;
      let ticks = 0;
      setStage({ kind: 'downloading', received, total });
      demoTimer.current = setInterval(() => {
        ticks += 1;
        received = Math.min(total, received + total / 25);
        if (received < total) {
          setStage({ kind: 'downloading', received, total });
        } else if (ticks < 36) {
          setStage({ kind: 'installing' });
        } else {
          stopDemo();
          setStage({ kind: 'demoDone' });
        }
      }, 100);
      return;
    }
    if (!canInstallUpdates || !shown.apkUrl) {
      openGitHub();
      return;
    }
    setStage({ kind: 'downloading', received: 0, total });
    try {
      const path = await downloadUpdate(shown.apkUrl, shown.apkName ?? `Muse-${shown.version}.apk`, shown.apkSha256, shown.apkSize);
      setStage({ kind: 'installing' });
      await installUpdate(path);
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      if (code === 'ERR_CANCELLED') {
        setStage({ kind: 'idle' });
      } else {
        setStage({ kind: 'failed', message: error instanceof Error ? error.message : 'The download failed.' });
      }
    }
  };
  const cancel = () => {
    if (demo) {
      stopDemo();
      setStage({ kind: 'idle' });
      return;
    }
    cancelUpdateDownload();
  };

  // ---- Header: the accent hero, or the "Remind me" title on the second page.
  const eyebrow = installed
    ? 'UPDATED'
    : stage.kind === 'downloading'
      ? 'DOWNLOADING'
      : stage.kind === 'installing'
        ? 'ALMOST THERE'
        : stage.kind === 'confirm' || stage.kind === 'demoDone'
          ? 'READY TO INSTALL'
          : demo
            ? 'UPDATE · PREVIEW'
            : 'UPDATE AVAILABLE';
  const lead = installed
    ? 'Thanks for updating. Here is what changed.'
    : stage.kind === 'confirm'
      ? "Android's installer is open. Muse restarts once it's done."
      : stage.kind === 'demoDone'
        ? "Downloaded. In the Muse app, Android's install prompt opens now."
        : busy
          ? "Keep Muse open until Android's installer appears."
          : 'A new version of Muse is ready.';
  const changeCount = noteGroups(shown.notes).reduce((sum, group) => sum + group.items.length, 0);
  const facts: { icon: IconName | null; text: string }[] = installed
    ? changeCount > 0
      ? [{ icon: null, text: `${changeCount} changes` }]
      : []
    : [
        ...(shown.apkSize ? [{ icon: 'arrow-down' as const, text: formatBytes(shown.apkSize) }] : []),
        ...(shown.publishedAt ? [{ icon: 'calendar-clear-outline' as const, text: `Out ${shortDate(Date.parse(shown.publishedAt))}` }] : []),
      ];
  // The preview shows this version's popup as people on the one before see it.
  const from = shortVersion(demo ? previousVersion(APP_VERSION) : APP_VERSION);
  const factsLabel = [installed ? null : `Version ${from} to ${version}`, ...facts.map((fact) => fact.text)].filter(Boolean).join(', ');

  const header =
    page === 'later' ? (
      <Animated.View key="later" entering={PUSH_IN} style={styles.updateLaterHead}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => turn('main')} style={styles.updateBack}>
          <Ionicons name="chevron-back" size={22} style={styles.updateTextGlyph} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.updateLaterTitle}>
          Remind me about {version}
        </Text>
      </Animated.View>
    ) : (
      <Animated.View key="main" entering={hasTurned ? POP_IN : undefined} style={styles.updateHero}>
        <View style={styles.updateHeroTop}>
          <AppIconMark id={appIcon} size={52} />
          <Text style={styles.updateHeroEyebrow}>{eyebrow}</Text>
        </View>
        <Text accessibilityRole="header" style={styles.updateHeroTitle} numberOfLines={1}>
          Muse {version}
        </Text>
        <Text style={styles.updateHeroLead}>{lead}</Text>
        <View style={styles.updateFacts} accessible accessibilityLabel={factsLabel}>
          {!installed && (
            <View style={styles.updateFact}>
              <Text style={styles.updateFactText}>{from}</Text>
              <Ionicons name="arrow-forward" size={13} style={styles.updateFactGlyph} />
              <Text style={styles.updateFactText}>{version}</Text>
            </View>
          )}
          {facts.map((fact) => (
            <View key={fact.text} style={styles.updateFact}>
              {fact.icon && <Ionicons name={fact.icon} size={14} style={styles.updateFactGlyph} />}
              <Text style={styles.updateFactText}>{fact.text}</Text>
            </View>
          ))}
        </View>
        {image && image.uri !== failedImage && (
          <Image
            accessibilityRole="image"
            accessibilityLabel={image.label}
            source={{ uri: image.uri }}
            resizeMode="cover"
            onError={() => setFailedImage(image.uri)}
            style={styles.updateImage}
          />
        )}
      </Animated.View>
    );

  // ---- Second page: when to ask again.
  if (page === 'later') {
    const choices = [
      { label: 'Tomorrow', detail: 'Same as closing this', days: 0 as number | null },
      ...SNOOZE_CHOICES.map((choice) => ({
        label: choice.days === null ? 'Never' : `In ${choice.label}`,
        detail: choice.days === null ? 'Turns off update reminders. Settings can still check' : `Until ${shortDate(laterAt + choice.days * DAY_MS)}`,
        days: choice.days as number | null,
      })),
    ];
    return (
      <Sheet visible={update !== null} eyebrow="UPDATE" title={`Remind me about ${version}`} onClose={() => turn('main')} header={header}>
        <Animated.View entering={PUSH_IN} style={styles.updateChoices}>
          {choices.map((choice, index) => (
            <Pressable
              key={choice.label}
              accessibilityRole="button"
              accessibilityHint={choice.detail}
              onPress={() => {
                if (choice.days !== 0) {
                  snooze(choice.days, !demo);
                }
                close();
              }}
              style={({ pressed }) => [styles.updateChoice, index > 0 && styles.updateChoiceLine, pressed && styles.sortSheetOptionPressed]}
            >
              <View style={styles.settingCopy}>
                <Text style={[styles.updateChoiceLabel, choice.days === null && styles.sheetRowDanger]}>{choice.label}</Text>
                <Text style={styles.updateChoiceDetail}>{choice.detail}</Text>
              </View>
              <Ionicons accessible={false} name="chevron-forward" size={18} style={styles.updateMutedGlyph} />
            </Pressable>
          ))}
        </Animated.View>
      </Sheet>
    );
  }

  // ---- Footer: the main action changes in place, so the thing tapped is the thing that moves.
  const percent = stage.kind === 'downloading' && stage.total > 0 ? Math.round((stage.received / stage.total) * 100) : 0;
  const amount =
    stage.kind === 'downloading'
      ? stage.total > 0
        ? `${formatBytes(stage.received)} of ${formatBytes(stage.total)}`
        : `${formatBytes(stage.received)} so far`
      : '';
  const stepAt = stage.kind === 'downloading' ? 0 : stage.kind === 'installing' ? 1 : stage.kind === 'confirm' || stage.kind === 'demoDone' ? 2 : -1;

  let action;
  if (installed) {
    action = (
      <Pressable accessibilityRole="button" onPress={close} style={[styles.primaryButton]}>
        <Text style={styles.primaryButtonLabel}>Done</Text>
      </Pressable>
    );
  } else if (stage.kind === 'downloading') {
    // The words are drawn twice: plain over the track, dark inside the fill, so they read wherever its edge is.
    action = (
      <View
        style={styles.updateBar}
        onLayout={(event) => setBarWidth(event.nativeEvent.layout.width)}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Downloading the update"
        accessibilityValue={{ min: 0, max: 100, now: percent }}
      >
        <View style={styles.updateBarLabel}>
          <Text style={styles.updateBarText}>Downloading</Text>
          <Text style={styles.updateBarText}>{amount}</Text>
        </View>
        <View style={[styles.updateBarFill, { width: `${percent}%` }]}>
          <View style={[styles.updateBarLabel, { width: barWidth }]}>
            <Text style={styles.updateBarFillText}>Downloading</Text>
            <Text style={styles.updateBarFillText}>{amount}</Text>
          </View>
        </View>
      </View>
    );
  } else if (stage.kind === 'installing') {
    action = (
      <View style={styles.updateBar} accessible accessibilityLabel="Checking the file">
        <View style={[styles.updateBarLabel, styles.updateBarStart]}>
          <ActivityIndicator size="small" color={String(styles.updateBarText.color)} />
          <Text style={styles.updateBarText}>Checking the file</Text>
        </View>
      </View>
    );
  } else if (stage.kind === 'confirm' || stage.kind === 'demoDone') {
    action = (
      <View style={[styles.updateBar, styles.updateBarDone]} accessible accessibilityLabel="Tap Update in Android's prompt">
        <View style={[styles.updateBarLabel, styles.updateBarStart]}>
          <Ionicons name="checkmark" size={20} style={styles.updateGoGlyph} />
          <Text style={styles.updateBarFillText}>Tap Update in Android&apos;s prompt</Text>
        </View>
      </View>
    );
  } else if (stage.kind === 'failed') {
    action = (
      <Pressable accessibilityRole="button" onPress={() => void start()} style={[styles.primaryButton]}>
        <Text style={styles.primaryButtonLabel}>Try again</Text>
      </Pressable>
    );
  } else {
    // No APK in the release (or no installer here): start() opens the release page instead.
    const inApp = demo || (canInstallUpdates && Boolean(shown.apkUrl));
    action = (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={inApp && shown.apkSize ? `Update, ${formatBytes(shown.apkSize)}` : undefined}
        onPress={() => void start()}
        style={[styles.primaryButton, styles.updateGo]}
      >
        <Ionicons accessible={false} name={inApp ? 'arrow-down' : 'logo-github'} size={18} style={styles.updateGoGlyph} />
        <Text style={styles.primaryButtonLabel}>{inApp ? 'Update' : 'Update on GitHub'}</Text>
        {inApp && shown.apkSize ? <Text style={[styles.primaryButtonLabel, styles.updateGoSize]}>· {formatBytes(shown.apkSize)}</Text> : null}
      </Pressable>
    );
  }

  const under =
    stage.kind === 'downloading' ? (
      <GhostButton label="Cancel download" onPress={cancel} />
    ) : stage.kind === 'installing' ? (
      <Text style={styles.updateNote}>Android&apos;s installer opens next</Text>
    ) : stage.kind === 'confirm' ? (
      <Text style={styles.updateNote}>Muse closes and opens again, updated</Text>
    ) : stage.kind === 'demoDone' ? (
      <GhostButton label="Close" onPress={close} />
    ) : stage.kind === 'failed' ? (
      <GhostButton label="Get it on GitHub instead" onPress={openGitHub} icon="logo-github" />
    ) : installed ? null : (
      // Split Later: the word closes (the daily check asks again tomorrow), the arrow picks when.
      <View style={styles.updateSplit}>
        <Pressable
          accessibilityRole="button"
          onPress={close}
          style={[styles.updateSplitWord]}
        >
          <Text style={styles.updateGhostText}>Later</Text>
        </Pressable>
        {canSnooze && (
          <>
            <View style={styles.updateSplitLine} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Remind me later"
              accessibilityHint="Choose when to be reminded"
              onPress={() => turn('later')}
              style={[styles.updateSplitArrow]}
            >
              <Ionicons accessible={false} name="chevron-down" size={18} style={styles.updateMutedGlyph} />
            </Pressable>
          </>
        )}
      </View>
    );

  return (
    <Sheet
      visible={update !== null}
      eyebrow={eyebrow}
      title={`Muse ${version}`}
      // While it downloads, only Cancel stops it: a stray tap outside or a drag springs back.
      onClose={busy ? () => undefined : close}
      guarded={busy}
      header={header}
    >
      <Animated.View entering={hasTurned ? POP_IN : undefined} style={styles.updateBody}>
        {shown.notes ? (
          <ScrollView style={styles.updateList} nestedScrollEnabled>
            <ChangeList key={shown.version} notes={shown.notes} />
          </ScrollView>
        ) : null}
        <View style={styles.updateFoot}>
          {stage.kind === 'failed' && (
            <View style={styles.updateError} accessibilityRole="alert">
              <Ionicons accessible={false} name="alert-circle-outline" size={20} style={styles.updateErrorGlyph} />
              <View style={styles.settingCopy}>
                <Text style={styles.updateErrorTitle}>The update didn&apos;t finish</Text>
                <Text style={styles.updateErrorText}>{stage.message}</Text>
              </View>
            </View>
          )}
          {stepAt >= 0 && <Steps at={stepAt} />}
          {action}
          {under}
        </View>
      </Animated.View>
    </Sheet>
  );
}

/**
 * Runs once Muse is on screen (after the launch screen): What's new once
 * after an update, else the daily update check. Quiet when offline, up to
 * date, turned off or paused.
 */
export function UpdatePrompt({ enabled }: { enabled: boolean }) {
  const [whatsNew, setWhatsNew] = useState<AvailableUpdate | null>(null);
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let isActive = true;
    void (async () => {
      await updatePromptReady;
      const prompt = getUpdatePrompt();
      const now = Date.now();
      // Before the version was saved, the hello's flag (from 1.0.x) tells an update from a new install.
      const seen = prompt.seenVersion ?? ((await wasUsedBefore()) ? '1.0.1' : null);
      if (seen === null) {
        // A new install: setup greets it; What's new starts from the next update.
        changeUpdatePrompt({ seenVersion: APP_VERSION });
      } else if (seen !== APP_VERSION && isNewer(APP_VERSION, seen)) {
        const text = await fetchReleaseNotes(APP_VERSION);
        // New designs are in the app itself, so their What's new shows even offline.
        const hasNewSkins = (NEW_SKINS[shortVersion(APP_VERSION)] ?? []).length > 0;
        if (!isActive || (text === null && !hasNewSkins)) {
          // Closed first, or GitHub out of reach: What's new waits for the next open, not lost.
          return;
        }
        changeUpdatePrompt({ seenVersion: APP_VERSION, waitingVersion: null });
        if (text || hasNewSkins) {
          setWhatsNew(installedRelease(text ?? ''));
        }
        return;
      } else if (prompt.seenVersion === null) {
        changeUpdatePrompt({ seenVersion: APP_VERSION });
      }
      if (!isCheckDue(prompt, now)) {
        return;
      }
      const result = await checkForUpdate(APP_VERSION);
      if (!isActive || result.status === 'error') {
        return;
      }
      changeUpdatePrompt({ lastCheck: now, waitingVersion: result.status === 'available' ? result.version : null });
      if (result.status === 'available' && !isSnoozed(getUpdatePrompt(), now)) {
        setUpdate(result);
      }
    })();
    return () => {
      isActive = false;
    };
  }, [enabled]);

  return (
    <>
      <UpdatePopup update={whatsNew} onClose={() => setWhatsNew(null)} installed />
      <UpdatePopup update={update} onClose={() => setUpdate(null)} canSnooze />
    </>
  );
}

/** 1.0.x saved this once its hello was closed: the phone had Muse before. */
async function wasUsedBefore(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem('@muse/welcome-seen/v1')) === 'true';
  } catch {
    return false;
  }
}
