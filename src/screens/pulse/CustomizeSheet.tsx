import { useContext } from 'react';
import { Text, View } from 'react-native';
import { Pressable } from '../../components/Pressable';
// The gesture library's ScrollView lets a handle's drag win over scrolling the list.
import { GestureDetector, ScrollView, usePanGesture } from 'react-native-gesture-handler';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Sheet } from '../../components/Sheet';
import type { WeekStart } from '../../history/stats';
import { groupBoard, WIDGETS, type BoardItem, type WidgetSize } from '../../settings/pulseBoard';
import { resetBoard, setBoard, setWeekStart, usePulse } from '../../settings/pulse';
import { hapticSelection } from '../../utils/haptics';
import { useAppStyles } from '../../theme/styles';
import { EASE_OUT } from '../../motion/motion';
import { accentOption, ThemeContext } from '../../theme/theme';

/** Every row is this tall (name over its size chips), so a drag can work out the target row from distance alone. */
const ROW_HEIGHT = 72;
/** Row words stop growing with the phone's text size here, so they keep inside the fixed row. */
const ROW_SCALE = 1.3;
/** Drags are in one section: a row's key is section * SECTION + its place there. */
const SECTION = 100;
const SLIDE = { duration: 180, easing: EASE_OUT };

export const WEEK_STARTS: { id: string; label: string }[] = [
  { id: '6', label: 'Saturday' },
  { id: '0', label: 'Sunday' },
  { id: '1', label: 'Monday' },
];

/**
 * Customize Home, laid out like Home: each section opens with its ink rule
 * and title, rows are parted by hairlines. A row is the handle, the name with
 * its size chips under it, and the switch. Week starts on comes first, on its
 * own ruled row, so it is found without scrolling past every part.
 */
export function CustomizeSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const styles = useAppStyles();
  const { board, weekStart } = usePulse();
  const sections = groupBoard(board);
  // The row being dragged (-1 for none), where it started and where it would land, as section keys.
  const dragging = useSharedValue(-1);
  const target = useSharedValue(-1);
  const offset = useSharedValue(0);

  const update = (id: BoardItem['id'], change: Partial<BoardItem>) =>
    setBoard(board.map((item) => (item.id === id ? { ...item, ...change } : item)));
  const move = (from: number, to: number) => {
    const section = Math.floor(from / SECTION);
    if (from !== to && from >= 0 && Math.floor(to / SECTION) === section) {
      const lists = sections.map(({ items }) => [...items]);
      const list = lists[section];
      list.splice(to % SECTION, 0, ...list.splice(from % SECTION, 1));
      setBoard(lists.flat());
    }
    dragging.set(-1);
    target.set(-1);
    offset.set(0);
  };

  return (
    <Sheet visible={visible} eyebrow="Home" title="Customize Home" onClose={onClose} tall>
      <ScrollView showsVerticalScrollIndicator={false}>
        <Text style={styles.lnMeta}>Turn parts on or off, pick a size, drag to reorder within a section.</Text>
        <View style={[styles.pulseEditWeek, styles.pulseEditWeekTop]}>
          <Text maxFontSizeMultiplier={ROW_SCALE} style={styles.pulseEditName}>
            Week starts on
          </Text>
          <View style={styles.pulseSize} accessibilityRole="radiogroup" accessibilityLabel="Week starts on">
            {WEEK_STARTS.map((day) => (
              <Chip
                key={day.id}
                label={day.label.slice(0, 3)}
                spoken={day.label}
                hint="Sets This week and when your recap arrives"
                on={String(weekStart) === day.id}
                onPress={() => setWeekStart(Number(day.id) as WeekStart)}
              />
            ))}
          </View>
        </View>
        {sections.map(({ group, items }, section) => (
          <View key={group.id} style={styles.pulseEditSection}>
            <View style={styles.lnSectionRule} />
            <Text accessibilityRole="header" style={[styles.lnHead, styles.pulseEditHead]}>
              {group.title ?? 'Music'}
            </Text>
            {items.map((item, index) => (
              <EditRow
                key={item.id}
                item={item}
                index={section * SECTION + index}
                first={section * SECTION}
                count={items.length}
                dragging={dragging}
                target={target}
                offset={offset}
                onMove={move}
                onToggle={() => update(item.id, { on: !item.on })}
                onSize={(size) => update(item.id, { size })}
              />
            ))}
          </View>
        ))}
        <Pressable
          accessibilityRole="button"
          onPress={resetBoard}
          style={({ pressed }) => [styles.lnButtonLine, { marginTop: 28, paddingLeft: 22 }, pressed && { opacity: 0.7 }]}
        >
          <Text style={styles.lnButtonLineText}>Reset to default</Text>
        </Pressable>
      </ScrollView>
    </Sheet>
  );
}

/** A size or day choice: a hairline pill, the soft accent when picked. */
function Chip({ label, spoken, hint, on, onPress }: { label: string; spoken?: string; hint?: string; on: boolean; onPress: () => void }) {
  const styles = useAppStyles();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={spoken ?? label}
      accessibilityHint={hint}
      accessibilityState={{ checked: on }}
      onPress={() => {
        if (!on) {
          hapticSelection();
          onPress();
        }
      }}
      // Taller to the touch than it looks.
      hitSlop={{ top: 9, bottom: 9, left: 3, right: 3 }}
      style={[styles.pulseSizeOption, on && styles.pulseSizeOptionOn]}
    >
      <Text maxFontSizeMultiplier={ROW_SCALE} style={[styles.pulseSizeText, on && styles.pulseSizeTextOn]}>
        {label}
      </Text>
    </Pressable>
  );
}

function EditRow({
  item,
  index,
  first,
  count,
  dragging,
  target,
  offset,
  onMove,
  onToggle,
  onSize,
}: {
  item: BoardItem;
  /** The row's key: its section * SECTION + its place in the section. */
  index: number;
  /** The section's first key; drags stay between first and first + count - 1. */
  first: number;
  count: number;
  dragging: SharedValue<number>;
  target: SharedValue<number>;
  offset: SharedValue<number>;
  onMove: (from: number, to: number) => void;
  onToggle: () => void;
  onSize: (size: WidgetSize) => void;
}) {
  const styles = useAppStyles();
  const { accent } = useContext(ThemeContext);
  const widget = WIDGETS.find((candidate) => candidate.id === item.id)!;
  // The lifted row sits on the accent's soft surface, so the rows it passes stay readable under it;
  // its hairline hides while it is lifted.
  const lifted = String(styles.lnSoftRow.backgroundColor);
  const line = String(styles.pulseEditRowRuled.borderColor);

  const drag = usePanGesture({
    onBegin: () => {
      'worklet';
      dragging.set(index);
      target.set(index);
      scheduleOnRN(hapticSelection);
    },
    onUpdate: (event) => {
      'worklet';
      offset.set(event.translationY);
      const next = Math.max(first, Math.min(first + count - 1, Math.round(index + event.translationY / ROW_HEIGHT)));
      if (next !== target.get()) {
        target.set(next);
        scheduleOnRN(hapticSelection);
      }
    },
    onFinalize: () => {
      'worklet';
      // The rows already sit where they will land, so saving the order doesn't move them.
      scheduleOnRN(onMove, dragging.get(), target.get());
    },
  });

  // The dragged row follows the finger; the rows it passes step aside.
  const rowStyle = useAnimatedStyle(() => {
    const from = dragging.get();
    const to = target.get();
    if (from === index) {
      return {
        transform: [{ translateY: offset.get() }, { scale: 1.02 }],
        zIndex: 2,
        elevation: 6,
        backgroundColor: lifted,
        borderRadius: 12,
        borderColor: 'transparent',
      };
    }
    let shift = 0;
    // Rows of another section never step aside.
    if (from < first || from >= first + count) {
      return { transform: [{ translateY: 0 }, { scale: 1 }], zIndex: 0, elevation: 0, backgroundColor: 'transparent', borderRadius: 0, borderColor: line };
    }
    if (from >= 0 && from < to && index > from && index <= to) {
      shift = -ROW_HEIGHT;
    } else if (from >= 0 && from > to && index >= to && index < from) {
      shift = ROW_HEIGHT;
    }
    return {
      transform: [{ translateY: withTiming(shift, SLIDE) }, { scale: 1 }],
      zIndex: 0,
      elevation: 0,
      backgroundColor: 'transparent',
      borderRadius: 0,
      borderColor: line,
    };
  });

  const sizeLabel = widget.sizes[0] === 'wide' ? 'Wide only' : 'Square only';
  return (
    <Animated.View style={[styles.pulseEditRow, { height: ROW_HEIGHT }, index !== first && styles.pulseEditRowRuled, rowStyle]}>
      <GestureDetector gesture={drag}>
        <View style={styles.pulseEditHandle} accessibilityLabel={`Drag to move ${widget.name}`}>
          <Ionicons accessible={false} name="reorder-three" size={22} color={String(styles.pulseEditNote.color)} />
        </View>
      </GestureDetector>
      <View style={styles.pulseEditMain}>
        <Text numberOfLines={1} maxFontSizeMultiplier={ROW_SCALE} style={[styles.pulseEditName, !item.on && styles.pulseEditNameOff]}>
          {widget.name}
        </Text>
        {widget.sizes.length > 1 ? (
          <View style={styles.pulseSize} accessibilityRole="radiogroup" accessibilityLabel={`${widget.name} size`}>
            {(['square', 'wide'] as const).map((size) => (
              <Chip key={size} label={size === 'square' ? 'Square' : 'Wide'} on={item.size === size} onPress={() => onSize(size)} />
            ))}
          </View>
        ) : (
          <Text numberOfLines={1} maxFontSizeMultiplier={ROW_SCALE} style={styles.pulseEditNote}>
            {widget.note ? `${sizeLabel} · ${widget.note}` : sizeLabel}
          </Text>
        )}
      </View>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={`Show ${widget.name}`}
        accessibilityState={{ checked: item.on }}
        hitSlop={8}
        onPress={() => {
          hapticSelection();
          onToggle();
        }}
        style={[styles.prefSwitchTrack, item.on && { backgroundColor: accentOption(accent).swatch }]}
      >
        <View style={[styles.prefSwitchThumb, item.on && { transform: [{ translateX: 20 }] }]} />
      </Pressable>
    </Animated.View>
  );
}
