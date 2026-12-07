import Svg, { Path } from 'react-native-svg';

/** The mock's own glyphs on a 24 grid: `s` stroked (round ends, width `w`), `f` filled. */
const ICONS = {
  chevron: { s: 'M6 9.5l6 6 6-6', w: 2.1 },
  more: { f: 'M3.7 12a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0M10.2 12a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0M16.7 12a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0' },
  shuffle: { s: 'M3.5 7.5h2.8c1.9 0 3 .8 4 2.4l2.6 4.3c1 1.6 2.1 2.3 4 2.3h3.6M3.5 16.5h2.8c1.3 0 2.2-.4 3-1.3M13.2 8.8c.8-.9 1.8-1.3 3.4-1.3h3.9M18 5l2.5 2.5L18 10M18 14l2.5 2.5L18 19' },
  previous: { f: 'M6.5 5.5a1 1 0 0 1 2 0v13a1 1 0 0 1-2 0zM19.5 6.2v11.6a1 1 0 0 1-1.55.84l-8.6-5.8a1 1 0 0 1 0-1.66l8.6-5.8a1 1 0 0 1 1.55.82z' },
  next: { f: 'M17.5 5.5a1 1 0 0 0-2 0v13a1 1 0 0 0 2 0zM4.5 6.2v11.6a1 1 0 0 0 1.55.84l8.6-5.8a1 1 0 0 0 0-1.66l-8.6-5.8A1 1 0 0 0 4.5 6.2z' },
  // Its weight (a third of the way from the flat side) sits on the centre, so it looks centred in its circle;
  // the mock's extra 1.5 nudge put it 1.4 dp right on the phone.
  play: { f: 'M8 5.9v12.2a1.1 1.1 0 0 0 1.68.94l9.7-6.1a1.1 1.1 0 0 0 0-1.88l-9.7-6.1A1.1 1.1 0 0 0 8 5.9z' },
  pause: { f: 'M7.8 5h1.4a1.3 1.3 0 0 1 1.3 1.3v11.4a1.3 1.3 0 0 1-1.3 1.3H7.8a1.3 1.3 0 0 1-1.3-1.3V6.3A1.3 1.3 0 0 1 7.8 5zM14.8 5h1.4a1.3 1.3 0 0 1 1.3 1.3v11.4a1.3 1.3 0 0 1-1.3 1.3h-1.4a1.3 1.3 0 0 1-1.3-1.3V6.3a1.3 1.3 0 0 1 1.3-1.3z' },
  repeat: { s: 'M16.5 3.5l3 3-3 3M4.5 11.5V10a3.5 3.5 0 0 1 3.5-3.5h11.5M7.5 20.5l-3-3 3-3M19.5 12.5V14a3.5 3.5 0 0 1-3.5 3.5H4.5' },
  lyrics: { s: 'M5.5 5h13A1.5 1.5 0 0 1 20 6.5v8a1.5 1.5 0 0 1-1.5 1.5H12l-4.5 3.5V16H5.5A1.5 1.5 0 0 1 4 14.5v-8A1.5 1.5 0 0 1 5.5 5zM8 9.2h8M8 12.2h5' },
  moon: { s: 'M19.5 14.6A7.8 7.8 0 1 1 9.4 4.5a6.3 6.3 0 0 0 10.1 10.1z' },
  queue: { s: 'M4 6.5h12M4 11.5h12M4 16.5h7', f: 'M15 14.2v5.6a.6.6 0 0 0 .92.5l4.3-2.8a.6.6 0 0 0 0-1l-4.3-2.8a.6.6 0 0 0-.92.5z' },
  alert: { s: 'M12 4l8.5 15H3.5zM12 10v4M12 16.8v.1', w: 2 },
};

export type LensIconName = keyof typeof ICONS;

export function LensIcon({ name, size, color }: { name: LensIconName; size: number; color: string }) {
  const icon: { s?: string; f?: string; w?: number } = ICONS[name];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {icon.f ? <Path d={icon.f} fill={color} /> : null}
      {icon.s ? (
        <Path d={icon.s} fill="none" stroke={color} strokeWidth={icon.w ?? 1.9} strokeLinecap="round" strokeLinejoin="round" />
      ) : null}
    </Svg>
  );
}
