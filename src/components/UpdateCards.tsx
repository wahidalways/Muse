import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { Image, Text, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import Animated, {
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { BrandMark } from './Brand';
import { MuseArtView, museArt } from './MuseArt';
import { Pressable } from './Pressable';
import { EASE_OUT } from '../motion/motion';
import { usePreferences, type ArtSet } from '../settings/preferences';
import type { Card } from '../settings/updateCards';
import type { CardAction } from '../settings/updates';
import { useAppStyles } from '../theme/styles';

/** The cover's facts in Update available: "1.5 → 2.1", "Out 14 Dec", and the preview's note. */
export type CoverFacts = { from: string; to: string; out: string | null; preview: boolean };

/** Fetches the pictures of cards[from] and cards[from + 1]; the sheet never waits on them. */
export function prefetchCards(cards: Card[], from: number) {
  for (const card of cards.slice(from, from + 2)) {
    if (card.picture) {
      void Image.prefetch(card.picture).catch(() => undefined);
    }
  }
}

/**
 * The update sheet's cards: one idea each, a 4:3 picture and two lines. Swipe, tap the
 * picture (the left third goes back), or tap a dot. While swiping, each card's words lag
 * a little behind it and fade, all on the UI thread.
 */
export function UpdateCards({
  cards,
  version,
  index,
  onIndexChange,
  onPastEnd,
  onAction,
  facts,
  total,
  onSeeAll,
  settle,
}: {
  cards: Card[];
  /** Short version, drawn large on a cover without a picture. */
  version: string;
  index: number;
  onIndexChange: (index: number) => void;
  /** Tap forward on the last card: the sheet scrolls to the log. */
  onPastEnd: () => void;
  onAction: (action: CardAction) => void;
  facts: CoverFacts | null;
  total: number;
  onSeeAll: () => void;
  /** The one settle on opening (first card's picture). */
  settle: boolean;
}) {
  const styles = useAppStyles();
  const { artSet } = usePreferences();
  const reduced = useReducedMotion();
  const window = useWindowDimensions();
  const [width, setWidth] = useState(window.width);
  const pagerRef = useAnimatedRef<Animated.ScrollView>();
  const scrollX = useSharedValue(0);
  const pageWidth = useSharedValue(width);
  const page = useSharedValue(index);

  // The dots follow the card past half way, so JS hears of a swipe once per card, not per frame.
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollX.set(event.contentOffset.x);
    const at = Math.round(event.contentOffset.x / Math.max(1, pageWidth.get()));
    if (at !== page.get()) {
      page.set(at);
      scheduleOnRN(onIndexChange, at);
    }
  });

  // A dot, a tap or Next moved the index: bring that card in.
  useEffect(() => {
    if (index !== page.get()) {
      page.set(index);
      pagerRef.current?.scrollTo({ x: index * width, animated: !reduced });
    }
  }, [index, width, reduced, page, pagerRef]);

  useEffect(() => {
    prefetchCards(cards, index + 1);
  }, [cards, index]);

  const tap = (i: number) => (event: GestureResponderEvent) => {
    if (event.nativeEvent.locationX < width / 3) {
      if (i > 0) {
        onIndexChange(i - 1);
      }
    } else if (i < cards.length - 1) {
      onIndexChange(i + 1);
    } else {
      onPastEnd();
    }
  };
  const step = (by: number) => onIndexChange(Math.max(0, Math.min(cards.length - 1, index + by)));

  return (
    <View>
      <Animated.ScrollView
        ref={pagerRef}
        horizontal
        pagingEnabled
        overScrollMode="never"
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onScroll}
        onLayout={(event) => {
          const next = event.nativeEvent.layout.width;
          if (next > 0 && next !== width) {
            setWidth(next);
            pageWidth.set(next);
            pagerRef.current?.scrollTo({ x: page.get() * next, animated: false });
          }
        }}
      >
        {cards.map((card, i) => (
          <CardPage
            key={`${i}:${card.title}`}
            card={card}
            i={i}
            count={cards.length}
            width={width}
            scrollX={scrollX}
            reduced={reduced}
            settle={settle && i === 0}
            version={version}
            facts={card.cover ? facts : null}
            artSet={artSet}
            onTap={tap(i)}
            onStep={step}
            onAction={onAction}
          />
        ))}
      </Animated.ScrollView>
      <View style={styles.updatePagerRow}>
        {cards.length > 1 && (
          <View style={styles.updateDots}>
            {cards.map((card, i) => (
              <Pressable
                key={`${i}:${card.title}`}
                feedback="none"
                accessibilityRole="button"
                accessibilityLabel={`Card ${i + 1}`}
                accessibilityState={{ selected: i === index }}
                hitSlop={{ top: 18, bottom: 18, left: 3, right: 3 }}
                onPress={() => onIndexChange(i)}
              >
                <View style={[styles.updatePagerDot, i === index && styles.updatePagerDotOn]} />
              </Pressable>
            ))}
          </View>
        )}
        {total > 0 && (
          <Pressable accessibilityRole="button" onPress={onSeeAll} style={styles.updateSeeAll}>
            <Text style={styles.updateSeeAllText}>See all {total} changes</Text>
            <Ionicons accessible={false} name="chevron-down" size={16} style={styles.updateCardFactGlyph} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

function CardPage({
  card,
  i,
  count,
  width,
  scrollX,
  reduced,
  settle,
  version,
  facts,
  artSet,
  onTap,
  onStep,
  onAction,
}: {
  card: Card;
  i: number;
  count: number;
  width: number;
  scrollX: SharedValue<number>;
  reduced: boolean;
  settle: boolean;
  version: string;
  facts: CoverFacts | null;
  artSet: ArtSet;
  onTap: (event: GestureResponderEvent) => void;
  onStep: (by: number) => void;
  onAction: (action: CardAction) => void;
}) {
  const styles = useAppStyles();
  // Depth: the words travel a little further than their card and fade by 0.7 of a page.
  const depth = useAnimatedStyle(() => {
    const offset = reduced ? 0 : scrollX.get() / Math.max(1, width) - i;
    return {
      opacity: Math.max(0, 1 - Math.abs(offset) * 1.4),
      transform: [{ translateX: -offset * width * 0.22 }],
    };
  });
  const scale = useSharedValue(settle && !reduced ? 1.07 : 1);
  useEffect(() => {
    if (scale.get() !== 1) {
      scale.set(withTiming(1, { duration: 800, easing: EASE_OUT }));
    }
  }, [scale]);
  const settleStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const factsLabel = facts
    ? [`Version ${facts.from} to ${facts.to}`, facts.out && `Out ${facts.out}`, facts.preview && 'Preview, nothing is saved']
        .filter(Boolean)
        .join(', ')
    : '';

  return (
    <View style={{ width }}>
      {/* Tap zones are extra, for sighted people; screen readers step with the card's actions. */}
      <Pressable
        feedback="none"
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        onPress={onTap}
        style={[styles.updateCardPicture, { width, height: width * 0.75 }]}
      >
        <Animated.View style={[styles.updateCardFill, styles.updateCardPicture, settleStyle]}>
          <CardPicture card={card} width={width} version={version} from={facts?.from ?? null} artSet={artSet} />
        </Animated.View>
      </Pressable>
      <Animated.View style={[styles.updateCardBody, depth]}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`${i + 1} of ${count}, ${card.title}, ${card.text}`}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) => onStep(event.nativeEvent.actionName === 'increment' ? 1 : -1)}
        >
          <Text numberOfLines={1} style={styles.updateCardTitle}>
            {card.title}
          </Text>
          <Text numberOfLines={2} style={styles.updateCardText}>
            {card.text}
          </Text>
        </View>
        {facts && (
          <View style={styles.updateCardFacts} accessible accessibilityLabel={factsLabel}>
            <View style={styles.updateCardFact}>
              <Text style={styles.updateCardFactText}>{facts.from}</Text>
              <Ionicons name="arrow-forward" size={13} style={styles.updateCardFactGlyph} />
              <Text style={styles.updateCardFactText}>{facts.to}</Text>
            </View>
            {facts.out && (
              <View style={styles.updateCardFact}>
                <Ionicons name="calendar-clear-outline" size={14} style={styles.updateMutedGlyph} />
                <Text style={styles.updateCardFactText}>Out {facts.out}</Text>
              </View>
            )}
            {facts.preview && <Text style={styles.updateCardFactText}>Preview, nothing is saved</Text>}
          </View>
        )}
        {card.action === 'try-players' && (
          <Pressable accessibilityRole="button" onPress={() => onAction('try-players')} style={styles.updateCardTry}>
            <Ionicons accessible={false} name="expand" size={16} style={styles.updateCardFactGlyph} />
            <Text style={styles.updateCardTryText}>Try the new players</Text>
          </Pressable>
        )}
      </Animated.View>
    </View>
  );
}

/** The release's picture fading in over the accent surface; Muse art when it has none or it fails. */
function CardPicture({
  card,
  width,
  version,
  from,
  artSet,
}: {
  card: Card;
  width: number;
  version: string;
  from: string | null;
  artSet: ArtSet;
}) {
  const styles = useAppStyles();
  const [failed, setFailed] = useState(false);
  const shown = useSharedValue(0);
  const fade = useAnimatedStyle(() => ({ opacity: shown.get() }));
  if (card.picture && !failed) {
    return (
      <>
        <View style={styles.updateCardMark}>
          <BrandMark withName={false} size={40} />
        </View>
        <Animated.Image
          source={{ uri: card.picture }}
          resizeMode="cover"
          onLoad={() => shown.set(withTiming(1, { duration: 180 }))}
          onError={() => setFailed(true)}
          style={[styles.updateCardFill, fade]}
        />
      </>
    );
  }
  if (card.cover) {
    return (
      <View style={{ alignItems: 'center' }}>
        <BrandMark withName={false} size={30} />
        <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={styles.updateCardVersion}>
          {version}
        </Text>
        {from && (
          <View style={styles.updateCardFact}>
            <Text style={styles.updateCardFrom}>{from}</Text>
            <Ionicons name="arrow-forward" size={14} style={styles.updateMutedGlyph} />
            <Text style={styles.updateCardFrom}>{version}</Text>
          </View>
        )}
      </View>
    );
  }
  return (
    <View style={styles.updateCardFill}>
      <MuseArtView art={museArt(card.title, artSet)} size={width} />
    </View>
  );
}
