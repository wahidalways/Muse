import { StyleSheet, Text, View } from 'react-native';
import { AlbumArtwork } from '../../../components/AlbumArtwork';
import type { SeekBar, VolumeBar } from '../../../settings/preferences';
import type { MusicTrack } from '../../../types';
import type { SongMotion } from '../../SongStage';
import { formatTrackDuration, summarizeAudio } from '../../../utils/format';
import { usePlayerPlayButton } from '../../../components/icons';
import { usePreferences } from '../../../settings/preferences';
import { PREVIEW_AT } from '../../playerFrame';
import { StillSlider } from '../../progress';
import { STILL_VOLUME, VOLUME_ROOM, VolumeSlider, canShowVolumeSlider } from '../../VolumeSlider';
import { StillSeek, useStillBars } from '../lens/LensSeek';
import { lensColors } from '../lens/look';
import type { PlayerBodyProps, SkinModule } from '../types';
import { useCoverColor } from '../useCoverColor';
import { COVER_RADIUS, Obi, SleeveBody, coverSize, obiWidth, titleSize } from './Body';
import { editionFor, withAlpha } from './edition';
import { TYPE } from './fonts';
import { Board, Glyph, useEdition } from './look';
import { SleeveVolume, sleeveVolumeTone } from './progress';

/** The board behind the whole player: the edition's colour, pulled in afresh with each song. */
function SleeveBackdrop({
  radius,
  track,
  theme,
  coverColor,
  isOpen,
  motion,
}: {
  radius: number;
  track: MusicTrack;
  theme: 'light' | 'dark';
  coverColor: PlayerBodyProps['coverColor'];
  isPlaying: boolean;
  isOpen: boolean;
  motion: SongMotion;
}) {
  const { board } = useEdition(track, coverColor, theme, true);
  return <Board color={board} radius={radius} animate={isOpen} motion={motion} />;
}

/** A still of the sleeve at the phone's size, for the skin picker. */
function SleevePreview({
  track,
  theme,
  width,
  height,
  seekBar,
  volume,
}: {
  track: MusicTrack;
  theme: 'light' | 'dark';
  accent: string;
  width: number;
  height: number;
  seekBar: SeekBar;
  volume: VolumeBar | null;
}) {
  const bars = useStillBars(track);
  const accentPlay = usePlayerPlayButton();
  const inAccent = usePreferences().playButton === 'accent';
  const edition = editionFor(useCoverColor(track, true), theme);
  const { ink, board } = edition;
  const soft = withAlpha(ink, 0.72);
  const contentWidth = width - 48;
  const size = coverSize(contentWidth, height - 520 - (canShowVolumeSlider() ? VOLUME_ROOM : 0));
  const fontSize = titleSize(track.title, contentWidth);
  // The format from the file's extension: all a still picture knows without reading the file.
  const audio = summarizeAudio(null, track.filename);
  const pill = (glyph: 'lyrics' | 'moon' | 'queue' | null, text: string) => (
    <View style={[styles.pill, !glyph && { borderWidth: 1, borderColor: withAlpha(ink, 0.36) }]}>
      {glyph && <Glyph name={glyph} size={19} color={ink} />}
      <Text style={[styles.pillText, { color: ink }]}>{text}</Text>
    </View>
  );
  return (
    <View style={[styles.preview, { width, height, backgroundColor: board }]}>
      <View style={styles.header}>
        <Glyph name="chev" size={24} color={ink} />
        <Text style={[styles.from, { color: soft }]}>Now playing</Text>
        <Glyph name="more" size={24} color={ink} />
      </View>
      <View style={[styles.cover, { width: size, height: size }]}>
        <AlbumArtwork track={track} size={size} radius={COVER_RADIUS} />
        {audio.format ? (
          <View style={[styles.obi, { width: obiWidth(size) }]}>
            <Obi audio={audio} playCount={null} size={size} edition={edition} />
          </View>
        ) : null}
      </View>
      <Text numberOfLines={1} style={[styles.title, { color: ink, fontSize, lineHeight: Math.round(fontSize * 1.12) }]}>
        {track.title}
      </Text>
      <Text numberOfLines={1} style={[styles.artist, { color: ink }]}>
        {track.artist || track.folderTitle || 'Unknown artist'}
        {track.album ? <Text style={[styles.album, { color: soft }]}>{`   ${track.album}`}</Text> : null}
      </Text>
      <View style={styles.seekBox}>
        {seekBar === 'straight' ? (
          <>
            <View style={[styles.rule, { backgroundColor: withAlpha(ink, 0.3) }]}>
              <View style={[styles.played, { backgroundColor: ink }]} />
            </View>
            <View style={styles.times}>
              <Text style={[styles.time, { color: soft }]}>{formatTrackDuration(track.duration * PREVIEW_AT)}</Text>
              <Text style={[styles.time, { color: soft }]}>{formatTrackDuration(track.duration)}</Text>
            </View>
          </>
        ) : seekBar === 'wave' ? (
          <View style={styles.seek}>
            <StillSlider
              look="wave"
              ratio={PREVIEW_AT}
              width={contentWidth}
              times={[formatTrackDuration(track.duration * PREVIEW_AT), formatTrackDuration(track.duration)]}
              tint={{ active: ink, inactive: withAlpha(ink, 0.22), time: soft }}
              timeStyle={styles.time}
            />
          </View>
        ) : (
          <View style={styles.seek}>
            <StillSeek
              c={{ ...lensColors(theme, ink), text: ink, waveOff: withAlpha(ink, 0.22), muted: soft, lens: board }}
              ratio={PREVIEW_AT}
              width={contentWidth}
              bars={bars}
              times={[formatTrackDuration(track.duration * PREVIEW_AT), formatTrackDuration(track.duration)]}
              timeStyle={[styles.time, { color: soft }]}
              style={{ marginTop: 0 }}
            />
          </View>
        )}
      </View>
      <View style={styles.middle}>
        <View style={styles.transport}>
          <View style={styles.dim}>
            <Glyph name="shuffle" size={25} color={ink} />
          </View>
          <Glyph name="previous" size={31} color={ink} />
          <View style={[styles.play, { backgroundColor: inAccent ? accentPlay.background : ink }]}>
            <Glyph name="play" size={30} color={inAccent ? accentPlay.glyph : board} />
          </View>
          <Glyph name="next" size={31} color={ink} />
          <View style={styles.dim}>
            <Glyph name="repeat" size={25} color={ink} />
          </View>
        </View>
        {volume === 'line' ? (
          <SleeveVolume active={false} still={STILL_VOLUME} ink={ink} />
        ) : volume ? (
          <VolumeSlider active={false} still={STILL_VOLUME} look={volume} tone={sleeveVolumeTone(ink, board)} />
        ) : canShowVolumeSlider() ? (
          <View style={{ height: VOLUME_ROOM }} />
        ) : null}
      </View>
      <View style={styles.bar}>
        {pill('lyrics', 'Lyrics')}
        {pill(null, '1×')}
        {pill('moon', 'Sleep')}
        {pill('queue', 'Up next')}
      </View>
    </View>
  );
}

export const SLEEVE: SkinModule = {
  id: 'sleeve',
  label: 'Sleeve',
  hint: 'Each song printed in its own colours, like a record sleeve',
  visual: (contentWidth, classicSize) => ({ size: coverSize(contentWidth, classicSize), radius: COVER_RADIUS }),
  Backdrop: SleeveBackdrop,
  Body: SleeveBody,
  Preview: SleevePreview,
};

const styles = StyleSheet.create({
  preview: {
    paddingTop: 42,
    paddingHorizontal: 24,
    paddingBottom: 28,
  },
  header: {
    height: 52,
    marginHorizontal: -4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  from: {
    fontFamily: TYPE.italic,
    fontSize: 13.5,
  },
  cover: {
    alignSelf: 'center',
    marginTop: 12,
    borderRadius: COVER_RADIUS,
    overflow: 'hidden',
  },
  obi: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
  },
  title: {
    marginTop: 30,
    fontFamily: TYPE.title,
  },
  artist: {
    marginTop: 7,
    fontFamily: TYPE.sans,
    fontSize: 16.5,
    lineHeight: 22,
  },
  album: {
    fontFamily: TYPE.italic,
    fontSize: 18,
  },
  rule: {
    height: 1,
    marginTop: 30,
  },
  played: {
    width: `${Math.round(PREVIEW_AT * 100)}%`,
    height: 3,
    marginTop: -1,
  },
  times: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  // As the player's: every seek bar in Waveform's height.
  seekBox: {
    height: 75,
  },
  // Wave and Waveform: their line (22 down) on the ruler's (30 down).
  seek: {
    marginTop: 8,
  },
  time: {
    fontFamily: TYPE.sans,
    fontSize: 12.5,
  },
  // The buttons and the volume slider below them, centred in the room left.
  middle: {
    marginVertical: 'auto',
  },
  transport: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  dim: {
    opacity: 0.5,
  },
  play: {
    width: 74,
    height: 74,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: -12,
  },
  pill: {
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 19,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  pillText: {
    fontFamily: TYPE.sans,
    fontSize: 13.5,
  },
});
