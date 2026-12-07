import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import type { MusicTrack } from '../types';
import { AlbumArtwork } from '../components/AlbumArtwork';
import type { PlayerBodyProps } from './skins/types';
import { useCoverColor } from './skins/useCoverColor';
import { EDGE_SHADE, GROOVES, LAMP_TURN, lamp } from './vinylLook';

/** The label (the song's cover) covers this much of the record's width. */
export const VINYL_LABEL = 0.42;
// A record is black in both themes, so these are set here, not in the theme.
const RECORD = '#101010';
const LABEL_RIM = '#0B0B0B';
const GROOVES_AND_EDGE = `${GROOVES}, ${EDGE_SHADE}`;

/**
 * The Vinyl skin's record, with the cover as its label: black, under a lamp
 * whose light (a fan either side of the label, and the rim) takes a soft shade
 * of the cover's colour with Settings › Cover color wash on, and is white with
 * it off or for grey covers. The record and its light never change while a song
 * plays, so they are drawn once into a GPU texture; only the label turns
 * (`spin`, in degrees). `color` is the song's cover colour when the caller has
 * read it (null for none); left out, the record reads its own.
 */
export const VinylDisc = memo(function VinylDisc({
  track,
  size,
  spin,
  color,
}: {
  track: MusicTrack;
  size: number;
  spin?: SharedValue<number>;
  color?: PlayerBodyProps['coverColor'];
}) {
  const own = useCoverColor(track, color === undefined);
  const hue = (color === undefined ? own : color)?.hue ?? null;
  // shortcut: a cover's colour read after the record shows changes its light at once (a soft tint, mostly
  // read within the song-change slide); fade between two lamps if it is ever seen to jump.
  const light = useMemo(() => lamp(hue), [hue]);
  const label = Math.round(size * VINYL_LABEL);
  const labelStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin ? spin.get() : 0}deg` }],
  }));
  const round = { borderRadius: size / 2 };
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {/* Still while the label turns: one texture, not three shaded layers redrawn each frame. */}
      <View renderToHardwareTextureAndroid pointerEvents="none" style={[StyleSheet.absoluteFill, round, { backgroundColor: RECORD }]}>
        <View style={[StyleSheet.absoluteFill, round, { backgroundImage: light.fan, transform: [{ rotate: `${LAMP_TURN}deg` }] }]} />
        <View
          style={[
            StyleSheet.absoluteFill,
            round,
            { backgroundImage: GROOVES_AND_EDGE, borderWidth: Math.max(StyleSheet.hairlineWidth, size * 0.004), borderColor: light.rim },
          ]}
        />
      </View>
      <Animated.View
        style={[
          {
            width: label,
            height: label,
            borderRadius: label / 2,
            overflow: 'hidden',
            borderWidth: Math.max(2, size * 0.012),
            borderColor: LABEL_RIM,
          },
          labelStyle,
        ]}
      >
        <AlbumArtwork track={track} size={label} radius={label / 2} />
      </Animated.View>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: Math.max(6, size * 0.03),
          height: Math.max(6, size * 0.03),
          borderRadius: size,
          backgroundColor: LABEL_RIM,
        }}
      />
    </View>
  );
});
