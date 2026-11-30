import { useContext, useSyncExternalStore, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { ThemeContext } from '../theme/theme';
import { useGlassStyle, type GlassStyle } from '../theme/glassStyle';

/**
 * Divided by 4 on Android (expo-blur's default), so 100 is the strongest blur.
 * Frosted (light theme only) is milky: colors behind it show as a soft wash,
 * shapes do not, so icons stay clear on any artwork.
 */
const BLUR: Record<GlassStyle, number> = { frosted: 60, full: 100, solid: 0 };

/** Room around the glass for its shadow in the rim layer (the deepest shadow reaches about 40 dp). */
const SHADOW_ROOM = 64;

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
 * Dark glass stays clear and deep rather than grey: a dark, see-through
 * fill lets the colors behind it through, a bright rim and an inner top
 * highlight catch the light. All glass is neutral: the accent color is kept
 * for the selected tab, so it is the one colored thing on the bar.
 */
export function useGlassColors() {
  const { theme, isAmoled } = useContext(ThemeContext);
  const style = useGlassStyle();

  if (theme === 'light') {
    return {
      style,
      tint: 'light' as const,
      fill: `rgba(255, 255, 255, ${style === 'frosted' ? 0.65 : style === 'full' ? 0.78 : 1})`,
      edge: 'rgba(0, 0, 0, 0.08)',
      rim: 'rgba(255, 255, 255, 0.95)',
      shadow: '0px 8px 24px rgba(0, 0, 0, 0.12), inset 0px 1px 0px rgba(255, 255, 255, 0.7)',
      // The selected tab: a brighter, raised piece of the same glass, not a grey dip.
      capsule: 'rgba(255, 255, 255, 0.7)',
      capsuleEdge: 'rgba(255, 255, 255, 0.95)',
      capsuleShadow: '0px 1px 4px rgba(0, 0, 0, 0.12)',
      // The pressed lens: nearly clear, bright rim, lifted shadow.
      // Nearly solid: it must hide the normal-size icons under the magnified ones.
      lensFill: 'rgba(250, 250, 250, 0.97)',
      lensRim: '#FFFFFF',
      lensEdge: 'rgba(0, 0, 0, 0.1)',
      lensShadow: '0px 10px 24px rgba(0, 0, 0, 0.2), inset 0px 1px 2px rgba(255, 255, 255, 0.9)',
      lensSheen: 'rgba(255, 255, 255, 0.6)',
    };
  }

  // True black shows no drop shadow, so AMOLED leans on a brighter edge.
  const base = isAmoled ? '8, 8, 8' : '22, 22, 24';
  // Blurred light text over a dark page averages to grey haze. Frosted keeps
  // its blur light so there is little haze to hide, and a medium fill keeps
  // it clear rather than murky; the rim keeps it reading as glass.
  const alpha = style === 'frosted' ? 0.6 : style === 'full' ? 0.84 : 1;
  return {
    style,
    // Android's "dark" tint is a grey wash; this one is black, so the blur
    // keeps its depth and the fill sets the tone.
    tint: 'systemChromeMaterialDark' as const,
    fill: `rgba(${base}, ${alpha})`,
    edge: `rgba(255, 255, 255, ${isAmoled ? 0.2 : 0.14})`,
    rim: `rgba(255, 255, 255, ${isAmoled ? 0.3 : 0.34})`,
    shadow: '0px 10px 30px rgba(0, 0, 0, 0.5), inset 0px 1px 1px rgba(255, 255, 255, 0.12)',
    capsule: 'rgba(255, 255, 255, 0.17)',
    capsuleEdge: 'rgba(255, 255, 255, 0.28)',
    capsuleShadow: '0px 2px 8px rgba(0, 0, 0, 0.45)',
    lensFill: isAmoled ? 'rgba(30, 30, 31, 0.97)' : 'rgba(44, 44, 46, 0.97)',
    lensRim: 'rgba(255, 255, 255, 0.8)',
    lensEdge: 'rgba(255, 255, 255, 0.22)',
    lensShadow: '0px 10px 26px rgba(0, 0, 0, 0.55), inset 0px 1px 2px rgba(255, 255, 255, 0.25)',
    lensSheen: 'rgba(255, 255, 255, 0.14)',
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
 * nothing clips them either.
 *
 * `seam` joins two pieces into one card (the Joined mini player on the
 * tabs): that side is square, the upper piece keeps its hairline there as
 * the divider, and only the lower piece casts the shadow.
 */
export function Glass({
  blurTarget,
  radius,
  seam,
  style,
  children,
}: {
  blurTarget: RefObject<ComponentRef<typeof View> | null>;
  radius: number;
  seam?: 'top' | 'bottom';
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const glass = useGlassColors();
  const rimLayer = useSyncExternalStore(subscribeRimLayers, () => rimLayersOn);
  const corners = {
    borderTopLeftRadius: seam === 'top' ? 0 : radius,
    borderTopRightRadius: seam === 'top' ? 0 : radius,
    borderBottomLeftRadius: seam === 'bottom' ? 0 : radius,
    borderBottomRightRadius: seam === 'bottom' ? 0 : radius,
  };
  const topWidth = seam === 'top' ? 0 : StyleSheet.hairlineWidth;
  return (
    // The rim's widths stay on the glass (transparent), so everything inside sits where it did.
    <View style={[glassStyles.shell, corners, { borderColor: 'transparent', borderTopWidth: topWidth }, style]}>
      <View
        pointerEvents="none"
        renderToHardwareTextureAndroid={rimLayer}
        style={[glassStyles.rimLayer, { top: -SHADOW_ROOM - topWidth }]}
      >
        <View
          style={[
            glassStyles.shell,
            glassStyles.rim,
            corners,
            {
              borderColor: glass.edge,
              // Light catches the top edge first, as on real glass. A lower piece
              // has no top edge of its own: the piece above draws the divider.
              borderTopColor: seam === 'top' ? 'transparent' : glass.rim,
              borderTopWidth: topWidth,
              boxShadow: seam === 'bottom' ? undefined : glass.shadow,
            },
          ]}
        />
      </View>
      {glass.style !== 'solid' && (
        // Android 12+ blurs for real; older phones get the tint alone.
        <BlurView
          blurTarget={blurTarget}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={BLUR[glass.style]}
          tint={glass.tint}
          style={[StyleSheet.absoluteFill, corners]}
        />
      )}
      <View style={[StyleSheet.absoluteFill, corners, { backgroundColor: glass.fill }]} />
      {children}
    </View>
  );
}

const glassStyles = StyleSheet.create({
  shell: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  rimLayer: {
    position: 'absolute',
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
