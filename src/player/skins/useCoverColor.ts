import { useEffect, useState } from 'react';
import type { MusicTrack } from '../../types';
import { generatedArtHue } from '../../components/AlbumArtwork';
import { coverColor, useSongCover } from '../../library/covers';
import { usePreferences } from '../../settings/preferences';
import type { PlayerBodyProps } from './types';

/** Below this a cover is close to grey, so a skin keeps its neutral colours. Same as the full player's tint. */
const MIN_COLORFULNESS = 0.12;

/**
 * The colour of the art a song shows, for a skin that paints with it (Sleeve's
 * editions): a cover chosen in Change cover, or the file's. A song with no
 * cover at all (no artwork link) shows Muse art, whose hue is known, so that is
 * used (and no picture is read when Muse art is chosen). Null while reading,
 * for grey covers, and when a cover's colour cannot be read (Expo Go has no
 * native reader, so demo songs stay neutral there).
 * Settings › Cover color wash turns it off (the skin keeps its neutral colours), as it does the
 * full player's two-tone background. Unlike that background, Save battery does not: a skin paints
 * flat colours with it, which cost nothing extra.
 */
export function useCoverColor(track: MusicTrack, enabled: boolean): PlayerBodyProps['coverColor'] {
  const preferences = usePreferences();
  const ownCover = useSongCover(track.id);
  const showsMuseArt = preferences.artworkStyle === 'generated' || ownCover?.kind === 'muse';
  const key = `${track.id}|${ownCover?.kind === 'image' ? ownCover.uri : ''}|${preferences.bestFileCover}`;
  const [read, setRead] = useState<{ key: string; color: PlayerBodyProps['coverColor'] | 'none' } | null>(null);
  const on = enabled && preferences.coverBackground;
  const wanted = on && !showsMuseArt;
  useEffect(() => {
    if (!wanted) {
      return;
    }
    let isActive = true;
    void coverColor(track.id).then((color) => {
      if (isActive) {
        // Unreadable and no artwork link: the song shows Muse art (see AlbumArtwork).
        const noCover = color === null && !track.albumArtUri;
        setRead({ key, color: noCover ? 'none' : color && color.colorfulness >= MIN_COLORFULNESS ? color : null });
      }
    });
    return () => {
      isActive = false;
    };
  }, [key, track.albumArtUri, track.id, wanted]);
  if (!on) {
    return null;
  }
  if (showsMuseArt || (read?.key === key && read.color === 'none')) {
    return { hue: generatedArtHue(track, preferences.artSet) };
  }
  return read?.key === key && read.color !== 'none' ? read.color : null;
}
