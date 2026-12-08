import { Text, View } from 'react-native';
import { ControlIcon } from '../components/icons';
import { useAppStyles } from '../theme/styles';

/**
 * The details line's file mark, the same in every skin. Lossless or Hi-Res: the seal (FLAC | HI-RES), always Muse's
 * Red. A lossy file: the format in a plain outline of `badgeColor`.
 */
export function AudioSeal({ format, quality, badgeColor }: { format: string; quality: string | null; badgeColor: string }) {
  const styles = useAppStyles();
  if (quality) {
    return (
      <View style={styles.playerMetaSeal}>
        {format ? <Text style={styles.playerMetaSealText}>{format}</Text> : null}
        <Text style={[styles.playerMetaSealText, styles.playerMetaSealQuality]}>{quality.toUpperCase()}</Text>
      </View>
    );
  }
  return format ? (
    <View style={[styles.playerMetaBadge, { borderColor: badgeColor }]}>
      <Text style={styles.playerMetaBadgeText}>{format}</Text>
    </View>
  ) : null;
}

/** How often you've played the song: a soft grey chip with the repeat mark, as tall and round as the seal. */
export function PlayTally({ count }: { count: number }) {
  const styles = useAppStyles();
  return (
    <View style={styles.playerMetaTally}>
      <ControlIcon name="repeat" size={11} tone="muted" />
      <Text style={styles.playerMetaTallyText}>{count.toLocaleString('en-US')}</Text>
    </View>
  );
}
