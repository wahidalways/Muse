import { AppState } from 'react-native';

import { getSavedWaveform, getWaveform } from '../../modules/muse-audio-metadata';
import { addNotificationActionListener, setNotificationButtons, setNotificationWaveform } from '../../modules/muse-audio-metadata/files';
import { isFavorite, subscribeFavorites, toggleFavorite } from '../library/favorites';
import { WAVEFORM_BARS } from '../player/waveform';
import type { PlaybackController } from './PlaybackController';

/**
 * The playback notification's ♥ and shuffle buttons: kept in step with the
 * song and its heart, and their taps acted on. Runs for the player's whole
 * life, so they work while Muse's screen is closed.
 */
export function syncNotificationButtons(controller: PlaybackController) {
  let shown = '';
  let waveOf: string | undefined;
  const pushWaveform = async (trackId: string | undefined) => {
    if (trackId === waveOf) {
      return;
    }
    waveOf = trackId;
    setNotificationWaveform([]);
    if (trackId === undefined) {
      return;
    }
    const bars =
      (await getSavedWaveform(trackId, WAVEFORM_BARS)) ??
      (AppState.currentState === 'active' ? await getWaveform(trackId, WAVEFORM_BARS, true) : null);
    if (bars && waveOf === trackId) {
      setNotificationWaveform(bars);
    }
  };
  const push = () => {
    const { currentTrack, shuffle } = controller.getSnapshot();
    void pushWaveform(currentTrack?.id);
    const favorite = currentTrack ? isFavorite(currentTrack.id) : null;
    const key = `${favorite}:${shuffle}`;
    // The snapshot changes on every play, pause and buffering: tell Android only real changes.
    if (key !== shown) {
      shown = key;
      setNotificationButtons(favorite, currentTrack ? shuffle : null);
    }
  };
  push();
  controller.subscribe(push);
  subscribeFavorites(push);
  addNotificationActionListener((action) => {
    const track = controller.getSnapshot().currentTrack;
    if (action === 'favorite' && track) {
      toggleFavorite(track.id);
    } else if (action === 'shuffle') {
      controller.toggleShuffle();
    }
  });
}
