import { memo, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from '../components/Pressable';
import Animated, {
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { MusicTrack } from '../types';
import { Appear } from '../components/Appear';
import { Sheet } from '../components/Sheet';
import { AlbumArtwork } from '../components/AlbumArtwork';
import { ControlIcon, PlaybackGlyph, usePlayerPlayButton } from '../components/icons';
import { Segmented } from '../components/SettingsList';
import { showToast } from '../components/Toast';
import { SKIN_SEEK_BAR, SKIN_VOLUME_BAR, setPreference, usePreferences, useSeekBar, useVolumeBar, type PlayerSkin, type SeekBar, type VolumeBar } from '../settings/preferences';
import { SHEET_RISE_MS } from '../motion/motion';
import { TINT_FADE } from '../theme/dynamicAccent';
import { ThemeContext } from '../theme/theme';
import { useAppStyles } from '../theme/styles';
import { formatTrackDuration } from '../utils/format';
import { hapticSelection } from '../utils/haptics';
import { VinylDisc } from './VinylDisc';
import { GROUP_GAP_MAX, PREVIEW_AT, SEEK_EVEN, classicArtSize, volumeDrop } from './playerFrame';
import { StillSlider } from './progress';
import { StillSeek, useStillBars } from './skins/lens/LensSeek';
import { STILL_VOLUME, VOLUME_BARS, VOLUME_ROOM, VolumeSlider, canShowVolumeSlider, volumeBarHint } from './VolumeSlider';
import { lensColors } from './skins/lens/look';
import { BODY_SKINS, isBodySkin, useBodySkin } from './skins/registry';
import { MINIMAL_TITLE_LINES, minimalTitleSize, minimalTitleStyle } from './minimalType';

/** Classic first (the default), then Lens, Muse's own look, one swipe away; the rest after. */
const SKIN_ORDER: PlayerSkin[] = ['classic', 'lens', 'bleed', 'vinyl', 'minimal', 'sleeve', 'instrument'];
export const PLAYER_SKINS: { id: PlayerSkin; label: string; hint: string }[] = [
  { id: 'classic' as const, label: 'Classic', hint: 'Big cover, controls below' },
  { id: 'bleed' as const, label: 'Full-bleed', hint: 'Cover edge to edge' },
  { id: 'vinyl' as const, label: 'Vinyl', hint: 'A record that turns' },
  { id: 'minimal' as const, label: 'Minimal type', hint: 'No picture, just the title' },
  ...Object.values(BODY_SKINS).map(({ id, label, hint }) => ({ id, label, hint })),
].sort((a, b) => SKIN_ORDER.indexOf(a.id) - SKIN_ORDER.indexOf(b.id));
export const skinLabel = (skin: PlayerSkin) => PLAYER_SKINS.find((item) => item.id === skin)?.label ?? 'Classic';

/** Settings › Player › Seek bar, and the picker's: the same three in every skin. */
export const SEEK_BARS: { id: SeekBar; label: string }[] = [
  { id: 'wave', label: 'Wave' },
  { id: 'straight', label: 'Straight' },
  { id: 'waveform', label: 'Waveform' },
];

/** What `bar` looks like in `skin`: Straight is Sleeve's ruler and Instrument's tape. */
export function seekBarHint(bar: SeekBar, skin: PlayerSkin): string {
  if (bar === 'waveform') {
    return "The song's own shape in fine bars; a loupe rises while you scrub";
  }
  if (bar === 'wave') {
    return 'Flows gently while music plays';
  }
  if (skin === 'sleeve') {
    return "The sleeve's printed ruler";
  }
  if (skin === 'instrument') {
    return 'The tape scale under a lit pointer';
  }
  return 'A still, plain line';
}

/** The previews' room at the last opening, so the next one draws the skin in use in the sheet's first frame. */
let lastRoom: { width: number; height: number } | null = null;

const PREVIEW_WIDTH = 136;
/** The header's height with its margins, as in the real player. */
const PREVIEW_HEADER = 68;
/** Between two previews in the picker; the neighbours peek in at the sides. */
const PAGE_GAP = 16;
/** Shown when nothing is playing (Settings), so every skin still has a song to show. */
export const SKIN_SAMPLE: MusicTrack = {
  id: 'skin-preview',
  title: 'Harbour Lights',
  folderId: '',
  folderTitle: '',
  artist: 'Nadia Dune',
  album: 'Harbour Lights',
  albumArtist: null,
  year: 2021,
  trackNumber: 1,
  genre: null,
  filename: '',
  path: '',
  uri: null,
  albumArtUri: null,
  dateAdded: null,
  dateModified: null,
  // A length, so the previews' times read like a song's.
  duration: 214,
};

/**
 * Choose how the full player looks, and its seek bar. Swiping (or a chip)
 * only changes the preview (the song playing now, in that skin); "Use" saves.
 */
export function PlayerSkinSheet({
  visible,
  track,
  tint = null,
  onClose,
}: {
  visible: boolean;
  /** The song to preview; a sample when nothing is playing. */
  track: MusicTrack | null;
  /** The player's background tones, top and bottom, if it has them. */
  tint?: [string, string] | null;
  onClose: () => void;
}) {
  return (
    <Sheet visible={visible} tall eyebrow="PLAYER SKIN" title="Choose a skin" onClose={onClose}>
      {/* Mounts with each opening, so it starts on the skin in use. */}
      <Picker track={track ?? SKIN_SAMPLE} tint={tint} onClose={onClose} />
    </Sheet>
  );
}

function Picker({ track, tint, onClose }: { track: MusicTrack; tint: [string, string] | null; onClose: () => void }) {
  const styles = useAppStyles();
  const { playerSkin: current, seekBars, volumeBars, showVolumeSlider } = usePreferences();
  const { width: screenWidth, height: screenHeight, fontScale } = useWindowDimensions();
  const [start] = useState(() => Math.max(0, PLAYER_SKINS.findIndex((skin) => skin.id === current)));
  const [index, setIndex] = useState(start);
  // Seek bars and volume sliders picked here, per skin; only the skin you use keeps its pick.
  const [bars, setBars] = useState(seekBars);
  const [volumes, setVolumes] = useState(volumeBars);
  // Only offered when the player shows it (Settings › Player › Volume slider).
  const [withVolume] = useState(() => showVolumeSlider && canShowVolumeSlider());
  // The room the previews get: whatever the sheet has left over (measured, then remembered for the next opening).
  const [room, setRoom] = useState(lastRoom);
  // How far from the skin in use the previews are drawn: that one rises with the sheet, then one step further out
  // each frame once it has risen, so neither the rise nor a swipe waits on drawing a player.
  const [reach, setReach] = useState(0);
  useEffect(() => {
    if (reach >= PLAYER_SKINS.length - 1) {
      return undefined;
    }
    const timer = setTimeout(() => setReach(reach + 1), reach === 0 ? SHEET_RISE_MS : 16);
    return () => clearTimeout(timer);
  }, [reach]);

  const previewSize = (height: number) => Math.round(height * (screenWidth / screenHeight));
  const pager = useAnimatedRef<Animated.ScrollView>();
  // Where the row is scrolled, on the UI thread; it starts on the skin in use.
  const offset = useSharedValue(room ? start * (previewSize(room.height) + PAGE_GAP) : 0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      offset.set(event.contentOffset.x);
    },
  });
  const previewWidth = room ? previewSize(room.height) : 0;
  // 0 until measured: with the gap alone, the starting offset read as a page far past the end (Instrument).
  const pageWidth = previewWidth > 0 ? previewWidth + PAGE_GAP : 0;
  // The page the last tick was for, so a chip's jump and its landing tick once.
  const ticked = useRef(index);
  // The page nearest the middle is the one shown: its name, chip and seek bar follow the swipe.
  useAnimatedReaction(
    () => (pageWidth > 0 ? Math.round(offset.get() / pageWidth) : -1),
    (page, previous) => {
      if (page >= 0 && previous !== null && previous >= 0 && page !== previous) {
        scheduleOnRN(setIndex, Math.min(PLAYER_SKINS.length - 1, Math.max(0, page)));
      }
    },
  );

  const chips = useRef<ComponentRef<typeof ScrollView>>(null);
  const chipX = useRef<number[]>([]);
  useEffect(() => {
    const x = chipX.current[index];
    if (x !== undefined) {
      chips.current?.scrollTo({ x: Math.max(0, x - screenWidth / 3), animated: true });
    }
  }, [index, screenWidth]);

  const skin = PLAYER_SKINS[index];
  const savedBar = seekBars[skin.id] ?? SKIN_SEEK_BAR[skin.id];
  const bar = bars[skin.id] ?? SKIN_SEEK_BAR[skin.id];
  const savedVolume = volumeBars[skin.id] ?? SKIN_VOLUME_BAR[skin.id];
  const volume = volumes[skin.id] ?? SKIN_VOLUME_BAR[skin.id];
  const changed = skin.id !== current || bar !== savedBar || volume !== savedVolume;
  const bleed = Number(styles.sleepTimerSheet.paddingHorizontal) || 0;
  const jump = (to: number) => {
    hapticSelection();
    ticked.current = to;
    pager.current?.scrollTo({ x: to * pageWidth, animated: true });
  };

  return (
    <View style={styles.playerSkinPicker}>
      <View
        style={[styles.playerSkinPager, { marginHorizontal: -bleed }]}
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          if (!room) {
            offset.set(index * (previewSize(height) + PAGE_GAP));
          }
          setRoom((was) => (was && was.width === width && was.height === height ? was : (lastRoom = { width, height })));
        }}
      >
        {room && previewWidth > 0 && (
          <Animated.ScrollView
            ref={pager}
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={pageWidth}
            decelerationRate="fast"
            // A fling to the first page stopped up to 6 dp past it, off centre, and the next tap only stopped that.
            overScrollMode="never"
            // The start only: Android scrolls to it whenever it changes, so following the page would yank the row mid-swipe.
            contentOffset={{ x: start * pageWidth, y: 0 }}
            onScroll={onScroll}
            onMomentumScrollEnd={() => {
              if (ticked.current !== index) {
                ticked.current = index;
                hapticSelection();
              }
            }}
            contentContainerStyle={{ paddingHorizontal: (room.width - pageWidth) / 2 }}
            accessibilityLabel="Player skins"
          >
            {PLAYER_SKINS.map((item, page) => (
              <Page
                key={item.id}
                page={page}
                offset={offset}
                pageWidth={pageWidth}
                onPress={page === index ? undefined : () => jump(page)}
                label={item.label}
              >
                {(Math.abs(page - start) <= reach || (reach > 0 && Math.abs(page - index) <= 1)) && (
                  <SkinPreview
                    skin={item.id}
                    track={track}
                    tint={tint}
                    previewWidth={previewWidth}
                    seekBar={bars[item.id] ?? SKIN_SEEK_BAR[item.id]}
                    volume={withVolume ? (volumes[item.id] ?? SKIN_VOLUME_BAR[item.id]) : null}
                  />
                )}
              </Page>
            ))}
          </Animated.ScrollView>
        )}
      </View>

      <Appear key={skin.id} from={{ opacity: 0 }} duration={160} style={styles.playerSkinCaption}>
        <View style={styles.playerSkinNameRow}>
          <Text style={styles.playerSkinLabel}>{skin.label}</Text>
          {skin.id === current && <Text style={styles.playerSkinInUse}>IN USE</Text>}
        </View>
        {/* Always two lines tall: a hint that wraps (Sleeve's) would otherwise shrink every preview mid-swipe. */}
        <Text numberOfLines={2} style={[styles.playerSkinHint, { minHeight: 2 * Number(styles.playerSkinHint.lineHeight) * fontScale }]}>
          {skin.hint}
        </Text>
      </Appear>

      <ScrollView
        ref={chips}
        horizontal
        showsHorizontalScrollIndicator={false}
        // As the previews: a fling to the start stuck past it, and the next chip tap did nothing.
        overScrollMode="never"
        style={{ marginHorizontal: -bleed, flexGrow: 0 }}
        contentContainerStyle={[styles.playerSkinChips, { paddingHorizontal: bleed }]}
      >
        <View accessibilityRole="radiogroup" accessibilityLabel="Player skin" style={styles.playerSkinChipRow}>
          {PLAYER_SKINS.map((item, chip) => {
            const isOn = chip === index;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: isOn }}
                accessibilityLabel={`${item.label}${item.id === current ? ', in use' : ''}`}
                accessibilityHint={item.hint}
                onLayout={(event) => {
                  chipX.current[chip] = event.nativeEvent.layout.x;
                }}
                onPress={() => {
                  if (!isOn) {
                    jump(chip);
                  }
                }}
                style={[styles.goalChip, isOn && styles.goalChipActive]}
              >
                <Text numberOfLines={1} style={[styles.goalChipLabel, isOn && styles.goalChipLabelActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <View style={styles.playerSkinSeek}>
        <Text style={styles.playerSkinSeekTitle}>Seek bar</Text>
        <Segmented label={`Seek bar in ${skin.label}`} options={SEEK_BARS} value={bar} onChange={(value) => setBars({ ...bars, [skin.id]: value })} />
        <Text numberOfLines={1} style={styles.playerSkinHint}>
          {seekBarHint(bar, skin.id)}
        </Text>
      </View>

      {withVolume && (
        <View style={styles.playerSkinSeek}>
          <Text style={styles.playerSkinSeekTitle}>Volume slider</Text>
          <Segmented
            label={`Volume slider in ${skin.label}`}
            options={VOLUME_BARS}
            value={volume}
            onChange={(value) => setVolumes({ ...volumes, [skin.id]: value })}
          />
          <Text numberOfLines={1} style={styles.playerSkinHint}>
            {volumeBarHint(volume, skin.id)}
          </Text>
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        onPress={() => {
          if (changed) {
            hapticSelection();
            if (bar !== savedBar) {
              setPreference('seekBars', { ...seekBars, [skin.id]: bar });
            }
            if (volume !== savedVolume) {
              setPreference('volumeBars', { ...volumeBars, [skin.id]: volume });
            }
            if (skin.id !== current) {
              setPreference('playerSkin', skin.id);
              showToast('Player skin changed', { detail: skin.label, icon: 'skin' });
            } else if (bar !== savedBar && volume !== savedVolume) {
              showToast('Seek bar and volume slider changed', { detail: skin.label, icon: 'skin' });
            } else if (bar !== savedBar) {
              showToast('Seek bar changed', { detail: `${SEEK_BARS.find((item) => item.id === bar)?.label} in ${skin.label}`, icon: 'skin' });
            } else {
              showToast('Volume slider changed', { detail: `${VOLUME_BARS.find((item) => item.id === volume)?.label} in ${skin.label}`, icon: 'skin' });
            }
          }
          onClose();
        }}
        style={[styles.primaryButton, styles.playerSkinUse]}
      >
        <Text style={styles.primaryButtonLabel}>{skin.id !== current ? `Use ${skin.label}` : changed ? 'Save' : `Keep ${skin.label}`}</Text>
      </Pressable>
    </View>
  );
}

/** One preview in the picker's row: the neighbours step back (smaller, fainter) as it leaves the middle. Transform and opacity only. */
export function Page({
  page,
  offset,
  pageWidth,
  label,
  onPress,
  children,
}: {
  page: number;
  offset: SharedValue<number>;
  pageWidth: number;
  label: string;
  onPress?: () => void;
  children: ReactNode;
}) {
  const styles = useAppStyles();
  const style = useAnimatedStyle(() => {
    const away = Math.min(1, Math.abs(offset.get() / pageWidth - page));
    return { opacity: 1 - 0.5 * away, transform: [{ scale: 1 - 0.08 * away }] };
  });
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`Preview of ${label}`}
      accessibilityHint={onPress ? 'Shows this skin' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={[styles.playerSkinPage, { width: pageWidth }]}
    >
      {/* Kept as a picture: the swipe moves, shrinks and fades it without drawing the whole player again each frame. */}
      <Animated.View renderToHardwareTextureAndroid style={style}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

/**
 * The player in `skin`, drawn at the phone's size and scaled down, with the
 * seek bar chosen for it. Still: no wave flowing, no turning record, so it
 * costs nothing while it shows. Memo: the picker re-renders as you swipe, the previews do not.
 */
export const SkinPreview = memo(function SkinPreview({
  skin,
  track,
  tint,
  previewWidth = PREVIEW_WIDTH,
  seekBar,
  volume: volumeProp,
}: {
  skin: PlayerSkin;
  track: MusicTrack;
  tint: [string, string] | null;
  /** How wide the scaled-down phone is drawn (setup shows it larger). */
  previewWidth?: number;
  /** The seek bar to show; the one chosen for `skin` otherwise. */
  seekBar?: SeekBar;
  /** The volume slider to show (null: none); otherwise as the player shows it. */
  volume?: VolumeBar | null;
}) {
  const styles = useAppStyles();
  const { theme } = useContext(ThemeContext);
  const playButton = usePlayerPlayButton();
  const { width, height } = useWindowDimensions();
  const chosenBar = useSeekBar(skin);
  const bar = seekBar ?? chosenBar;
  const chosenVolume = useVolumeBar(skin);
  const volumeShown = usePreferences().showVolumeSlider && canShowVolumeSlider();
  const volume = volumeProp === undefined ? (volumeShown ? chosenVolume : null) : volumeProp;
  const insets = useSafeAreaInsets();
  const bars = useStillBars(track, !isBodySkin(skin) && bar === 'waveform');
  const scale = previewWidth / width;
  const bodySkin = useBodySkin(skin);
  const accent = String(styles.libraryTrackTitleCurrent.color);
  const frame = { width: previewWidth, height: Math.round(height * scale) };
  /** Minimal type's title box, measured as in the player. */
  const [titleRoom, setTitleRoom] = useState(0);
  if (isBodySkin(skin)) {
    // A designed skin draws its own still picture at the phone's size, scaled like the others; an empty frame
    // for the moment its typefaces load (text drawn before them would keep the system font).
    const Preview = bodySkin?.Preview;
    return (
      <View style={[styles.playerSkinPreview, frame]}>
        {Preview && (
          <View style={{ width, height, transform: [{ scale }], transformOrigin: 'left top' }}>
            <Preview track={track} theme={theme} accent={accent} width={width} height={height} seekBar={bar} volume={volume} />
          </View>
        )}
      </View>
    );
  }
  // As the player sizes it: the volume slider's room is kept even while it is off, so the cover is the same either way.
  const volumeRoom = canShowVolumeSlider();
  const art = classicArtSize(width, height, insets, volumeRoom ? VOLUME_ROOM : 0);
  const times: [string, string] = [formatTrackDuration(track.duration * PREVIEW_AT), formatTrackDuration(track.duration)];
  // Classic, Full-bleed and Vinyl group the title, seek bar and controls, as the player does with room to spare.
  const gapSize = skin === 'minimal' ? 0 : GROUP_GAP_MAX;
  const gap = gapSize > 0 ? <View style={{ height: gapSize }} /> : null;
  const title = (
    <View style={[styles.fullPlayerTrackBlock, styles.fullPlayerTrackInfo, skin === 'bleed' && styles.playerBleedInfo]}>
      <View style={styles.fullPlayerTrackCopy}>
        <Text numberOfLines={1} style={[styles.fullPlayerTrackTitle, skin === 'bleed' && styles.playerBleedTitle]}>
          {track.title}
        </Text>
        <Text numberOfLines={1} style={styles.fullPlayerTrackArtist}>
          {[track.artist, track.album].filter(Boolean).join('  ·  ')}
        </Text>
      </View>
      <ControlIcon name="heart-outline" size={22} />
    </View>
  );
  let hero;
  if (skin === 'bleed') {
    hero = (
      <>
        {/* Up to the screen's top edge: the preview body's top padding and the header. */}
        <View style={[styles.playerBleedArt, { marginTop: -(62 + PREVIEW_HEADER) }]}>
          <AlbumArtwork track={track} size={width} radius={0} />
        </View>
        <View style={styles.playerTitleSpacer}>
          <Text style={styles.playerBleedFrom}>PLAYING FROM LIBRARY</Text>
          {title}
        </View>
      </>
    );
  } else if (skin === 'vinyl') {
    hero = (
      <>
        <VinylDisc track={track} size={Math.round(art * 0.92)} />
        <View style={styles.playerTitleSpacer}>{title}</View>
      </>
    );
  } else if (skin === 'minimal') {
    // As in the player (FullPlayer): the words alone, the title sized to its room, the details' place kept.
    hero = (
      <>
        <View style={styles.playerMinimalTitleBox} onLayout={(event) => setTitleRoom(Math.floor(event.nativeEvent.layout.height))}>
          <Text
            numberOfLines={MINIMAL_TITLE_LINES}
            textBreakStrategy="balanced"
            allowFontScaling={false}
            style={[styles.playerMinimalTitle, minimalTitleStyle(minimalTitleSize(track.title, width - 48, titleRoom))]}
          >
            {track.title}
          </Text>
        </View>
        <View style={styles.playerMinimalWords}>
          <View style={styles.playerMinimalCredits}>
            <View style={styles.playerMinimalCopy}>
              <Text numberOfLines={1} style={styles.playerMinimalArtist}>
                {track.artist ?? 'Unknown artist'}
              </Text>
              {track.album ? (
                <Text numberOfLines={1} style={styles.playerMinimalAlbum}>
                  {track.album}
                </Text>
              ) : null}
            </View>
            <ControlIcon name="heart-outline" size={22} />
          </View>
          <View style={styles.playerMetaRow} />
        </View>
      </>
    );
  } else {
    hero = (
      <>
        <AlbumArtwork track={track} size={art} />
        <View style={styles.playerTitleSpacer}>{title}</View>
      </>
    );
  }
  return (
    <View style={[styles.playerSkinPreview, frame]}>
      {/* The phone at full size, then scaled: no flex here, or it would take the box's height instead. */}
      <View
        style={{
          width,
          height,
          backgroundColor: String(styles.screen.backgroundColor),
          transform: [{ scale }],
          transformOrigin: 'left top',
        }}
      >
        {tint && (
          // The player's wash, drawn the same way (Android's gradient shader): as an SVG it was a
          // full-screen bitmap painted on the UI thread, about 20 ms for each preview.
          <View style={[StyleSheet.absoluteFill, { backgroundImage: `linear-gradient(to bottom, ${tint[0]}, ${tint[1]} ${TINT_FADE * 100}%)` }]} />
        )}
        <View style={[styles.fullPlayer, styles.playerPreviewBody]}>
          <View style={[styles.fullPlayerHeader, skin === 'bleed' && styles.playerHeaderOver]}>
            <View style={[styles.fullPlayerClose, skin === 'bleed' && styles.playerBleedButton]}>
              <ControlIcon name="chevron-down" size={22} color={skin === 'bleed' ? '#FFFFFF' : undefined} />
            </View>
            <View style={styles.fullPlayerHeaderCopy}>
              {skin !== 'bleed' && (
                <>
                  <Text style={styles.fullPlayerHeaderTitle}>PLAYING FROM</Text>
                  <Text style={styles.fullPlayerHeaderSource}>Library</Text>
                </>
              )}
            </View>
            <View style={[styles.fullPlayerClose, skin === 'bleed' && styles.playerBleedButton]}>
              <ControlIcon name="more" size={20} color={skin === 'bleed' ? '#FFFFFF' : undefined} />
            </View>
          </View>
          <View style={[styles.playerHeroArea, skin === 'minimal' && styles.playerHeroAreaMinimal]}>{hero}</View>
          <View style={styles.fullPlayerPlayback}>
            {gap}
            {bar === 'waveform' ? (
              <StillSeek
                c={lensColors(theme, accent)}
                ratio={PREVIEW_AT}
                width={width - 48}
                bars={bars}
                times={times}
                timeStyle={styles.playerTimeText}
                style={{ marginTop: 0 }}
              />
            ) : (
              <View style={{ paddingBottom: SEEK_EVEN }}>
                <StillSlider look={bar} ratio={PREVIEW_AT} width={width - 48} times={times} />
              </View>
            )}
            {gap}
            <View style={styles.fullPlayerControls}>
              <View style={styles.fullPlayerModeButton}>
                <ControlIcon name="shuffle" size={18} tone="muted" />
              </View>
              <View style={styles.playerControlSkip}>
                <PlaybackGlyph mode="previous" color="text" size={22} />
              </View>
              {/* In the accent, as in the player. */}
              <View style={[styles.fullPlayerPlayButton, styles.fullPlayerPlayAccent, { backgroundColor: playButton.background, boxShadow: playButton.shadow }]}>
                <PlaybackGlyph mode="pause" color="inverse" tint={playButton.glyph} size={24} />
              </View>
              <View style={styles.playerControlSkip}>
                <PlaybackGlyph mode="next" color="text" size={22} />
              </View>
              <View style={styles.fullPlayerModeButton}>
                <ControlIcon name="repeat" size={18} tone="muted" />
              </View>
            </View>
            {/* Midway between the buttons and the bar, as in the player. */}
            {volumeRoom ? (
              <View style={{ height: VOLUME_ROOM + gapSize }}>
                {volume && (
                  <View style={{ marginTop: volumeDrop(gapSize) }}>
                    <VolumeSlider active={false} still={STILL_VOLUME} look={volume} />
                  </View>
                )}
              </View>
            ) : (
              gap
            )}
          </View>
          <View style={styles.playerBar}>
            {['Lyrics', '1×', '', 'Up Next'].map((text, index) => (
              <View key={index} style={styles.playerBarButton}>
                {index === 0 && <ControlIcon name="lyrics" size={18} tone="muted" />}
                {index === 2 && <ControlIcon name="moon" size={18} tone="muted" />}
                {index === 3 && <ControlIcon name="queue" size={18} tone="muted" />}
                {text.length > 0 && <Text style={styles.playerBarLabel}>{text}</Text>}
              </View>
            ))}
          </View>
        </View>
      </View>
    </View>
  );
});
