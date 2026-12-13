import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AlbumArtwork } from '../../../components/AlbumArtwork';
import { ControlIcon } from '../../../components/icons';
import type { SeekBar, VolumeBar } from '../../../settings/preferences';
import type { Theme } from '../../../theme/theme';
import type { MusicTrack } from '../../../types';
import { formatTrackDuration, summarizeAudio } from '../../../utils/format';
import { AudioSeal } from '../../DetailsMarks';
import { PREVIEW_AT } from '../../playerFrame';
import { StillSlider } from '../../progress';
import { STILL_VOLUME, VOLUME_ROOM, VolumeSlider, canShowVolumeSlider } from '../../VolumeSlider';
import { useAccentFill } from '../../../theme/styles';
import type { SkinModule } from '../types';
import { ART_RADIUS, Bar, Header, LensBody, Transport, b, deckGap, glassFill, lensArt } from './Body';
import { StillSeek, useStillBars } from './LensSeek';
import { LENS_TIME_TEXT, lensColors, lensVolumeTone } from './look';

function LensBackdrop({ theme, radius }: { theme: Theme; radius: number }) {
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: lensColors(theme, '').bg, borderRadius: radius }]} />;
}

const noop = () => undefined;

/**
 * A still of the player at phone size for the skin picker (which scales it down): no motion, no touches.
 * Laid out as the real deck: the heart, album and format badge, and the three gaps that spare room opens.
 */
function LensPreview({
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
  const c = lensColors(theme, accent, useAccentFill());
  const bars = useStillBars(track);
  const art = lensArt(width - 48, Math.round(Math.max(160, Math.min(width - 48, 520, height - 470 - (canShowVolumeSlider() ? VOLUME_ROOM : 0)))));
  // As in the player: the cover area's room beyond the cover opens the deck's gaps.
  const [room, setRoom] = useState(0);
  const gap = deckGap(room, art);
  const spacer = gap > 0 ? <View style={{ height: gap }} /> : null;
  // The format from the file's extension: all a still picture knows without reading the file.
  const { format, quality } = summarizeAudio(null, track.filename);
  return (
    <View pointerEvents="none" style={[preview.screen, { width, height, backgroundColor: c.bg }]}>
      <Header c={c} queueSource={null} onClose={noop} onOpenMenu={noop} />
      <View style={b.coverArea} onLayout={(event) => setRoom(Math.round(event.nativeEvent.layout.height) + 3 * gap)}>
        <View style={{ borderRadius: ART_RADIUS, boxShadow: c.coverShadow }}>
          <AlbumArtwork track={track} size={art} radius={ART_RADIUS} />
          <View style={[b.coverEdge, { borderColor: c.coverEdge }]} />
        </View>
      </View>
      <View style={b.deck}>
        <View style={b.deckGlassClip}>
          <View style={[b.deckGlass, glassFill(c)]} />
        </View>
        <Text numberOfLines={1} style={[b.title, { fontFamily: c.semibold, color: c.text }]}>
          {track.title}
        </Text>
        <View style={b.artistRow}>
          <View style={b.links}>
            <Text numberOfLines={1} style={[b.artist, b.artistLink, { fontFamily: track.artist ? c.medium : c.regular, color: track.artist ? c.text : c.muted }]}>
              {track.artist ?? 'Unknown artist'}
            </Text>
            {track.album ? (
              <>
                <Text style={[b.artist, b.dot, { fontFamily: c.regular, color: c.muted }]}>·</Text>
                <Text numberOfLines={1} style={[b.artist, b.albumLink, { fontFamily: c.regular, color: c.muted }]}>
                  {track.album}
                </Text>
              </>
            ) : null}
          </View>
          <View style={[b.heart, preview.heart]}>
            <ControlIcon name="heart-outline" size={22} tone="muted" />
          </View>
        </View>
        <View style={b.details}>
          <AudioSeal format={format} quality={quality} badgeColor={c.faint} />
        </View>
        {spacer}
        {seekBar === 'waveform' ? (
          <StillSeek
            c={c}
            ratio={PREVIEW_AT}
            width={width - 64}
            bars={bars}
            times={[formatTrackDuration(track.duration * PREVIEW_AT), formatTrackDuration(track.duration)]}
          />
        ) : (
          // As in the player: Muse's own Wave / Straight in Lens's colours, in Waveform's box.
          <View style={b.seekEven}>
            <StillSlider
              look={seekBar}
              ratio={PREVIEW_AT}
              width={width - 64}
              times={[formatTrackDuration(track.duration * PREVIEW_AT), formatTrackDuration(track.duration)]}
              tint={{ active: c.text, inactive: c.waveOff, time: c.muted }}
              timeStyle={[LENS_TIME_TEXT, { fontFamily: c.medium }]}
            />
          </View>
        )}
        {spacer}
        <Transport
          c={c}
          isPlaying
          isBuffering={false}
          shuffle={false}
          repeatMode="none"
          onToggleShuffle={noop}
          onSkip={noop}
          onTogglePlayback={noop}
          onCycleRepeat={noop}
        />
        {volume ? <VolumeSlider active={false} still={STILL_VOLUME} look={volume} tone={lensVolumeTone(c)} /> : canShowVolumeSlider() && <View style={{ height: VOLUME_ROOM }} />}
        {spacer}
        <Bar
          c={c}
          trackId={track.id}
          mode="cover"
          hasLyrics={null}
          screenWidth={width}
          sleepTimerEndsAt={null}
          sleepAtTrackEnd={false}
          onChooseMode={noop}
          onOpenSpeed={noop}
          onOpenSleepTimer={noop}
        />
      </View>
    </View>
  );
}

/** Lens: the glass dock grown into the player, with a clear lens riding the song's waveform as the playhead. */
export const LENS: SkinModule = {
  id: 'lens',
  label: 'Lens',
  hint: 'A clear lens rides the song’s waveform',
  visual: (contentWidth, classicSize) => ({ size: lensArt(contentWidth, classicSize), radius: ART_RADIUS }),
  Backdrop: LensBackdrop,
  Body: LensBody,
  Preview: LensPreview,
};

const preview = StyleSheet.create({
  screen: {
    paddingTop: 42,
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  // FavoriteButton's box, so the heart sits where the player's does.
  heart: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
