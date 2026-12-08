/**
 * A plain stand-in for a designed skin, and the reference for wiring one up:
 * which View carries the hero ref, where the gestures go, how the pane sits.
 * Each skin folder replaces it with its own design.
 *
 * Destructure the props (refs under their `…Ref` names): reading refs off
 * `props.x` trips the React Compiler lint (react-hooks/refs).
 */
import { Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { Pressable } from '../../components/Pressable';
import { AlbumArtwork } from '../../components/AlbumArtwork';
import { FavoriteButton } from '../../components/FavoriteButton';
import { HoldToView } from '../../components/HoldToView';
import { ControlIcon, PlaybackGlyph } from '../../components/icons';
import { useAppStyles } from '../../theme/styles';
import type { MusicTrack } from '../../types';
import { ProgressSlider } from '../progress';
import { SongStage } from '../SongStage';
import { VolumeSlider } from '../VolumeSlider';
import type { PlayerBodyProps, SkinModule } from './types';

const ART = 280;
const ART_RADIUS = 20;
const THUMB = 56;
const PANE_EDGES = { position: 'absolute', left: 0, right: 0, bottom: 0 } as const;

export function PlaceholderBody({
  track,
  queueSource,
  isPlaying,
  isOpen,
  shuffle,
  repeatMode,
  showVolume,
  mode,
  onClose,
  onOpenMenu,
  onTogglePlayback,
  onSkip,
  onToggleShuffle,
  onCycleRepeat,
  onSeek,
  onOpenSpeed,
  onOpenSleepTimer,
  onChooseMode,
  onViewCover,
  onHeaderLayout,
  dismissGesture,
  swipe,
  heroArtRef,
  onHeroArtLayout,
  heroArtStyle,
  restStyle,
  thumbRef,
  onThumbLayout,
  thumbStyle,
  pane,
}: PlayerBodyProps) {
  const styles = useAppStyles();
  return (
    <View style={styles.flexSpacer}>
      <View style={styles.flexSpacer}>
        <GestureDetector gesture={dismissGesture}>
          <View style={styles.flexSpacer}>
            <View onLayout={onHeaderLayout} style={styles.fullPlayerHeader}>
              <Pressable accessibilityRole="button" accessibilityLabel="Collapse full player" onPress={onClose} style={styles.fullPlayerClose}>
                <ControlIcon name="chevron-down" size={22} />
              </Pressable>
              <View style={styles.fullPlayerHeaderCopy}>
                <Text style={styles.fullPlayerHeaderTitle}>{queueSource ? 'PLAYING FROM' : 'NOW PLAYING'}</Text>
                {queueSource && <Text style={styles.fullPlayerHeaderSource}>{queueSource}</Text>}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Song and player options" onPress={onOpenMenu} style={styles.fullPlayerClose}>
                <ControlIcon name="more" size={20} />
              </Pressable>
            </View>
            <GestureDetector gesture={swipe.gesture}>
              <Animated.View style={styles.playerHeroArea}>
                <View ref={heroArtRef} onLayout={onHeroArtLayout} collapsable={false}>
                  <Animated.View style={heroArtStyle}>
                    {/* The song's picture and its words each in a SongStage: a song change hands off between them. */}
                    <SongStage motion={swipe.motion} songKey={track.id}>
                      <HoldToView size={ART} radius={ART_RADIUS} label={`Cover of ${track.title}`} onOpen={onViewCover}>
                        <AlbumArtwork track={track} size={ART} radius={ART_RADIUS} full />
                      </HoldToView>
                    </SongStage>
                  </Animated.View>
                </View>
              </Animated.View>
            </GestureDetector>
            <Animated.View style={restStyle}>
              <SongStage motion={swipe.motion} songKey={track.id}>
                <View style={[styles.fullPlayerTrackBlock, styles.fullPlayerTrackInfo]}>
                  <View style={styles.fullPlayerTrackCopy}>
                    <Text numberOfLines={1} style={styles.fullPlayerTrackTitle}>
                      {track.title}
                    </Text>
                    <Text numberOfLines={1} style={styles.fullPlayerTrackArtist}>
                      {track.artist ?? 'Unknown artist'}
                    </Text>
                  </View>
                  <FavoriteButton trackId={track.id} title={track.title} size={22} />
                </View>
              </SongStage>
              <ProgressSlider fallbackDuration={track.duration} onSeek={onSeek} variant="full" animate={isOpen && mode === 'cover'} />
              <View style={styles.fullPlayerControls}>
                <Pressable accessibilityRole="button" accessibilityLabel="Shuffle" onPress={onToggleShuffle} style={styles.fullPlayerModeButton}>
                  <ControlIcon name="shuffle" size={18} tone={shuffle ? 'accent' : 'muted'} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Previous song" onPress={() => onSkip(-1)} style={styles.playerControlSkip}>
                  <PlaybackGlyph mode="previous" color="text" size={22} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={isPlaying ? 'Pause song' : 'Play song'}
                  onPress={onTogglePlayback}
                  style={styles.fullPlayerPlayButton}
                >
                  <PlaybackGlyph mode={isPlaying ? 'pause' : 'play'} color="inverse" size={24} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Next song" onPress={() => onSkip(1)} style={styles.playerControlSkip}>
                  <PlaybackGlyph mode="next" color="text" size={22} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Repeat" onPress={onCycleRepeat} style={styles.fullPlayerModeButton}>
                  <ControlIcon name="repeat" size={18} tone={repeatMode !== 'none' ? 'accent' : 'muted'} showOne={repeatMode === 'single'} />
                </Pressable>
              </View>
              {/* A real skin passes useVolumeBar(its id). */}
              {showVolume && <VolumeSlider active={isOpen} look="line" />}
            </Animated.View>
          </View>
        </GestureDetector>
        {(pane.shown || pane.kept) && (
          <Animated.View pointerEvents={mode === 'cover' ? 'none' : 'box-none'} style={[PANE_EDGES, { top: pane.top }, pane.style]}>
            <View style={styles.playerTopRow}>
              <Animated.View ref={thumbRef} onLayout={onThumbLayout} collapsable={false} style={[styles.playerTopRowArt, thumbStyle]}>
                <AlbumArtwork track={track} size={THUMB} radius={10} />
              </Animated.View>
              <View style={styles.flexSpacer}>
                <Text numberOfLines={1} style={styles.playerTopRowTitle}>
                  {track.title}
                </Text>
              </View>
            </View>
            <Animated.View style={[styles.flexSpacer, pane.bodyStyle]}>{pane.content}</Animated.View>
          </Animated.View>
        )}
      </View>
      <View style={styles.playerBar}>
        <Pressable accessibilityRole="button" onPress={() => onChooseMode('lyrics')} style={styles.playerBarButton}>
          <Text style={styles.playerBarLabel}>Lyrics</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onOpenSpeed} style={styles.playerBarButton}>
          <Text style={styles.playerBarLabel}>Speed</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onOpenSleepTimer} style={styles.playerBarButton}>
          <ControlIcon name="moon" size={18} tone="muted" />
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => onChooseMode('queue')} style={styles.playerBarButton}>
          <Text style={styles.playerBarLabel}>Up Next</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function PlaceholderPreview({ track, width, height }: { track: MusicTrack; width: number; height: number }) {
  const styles = useAppStyles();
  return (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center', backgroundColor: String(styles.screen.backgroundColor) }}>
      <AlbumArtwork track={track} size={Math.round(width * 0.7)} radius={12} />
    </View>
  );
}

export function placeholderSkin(id: SkinModule['id'], label: string, hint: string): SkinModule {
  return {
    id,
    label,
    hint,
    visual: () => ({ size: ART, radius: ART_RADIUS }),
    Backdrop: () => null,
    Body: PlaceholderBody,
    Preview: PlaceholderPreview,
  };
}
