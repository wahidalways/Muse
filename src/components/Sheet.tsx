import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { Modal, Text, View, useWindowDimensions } from 'react-native';
import { Pressable } from './Pressable';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { useAppStyles } from '../theme/styles';
import { useKeyboardLift } from './useKeyboardLift';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { EASE_OUT, EASE_SHEET, SHEET_IN, SNAP_BACK_SPRING, project, rubberband } from '../motion/motion';
import { settleSheetDepth, sheetDepth } from '../motion/depth';
import { CloseIcon } from './icons';

/** The sheet runs this far below the screen, so stretching it up never shows a gap under it. */
const SKIRT = 48;
/**
 * All four corners are rounded alike, the bottom two hidden below the skirt: Android clips an all-equal shape on
 * the GPU, but re-cut the top-only one on the CPU (and uploaded it again) every frame anything in the sheet moved.
 */
const CORNER = 26;
const HIDDEN = SKIRT + CORNER;

type SheetProps = {
  visible: boolean;
  eyebrow: string;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Fills most of the screen, for long lists. */
  tall?: boolean;
  /** Unsaved changes: onClose asks first, so a drag springs back instead of sliding the sheet away. */
  guarded?: boolean;
  /** A labelled button (such as "Done") in place of the close cross. */
  closeLabel?: string;
  /** Drawn in place of the eyebrow, title and close row; it still drags the sheet. */
  header?: ReactNode;
  /** No side or top padding; only the handle's drag strip (28 dp) lies over the content's top. */
  bleed?: boolean;
  /** The handle drawn light, for a picture under it. */
  handleOver?: boolean;
  /** A fixed height: this share of the window. */
  heightRatio?: number;
  /** Moves the sheet down this far (dp), as a transform, so it never resizes. */
  drop?: number;
};

/**
 * A bottom sheet in the same look as the sleep timer sheet. Drag its top
 * (handle and title) down to close it, or tap outside or the close button.
 */
export function Sheet(props: SheetProps) {
  return (
    <Modal
      visible={props.visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={props.onClose}
    >
      {/* Gestures inside an Android modal need their own root. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SheetPanel {...props} />
      </GestureHandlerRootView>
    </Modal>
  );
}

/** Mounts with each opening, so a drag never carries over to the next one. */
function SheetPanel({
  visible,
  eyebrow,
  title,
  onClose,
  children,
  tall = false,
  guarded = false,
  closeLabel,
  header,
  bleed = false,
  handleOver = false,
  heightRatio,
  drop = 0,
}: SheetProps) {
  const styles = useAppStyles();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const sheetRef = useRef<ComponentRef<typeof Animated.View>>(null);
  const bottomPadding = Math.max(insets.bottom, 20);
  // Modals do not resize for the keyboard, so a name field would sit under it.
  // The skirt is padding too, so the content still lands right on the keyboard.
  const keyboardLift = useKeyboardLift(sheetRef, visible, bottomPadding + HIDDEN);

  const dragY = useSharedValue(0);
  const sheetHeight = useSharedValue(0);
  const isGuarded = useSharedValue(guarded);
  useEffect(() => {
    isGuarded.set(guarded);
  }, [guarded, isGuarded]);
  // The app steps back while the sheet is up, and comes forward as it closes.
  useEffect(() => {
    settleSheetDepth(true);
    return () => settleSheetDepth(false);
  }, []);
  // Same rule as the player: past a third of the way down (counting the
  // flick's momentum) it closes; otherwise it springs back.
  const drag = usePanGesture({
    activeOffsetY: 8,
    failOffsetX: [-20, 20],
    onUpdate: (event) => {
      'worklet';
      // Down follows the finger; up stretches a little (the sheet's skirt below the screen hides the gap).
      const y = event.translationY;
      dragY.set(y >= 0 ? y : rubberband(y, SKIRT));
      sheetDepth.set(1 - Math.min(1, Math.max(0, y) / Math.max(1, sheetHeight.get())));
    },
    onDeactivate: (event) => {
      'worklet';
      const projected = event.translationY + project(event.velocityY);
      if (!event.canceled && projected > sheetHeight.get() / 3 && isGuarded.get()) {
        dragY.set(withSpring(0, { ...SNAP_BACK_SPRING, velocity: event.velocityY }));
        // Guarded (unsaved changes): it stays up while onClose asks, so the app steps back again too.
        sheetDepth.set(withSpring(1, SNAP_BACK_SPRING));
        scheduleOnRN(onClose);
      } else if (!event.canceled && projected > sheetHeight.get() / 3) {
        dragY.set(
          withTiming(sheetHeight.get(), { duration: 180, easing: EASE_OUT }, (finished) => {
            if (finished) {
              scheduleOnRN(onClose);
            }
          }),
        );
      } else {
        dragY.set(withSpring(0, { ...SNAP_BACK_SPRING, velocity: event.velocityY }));
        sheetDepth.set(withSpring(1, SNAP_BACK_SPRING));
      }
    },
  });
  const dropY = useSharedValue(drop);
  useEffect(() => {
    dropY.set(withTiming(drop, { duration: 280, easing: EASE_SHEET }));
  }, [drop, dropY]);
  const dragStyle = useAnimatedStyle(() => ({ transform: [{ translateY: dragY.get() + dropY.get() }] }));

  return (
    <View style={styles.sleepTimerBackdrop} accessibilityViewIsModal>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close"
        onPress={onClose}
        style={styles.sleepTimerBackdropPressable}
      />
      {/* The drag moves this wrapper, so it never fights the rise-in animation below. */}
      <Animated.View style={dragStyle}>
        <Animated.View
          ref={sheetRef}
          entering={SHEET_IN}
          onLayout={(event) => sheetHeight.set(event.nativeEvent.layout.height)}
          style={[
            styles.sleepTimerSheet,
            {
              borderRadius: CORNER,
              paddingBottom: bottomPadding + HIDDEN,
              maxHeight: height * 0.88 + HIDDEN,
              marginBottom: keyboardLift - HIDDEN,
            },
            tall && { height: height * 0.88 + HIDDEN },
            heightRatio !== undefined && { height: height * heightRatio + HIDDEN },
            bleed && styles.sheetBleed,
          ]}
        >
          <GestureDetector gesture={drag}>
            {bleed ? (
              <View style={styles.sheetBleedStrip}>
                <View style={[styles.sleepTimerHandle, { marginBottom: 0 }, handleOver && styles.sheetHandleOver]} />
              </View>
            ) : (
            <View>
              <View style={[styles.sleepTimerHandle, handleOver && styles.sheetHandleOver]} />
              {header ?? <View style={styles.sleepTimerHeading}>
                <View style={styles.sheetHeadingCopy}>
                  <Text style={styles.sleepTimerEyebrow}>{eyebrow}</Text>
                  <Text numberOfLines={1} style={styles.sleepTimerTitle}>
                    {title}
                  </Text>
                </View>
                {closeLabel ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={onClose}
                    style={[styles.sheetDone]}
                  >
                    <Text style={styles.sheetDoneText}>{closeLabel}</Text>
                  </Pressable>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                    onPress={onClose}
                    style={styles.sleepTimerClose}
                  >
                    <CloseIcon color="text" size={13} />
                  </Pressable>
                )}
              </View>}
            </View>
            )}
          </GestureDetector>
          {children}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/** One tappable row in a sheet: an icon, a label and an optional detail. */
export function SheetRow({
  icon,
  label,
  detail,
  onPress,
  danger = false,
  disabled = false,
}: {
  icon: ReactNode;
  label: string;
  detail?: string;
  onPress: () => void;
  danger?: boolean;
  /** Shown but not tappable, with `detail` saying why. */
  disabled?: boolean;
}) {
  const styles = useAppStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.sheetRow,
        pressed && styles.sortSheetOptionPressed,
        disabled && styles.prefRowDisabled,
      ]}
    >
      <View style={styles.sheetRowIcon}>{icon}</View>
      <Text style={[styles.sheetRowLabel, danger && styles.sheetRowDanger]}>{label}</Text>
      {detail ? <Text style={styles.sheetRowDetail}>{detail}</Text> : null}
    </Pressable>
  );
}
