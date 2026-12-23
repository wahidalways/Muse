import { startTransition, useCallback, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Keyboard, StyleSheet, useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
// The one icon set Muse uses: the package root would ship all 19 icon fonts.
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ACCENT_KEY, AMOLED_KEY, FULL_SCREEN_KEY, THEME_KEY } from './src/constants';
import { ACCENT_OPTIONS, parseAccent, type Accent, type Appearance, ThemeContext } from './src/theme/theme';
import { MuseApp } from './src/MuseApp';
import { preloadSkinFonts } from './src/player/skins/fonts';
import { useCurrentTrackId } from './src/playback/usePlayback';
import { usePreferences } from './src/settings/preferences';
import { accentForCover } from './src/theme/dynamicAccent';
import { coverColor, useSongCover } from './src/library/covers';
import { setNightMode, systemColorScheme } from './modules/muse-audio-metadata';

// Start loading the icon font at launch so controls do not appear late.
// Icons render on their own once it is ready, so a failure is not fatal.
Ionicons.loadFont().catch(() => undefined);

/**
 * The phone's light or dark mode. React Native only hears of a change while
 * Muse's screen is open, and playback keeps Muse running without it, so a
 * change made then was missed: Muse also reads the phone each time it opens.
 */
function useSystemScheme() {
  const reported = useColorScheme();
  const [read, setRead] = useState(() => ({ reported, scheme: systemColorScheme() ?? reported }));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setRead({ reported, scheme: systemColorScheme() ?? reported });
      }
    });
    return () => subscription.remove();
  }, [reported]);
  // A change React Native reports after the last read wins.
  return read.reported === reported ? read.scheme : reported;
}

export default function App() {
  const systemScheme = useSystemScheme();
  // Follows the phone until a choice is saved; System keeps following it.
  const [appearance, setAppearance] = useState<Appearance>('system');
  const theme =
    appearance === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : appearance;

  // Hidden tabs stay mounted, so a search field could keep focus out of sight,
  // and Android opened the keyboard for it when Muse came back.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        Keyboard.dismiss();
      }
    });
    return () => subscription.remove();
  }, []);
  // Muse Lime until a choice is saved; anyone who picked a color keeps it.
  const [accent, setAccent] = useState<Accent>('lime');
  const [isAmoled, setIsAmoled] = useState(false);
  const [themeError, setThemeError] = useState('');
  const [amoledError, setAmoledError] = useState('');
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [fullScreenError, setFullScreenError] = useState('');

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem(THEME_KEY),
      AsyncStorage.getItem(ACCENT_KEY),
      AsyncStorage.getItem(AMOLED_KEY),
    ])
      .then(([savedTheme, savedAccent, savedAmoled]) => {
        const legacyAmoled = savedAmoled === 'true' || savedTheme === 'amoled';
        // Nothing saved yet means System. Older versions saved accent names.
        const saved: Appearance =
          savedTheme === null || savedTheme === 'system'
            ? 'system'
            : // A saved Light stays Light: AMOLED is kept as chosen while Light is on.
              savedTheme === 'light'
              ? 'light'
              : legacyAmoled ||
                savedTheme === 'dark' ||
                savedTheme === 'muse' ||
                savedTheme === 'ocean' ||
                savedTheme === 'sunset' ||
                savedTheme === 'rose'
              ? 'dark'
              : 'light';
        setAppearance(saved);
        setNightMode(saved);
        setIsAmoled(legacyAmoled);

        const accentFromLegacyTheme =
          savedTheme === 'ocean' ||
          savedTheme === 'sunset'
            ? savedTheme
            : 'lime';
        // A preset, a palette colour, or Rose (since removed), kept as the same pink on the palette.
        setAccent(parseAccent(savedAccent) ?? accentFromLegacyTheme);
      })
      .catch((error: unknown) => {
        setThemeError(
          error instanceof Error ? error.message : 'Could not load the saved appearance.',
        );
      });
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(FULL_SCREEN_KEY)
      .then((savedValue) => {
        setIsFullScreen(savedValue === 'true');
      })
      .catch((error: unknown) => {
        setFullScreenError(
          error instanceof Error ? error.message : 'Could not load the full screen setting.',
        );
      });
  }, []);

  // AMOLED stays as chosen: it only shows while the theme is dark.
  // Stable, so the memoized Settings page does not re-render with every song.
  const selectAppearance = useCallback((nextAppearance: Appearance) => {
    setAppearance(nextAppearance);
    setNightMode(nextAppearance);
    setThemeError('');
    AsyncStorage.setItem(THEME_KEY, nextAppearance).catch((error: unknown) => {
      setThemeError(
        error instanceof Error ? error.message : 'Could not save the appearance.',
      );
    });
  }, []);

  const selectAccent = useCallback((nextAccent: Accent) => {
    setAccent(nextAccent);
    setThemeError('');
    AsyncStorage.setItem(ACCENT_KEY, nextAccent).catch((error: unknown) => {
      setThemeError(
        error instanceof Error ? error.message : 'Could not save the color theme.',
      );
    });
  }, []);

  const toggleAmoled = useCallback(() => {
    if (theme !== 'dark') {
      return;
    }
    const nextAmoled = !isAmoled;
    setIsAmoled(nextAmoled);
    setAmoledError('');
    AsyncStorage.setItem(AMOLED_KEY, String(nextAmoled)).catch((error: unknown) => {
      setAmoledError(
        error instanceof Error ? error.message : 'Could not save the AMOLED setting.',
      );
    });
  }, [isAmoled, theme]);

  const toggleFullScreen = useCallback(() => {
    const nextValue = !isFullScreen;
    setIsFullScreen(nextValue);
    setFullScreenError('');
    AsyncStorage.setItem(FULL_SCREEN_KEY, String(nextValue)).catch((error: unknown) => {
      setFullScreenError(
        error instanceof Error ? error.message : 'Could not save the full screen setting.',
      );
    });
  }, [isFullScreen]);

  // Dynamic accent: the closest Muse color to the playing song's cover. It
  // keeps the last cover's color while the next one is read, so it never
  // flashes back to the chosen accent between songs.
  const { dynamicAccent } = usePreferences();
  // The id only: the whole snapshot re-rendered this root on every play,
  // pause and buffering change.
  const playingTrackId = useCurrentTrackId();
  const [coverAccent, setCoverAccent] = useState<Accent | null>(null);
  // The cover the song shows: re-read when one is chosen in Change cover.
  const ownCover = useSongCover(playingTrackId ?? '');
  const { bestFileCover, playerSkin } = usePreferences();
  // The saved skin's typefaces (if it has any), early, so it is ready before the mini player shows.
  useEffect(() => preloadSkinFonts(playerSkin), [playerSkin]);
  useEffect(() => {
    if (!dynamicAccent || !playingTrackId) {
      return;
    }
    let isActive = true;
    void coverColor(playingTrackId).then((color) => {
      if (isActive) {
        // Re-colors the whole app, hidden tabs included: at low priority, so
        // taps and the song change's own animations go first.
        startTransition(() => setCoverAccent(accentForCover(color, accent, ACCENT_OPTIONS)));
      }
    });
    return () => {
      isActive = false;
    };
  }, [accent, bestFileCover, dynamicAccent, ownCover, playingTrackId]);
  const shownAccent = dynamicAccent && playingTrackId && coverAccent ? coverAccent : accent;
  // Every component reads this (useAppStyles). A new object each render made
  // the whole app, memoized parts and hidden tabs included, re-render on any
  // change here; now only a real theme or accent change does.
  const themeValue = useMemo(
    () => ({ theme, accent: shownAccent, isAmoled }),
    [isAmoled, shownAccent, theme],
  );

  return (
    // Gestures do nothing, with no error, unless this wraps the app.
    <GestureHandlerRootView style={rootStyles.root}>
      <ThemeContext.Provider value={themeValue}>
        <SafeAreaProvider>
          <MuseApp
            theme={theme}
            appearance={appearance}
            accent={accent}
            isAmoled={isAmoled}
            themeError={themeError}
            amoledError={amoledError}
            onSelectAppearance={selectAppearance}
            onSelectAccent={selectAccent}
            onToggleAmoled={toggleAmoled}
            isFullScreen={isFullScreen}
            fullScreenError={fullScreenError}
            onToggleFullScreen={toggleFullScreen}
          />
        </SafeAreaProvider>
      </ThemeContext.Provider>
    </GestureHandlerRootView>
  );
}

const rootStyles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
