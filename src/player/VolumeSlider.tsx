import { memo, useContext } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import type { PlayerSkin, VolumeBar } from '../settings/preferences';
import { useAppStyles } from '../theme/styles';
import { ThemeContext } from '../theme/theme';
import { FaderRail, LampRow, Speaker, speakerLevel, VolumeTouch, WithVolume, type VolumeControl, type VolumeTone } from './volumeControl';

export { STILL_VOLUME, VOLUME_DEMO, VOLUME_ROOM, canShowVolumeSlider, type VolumeTone } from './volumeControl';

/** Settings › Player › Volume slider: the same three in every skin. */
export const VOLUME_BARS: { id: VolumeBar; label: string }[] = [
  { id: 'line', label: 'Line' },
  { id: 'bar', label: 'Bar' },
  { id: 'lamps', label: 'Lamps' },
];

/** What `bar` looks like in `skin`: Line is Sleeve's printed ruler, Bar and Lamps are Instrument's own there. */
export function volumeBarHint(bar: VolumeBar, skin: PlayerSkin): string {
  if (bar === 'lamps') {
    return skin === 'instrument' ? "Instrument's row of lamps in a sunk well, lit in your accent" : 'A row of lamps in a soft well, lit in your accent';
  }
  if (bar === 'bar') {
    return skin === 'instrument' ? 'A fader with a key cap, the level lit in your accent' : 'A desk fader: a slim groove lit in your accent, a dark cap that clicks every 10%';
  }
  return skin === 'sleeve' ? "The sleeve's printed ruler, a tick every 10%" : 'A thin line; the number shows while you drag';
}

const THUMB = 18;
/** The number's box above the handle: wide enough for "100", centred on the handle. */
const BUBBLE_ROOM = 64;

/**
 * The volume slider in the look picked for the skin (Settings › Player › Volume slider). Sleeve draws its own
 * Line and Instrument its own Bar and Lamps, so they show this only for the others.
 */
function VolumeSliderBase({ active = true, look, tone, still }: { active?: boolean; look: VolumeBar; tone?: VolumeTone; still?: number }) {
  return (
    <WithVolume active={active} still={still}>
      {(control) =>
        look === 'lamps' ? <Lamps control={control} tone={tone} /> : look === 'bar' ? <Fader control={control} tone={tone} /> : <QuietLine control={control} tone={tone} />
      }
    </WithVolume>
  );
}

// Skips the full player's renders (song details, lyrics, tint) when its own props did not change.
export const VolumeSlider = memo(VolumeSliderBase);

type LookProps = { control: VolumeControl; tone?: VolumeTone };

/** Line: the seek bar's quiet twin. Under a finger the line thickens, a handle grows from its end and the number rides above it. */
function QuietLine({ control, tone }: LookProps) {
  const styles = useAppStyles();
  const { volume, held, width, percent } = control;
  const lineStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: 1 + held.get() }] }));
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (volume.get() - 1) * width.get() }] }));
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: volume.get() * width.get() - THUMB / 2 }, { scale: held.get() }],
  }));
  const bubbleStyle = useAnimatedStyle(() => ({
    opacity: held.get(),
    transform: [{ translateX: volume.get() * width.get() - BUBBLE_ROOM / 2 }, { translateY: (1 - held.get()) * 6 }],
  }));
  const fill = tone && { backgroundColor: tone.fill };
  return (
    <View style={styles.volumeRow}>
      <Speaker level={speakerLevel(percent)} size={22} color={tone?.muted ?? (styles.volumeIcon.color as string)} />
      <VolumeTouch control={control} style={styles.volumeTouch}>
        <Animated.View style={[styles.volumeLine, tone && { backgroundColor: tone.track }, lineStyle]}>
          <Animated.View style={[styles.volumeFill, fill, fillStyle]} />
        </Animated.View>
        <Animated.View pointerEvents="none" style={[styles.volumeThumb, fill, thumbStyle]} />
        <Animated.View pointerEvents="none" style={[styles.volumeBubbleRoom, bubbleStyle]}>
          <View style={[styles.volumeBubble, fill]}>
            <Text style={[styles.volumeBubbleText, tone && { color: tone.onFill }]}>{percent}</Text>
          </View>
        </Animated.View>
      </VolumeTouch>
    </View>
  );
}

/**
 * Lamps: Instrument's row of lamps in the skin's own dress. Line and Bar's row box (so changing look moves nothing),
 * a faint well and unlit lamps in its track colour, lit in the accent, the number in its time text.
 */
function Lamps({ control, tone }: LookProps) {
  const styles = useAppStyles();
  const track = tone?.track ?? String(styles.volumeLine.backgroundColor);
  const corner = { borderRadius: tone?.round ? 12 : 8 };
  return (
    <View style={[styles.volumeRow, styles.volumeLampsWell, corner]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.volumeLampsTint, corner, { backgroundColor: track }]} />
      <Speaker level={speakerLevel(control.percent)} size={18} color={tone?.muted ?? (styles.volumeIcon.color as string)} />
      <LampRow
        control={control}
        lamp={{ borderRadius: tone?.round ? 3 : 1.5, backgroundColor: track }}
        lit={{ backgroundColor: styles.libraryTrackTitleCurrent.color as string }}
      />
      <Text style={[styles.playerTimeText, styles.volumeLampsNumber, tone && { color: tone.muted }, tone?.number]}>{control.percent}</Text>
    </View>
  );
}

/**
 * Bar: Instrument's fader in the skin's own dress, in Line and Lamps' row box (so changing look moves nothing). The
 * slot in its track colour, the level and the lit index in the accent, the cap in its page colour; the number in a
 * cell matching the cap (light mode: the skin's text colour; dark: the cap's grey key).
 */
function Fader({ control, tone }: LookProps) {
  const styles = useAppStyles();
  const light = useContext(ThemeContext).theme === 'light';
  const track = tone?.track ?? String(styles.volumeLine.backgroundColor);
  const fill = tone?.fill ?? String(styles.volumeFill.backgroundColor);
  const page = tone?.onFill ?? String(styles.volumeBubbleText.color);
  const lit = { backgroundColor: styles.libraryTrackTitleCurrent.color as string };
  const muted = tone?.muted ?? (styles.volumeIcon.color as string);
  const corner = { borderRadius: tone?.round ? 12 : 6 };
  return (
    <View style={styles.volumeRow}>
      <Speaker level={speakerLevel(control.percent)} size={18} color={muted} />
      {/* Console: the cap as dark as the number cell, the pair of them. */}
      <FaderRail
        control={control}
        shape="console"
        look={{
          slot: { backgroundColor: track },
          level: lit,
          tick: { backgroundColor: track },
          tickLong: { backgroundColor: muted },
          cap: [{ borderRadius: tone?.round ? 7 : 4 }, light ? { backgroundColor: fill, boxShadow: '0px 2px 4px rgba(0, 0, 0, 0.28)' } : styles.volumeFaderCapDark],
          index: lit,
          indexLit: lit,
        }}
      />
      {/* Dark: the cap's key, since a well sunk below a black page doesn't show. */}
      <View style={[styles.volumeFaderCell, corner, light ? { backgroundColor: fill } : styles.volumeFaderCapDark]}>
        <Text style={[styles.playerTimeText, tone?.number, { color: light ? page : fill }]}>{control.percent}</Text>
      </View>
    </View>
  );
}
