import { StyleSheet, Text, View } from 'react-native';
import { AlbumArtwork } from '../../../components/AlbumArtwork';
import { ControlIcon } from '../../../components/icons';
import type { SeekBar, VolumeBar } from '../../../settings/preferences';
import type { Theme } from '../../../theme/theme';
import type { MusicTrack } from '../../../types';
import { formatTrackDuration, summarizeAudio } from '../../../utils/format';
import { StillSlider } from '../../progress';
import { STILL_VOLUME, VOLUME_ROOM, VolumeSlider, canShowVolumeSlider } from '../../VolumeSlider';
import { StillSeek, useStillBars } from '../lens/LensSeek';
import { lensColors } from '../lens/look';
import { FunctionKeys, Transport } from './Body';
import { DECK_GAP, PPS, READOUT_WIDTH, faceColor, useKit } from './kit';
import { InstrumentVolume } from './parts';
import { Readout } from './Readout';
import { TapeTicks } from './Scale';

const noop = () => undefined;

/** The graphite or aluminium face, behind everything in the player's card. */
export function InstrumentBackdrop({ theme, radius }: { theme: Theme; radius: number }) {
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: faceColor(theme), borderRadius: radius }]} />;
}

/**
 * A still picture of the player at the phone's size, for the skin picker: the
 * same parts as the real one, frozen a third of the way into the song. The
 * readout shows only what the file name tells (its format), nothing invented.
 */
export function InstrumentPreview({
  track,
  theme,
  accent,
  width,
  height,
  seekBar,
  volume,
}: {
  track: MusicTrack;
  theme: Theme;
  accent: string;
  width: number;
  height: number;
  seekBar: SeekBar;
  volume: VolumeBar | null;
}) {
  const kit = useKit(theme, accent);
  const bars = useStillBars(track);
  const { s, p } = kit;
  const contentWidth = width - 48;
  const size = Math.round(Math.max(140, Math.min(contentWidth - READOUT_WIDTH - DECK_GAP, height - 540 - (canShowVolumeSlider() ? VOLUME_ROOM : 0))));
  const length = Math.floor(track.duration);
  const at = Math.floor(length / 3);
  const center = contentWidth / 2;
  return (
    <View pointerEvents="none" style={{ width, height, paddingTop: 52, paddingHorizontal: 24, paddingBottom: 28, backgroundColor: p.face }}>
      <View style={s.fill}>
        <View style={s.header}>
          <View style={s.iconButton}>
            <ControlIcon name="chevron-down" size={22} color={p.ink} />
          </View>
          <View style={s.from}>
            <Text style={s.fromLegend}>Now playing</Text>
          </View>
          <View style={s.iconButton}>
            <ControlIcon name="more" size={20} color={p.ink} />
          </View>
        </View>
        <View style={[s.deck, { height: size }]}>
          <View style={[s.coverWindow, { width: size, height: size }]}>
            <AlbumArtwork track={track} size={size} radius={6} />
          </View>
          <View style={s.fill}>
            <Readout
              kit={kit}
              audio={summarizeAudio(null, track.filename)}
              playCount={null}
              width={contentWidth - size - DECK_GAP}
              animate={false}
              onOpenInfo={noop}
            />
          </View>
        </View>
        <View style={s.titles}>
          <Text numberOfLines={1} style={s.title}>
            {track.title}
          </Text>
          <View style={s.byline}>
            <Text numberOfLines={1} style={[s.artist, s.artistLink]}>
              {track.artist ?? 'Unknown artist'}
            </Text>
            {track.album ? (
              <>
                <View style={s.bylineRule} />
                <Text numberOfLines={1} style={[s.album, s.albumLink]}>
                  {track.album}
                </Text>
              </>
            ) : null}
          </View>
        </View>
        <View style={s.spacer} />
        {/* As the player's: every seek bar in the tape scale's height. */}
        <View style={s.seekBox}>
          {seekBar === 'straight' ? (
            <>
              <View style={s.elapsedRow}>
                <Text style={s.elapsed}>{formatTrackDuration(at)}</Text>
              </View>
              <View style={s.tape}>
                <View style={[s.half, s.halfPlayed]}>
                  <View style={[s.strip, { transform: [{ translateX: center - at * PPS }] }]}>
                    <TapeTicks kit={kit} lo={Math.max(0, at - 64)} hi={at + 64} length={length} played />
                  </View>
                </View>
                <View style={[s.half, s.halfAhead]}>
                  <View style={[s.strip, { transform: [{ translateX: -at * PPS }] }]}>
                    <TapeTicks kit={kit} lo={Math.max(0, at - 64)} hi={at + 64} length={length} played={false} />
                  </View>
                </View>
                <View style={s.fadeStart} />
                <View style={s.fadeEnd} />
                <View style={[s.index, { backgroundColor: p.litFill }]} />
              </View>
              <View style={s.rail}>
                <View style={s.railTrack} />
                <View style={[s.railFill, { transform: [{ scaleX: 1 / 3 }] }]} />
                <View style={[s.railMark, { transform: [{ translateX: contentWidth / 3 }] }]} />
              </View>
              <View style={s.times}>
                <Text style={s.time}>0:00</Text>
                <Text style={s.time}>{formatTrackDuration(length)}</Text>
              </View>
            </>
          ) : seekBar === 'wave' ? (
            <StillSlider
              look="wave"
              ratio={at / Math.max(1, length)}
              width={contentWidth}
              times={[formatTrackDuration(at), formatTrackDuration(length)]}
              tint={{ active: p.litFill, inactive: p.rule, time: p.muted }}
              timeStyle={s.time}
            />
          ) : (
            <StillSeek
              c={{ ...lensColors(theme, p.lit, p.litFill), text: p.ink, waveOff: p.faint, muted: p.muted, lens: p.key }}
              ratio={at / Math.max(1, length)}
              width={contentWidth}
              bars={bars}
              times={[formatTrackDuration(at), formatTrackDuration(length)]}
              timeStyle={s.time}
              style={{ marginTop: 0 }}
            />
          )}
        </View>
        <View style={s.spacer} />
        <Transport
          kit={kit}
          isPlaying
          isBuffering={false}
          shuffle={false}
          repeatMode="none"
          onTogglePlayback={noop}
          onSkip={noop}
          onToggleShuffle={noop}
          onCycleRepeat={noop}
        />
        {volume === 'line' ? (
          <VolumeSlider active={false} still={STILL_VOLUME} look="line" tone={kit.volumeTone} />
        ) : volume ? (
          <InstrumentVolume kit={kit} look={volume} active={false} still={STILL_VOLUME} />
        ) : canShowVolumeSlider() ? (
          <View style={{ height: VOLUME_ROOM }} />
        ) : null}
        <View style={s.spacerEnd} />
      </View>
      <FunctionKeys
        kit={kit}
        trackId={track.id}
        mode="cover"
        hasLyrics={null}
        lyricsSynced={null}
        upNextCount={0}
        sleepTimerEndsAt={null}
        sleepAtTrackEnd={false}
        onChooseMode={noop}
        onOpenSpeed={noop}
        onOpenSleepTimer={noop}
      />
    </View>
  );
}
