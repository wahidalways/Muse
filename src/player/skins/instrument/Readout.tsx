import { Text, View } from 'react-native';
import { Pressable } from '../../../components/Pressable';
import { formatPlayCount } from '../../../utils/format';
import type { AudioSummary } from '../types';
import { readoutFields } from './fields';
import type { Kit } from './kit';
import { Roll } from './parts';

/** Shown, unlit, for a value the file has but that was not read. */
const NO_READING = '–';
/** Martian Mono's advance, as a share of the font size: long numbers step down to fit the column. */
const MONO_ADVANCE = 0.65;

/**
 * The smoked-glass column beside the cover, like a DAC's front panel: the
 * format (in the red seal on a Lossless or Hi-Res file), then rate, bit depth
 * and plays. Each value ticks over (top to bottom, 60 ms apart) when the song
 * changes. Tap: Song info. With nothing to show it stays, unlit.
 */
export function Readout({
  kit,
  audio,
  playCount,
  width,
  animate,
  onOpenInfo,
}: {
  kit: Kit;
  audio: AudioSummary | null;
  playCount: number | null;
  /** The column's width, so long numbers can step down to fit. */
  width: number;
  animate: boolean;
  onOpenInfo: () => void;
}) {
  const { s } = kit;
  const inner = width - 18;
  const numStyle = (value: string) => [s.num, { fontSize: Math.min(21, Math.floor(inner / (MONO_ADVANCE * Math.max(1, value.length)))) }];
  const fields = audio ? readoutFields(audio) : null;
  const format = audio?.format ?? '';
  // A value the file should have but that is not read (yet, or at all) shows an unlit dash, so the cell never looks
  // broken. DSD has no bit depth worth printing (it is 1-bit), so there the cell stays blank.
  const rate = fields?.rate?.value ?? NO_READING;
  const bit = fields?.bit?.value ?? (fields?.rate?.unit === 'DSD' ? '' : NO_READING);
  // Dimmed by colour: Roll animates the text's own opacity, which would override an opacity here.
  const reading = (value: string) => [numStyle(value), value === NO_READING && { color: `${kit.p.wellMuted}99` }];
  const label = [
    audio && [audio.format, audio.quality, ...audio.specs].filter(Boolean).join(', '),
    playCount !== null && formatPlayCount(playCount),
  ]
    .filter(Boolean)
    .join('. ');
  const cell = (index: number) => [s.cell, index > 0 && s.cellRule];
  if (!audio && playCount === null) {
    return <View style={s.readout} />;
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens song info"
      feedback="none"
      onPress={onOpenInfo}
      style={s.readout}
    >
      {audio && fields && (
        <>
          <View style={cell(0)}>
            {audio.quality ? (
              <View style={s.seal}>
                <Roll text={format} height={17} animate={animate} style={[s.sealFormat, format.length > 5 ? { fontSize: 10 } : format.length > 4 && { fontSize: 12 }]} />
                <View style={s.sealFill}>
                  <Roll text={audio.quality.toUpperCase()} height={14} delay={60} animate={animate} style={s.sealQuality} />
                </View>
              </View>
            ) : (
              <Roll
                text={format}
                height={18}
                animate={animate}
                style={[s.fmt, format.length > 5 ? { fontSize: 11 } : format.length > 4 && { fontSize: 13 }]}
              />
            )}
          </View>
          <View style={cell(1)}>
            <Roll text={rate} height={22} delay={120} animate={animate} style={reading(rate)} />
            <Roll text={fields.rate?.unit ?? 'kHz'} height={12} delay={120} animate={animate} style={[s.unit, !fields.rate && s.unitOff]} />
          </View>
          <View style={cell(2)}>
            <Roll text={bit} height={22} delay={180} animate={animate} style={reading(bit)} />
            <Roll text={fields.depthUnit} height={12} delay={180} animate={animate} style={[s.unit, !fields.bit && s.unitOff]} />
          </View>
        </>
      )}
      {playCount !== null && (
        <View style={cell(audio ? 3 : 0)}>
          <Roll text={playCount.toLocaleString('en-US')} height={22} delay={240} animate={animate} style={numStyle(playCount.toLocaleString('en-US'))} />
          <Text maxFontSizeMultiplier={1.15} style={s.unit}>
            {playCount === 1 ? 'play' : 'plays'}
          </Text>
        </View>
      )}
    </Pressable>
  );
}
