import type { ListeningEvent, MusicTrack } from '../types';

/**
 * Ready-made queues for Home, built only from the library, favorites and play
 * history. No runtime imports, so `scripts/check-stats.mjs` can test it.
 */

export type MixId = 'shuffle' | 'liked' | 'repeat' | 'added' | 'rediscover' | 'unheard';

export type Mix = {
  id: MixId;
  title: string;
  hint: string;
  tracks: MusicTrack[];
  /** Play in random order rather than the listed order. */
  shuffle: boolean;
  /** Up to 4 songs for the cover, one per album, chosen so no two mixes on Home look alike (`pickMixCovers`). */
  covers: MusicTrack[];
};

const COVER_COUNT = 4;

/**
 * Picks each mix's cover songs so mixes on screen look different. The smallest
 * mix picks first; each takes albums no earlier mix took, and reuses one (the
 * least used) only when it runs out. A mix is read only until it has 4 new
 * albums, so a big library costs one pass at most.
 */
export function pickMixCovers(mixes: { id: MixId; tracks: MusicTrack[] }[]): Map<MixId, MusicTrack[]> {
  const used = new Map<string, number>();
  const picked = new Map<MixId, MusicTrack[]>();
  const albumOf = (track: MusicTrack) => track.album ?? track.id;
  [...mixes]
    .sort((first, second) => first.tracks.length - second.tracks.length)
    .forEach((mix) => {
      const fresh: MusicTrack[] = [];
      const reuse: MusicTrack[] = [];
      const seen = new Set<string>();
      for (const track of mix.tracks) {
        const album = albumOf(track);
        if (seen.has(album)) {
          continue;
        }
        seen.add(album);
        (used.has(album) ? reuse : fresh).push(track);
        if (fresh.length === COVER_COUNT) {
          break;
        }
      }
      reuse.sort((first, second) => (used.get(albumOf(first)) ?? 0) - (used.get(albumOf(second)) ?? 0));
      const covers = [...fresh, ...reuse].slice(0, COVER_COUNT);
      covers.forEach((track) => used.set(albumOf(track), (used.get(albumOf(track)) ?? 0) + 1));
      picked.set(mix.id, covers);
    });
  return picked;
}

const RECENT_MS = 30 * 86_400_000;
/** Smart mixes need a few songs before they are worth showing. */
const MIN_MIX_SIZE = 3;

export function getMixes(
  history: ListeningEvent[],
  tracks: MusicTrack[],
  favorites: ReadonlySet<string>,
  now = Date.now(),
): Mix[] {
  const byId = new Map(tracks.map((track) => [track.id, track]));
  const since = now - RECENT_MS;
  const allPlays = new Map<string, number>();
  const recentPlays = new Map<string, number>();
  const lastPlayed = new Map<string, number>();
  history.forEach((event) => {
    allPlays.set(event.trackId, (allPlays.get(event.trackId) ?? 0) + 1);
    if (event.playedAt >= since) {
      recentPlays.set(event.trackId, (recentPlays.get(event.trackId) ?? 0) + 1);
    }
    lastPlayed.set(event.trackId, Math.max(lastPlayed.get(event.trackId) ?? 0, event.playedAt));
  });
  const ranked = (counts: [string, number][]) =>
    counts
      .sort((first, second) => second[1] - first[1])
      .map(([trackId]) => byId.get(trackId))
      .filter((track): track is MusicTrack => track !== undefined);

  const mixes: Omit<Mix, 'hint' | 'covers'>[] = [
    { id: 'shuffle', title: 'Shuffle all', tracks, shuffle: true },
    {
      id: 'liked',
      title: 'Favorites',
      tracks: tracks.filter((track) => favorites.has(track.id)),
      shuffle: false,
    },
    { id: 'repeat', title: 'Heavy rotation', tracks: ranked([...recentPlays]).slice(0, 25), shuffle: false },
    {
      id: 'added',
      title: 'Recently added',
      tracks: tracks
        .filter((track) => track.dateAdded !== null)
        .sort((first, second) => (second.dateAdded ?? 0) - (first.dateAdded ?? 0))
        .slice(0, 30),
      shuffle: false,
    },
    {
      id: 'rediscover',
      title: 'Rediscover',
      // Songs you played before, but not in the last 30 days.
      tracks: ranked(
        [...allPlays].filter(([trackId]) => (lastPlayed.get(trackId) ?? 0) < since),
      ).slice(0, 30),
      shuffle: false,
    },
    {
      id: 'unheard',
      title: 'Never played',
      tracks: tracks.filter((track) => !allPlays.has(track.id)),
      shuffle: true,
    },
  ];

  const shown = mixes.filter((mix) =>
    mix.tracks.length >= (mix.id === 'shuffle' || mix.id === 'liked' ? 1 : MIN_MIX_SIZE),
  );
  // Only the mixes Home shows claim albums.
  const covers = pickMixCovers(shown);
  return shown.map((mix) => ({
    ...mix,
    covers: covers.get(mix.id) ?? [],
    hint: `${mix.tracks.length.toLocaleString('en-US')} ${mix.tracks.length === 1 ? 'song' : 'songs'}`,
  }));
}
