import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Pressable } from './Pressable';
import { downloadAmount, type SheetMode } from '../settings/updateCards';
import { formatBytes } from '../utils/format';
import { useAppStyles } from '../theme/styles';

export type Stage =
  | { kind: 'idle' }
  | { kind: 'downloading'; received: number; total: number }
  | { kind: 'installing' }
  | { kind: 'confirm' }
  | { kind: 'demoDone' }
  | { kind: 'failed'; message: string };

/**
 * The update sheet's pinned footer: the main button changes in place (Update, the filling
 * download bar, Checking, Android's prompt), so the thing tapped is the thing that moves.
 * The row under it keeps its room in every state.
 */
export function UpdateFooter({
  mode,
  stage,
  inApp,
  size,
  canSnooze,
  done,
  onUpdate,
  onCancel,
  onLater,
  onRemind,
  onGitHub,
  onNext,
  onClose,
}: {
  mode: SheetMode;
  stage: Stage;
  /** The APK installs inside Muse; otherwise Update opens the release on GitHub. */
  inApp: boolean;
  size: number | null;
  canSnooze: boolean;
  /** What's new: Done instead of Next (on the last card, or reading the log). */
  done: boolean;
  onUpdate: () => void;
  onCancel: () => void;
  onLater: () => void;
  onRemind: () => void;
  onGitHub: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const styles = useAppStyles();
  let action;
  let under = null;
  if (mode === 'welcome') {
    action = (
      <Pressable accessibilityRole="button" onPress={done ? onClose : onNext} style={styles.primaryButton}>
        <Text style={styles.primaryButtonLabel}>{done ? 'Done' : 'Next'}</Text>
      </Pressable>
    );
    under = done ? null : <Ghost label="Close" onPress={onClose} />;
  } else if (stage.kind === 'downloading') {
    action = <DownloadBar received={stage.received} total={stage.total} />;
    under = <Ghost label="Cancel download" onPress={onCancel} />;
  } else if (stage.kind === 'installing') {
    action = (
      <View style={styles.updateBar} accessible accessibilityLabel="Checking the file" accessibilityLiveRegion="polite">
        <View style={[styles.updateBarLabel, styles.updateBarStart]}>
          <ActivityIndicator size="small" color={String(styles.updateBarText.color)} />
          <Text style={styles.updateBarText}>Checking the file</Text>
        </View>
      </View>
    );
    under = <Text style={styles.updateNote}>Android&apos;s installer opens next</Text>;
  } else if (stage.kind === 'confirm' || stage.kind === 'demoDone') {
    const label = stage.kind === 'confirm' ? "Tap Update in Android's prompt" : 'Downloaded';
    action = (
      <View style={[styles.updateBar, styles.updateBarDone]} accessible accessibilityLabel={label} accessibilityLiveRegion="polite">
        <View style={[styles.updateBarLabel, styles.updateBarStart]}>
          <Ionicons name="checkmark" size={20} style={styles.updateGoGlyph} />
          <Text style={styles.updateBarFillText}>{label}</Text>
        </View>
      </View>
    );
    under =
      stage.kind === 'confirm' ? (
        <Text style={styles.updateNote}>Muse closes and opens again, updated</Text>
      ) : (
        <Ghost label="Close" onPress={onClose} />
      );
  } else if (stage.kind === 'failed') {
    action = (
      <Pressable accessibilityRole="button" onPress={onUpdate} style={styles.primaryButton}>
        <Text style={styles.primaryButtonLabel}>Try again</Text>
      </Pressable>
    );
    under = (
      <View>
        <Text accessibilityRole="alert" numberOfLines={2} style={styles.updateErrorLine}>
          {stage.message}
        </Text>
        <Pressable accessibilityRole="button" onPress={onGitHub}>
          <Text style={styles.updateErrorLink}>Get it on GitHub instead</Text>
        </Pressable>
      </View>
    );
  } else {
    action = (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={inApp && size ? `Update, ${formatBytes(size)}` : undefined}
        onPress={onUpdate}
        style={[styles.primaryButton, styles.updateGo]}
      >
        <Ionicons accessible={false} name={inApp ? 'arrow-down' : 'logo-github'} size={18} style={styles.updateGoGlyph} />
        <Text style={styles.primaryButtonLabel}>{inApp ? 'Update' : 'Update on GitHub'}</Text>
        {inApp && size ? <Text style={[styles.primaryButtonLabel, styles.updateSize]}>{formatBytes(size)}</Text> : null}
      </Pressable>
    );
    // Later closes (the daily check asks again tomorrow); the arrow picks when.
    under = (
      <View style={styles.updateSplit}>
        <Pressable accessibilityRole="button" onPress={onLater} style={styles.updateSplitWord}>
          <Text style={styles.updateGhostText}>Later</Text>
        </Pressable>
        {canSnooze && (
          <>
            <View style={styles.updateSplitLine} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Remind me later"
              accessibilityHint="Choose when to be reminded"
              onPress={onRemind}
              style={styles.updateSplitArrow}
            >
              <Ionicons accessible={false} name="chevron-down" size={18} style={styles.updateMutedGlyph} />
            </Pressable>
          </>
        )}
      </View>
    );
  }
  return (
    <View style={styles.updateFooter}>
      {action}
      <View style={styles.updateUnder}>{under}</View>
    </View>
  );
}

function Ghost({ label, onPress }: { label: string; onPress: () => void }) {
  const styles = useAppStyles();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.updateGhost}>
      <Text style={styles.updateGhostText}>{label}</Text>
    </Pressable>
  );
}

/**
 * The words are drawn twice: plain over the track, and dark inside the fill, so they read
 * wherever its edge is. The fill slides in from the left and its copy of the words slides
 * the other way, so nothing changes size (transform only).
 */
function DownloadBar({ received, total }: { received: number; total: number }) {
  const styles = useAppStyles();
  const { fraction, text } = downloadAmount(received, total);
  const fill = useSharedValue(fraction);
  const width = useSharedValue(0);
  useEffect(() => {
    fill.set(withTiming(fraction, { duration: 100, easing: Easing.linear }));
  }, [fraction, fill]);
  // Hidden until measured: at width 0 the fill would cover the whole bar for a frame.
  const fillStyle = useAnimatedStyle(() => ({
    opacity: width.get() > 0 ? 1 : 0,
    transform: [{ translateX: (fill.get() - 1) * width.get() }],
  }));
  const wordsStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - fill.get()) * width.get() }] }));
  return (
    <View
      style={styles.updateBar}
      onLayout={(event) => width.set(event.nativeEvent.layout.width)}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Downloading the update"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }}
    >
      <View style={styles.updateBarLabel}>
        <Text style={styles.updateBarText}>Downloading</Text>
        <Text style={styles.updateBarText}>{text}</Text>
      </View>
      <Animated.View style={[styles.updateBarFill, { right: 0 }, fillStyle]}>
        <Animated.View style={[styles.updateBarLabel, wordsStyle]}>
          <Text style={styles.updateBarFillText}>Downloading</Text>
          <Text style={styles.updateBarFillText}>{text}</Text>
        </Animated.View>
      </Animated.View>
    </View>
  );
}
