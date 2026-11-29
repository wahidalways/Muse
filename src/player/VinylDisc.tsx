import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import type { MusicTrack } from '../types';
import { AlbumArtwork } from '../components/AlbumArtwork';

/** The label (the song's cover) covers this much of the record's width. */
export const VINYL_LABEL = 0.42;
/** Groove rings, as a share of the record's radius. */
const GROOVES = [0.96, 0.88, 0.8, 0.72, 0.64, 0.56];
// A record is black in both themes, so these are set here, not in the theme.
const RECORD = '#121212';
const GROOVE = 'rgba(255, 255, 255, 0.06)';
const LABEL_RIM = '#0B0B0B';
/**
 * Light falling across the record from the top left, corner to corner. Drawn
 * by Android's gradient shader: as an SVG it was a record-sized bitmap.
 */
const SHEEN =
  'linear-gradient(135deg, rgba(255, 255, 255, 0) 18%, rgba(255, 255, 255, 0.07) 32%, rgba(255, 255, 255, 0) 46%, ' +
  'rgba(255, 255, 255, 0) 60%, rgba(255, 255, 255, 0.05) 74%, rgba(255, 255, 255, 0) 88%)';

/**
 * The Vinyl skin's record, with the cover as its label. Grooves and the
 * light on them are drawn once and stay still; only the label turns
 * (`spin`, in degrees), since turning round grooves looks the same.
 */
export const VinylDisc = memo(function VinylDisc({
  track,
  size,
  spin,
}: {
  track: MusicTrack;
  size: number;
  spin?: SharedValue<number>;
}) {
  const label = Math.round(size * VINYL_LABEL);
  const labelStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin ? spin.get() : 0}deg` }],
  }));
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: RECORD,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {GROOVES.map((share) => (
        <View
          key={share}
          pointerEvents="none"
          style={{
            position: 'absolute',
            width: size * share,
            height: size * share,
            borderRadius: (size * share) / 2,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: GROOVE,
          }}
        />
      ))}
      {/* Light falling across the record from the top left; it does not turn. */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: size / 2, backgroundImage: SHEEN }]} />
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
