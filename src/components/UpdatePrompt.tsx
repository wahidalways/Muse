import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Linking, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { APP_VERSION } from './Brand';
import { LogEnd, LogGroups, LogHead, LogTabs, TABS_HEIGHT } from './ChangeLog';
import { Pressable } from './Pressable';
import { Sheet } from './Sheet';
import { showToast } from './Toast';
import { UpdateCards, prefetchCards, type CoverFacts } from './UpdateCards';
import { UpdateFooter, type Stage } from './UpdateFooter';
import {
  addUpdateProgressListener,
  addUpdateStatusListener,
  canInstallUpdates,
  cancelUpdateDownload,
  downloadUpdate,
  installUpdate,
} from '../../modules/muse-audio-metadata/files';
import { getPlaybackController } from '../playback/PlaybackController';
import { PlayerSkinSheet } from '../player/PlayerSkinSheet';
import { activeGroup, buildCards, changeTotal, logGroups, type SheetMode } from '../settings/updateCards';
import { checkForUpdate, fetchReleaseNotes, isNewer, shortVersion, type ReleaseInfo, type UpdateCheck } from '../settings/updates';
import {
  SNOOZE_CHOICES,
  changeUpdatePrompt,
  getUpdatePrompt,
  isCheckDue,
  isSnoozed,
  updatePromptReady,
} from '../settings/updatePrompt';
import type { MusicTrack } from '../types';
import { useAppStyles } from '../theme/styles';

export type AvailableUpdate = Extract<UpdateCheck, { status: 'available' }>;

const DAY_MS = 24 * 60 * 60 * 1000;
const shortDate = (time: number) => new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
/** The sheet's share of the screen. */
const SHEET_RATIO = 0.72;

/** The minor version before this app's: the preview shows the popup people on it get for this version. */
function previousVersion(version: string): string {
  const [major = 1, minor = 0] = version.split('.').map((part) => Number.parseInt(part, 10) || 0);
  return `${major}.${Math.max(0, minor - 1)}.0`;
}

/** The preview's pictures: on main once pushed; until then the cards show Muse art, which tests that path too. */
const DEMO_PICTURES = 'https://raw.githubusercontent.com/wahidalways/Muse/main/docs/releases/next/';

/** This version's release as people on the version before meet it, for the Expo Go preview (Settings › Updates). */
export const DEMO_UPDATE: AvailableUpdate = {
  status: 'available',
  version: APP_VERSION,
  url: 'https://github.com/wahidalways/Muse/releases',
  apkUrl: null,
  apkName: 'Muse-next.apk',
  apkSize: 17_500_000,
  apkSha256: null,
  // Muse 2.0's notes, written "Name: detail" as releases are from now on.
  notes: [
    'The first full release since 1.5: new player designs, a new Home, and a smoother app.',
    '',
    '## New designs',
    '- Lens, Sleeve and Instrument: three new player designs, joining Classic, Full-bleed, Vinyl and Minimal',
    "- Waveform seek bar: each song's real shape, with a loupe as you scrub",
    '- Your pick for each design: choose its seek bar and volume slider',
    "- Cover colour: the cover's colour washes behind every design",
    '',
    '## Smoother',
    '- Smoother all round: scrolling, tab switches and the player',
    '- Steady memory: it stays level instead of climbing the longer you listen',
    '- Lighter on the battery: while music plays',
    '- Quicker starts: songs start sooner when you tap them',
    '',
    '## Also new',
    '- A new Home: Jump back in, your mixes, your week and your last 30 days',
    '- Any accent colour: with Soft and Bold presets',
    '- Only your music: skips audio from WhatsApp, Telegram, recordings and ringtones',
    '- Widgets: Home screen widgets in a new look',
    '- Covers stay put: covers you pick stay saved for the song',
    '',
    '## Fixed',
    '- No crash or slowdown after many quick skips',
    '- Next then Previous goes back to the right song',
    '- A saved Light theme stays Light with AMOLED black on',
    '- The frosted glass no longer shifts under sheets',
  ].join('\n'),
  publishedAt: new Date().toISOString(),
  cards: {
    cover: `${DEMO_PICTURES}update.webp`,
    welcome: `${DEMO_PICTURES}welcome.webp`,
    items: [
      {
        picture: `${DEMO_PICTURES}players.webp`,
        title: 'Three new players',
        text: 'Lens, Sleeve and Instrument join Classic, Vinyl, Full-bleed and Minimal.',
        action: 'try-players',
      },
      {
        picture: `${DEMO_PICTURES}home.webp`,
        title: 'A new Home',
        text: 'Jump back in, your mixes, your week and your last 30 days, all on one page.',
        action: null,
      },
      {
        picture: null,
        title: 'Smoother and lighter',
        text: 'Scrolling, tabs and the player run smoother, and memory stays level the longer you listen.',
        action: null,
      },
    ],
  },
};

/** The same notes as What's new after updating to this app's own version (Settings › Preview What's new). */
export const DEMO_WHATS_NEW: AvailableUpdate = { ...DEMO_UPDATE, version: APP_VERSION };

/** This version's release, shown once after updating. */
const installedRelease = (info: ReleaseInfo): AvailableUpdate => ({
  status: 'available',
  version: APP_VERSION,
  url: info.url,
  apkUrl: null,
  apkName: null,
  apkSize: null,
  apkSha256: null,
  notes: info.notes,
  publishedAt: null,
  cards: info.cards,
});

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

/**
 * The update sheet, for Check for updates, the daily check and What's new after updating:
 * picture cards (a cover the app writes, then the release's own), the full change log under
 * them in the same scroll, and the main button pinned below. Update downloads the APK inside
 * Muse (the button fills as it goes), checks it against GitHub's fingerprint and opens
 * Android's install prompt. From the daily check, ⌄ opens "Remind me". `demo` (Expo Go)
 * plays a pretend download and saves nothing; `installed` is What's new, with Next and Done.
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
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [stage, setStage] = useState<Stage>({ kind: 'idle' });
  const [page, setPage] = useState<'main' | 'later'>('main');
  // When "Remind me" opened, for its "Until 19 Nov" dates.
  const [laterAt, setLaterAt] = useState(0);
  const [laterHeight, setLaterHeight] = useState(0);
  // The handle is drawn light while the picture is under it.
  const [atTop, setAtTop] = useState(true);
  const [tryTrack, setTryTrack] = useState<MusicTrack | null | undefined>(undefined);
  // The last update stays drawn while the sheet fades away; each opening starts fresh.
  const [shown, setShown] = useState(update);
  const [lastProp, setLastProp] = useState<AvailableUpdate | null>(null);
  if (update !== lastProp) {
    setLastProp(update);
    if (update) {
      setShown(update);
      setStage({ kind: 'idle' });
      setPage('main');
      setLaterHeight(0);
      setAtTop(true);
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
  const turn = (next: 'main' | 'later') => {
    if (next === 'later') {
      setLaterAt(Date.now());
    }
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

  // The preview shows this version's popup as people on the one before see it.
  const facts: CoverFacts | null = installed
    ? null
    : {
        from: shortVersion(demo ? previousVersion(APP_VERSION) : APP_VERSION),
        to: version,
        out: shown.publishedAt ? shortDate(Date.parse(shown.publishedAt)) : null,
        preview: demo,
      };
  // "Remind me" sits at the top of the sheet, and the sheet moves down to fit it (a transform, never a resize).
  const drop = page === 'later' && laterHeight > 0 ? Math.max(0, window.height * SHEET_RATIO - laterHeight) : 0;
  const choices = [
    { label: 'Tomorrow', detail: 'Same as closing this', days: 0 as number | null },
    ...SNOOZE_CHOICES.map((choice) => ({
      label: choice.days === null ? 'Never' : `In ${choice.label}`,
      detail: choice.days === null ? 'Turns off update reminders. Settings can still check' : `Until ${shortDate(laterAt + choice.days * DAY_MS)}`,
      days: choice.days as number | null,
    })),
  ];

  return (
    <>
      <Sheet
        visible={update !== null}
        eyebrow=""
        title={`Muse ${version}`}
        bleed
        heightRatio={SHEET_RATIO}
        handleOver={atTop && page === 'main'}
        drop={drop}
        // While it downloads, only Cancel stops it: a stray tap outside or a drag springs back.
        onClose={busy ? () => undefined : page === 'later' ? () => turn('main') : close}
        guarded={busy}
      >
        <UpdateBody
          shown={shown}
          mode={installed ? 'welcome' : 'update'}
          version={version}
          facts={facts}
          stage={stage}
          inApp={demo || (canInstallUpdates && Boolean(shown.apkUrl))}
          canSnooze={canSnooze}
          onTop={setAtTop}
          onUpdate={() => void start()}
          onCancel={cancel}
          onRemind={() => turn('later')}
          onGitHub={openGitHub}
          onClose={close}
          onTry={() => setTryTrack(getPlaybackController().getSnapshot().currentTrack ?? null)}
        />
        {page === 'later' && (
          <FadeInView
            onLayout={(height) => setLaterHeight(height)}
            style={[styles.updateLaterPage, { paddingBottom: Math.max(insets.bottom, 20) }]}
          >
            <View style={styles.updateLaterHead}>
              <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => turn('main')} style={styles.updateBack}>
                <Ionicons name="chevron-back" size={22} style={styles.updateTextGlyph} />
              </Pressable>
              <Text accessibilityRole="header" style={styles.updateLaterTitle}>
                Remind me about {version}
              </Text>
            </View>
            <View style={styles.updateChoices}>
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
            </View>
          </FadeInView>
        )}
      </Sheet>
      {/* "Try the new players": the design picker over the sheet, with the song that's playing. */}
      {tryTrack !== undefined && <PlayerSkinSheet visible track={tryTrack} onClose={() => setTryTrack(undefined)} />}
    </>
  );
}

/** Fades in on mount: opacity only (a layout animation here moved the whole sheet on web). */
function FadeInView({ onLayout, style, children }: { onLayout: (height: number) => void; style: ViewStyle[]; children: ReactNode }) {
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.set(withTiming(1, { duration: 180 }));
  }, [shown]);
  const fade = useAnimatedStyle(() => ({ opacity: shown.get() }));
  return (
    <Animated.View onLayout={(event) => onLayout(event.nativeEvent.layout.height)} style={[...style, fade]}>
      {children}
    </Animated.View>
  );
}

/**
 * The cards, the log and the footer. Mounts with each opening (inside the sheet's modal),
 * so the page, the scroll and the lit tab always start fresh.
 */
function UpdateBody({
  shown,
  mode,
  version,
  facts,
  stage,
  inApp,
  canSnooze,
  onTop,
  onUpdate,
  onCancel,
  onRemind,
  onGitHub,
  onClose,
  onTry,
}: {
  shown: AvailableUpdate;
  mode: SheetMode;
  version: string;
  facts: CoverFacts | null;
  stage: Stage;
  inApp: boolean;
  canSnooze: boolean;
  onTop: (atTop: boolean) => void;
  onUpdate: () => void;
  onCancel: () => void;
  onRemind: () => void;
  onGitHub: () => void;
  onClose: () => void;
  onTry: () => void;
}) {
  const styles = useAppStyles();
  const reduced = useReducedMotion();
  const cards = useMemo(
    () => buildCards({ mode, version, notes: shown.notes, cards: shown.cards }),
    [mode, version, shown.notes, shown.cards],
  );
  const groups = useMemo(() => logGroups(shown.notes), [shown.notes]);
  const total = changeTotal(groups);
  const [index, setIndex] = useState(0);
  const [inLog, setInLog] = useState(false);
  const [active, setActive] = useState(0);
  // The cards fill the visible scroll, so on taller screens the log never peeks out under them.
  const [viewHeight, setViewHeight] = useState(0);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  // Where the log and each group start in the scroll, for See all, the tabs and the lit tab.
  const logTop = useRef(0);
  const groupsTop = useRef(0);
  const groupTops = useRef<number[]>([]);
  const tops = useSharedValue<number[]>([]);
  const sentTop = useSharedValue(true);
  const sentLog = useSharedValue(false);
  const sentActive = useSharedValue(0);

  // On the UI thread; JS hears only when the handle, Next/Done or the lit tab changes.
  const onScroll = useAnimatedScrollHandler((event) => {
    const y = event.contentOffset.y;
    const top = y < 8;
    if (top !== sentTop.get()) {
      sentTop.set(top);
      scheduleOnRN(onTop, top);
    }
    const reading = y > 140;
    if (reading !== sentLog.get()) {
      sentLog.set(reading);
      scheduleOnRN(setInLog, reading);
    }
    const at = activeGroup(tops.get(), y, event.layoutMeasurement.height, event.contentSize.height, TABS_HEIGHT);
    if (at !== sentActive.get()) {
      sentActive.set(at);
      scheduleOnRN(setActive, at);
    }
  });

  useEffect(() => {
    prefetchCards(cards, 0);
  }, [cards]);

  const syncTops = () => tops.set(groupTops.current.map((top) => groupsTop.current + top));
  const scrollToY = (y: number) => scrollRef.current?.scrollTo({ y: Math.max(0, y), animated: !reduced });
  const toLog = () => scrollToY(logTop.current);
  const last = cards.length - 1;
  const sheetColor = String(styles.sleepTimerSheet.backgroundColor);

  return (
    <View style={styles.updateSheetBody}>
      <View style={styles.updateSheetBody}>
        <Animated.ScrollView
          ref={scrollRef}
          onScroll={onScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          onLayout={(event) => setViewHeight(event.nativeEvent.layout.height)}
          // The tabs (third child) stick under the sheet's top once reached.
          stickyHeaderIndices={groups.length > 1 ? [2] : undefined}
        >
          <View style={{ minHeight: viewHeight }}>
            <UpdateCards
              cards={cards}
              version={version}
              index={index}
              onIndexChange={setIndex}
              onPastEnd={toLog}
              onAction={onTry}
              facts={facts}
              total={total}
              onSeeAll={toLog}
              settle
            />
          </View>
          {total > 0 && (
            <View onLayout={(event) => (logTop.current = event.nativeEvent.layout.y)}>
              <LogHead version={version} total={total} />
            </View>
          )}
          {groups.length > 1 && (
            <LogTabs groups={groups} active={active} onTab={(at) => scrollToY((tops.get()[at] ?? 0) - TABS_HEIGHT)} />
          )}
          {total > 0 && (
            <View
              onLayout={(event) => {
                groupsTop.current = event.nativeEvent.layout.y;
                syncTops();
              }}
            >
              <LogGroups
                groups={groups}
                onTops={(found) => {
                  groupTops.current = found;
                  syncTops();
                }}
              />
            </View>
          )}
          {total > 0 && shown.url ? <LogEnd onGitHub={onGitHub} /> : null}
        </Animated.ScrollView>
        {/* The scroll fades out at the bottom, to show there is more. */}
        <Svg pointerEvents="none" width="100%" height={22} style={styles.updateScrollFade}>
          <Defs>
            <LinearGradient id="updateFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={sheetColor} stopOpacity={0} />
              <Stop offset="1" stopColor={sheetColor} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#updateFade)" />
        </Svg>
      </View>
      <UpdateFooter
        mode={mode}
        stage={stage}
        inApp={inApp}
        size={shown.apkSize}
        canSnooze={canSnooze}
        done={inLog || index >= last}
        onUpdate={onUpdate}
        onCancel={onCancel}
        onLater={onClose}
        onRemind={onRemind}
        onGitHub={onGitHub}
        onNext={() => setIndex((at) => Math.min(last, at + 1))}
        onClose={onClose}
      />
    </View>
  );
}

/**
 * Runs once Muse is on screen (after the launch screen): What's new once
 * after an update, else the daily update check. Quiet when offline, up to
 * date, turned off or paused. Looks again each time Muse comes back to the
 * front, so a start without internet does not lose the day's check.
 */
export function UpdatePrompt({ enabled }: { enabled: boolean }) {
  const [whatsNew, setWhatsNew] = useState<AvailableUpdate | null>(null);
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let isActive = true;
    let isLooking = false;
    const look = async () => {
      await updatePromptReady;
      const prompt = getUpdatePrompt();
      const now = Date.now();
      // Before the version was saved, the hello's flag (from 1.0.x) tells an update from a new install.
      const seen = prompt.seenVersion ?? ((await wasUsedBefore()) ? '1.0.1' : null);
      if (seen === null) {
        // A new install: setup greets it; What's new starts from the next update.
        changeUpdatePrompt({ seenVersion: APP_VERSION });
      } else if (seen !== APP_VERSION && isNewer(APP_VERSION, seen)) {
        const info = await fetchReleaseNotes(APP_VERSION);
        if (!isActive || info === null) {
          // Closed first, or GitHub out of reach: What's new waits for the next open, not lost.
          return;
        }
        if (info.url) {
          changeUpdatePrompt({ seenVersion: APP_VERSION });
          if (info.notes || info.cards) {
            setWhatsNew(installedRelease(info));
          }
          return;
        }
        // Installed before its release is out: What's new waits for an open after that. The daily check still runs.
      } else if (prompt.seenVersion === null) {
        changeUpdatePrompt({ seenVersion: APP_VERSION });
      }
      // Read again: the listener may have turned this off, or checked, while GitHub answered.
      if (!isCheckDue(getUpdatePrompt(), now)) {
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
    };
    const start = () => {
      if (!isLooking) {
        isLooking = true;
        void look().finally(() => {
          isLooking = false;
        });
      }
    };
    start();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        start();
      }
    });
    return () => {
      isActive = false;
      subscription.remove();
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
