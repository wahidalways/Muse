import { useSkinFonts } from './fonts';
import { INSTRUMENT } from './instrument';
import { LENS } from './lens';
import { SLEEVE } from './sleeve';
import type { BodySkinId, SkinModule } from './types';

/** The designed skins, each drawn from its own folder. */
export const BODY_SKINS: Record<BodySkinId, SkinModule> = { sleeve: SLEEVE, instrument: INSTRUMENT, lens: LENS };

export const isBodySkin = (skin: string): skin is BodySkinId => skin in BODY_SKINS;

/**
 * The designed skin to draw for `skin`, once its typefaces are ready; null for
 * the built-in skins, and for the moment a designed skin's fonts are still
 * loading (the player keeps Classic's look then, so no text is drawn in the
 * wrong font and left that way).
 */
export function useBodySkin(skin: string): SkinModule | null {
  const ready = useSkinFonts(skin);
  return ready && isBodySkin(skin) ? BODY_SKINS[skin] : null;
}
