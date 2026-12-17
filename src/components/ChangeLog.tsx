import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, type ComponentRef } from 'react';
import { AccessibilityInfo, ScrollView, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { Pressable } from './Pressable';
import type { LogGroup } from '../settings/updateCards';
import { useAppStyles } from '../theme/styles';

/** The sticky tab row's height (its top padding included): a tapped group lands just under it. */
export const TABS_HEIGHT = 56;

export function LogHead({ version, total }: { version: string; total: number }) {
  const styles = useAppStyles();
  return (
    <View style={styles.updateLogHead}>
      <Text accessibilityRole="header" style={styles.updateLogTitle}>
        What&apos;s in {version}
      </Text>
      <Text style={styles.updateLogCount}>{total === 1 ? '1 change' : `${total} changes`}</Text>
    </View>
  );
}

/** The groups as quiet tabs; the one being read is lit. Render only with two groups or more. */
export function LogTabs({ groups, active, onTab }: { groups: LogGroup[]; active: number; onTab: (index: number) => void }) {
  const styles = useAppStyles();
  const reduced = useReducedMotion();
  const rowRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const lefts = useRef<number[]>([]);
  // The row slides sideways to keep the lit tab in view.
  useEffect(() => {
    rowRef.current?.scrollTo({ x: Math.max(0, (lefts.current[active] ?? 0) - 24), animated: !reduced });
  }, [active, reduced]);
  return (
    <View style={styles.updateLogTabs}>
      <ScrollView ref={rowRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.updateLogTabsRow}>
        {groups.map((group, index) => (
          <Tab
            key={`${index}:${group.title}`}
            title={group.title ?? ''}
            on={index === active}
            reduced={reduced}
            onLayout={(x) => {
              lefts.current[index] = x;
            }}
            onPress={() => {
              onTab(index);
              AccessibilityInfo.announceForAccessibility(group.title ?? '');
            }}
          />
        ))}
      </ScrollView>
    </View>
  );
}

function Tab({
  title,
  on,
  reduced,
  onLayout,
  onPress,
}: {
  title: string;
  on: boolean;
  reduced: boolean;
  onLayout: (x: number) => void;
  onPress: () => void;
}) {
  const styles = useAppStyles();
  const line = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    line.set(withTiming(on ? 1 : 0, { duration: reduced ? 0 : 240 }));
  }, [on, reduced, line]);
  const lineStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: line.get() }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onLayout={(event) => onLayout(event.nativeEvent.layout.x)}
      onPress={onPress}
      style={styles.updateLogTab}
    >
      <Text style={[styles.updateLogTabText, on && styles.updateLogTabTextOn]}>{title}</Text>
      <Animated.View style={[styles.updateLogTabLine, lineStyle]} />
    </Pressable>
  );
}

/** Every change as its name, then its detail under it. Reports each group's top, relative to this block. */
export function LogGroups({ groups, onTops }: { groups: LogGroup[]; onTops: (tops: number[]) => void }) {
  const styles = useAppStyles();
  const tops = useRef<number[]>([]);
  return (
    <View style={styles.updateLogGroups}>
      {groups.map((group, index) => (
        <View
          key={`${index}:${group.title}`}
          style={styles.updateLogGroup}
          onLayout={(event) => {
            tops.current[index] = event.nativeEvent.layout.y;
            if (groups.every((_, at) => tops.current[at] !== undefined)) {
              onTops(tops.current.slice(0, groups.length));
            }
          }}
        >
          {group.title !== null && (
            <View style={styles.updateLogGroupHead}>
              <Text accessibilityRole="header" style={styles.updateLogGroupTitle}>
                {group.title}
              </Text>
              <Text style={styles.updateLogGroupCount}>{group.changes.length}</Text>
            </View>
          )}
          {group.changes.map((change, at) => (
            <View key={at} accessible>
              <Text style={styles.updateLogName}>{change.name}</Text>
              {change.detail && <Text style={styles.updateLogDetail}>{change.detail}</Text>}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

export function LogEnd({ onGitHub }: { onGitHub: () => void }) {
  const styles = useAppStyles();
  return (
    <Pressable accessibilityRole="link" onPress={onGitHub} style={styles.updateLogEnd}>
      <Ionicons accessible={false} name="logo-github" size={16} style={styles.updateMutedGlyph} />
      <Text style={styles.updateLogEndText}>The full release on GitHub</Text>
    </Pressable>
  );
}
