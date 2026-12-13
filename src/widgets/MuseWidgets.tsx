'use no memo';
// Kept out of the React Compiler: the widget library calls these components as plain functions, outside React,
// so the compiler's memo-cache hook would throw there.
import { FlexWidget, ImageWidget, OverlapWidget, SvgWidget, TextWidget, type WidgetInfo } from 'react-native-android-widget';

import type { WidgetState } from './state';

// Muse's home-screen widgets, drawn by react-native-android-widget into
// Android's widget views. Only load this file outside Expo Go (see
// MuseApp / index.ts): the library needs Muse's own build. The player
// widgets show the cover whole and square to the widget's edge, the song on
// a plain plate, and one square Play key in the accent, as the app's play
// button (the "Sleeve" mock in artifacts/widgets).

export const WIDGET_NAMES = ['NowPlaying', 'NowPlayingBar', 'NowPlayingLarge', 'Today'] as const;
export type WidgetName = (typeof WIDGET_NAMES)[number];

type Hex = `#${string}`;
/** The app's card and text tones (styles.ts's neutral greys), and the accent as its play button shows it. */
type Look = { plate: Hex; text: Hex; muted: Hex; raised: Hex; key: Hex; onKey: Hex; accentText: Hex };
const lookFor = (state: WidgetState): Look => ({
  ...(state.dark
    ? { plate: '#1C1C1E' as Hex, text: '#F5F5F7' as Hex, muted: '#AEAEB2' as Hex, raised: '#2C2C2E' as Hex }
    : { plate: '#FFFFFF' as Hex, text: '#192218' as Hex, muted: '#515D49' as Hex, raised: '#E8EEE5' as Hex }),
  key: state.accent,
  onKey: state.onAccent,
  accentText: state.accentText,
});

/** The widgets' corners; the cover at the edge is clipped to them. */
const RADIUS = 24;
const KEY_RADIUS = 10;
/** The least room the song's words keep beside the buttons. */
const WORDS_MIN = 72;
/** The hit area of Previous and Next. */
const SKIP_WIDTH = 36;

const svg = (path: string, color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="${color}" d="${path}"/></svg>`;
const PLAY = 'M8 5.5v13l10.5-6.5z';
const PAUSE = 'M6.5 5h4v14h-4zM13.5 5h4v14h-4z';
const NEXT = 'M5.5 6l9 6-9 6zM16 6h2.5v12H16z';
const PREVIOUS = 'M18.5 6l-9 6 9 6zM5.5 6H8v12H5.5z';
const NOTE = 'M12 3v10.55A4 4 0 1 0 14 17V7h4V3z';

/**
 * Buttons act on the player while Muse is running. Drawn without it (Muse
 * closed), they open Muse instead, so a tap is never lost.
 */
type Mode = { live: boolean };
type Props = { state: WidgetState; info: WidgetInfo; mode: Mode; look: Look };

function Cover({ state, look, width, height }: { state: WidgetState; look: Look; width: number; height: number }) {
  if (state.cover) {
    return <ImageWidget image={state.cover as `data:image${string}`} imageWidth={width} imageHeight={height} resizeMode="cover" clickAction="OPEN_APP" />;
  }
  const glyph = Math.round(Math.min(width, height) * 0.36);
  return (
    <FlexWidget clickAction="OPEN_APP" style={{ width, height, backgroundColor: look.raised, alignItems: 'center', justifyContent: 'center' }}>
      <SvgWidget svg={svg(NOTE, look.muted)} style={{ width: glyph, height: glyph }} />
    </FlexWidget>
  );
}

function Titles({ state, look, size, artistSize, lines = 1 }: { state: WidgetState; look: Look; size: number; artistSize: number; lines?: number }) {
  return (
    <FlexWidget clickAction="OPEN_APP" accessibilityLabel={`${state.title}, ${state.artist}`} style={{ flex: 1, flexDirection: 'column', justifyContent: 'center' }}>
      <TextWidget text={state.title} maxLines={lines} truncate="END" style={{ fontSize: size, fontWeight: '600', color: look.text }} />
      <TextWidget text={state.artist} maxLines={1} truncate="END" style={{ fontSize: artistSize, color: look.muted, marginTop: 2 }} />
    </FlexWidget>
  );
}

/** Play or pause: a square key in the accent, its glyph as on the app's play button. */
function PlayKey({ state, look, mode, size }: { state: WidgetState; look: Look; mode: Mode; size: number }) {
  const glyph = Math.round(size * 0.55);
  return (
    <FlexWidget
      clickAction={mode.live ? 'PLAY_PAUSE' : 'OPEN_APP'}
      accessibilityLabel={state.isPlaying ? 'Pause' : 'Play'}
      style={{ width: size, height: size, borderRadius: KEY_RADIUS, backgroundColor: look.key, alignItems: 'center', justifyContent: 'center' }}
    >
      <SvgWidget svg={svg(state.isPlaying ? PAUSE : PLAY, look.onKey)} style={{ width: glyph, height: glyph }} />
    </FlexWidget>
  );
}

function Skip({ icon, action, label, look, mode, height }: { icon: string; action: string; label: string; look: Look; mode: Mode; height: number }) {
  return (
    <FlexWidget clickAction={mode.live ? action : 'OPEN_APP'} accessibilityLabel={label} style={{ width: SKIP_WIDTH, height, alignItems: 'center', justifyContent: 'center' }}>
      <SvgWidget svg={svg(icon, look.text)} style={{ width: 22, height: 22 }} />
    </FlexWidget>
  );
}

/** Previous · Play · Next; Play alone when `room` (the width the buttons may take) is too small for all three. */
function Keys({ state, look, mode, size, room }: { state: WidgetState; look: Look; mode: Mode; size: number; room: number }) {
  const skips = room >= size + 2 * SKIP_WIDTH;
  return (
    <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
      {skips ? <Skip icon={PREVIOUS} action="PREVIOUS" label="Previous song" look={look} mode={mode} height={size} /> : null}
      <PlayKey state={state} look={look} mode={mode} size={size} />
      {skips ? <Skip icon={NEXT} action="NEXT" label="Next song" look={look} mode={mode} height={size} /> : null}
    </FlexWidget>
  );
}

/** 2x2: the whole cover, the song on a band along its foot, and the Play key. */
function NowPlaying({ state, info, mode, look }: Props) {
  const width = Math.max(110, info.width);
  const height = Math.max(110, info.height);
  // A narrow cell keeps the title only.
  const narrow = width < 150;
  return (
    <OverlapWidget style={{ width: 'match_parent', height: 'match_parent', borderRadius: RADIUS, overflow: 'hidden', backgroundColor: look.plate }}>
      <Cover state={state} look={look} width={width} height={height} />
      <FlexWidget style={{ width: 'match_parent', height: 'match_parent', flexDirection: 'column', justifyContent: 'flex-end' }}>
        <FlexWidget
          style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', backgroundColor: look.plate, paddingVertical: 8, paddingLeft: 12, paddingRight: 8, flexGap: 8 }}
        >
          {narrow ? (
            <FlexWidget clickAction="OPEN_APP" accessibilityLabel={`${state.title}, ${state.artist}`} style={{ flex: 1 }}>
              <TextWidget text={state.title} maxLines={1} truncate="END" style={{ fontSize: 12, fontWeight: '600', color: look.text }} />
            </FlexWidget>
          ) : (
            <Titles state={state} look={look} size={13} artistSize={11.5} />
          )}
          <PlayKey state={state} look={look} mode={mode} size={36} />
        </FlexWidget>
      </FlexWidget>
    </OverlapWidget>
  );
}

/** 4x1: the cover at the left edge, the song, and Previous · Play · Next. */
function NowPlayingBar({ state, info, mode, look }: Props) {
  const width = Math.max(250, info.width);
  const side = Math.max(60, info.height);
  // The field's padding (12 + 6) and the room the words keep.
  const room = width - side - 18 - WORDS_MIN;
  return (
    <FlexWidget
      style={{ width: 'match_parent', height: 'match_parent', flexDirection: 'row', alignItems: 'center', backgroundColor: look.plate, borderRadius: RADIUS, overflow: 'hidden' }}
    >
      <Cover state={state} look={look} width={side} height={side} />
      <FlexWidget style={{ flex: 1, height: 'match_parent', flexDirection: 'row', alignItems: 'center', paddingLeft: 12, paddingRight: 6, flexGap: 4 }}>
        <Titles state={state} look={look} size={14} artistSize={12} />
        <Keys state={state} look={look} mode={mode} size={40} room={room} />
      </FlexWidget>
    </FlexWidget>
  );
}

/** 4x2: the cover at the left edge; the song and its album over Previous · Play · Next. */
function NowPlayingLarge({ state, info, mode, look }: Props) {
  const width = Math.max(250, info.width);
  const side = Math.min(Math.max(110, info.height), 176);
  // The field beside the cover, less its padding (14 + 12).
  const field = width - side - 26;
  return (
    <FlexWidget style={{ width: 'match_parent', height: 'match_parent', flexDirection: 'row', backgroundColor: look.plate, borderRadius: RADIUS, overflow: 'hidden' }}>
      <Cover state={state} look={look} width={side} height={side} />
      <FlexWidget
        style={{ flex: 1, height: 'match_parent', flexDirection: 'column', justifyContent: 'space-between', paddingTop: 12, paddingRight: 12, paddingBottom: 10, paddingLeft: 14 }}
      >
        <FlexWidget clickAction="OPEN_APP" accessibilityLabel={`${state.title}, ${state.artist}`} style={{ width: 'match_parent', flexDirection: 'column' }}>
          <TextWidget text={state.title} maxLines={2} truncate="END" style={{ fontSize: 16, fontWeight: '600', color: look.text }} />
          <TextWidget text={state.artist} maxLines={1} truncate="END" style={{ fontSize: 13, color: look.muted, marginTop: 2 }} />
          {state.album && field >= 124 ? (
            <TextWidget text={state.album} maxLines={1} truncate="END" style={{ fontSize: 12, color: look.muted, marginTop: 1 }} />
          ) : null}
        </FlexWidget>
        <Keys state={state} look={look} mode={mode} size={44} room={field} />
      </FlexWidget>
    </FlexWidget>
  );
}

/** A ring that fills toward the daily goal. */
function goalRing(share: number, accent: string, track: string) {
  const r = 40;
  const length = 2 * Math.PI * r;
  const filled = Math.max(0, Math.min(1, share)) * length;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="${r}" fill="none" stroke="${track}" stroke-width="10"/><circle cx="50" cy="50" r="${r}" fill="none" stroke="${accent}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${filled} ${length}" transform="rotate(-90 50 50)"/></svg>`;
}

/** 2x2: today's minutes against the daily goal, and the streak. */
function Today({ state, look }: Props) {
  const met = state.goalMinutes > 0 && state.todayMinutes >= state.goalMinutes;
  const left = Math.max(0, state.goalMinutes - state.todayMinutes);
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      accessibilityLabel={`Today ${state.todayMinutes} of ${state.goalMinutes} minutes`}
      style={{ width: 'match_parent', height: 'match_parent', backgroundColor: look.plate, borderRadius: RADIUS, padding: 14, flexDirection: 'column', justifyContent: 'space-between' }}
    >
      <TextWidget text="Today" style={{ fontSize: 13, fontWeight: '700', color: look.muted }} />
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', flexGap: 12 }}>
        <SvgWidget svg={goalRing(state.goalMinutes > 0 ? state.todayMinutes / state.goalMinutes : 0, state.accent, look.raised)} style={{ width: 64, height: 64 }} />
        <FlexWidget style={{ flexDirection: 'column' }}>
          <TextWidget text={`${state.todayMinutes}m`} style={{ fontSize: 24, fontWeight: '800', color: look.text }} />
          <TextWidget text={met ? 'Goal met' : `${left}m to go`} style={{ fontSize: 12, color: met ? look.accentText : look.muted }} />
        </FlexWidget>
      </FlexWidget>
      <TextWidget
        text={state.streak > 0 ? `${state.streak} ${state.streak === 1 ? 'day' : 'days'} 🔥` : 'Play today to start a streak'}
        maxLines={1}
        truncate="END"
        style={{ fontSize: 13, fontWeight: '600', color: look.text }}
      />
    </FlexWidget>
  );
}

/** The widget named `name`, drawn from `state`; `live`: Muse's player is running in this process. */
export function renderMuseWidget(name: string, state: WidgetState, info: WidgetInfo, live: boolean) {
  const props: Props = { state, info, mode: { live }, look: lookFor(state) };
  switch (name as WidgetName) {
    case 'NowPlayingBar':
      return <NowPlayingBar {...props} />;
    case 'NowPlayingLarge':
      return <NowPlayingLarge {...props} />;
    case 'Today':
      return <Today {...props} />;
    default:
      return <NowPlaying {...props} />;
  }
}
