import { useEffect, useState } from 'react';
import * as Font from 'expo-font';
import { FONTS as INSTRUMENT } from './instrument/fonts';
import { FONTS as LENS } from './lens/fonts';
import { FONTS as SLEEVE } from './sleeve/fonts';

/**
 * Each designed skin's typefaces, loaded only for a skin in use (or previewed),
 * never for everyone at launch. Android keeps the system font for text drawn
 * before its typeface is registered, so a skin waits for its fonts before it
 * draws (useSkinFonts); until then the player keeps Classic's look, which at
 * launch is never seen.
 */
const BY_SKIN = { sleeve: SLEEVE, instrument: INSTRUMENT, lens: LENS } as const;
type Id = keyof typeof BY_SKIN;

const loads = new Map<Id, Promise<void>>();
const ready = new Set<Id>();

const idOf = (skin: string): Id | null => (skin in BY_SKIN ? (skin as Id) : null);

function isReady(id: Id): boolean {
  if (!ready.has(id) && Object.keys(BY_SKIN[id]).every((family) => Font.isLoaded(family))) {
    ready.add(id);
  }
  return ready.has(id);
}

function load(id: Id): Promise<void> {
  let loading = loads.get(id);
  if (!loading) {
    // A font that fails to load leaves the system font: the skin still shows, so it counts as ready.
    const done = () => {
      ready.add(id);
    };
    loading = Font.loadAsync(BY_SKIN[id]).then(done, done);
    loads.set(id, loading);
  }
  return loading;
}

/** Starts loading a skin's typefaces early (the saved skin, at launch). Other skins cost nothing. */
export function preloadSkinFonts(skin: string): void {
  const id = idOf(skin);
  if (id && !isReady(id)) {
    void load(id);
  }
}

/** True once `skin` can draw with its own typefaces (always true for skins that have none). */
export function useSkinFonts(skin: string): boolean {
  const id = idOf(skin);
  const [, setLoaded] = useState(0);
  const isLoaded = id === null || isReady(id);
  useEffect(() => {
    if (id === null || isLoaded) {
      return;
    }
    let isActive = true;
    void load(id).then(() => {
      if (isActive) {
        setLoaded((count) => count + 1);
      }
    });
    return () => {
      isActive = false;
    };
  }, [id, isLoaded]);
  return isLoaded;
}
