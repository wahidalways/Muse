import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import type { PlayerSkin, VolumeBar } from '../settings/preferences';
import { useAppStyles } from '../theme/styles';
import { contrast } from './skins/sleeve/edition';
import { LampRow, Speaker, speakerLevel, useVolumeDetents, VolumeTouch, WithVolume, type VolumeControl, type VolumeTone } from './volumeControl';

export { STILL_VOLUME, VOLUME_DEMO, VOLUME_ROOM, canShowVolumeSlider, volumeSwitchNote, type VolumeTone } from './volumeControl';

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
    return skin === 'instrument' ? 'A fader with a key cap, the level lit in your accent' : 'A solid bar in your accent; the number shows while you drag';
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
        look === 'lamps' ? <Lamps control={control} tone={tone} /> : look === 'bar' ? <SolidBar control={control} tone={tone} /> : <QuietLine control={control} tone={tone} />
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
  const { volume, held, reading, width, percent } = control;
  const lineStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: 1 + held.get() }] }));
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (volume.get() - 1) * width.get() }] }));
  const thumbStyle = useAnimatedStyle(() => ({
    // With the number: a tap's handle stays under it while it is read.
    transform: [{ translateX: volume.get() * width.get() - THUMB / 2 }, { scale: reading.get() }],
  }));
  const bubbleStyle = useAnimatedStyle(() => ({
    opacity: reading.get(),
    transform: [{ translateX: volume.get() * width.get() - BUBBLE_ROOM / 2 }, { translateY: (1 - reading.get()) * 6 }],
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
        lit={{ backgroundColor: styles.lnAccFill.backgroundColor as string }}
      />
      <Text style={[styles.playerTimeText, styles.volumeLampsNumber, tone && { color: tone.muted }, tone?.number]}>{control.percent}</Text>
    </View>
  );
}

/**
 * Bar: a solid pill in the accent, where Line is a thin line in the text colour. No handle and no number at rest: the
 * fill is the level. Under a finger it grows from 12 to 18 and the number rides over the level in Line's bubble, in
 * the accent; it clicks every 10% as you drag.
 */
function SolidBar({ control, tone }: LookProps) {
  const styles = useAppStyles();
  const { volume, held, reading, width, percent } = control;
  useVolumeDetents(control);
  const accent = styles.lnAccFill.backgroundColor as string;
  const onAccent = contrast('#FFFFFF', accent) >= contrast('#11130F', accent) ? '#FFFFFF' : '#11130F';
  const barStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: 1 + 0.5 * held.get() }] }));
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (volume.get() - 1) * width.get() }] }));
  const bubbleStyle = useAnimatedStyle(() => ({
    opacity: reading.get(),
    transform: [{ translateX: volume.get() * width.get() - BUBBLE_ROOM / 2 }, { translateY: (1 - reading.get()) * 6 }],
  }));
  return (
    <View style={styles.volumeRow}>
      <Speaker level={speakerLevel(percent)} size={22} color={tone?.muted ?? (styles.volumeIcon.color as string)} />
      <VolumeTouch control={control} style={styles.volumeTouch}>
        <Animated.View style={[styles.volumeSolid, tone && { backgroundColor: tone.track }, barStyle]}>
          <Animated.View style={[styles.volumeSolidFill, { backgroundColor: accent }, fillStyle]} />
        </Animated.View>
        <Animated.View pointerEvents="none" style={[styles.volumeBubbleRoom, bubbleStyle]}>
          <View style={[styles.volumeBubble, { backgroundColor: accent }]}>
            <Text style={[styles.volumeBubbleText, { color: onAccent }]}>{percent}</Text>
          </View>
        </Animated.View>
      </VolumeTouch>
    </View>
  );
}
