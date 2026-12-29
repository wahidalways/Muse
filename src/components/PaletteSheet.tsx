import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { Pressable } from './Pressable';
import { Sheet } from './Sheet';
import { useTokens } from '../onboarding/previews';
import { PALETTE_GROUPS, contrast, hexToHsv, hsvToHex, parseHex } from '../theme/accentEngine';
import { accentOption, isPresetAccent, type Accent } from '../theme/theme';
import { useAppStyles } from '../theme/styles';
import { hapticSelection } from '../utils/haptics';

const SQUARE = 116;
const HUE_BAR = 26;
const THUMB = 24;
const HUES = ['#FF0000', '#FFFF00', '#00FF00', '#00FFFF', '#0000FF', '#FF00FF', '#FF0000'];
/** Every preset with its group, to name the colour in use. */
const PICKS = PALETTE_GROUPS.flatMap((group) => group.picks.map((pick) => ({ ...pick, group: group.title })));

/** HSV to a colour string on the UI thread, for the thumbs and preview while a finger moves (no React render). */
function hsvColor(h: number, s: number, v: number) {
  'worklet';
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255);
  };
  return `rgb(${f(5)}, ${f(3)}, ${f(1)})`;
}

const clamp01 = (value: number) => {
  'worklet';
  return Math.min(1, Math.max(0, value));
};

/** A check or glyph that reads on a colour: white on deep ones, near-black on pale ones. */
export const inkOn = (color: string) => (contrast('#FFFFFF', color) >= contrast('#1A1A1A', color) ? '#FFFFFF' : '#1A1A1A');

/** The colour as picked. A palette accent's swatch is its fill tone, kept as bright as the presets for switches. */
const picked = (accent: Accent) => (isPresetAccent(accent) ? accentOption(accent).swatch : accent);

/**
 * The last swatch in an accent row (Settings, onboarding's Look step): opens
 * the picker, and wears the picked colour once a palette colour is in use.
 */
export function PaletteSwatch({ accent, onPress }: { accent: Accent; onPress: () => void }) {
  const styles = useAppStyles();
  const on = !isPresetAccent(accent);
  const swatch = picked(accent);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel="Palette, pick any colour"
      accessibilityState={{ checked: on }}
      onPress={() => {
        hapticSelection();
        onPress();
      }}
      hitSlop={5}
      style={[styles.prefSwatchButton, { borderColor: on ? swatch : 'transparent' }]}
    >
      <View style={[styles.prefSwatch, styles.prefPalette, on && { backgroundColor: swatch, borderWidth: 0 }]}>
        <Ionicons accessible={false} name="color-palette" size={15} color={on ? inkOn(swatch) : String(styles.description.color)} />
      </View>
    </Pressable>
  );
}

/**
 * Settings › Accent › Palette: any colour, from a named preset (Soft or Bold),
 * a pasted or typed hex code, or the fine-tune square and hue bar.
 * Muse tunes it (accentEngine) so text on and in it reads in Light, Dark and
 * AMOLED. While a finger moves, only the thumbs and the preview change, on the
 * UI thread; the app takes the colour once, when the finger lifts.
 */
export function PaletteSheet({
  visible,
  accent,
  onSelectAccent,
  onClose,
}: {
  visible: boolean;
  accent: Accent;
  onSelectAccent: (accent: Accent) => void;
  onClose: () => void;
}) {
  return (
    <Sheet visible={visible} eyebrow="ACCENT" title="Pick any colour" onClose={onClose} closeLabel="Done">
      {/* Mounts with each opening, so the picker starts on the colour in use. */}
      <Picker accent={accent} onSelectAccent={onSelectAccent} />
    </Sheet>
  );
}

function Picker({ accent, onSelectAccent }: { accent: Accent; onSelectAccent: (accent: Accent) => void }) {
  const styles = useAppStyles();
  const tokens = useTokens();
  const start = hexToHsv(picked(accent));
  const hue = useSharedValue(start.h);
  const sat = useSharedValue(start.s);
  const val = useSharedValue(start.v);
  const squareWidth = useSharedValue(0);
  const barWidth = useSharedValue(0);
  const [text, setText] = useState(picked(accent));
  const [hint, setHint] = useState(false);
  const inUse = picked(accent);
  const match = PICKS.find((pick) => pick.hex === inUse);
  const name = match?.name ?? (isPresetAccent(accent) ? accentOption(accent).label : 'Your colour');
  const kind = match ? match.group : isPresetAccent(accent) ? 'Muse preset' : 'Custom';

  const apply = (hex: string) => {
    setText(hex);
    setHint(false);
    if (hex !== accent.toUpperCase()) onSelectAccent(hex as Accent);
  };
  const commitPicker = (h: number, s: number, v: number) => apply(hsvToHex(h, s, v));
  const jumpTo = (hex: string) => {
    const next = hexToHsv(hex);
    hue.set(next.h);
    sat.set(next.s);
    val.set(next.v);
    apply(hex);
  };

  // Starts on touch, so a tap picks too. The sheet only drags from its header, so nothing competes.
  const square = usePanGesture({
    minDistance: 0,
    onBegin: (event) => {
      'worklet';
      sat.set(clamp01(event.x / Math.max(1, squareWidth.get())));
      val.set(1 - clamp01(event.y / SQUARE));
    },
    onUpdate: (event) => {
      'worklet';
      sat.set(clamp01(event.x / Math.max(1, squareWidth.get())));
      val.set(1 - clamp01(event.y / SQUARE));
    },
    onFinalize: () => {
      'worklet';
      scheduleOnRN(commitPicker, hue.get(), sat.get(), val.get());
    },
  });
  const bar = usePanGesture({
    minDistance: 0,
    onBegin: (event) => {
      'worklet';
      hue.set(clamp01(event.x / Math.max(1, barWidth.get())) * 359.9);
    },
    onUpdate: (event) => {
      'worklet';
      hue.set(clamp01(event.x / Math.max(1, barWidth.get())) * 359.9);
    },
    onFinalize: () => {
      'worklet';
      scheduleOnRN(commitPicker, hue.get(), sat.get(), val.get());
    },
  });

  const pureHue = useAnimatedStyle(() => ({ backgroundColor: hsvColor(hue.get(), 1, 1) }));
  const current = useAnimatedStyle(() => ({ backgroundColor: hsvColor(hue.get(), sat.get(), val.get()) }));
  const squareThumb = useAnimatedStyle(() => ({
    backgroundColor: hsvColor(hue.get(), sat.get(), val.get()),
    transform: [{ translateX: sat.get() * squareWidth.get() - THUMB / 2 }, { translateY: (1 - val.get()) * SQUARE - THUMB / 2 }],
  }));
  const barThumb = useAnimatedStyle(() => ({
    backgroundColor: hsvColor(hue.get(), 1, 1),
    transform: [{ translateX: (hue.get() / 360) * barWidth.get() - THUMB / 2 }],
  }));

  const typed = (value: string) => {
    setText(value);
    setHint(false);
    // Six digits (typed or pasted) apply at once; a short code waits for Done, so half-typed colours never flash.
    const hex = value.trim().replace(/^#/, '').length === 6 ? parseHex(value) : null;
    if (hex) jumpTo(hex);
  };
  const submitted = () => {
    const hex = parseHex(text);
    if (hex) jumpTo(hex);
    else setHint(true);
  };

  return (
    <View style={[styles.sheetBody, local.body]}>
      <View style={local.topRow}>
        <Animated.View style={[local.preview, current]} accessible={false} />
        <View style={local.named} accessible accessibilityLabel={`${name}, ${kind}`}>
          <Text numberOfLines={1} style={[local.name, { color: tokens.text }]}>
            {name}
          </Text>
          <Text style={[local.kind, { color: tokens.muted }]}>{kind}</Text>
        </View>
        <TextInput
          accessibilityLabel="Hex colour code"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={9}
          onChangeText={typed}
          onSubmitEditing={submitted}
          placeholder="#A4D65E"
          placeholderTextColor={tokens.muted}
          selectionColor={tokens.accent}
          returnKeyType="done"
          selectTextOnFocus
          style={[styles.sheetInput, local.hexInput]}
          value={text}
        />
      </View>
      {hint && <Text style={[local.hint, { color: tokens.muted }]}>Use a hex code like #A4D65E.</Text>}

      {PALETTE_GROUPS.map((group) => (
        <View key={group.title}>
          <Text style={[local.label, { color: tokens.muted }]}>{group.title}</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel={`${group.title} colours`} style={local.grid}>
            {group.picks.map((pick) => {
              const selected = pick.hex === inUse;
              return (
                <View key={pick.hex} style={local.cell}>
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityLabel={pick.name}
                    accessibilityState={{ checked: selected }}
                    onPress={() => {
                      if (!selected) {
                        hapticSelection();
                        jumpTo(pick.hex);
                      }
                    }}
                    hitSlop={3}
                    style={[local.ring, { borderColor: selected ? pick.hex : 'transparent' }]}
                  >
                    <View style={[local.swatch, { backgroundColor: pick.hex }]}>
                      {selected && <Ionicons accessible={false} name="checkmark" size={16} color={inkOn(pick.hex)} />}
                    </View>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      ))}

      <Text style={[local.label, { color: tokens.muted }]}>Fine-tune</Text>
      <GestureDetector gesture={square}>
        <Animated.View
          accessible
          accessibilityLabel="Saturation and brightness. Or type a hex code above"
          onLayout={(event) => squareWidth.set(event.nativeEvent.layout.width)}
          style={[local.square, pureHue]}
        >
          {/* Drawn once: white fades in from the left, black from the bottom, over the hue below. */}
          <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id="sat" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity={1} />
                <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
              </LinearGradient>
              <LinearGradient id="val" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#000000" stopOpacity={0} />
                <Stop offset="1" stopColor="#000000" stopOpacity={1} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#sat)" />
            <Rect width="100%" height="100%" fill="url(#val)" />
          </Svg>
          <Animated.View pointerEvents="none" style={[local.thumb, squareThumb]} />
        </Animated.View>
      </GestureDetector>

      <GestureDetector gesture={bar}>
        <View
          accessible
          accessibilityLabel="Hue"
          onLayout={(event) => barWidth.set(event.nativeEvent.layout.width)}
          style={local.bar}
        >
          <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id="hue" x1="0" y1="0" x2="1" y2="0">
                {HUES.map((color, index) => (
                  <Stop key={index} offset={index / (HUES.length - 1)} stopColor={color} />
                ))}
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" rx={HUE_BAR / 2} fill="url(#hue)" />
          </Svg>
          <Animated.View pointerEvents="none" style={[local.thumb, local.barThumb, barThumb]} />
        </View>
      </GestureDetector>

      {/* The accent as Muse will show it in each theme, so a pale pick is no surprise. */}
      <View style={local.samples} accessible accessibilityLabel="Preview of the accent in light and dark">
        <Sample dark={false} accent={accent} />
        <Sample dark accent={accent} />
      </View>
      <Text style={[local.note, { color: tokens.muted }]}>
        Muse tunes it to read in Light, Dark and AMOLED.
      </Text>
    </View>
  );
}

function Sample({ dark, accent }: { dark: boolean; accent: Accent }) {
  const option = accentOption(accent);
  const text = dark ? option.darkText : option.lightText;
  return (
    <View style={[local.sample, { backgroundColor: dark ? '#1C1C1E' : '#FFFFFF', borderColor: dark ? '#2C2C2E' : '#DDDDE0' }]}>
      <View style={[local.sampleChip, { backgroundColor: dark ? option.darkSurface : option.lightSurface }]}>
        <Text style={[local.sampleChipText, { color: text }]}>Playing now</Text>
      </View>
      {/* As the app's play buttons (icons.tsx): Light uses the fill tone, so a pale pick keeps its own colour; Dark its strong shade. */}
      <View style={[local.samplePlay, { backgroundColor: dark ? option.darkFill : option.lightFill }]}>
        <Ionicons accessible={false} name="play" size={14} color={dark ? option.onDarkFill : option.onLightFill} />
      </View>
    </View>
  );
}

const local = StyleSheet.create({
  body: {
    marginTop: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  preview: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  named: {
    flex: 1,
  },
  name: {
    fontSize: 17,
    fontWeight: '700',
  },
  kind: {
    fontSize: 12,
    marginTop: 1,
  },
  hexInput: {
    width: 116,
    marginTop: 0,
    marginBottom: 0,
    fontVariant: ['tabular-nums'],
    letterSpacing: 1,
  },
  hint: {
    fontSize: 12,
    marginTop: 6,
  },
  square: {
    height: SQUARE,
    borderRadius: 14,
    overflow: 'hidden',
  },
  thumb: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    boxShadow: '0px 0px 0px 1px rgba(0, 0, 0, 0.25), 0px 2px 6px rgba(0, 0, 0, 0.3)',
  },
  bar: {
    height: HUE_BAR,
    marginTop: 14,
    justifyContent: 'center',
  },
  barThumb: {
    top: (HUE_BAR - THUMB) / 2,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 12,
    marginBottom: 4,
  },
  // Six to a row: each group runs round the wheel over two rows.
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 4,
  },
  cell: {
    width: `${100 / 6}%`,
    alignItems: 'center',
  },
  ring: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatch: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  samples: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  sample: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sampleChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  sampleChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  samplePlay: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 10,
  },
});
