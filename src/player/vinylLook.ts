/** Smooth bands between tracks, in % of the record's radius. */
const TRACK_GAPS = [56, 65, 75, 86];

/**
 * The Vinyl record's grooves, in one radial gradient (one draw, where rings were
 * a view each): faint light lines and deep dark ones side by side read as cut
 * grooves, with smooth, glossier gaps between tracks and a smooth run-out band
 * by the label. Drawn over the lamp's light, so the grooves cut through it.
 */
export const GROOVES = (() => {
  // [where, colour, its clear edge, half width], in % of the radius.
  const lines: [number, string, string, number][] = TRACK_GAPS.map((gap) => [gap, 'rgba(255, 255, 255, 0.1)', 'rgba(255, 255, 255, 0)', 0.5]);
  for (let at = 50.5; at < 96.5; at += 1.75) {
    // Kept clear of the gaps, light line and dark alike.
    if (!TRACK_GAPS.some((gap) => Math.abs(gap - at) < 1.2 || Math.abs(gap - at - 0.875) < 1.2)) {
      lines.push([at, 'rgba(255, 255, 255, 0.06)', 'rgba(255, 255, 255, 0)', 0.35], [at + 0.875, 'rgba(0, 0, 0, 0.42)', 'rgba(0, 0, 0, 0)', 0.35]);
    }
  }
  // A gradient's stops must rise.
  const stops = lines
    .sort((a, b) => a[0] - b[0])
    .flatMap(([at, color, clear, half]) => [`${clear} ${(at - half).toFixed(2)}%`, `${color} ${at.toFixed(2)}%`, `${clear} ${(at + half).toFixed(2)}%`]);
  return `radial-gradient(circle closest-side, ${stops.join(', ')})`;
})();

/** The outer band a little darker, as a pressing's thicker edge. */
export const EDGE_SHADE = 'radial-gradient(circle closest-side, rgba(0, 0, 0, 0) 62%, rgba(0, 0, 0, 0.26) 92%, rgba(0, 0, 0, 0) 100%)';

/** The lamp's light is turned this far from upright, so it falls corner to corner. */
export const LAMP_TURN = -38;

/**
 * A lamp's reflection on the record: a fan of light either side of the label,
 * narrow by it and widening to the rim, built from three soft ellipses a side
 * (the far side dimmer). White, or a soft shade of the cover's colour when
 * Cover color wash is on; `rim` is the lit edge in the same light.
 */
export function lamp(hue: number | null): { fan: string; rim: string } {
  const light = (alpha: number) =>
    hue === null ? `rgba(255, 255, 255, ${alpha})` : `hsla(${Math.round(hue) % 360}, 55%, 76%, ${alpha})`;
  const [near, far] = hue === null ? [0.4, 0.26] : [0.46, 0.3];
  const side = (alpha: number, top: boolean) => {
    const at = (share: number) => (top ? share : 100 - share);
    return [
      `radial-gradient(ellipse 6% 12% at 50% ${at(33)}%, ${light(alpha * 0.7)}, ${light(0)})`,
      `radial-gradient(ellipse 11% 15% at 50% ${at(21)}%, ${light(alpha * 0.85)}, ${light(0)})`,
      `radial-gradient(ellipse 18% 14% at 50% ${at(8)}%, ${light(alpha)}, ${light(0)})`,
    ];
  };
  return { fan: [...side(near, true), ...side(far, false)].join(', '), rim: light(hue === null ? 0.16 : 0.26) };
}
