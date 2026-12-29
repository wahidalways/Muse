import { useContext, useSyncExternalStore, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { ThemeContext } from '../theme/theme';
import { useGlassStyle, type GlassStyle } from '../theme/glassStyle';

/**
 * Divided by 4 on Android (expo-blur's default), so 100 is the strongest blur.
 * Frosted (light theme only) is milky: colors behind it show as a soft wash,
 * shapes do not, so icons stay clear on any artwork.
 * Dark is 80 too: the blur's own grey tint grows with this number, and at
 * 100 it hid most of what is behind.
 */
const BLUR: Record<GlassStyle, number> = { frosted: 80, full: 80, solid: 0 };

/** Room around the glass for its shadow in the rim layer (the deepest shadow reaches about 44 dp). */
const SHADOW_ROOM = 64;
/** The top rim, where light catches the glass first. */
const RIM = 1;

/**
 * The rim layer is switched on once Muse has settled after launch. Built on
 * the first frame, it and the shaders it needs held that frame up (about
 * 30 ms of render-thread work in a trace). Until then the rim is drawn
 * directly, as before; the picture is the same either way.
 */
const RIM_LAYER_DELAY_MS = 2000;
let rimLayersOn = false;
const rimLayerListeners = new Set<() => void>();
setTimeout(() => {
  rimLayersOn = true;
  rimLayerListeners.forEach((listener) => listener());
}, RIM_LAYER_DELAY_MS);
function subscribeRimLayers(listener: () => void) {
  rimLayerListeners.add(listener);
  return () => {
    rimLayerListeners.delete(listener);
  };
}

/**
 * Theme colors for glass. Kept out of styles.ts on purpose: its theme
 * converter maps every background to a solid color and would drop the alpha.
 *
 * Both themes are real frost: a strong blur, a fill and one faint, even edge.
 * No brighter top rim: it read as a white outer layer around the bar (2026-12-09).
 * The selected tab sits on a white pill in Light, a faint lit glass in Dark.
 * Dark glass is deep, with no grey or white lift: on a phone's black screen
 * any grey fill reads as a white wash, so only what is behind the glass
 * lightens it. The pressed lens is a clear droplet under the icons; in Dark
 * it is a faint body lit by glints. Lines inside the glass (the joined
 * card's seam, the folded bar's dividers) are engraved: a dark groove with a
 * thin light edge under it. Glass itself stays neutral: the accent is kept for
 * the selected tab, so it is the one colored thing on the bar.
 */
export function useGlassColors() {
  const { theme, isAmoled } = useContext(ThemeContext);
  const style = useGlassStyle();

  if (theme === 'light') {
    return {
      style,
      tint: 'light' as const,
      // A thin veil over the blur's own: about a quarter of what is behind shows, as soft color.
      fill: 'rgba(250, 250, 250, 0.3)',
      edge: 'rgba(0, 0, 0, 0.07)',
      rim: 'rgba(0, 0, 0, 0.07)',
      shadow: '0px 8px 24px rgba(0, 0, 0, 0.12)',
      shadowClose: '0px 1px 6px rgba(0, 0, 0, 0.12)',
      /** Color and alpha, top to bottom (at 0, 0.5 and 1). */
      pill: [
        ['#FFFFFF', 0.94],
        ['#FFFFFF', 0.94],
        ['#FFFFFF', 0.94],
      ] as const,
      pillLens: undefined,
      pillRim: '#FFFFFF',
      pillEdge: 'rgba(0, 0, 0, 0.06)',
      pillShadow: '0px 1px 2px rgba(0, 0, 0, 0.08), 0px 3px 10px rgba(0, 0, 0, 0.08)' as string | undefined,
      groove: 'rgba(29, 33, 23, 0.13)',
      grooveHi: 'rgba(255, 255, 255, 0.9)',
      lens: {
        fill: 'rgba(255, 255, 255, 0.34)',
        edge: 'rgba(0, 0, 0, 0.13)',
        band: 'rgba(30, 34, 24, 0.05)',
        // White, as alpha: an SVG stop's opacity replaces its color's own alpha.
        spec: 1,
        caustic: 0.85,
        line: 0.95,
        line2: 0.35,
        shadow: '0px 12px 28px rgba(24, 28, 16, 0.17), 0px 2px 6px rgba(24, 28, 16, 0.09)' as string | undefined,
      },
    };
  }

  return {
    style,
    // The thinnest dark material (grey 37 at 44%) under a black fill: about four
    // tenths of what is behind shows through, so it reads as frost. It sits a
    // little above the page (about 17 on Dark's 11, 11 on AMOLED's black), so
    // the glass shows by its own tone and the edge stays a faint, even line:
    // any brighter rim read as a white outer layer. AMOLED has no shadow, as
    // nothing shows on black; its edge is a touch brighter to do the work.
    tint: 'systemUltraThinMaterialDark' as const,
    fill: `rgba(0, 0, 0, ${isAmoled ? 0.3 : 0.25})`,
    edge: `rgba(255, 255, 255, ${isAmoled ? 0.1 : 0.06})`,
    rim: `rgba(255, 255, 255, ${isAmoled ? 0.1 : 0.06})`,
    shadow: isAmoled ? undefined : '0px 1px 2px rgba(0, 0, 0, 0.45), 0px 12px 32px rgba(0, 0, 0, 0.5)',
    shadowClose: isAmoled ? undefined : '0px 1px 6px rgba(0, 0, 0, 0.45)',
    // A clear lens at rest: a faint sheen at the top and lift at the bottom,
    // drawn out by its line (below) rather than by a grey body.
    pill: [
      ['#FFFFFF', 0.09],
      ['#FFFFFF', 0.03],
      ['#FFFFFF', 0.06],
    ] as const,
    // Only the lens's line, brightest along the top and bottom. It stays clear
    // at the sides (faded out, the ends looked cut), and the lens's glints are
    // left out (just inside the line they read as a second outer layer).
    // pillRim and pillEdge stay for the onboarding previews.
    pillLens: { spec: 0, caustic: 0, line: 0.42, line2: 0.16, edge: 'transparent' },
    pillRim: 'rgba(255, 255, 255, 0.09)',
    pillEdge: 'rgba(255, 255, 255, 0.025)',
    pillShadow: undefined,
    // Nothing is darker than black, so on AMOLED the lines are a faint light track instead.
    groove: isAmoled ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.42)',
    grooveHi: isAmoled ? 'transparent' : 'rgba(255, 255, 255, 0.08)',
    // A black lens on black glass read as a hollow grey ring. The lens now has a
    // faint body (below the pill's), and its light gathers at the top and bottom
    // and fades at the sides, the way a curved drop catches it.
    lens: {
      fill: `rgba(255, 255, 255, ${isAmoled ? 0.06 : 0.05})`,
      edge: 'rgba(255, 255, 255, 0.07)',
      band: `rgba(0, 0, 0, ${isAmoled ? 0.16 : 0.14})`,
      spec: 0.45,
      caustic: 0.18,
      line: 0.42,
      line2: 0.02,
      shadow: isAmoled ? undefined : '0px 0px 0px 0.5px rgba(0, 0, 0, 0.7), 0px 14px 32px rgba(0, 0, 0, 0.6)',
    },
  };
}

/**
 * Frosted glass that blurs whatever scrolls behind it. On Android the blur
 * reads from `blurTarget`, the view wrapping the page content.
 *
 * The rim, shadow and glow sit behind the glass in a layer of their own,
 * with room for the shadow to spill past the edge. That layer is drawn once:
 * drawn on the glass itself, React Native cut their rounded clips again on
 * the CPU every frame the screen changed. The blur and fill take the same
 * rounded corners themselves (the blur draws its own on Android 12+), so
 * nothing clips them either. The glass's own border is transparent: the rim
 * layer's border shows through that ring, outside the blur.
 */
export function Glass({
  blurTarget,
  radius,
  bare = false,
  closeShadow = false,
  style,
  children,
}: {
  blurTarget: RefObject<ComponentRef<typeof View> | null>;
  radius: number;
  /** No glass, only what is on it, which stays mounted as the glass comes and goes. */
  bare?: boolean;
  /** Glass right above other glass (the floating mini player): the full shadow fell on the tabs and dulled their colours. */
  closeShadow?: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const glass = useGlassColors();
  const rimLayer = useSyncExternalStore(subscribeRimLayers, () => rimLayersOn);
  return (
    <View style={[glassStyles.shell, { borderRadius: radius }, style]}>
      {!bare && (
        <View pointerEvents="none" renderToHardwareTextureAndroid={rimLayer} style={glassStyles.rimLayer}>
          <View
            style={[
              glassStyles.shell,
              glassStyles.rim,
              { borderRadius: radius, borderColor: glass.edge, borderTopColor: glass.rim, boxShadow: closeShadow ? glass.shadowClose : glass.shadow },
            ]}
          />
        </View>
      )}
      {!bare && glass.style !== 'solid' && (
        // Android 12+ blurs for real; older phones get the tint alone.
        <BlurView
          blurTarget={blurTarget}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={BLUR[glass.style]}
          tint={glass.tint}
          style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
        />
      )}
      {!bare && <View style={[StyleSheet.absoluteFill, { borderRadius: radius, backgroundColor: glass.fill }]} />}
      {children}
    </View>
  );
}

const glassStyles = StyleSheet.create({
  shell: {
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: RIM,
    borderColor: 'transparent',
  },
  rimLayer: {
    position: 'absolute',
    top: -SHADOW_ROOM - RIM,
    left: -SHADOW_ROOM - StyleSheet.hairlineWidth,
    right: -SHADOW_ROOM - StyleSheet.hairlineWidth,
    bottom: -SHADOW_ROOM - StyleSheet.hairlineWidth,
  },
  rim: {
    position: 'absolute',
    left: SHADOW_ROOM,
    right: SHADOW_ROOM,
    top: SHADOW_ROOM,
    bottom: SHADOW_ROOM,
  },
});
