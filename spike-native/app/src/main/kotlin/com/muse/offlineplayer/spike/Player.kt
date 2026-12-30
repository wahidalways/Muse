package com.muse.offlineplayer.spike

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.MarqueeSpacing
import androidx.compose.foundation.background
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.util.lerp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Where things are on this screen, in px: the closed mini player and the open player's cover, so the cover can fly between them. */
class Metrics(val width: Float, val height: Float, val top: Float, val bottom: Float, private val density: Float) {
    private fun dp(value: Float) = value * density

    val slabWidth = width - dp(28f)
    val slabTop = height - bottom - dp(10f + 68f + 56f)
    val miniCoverLeft = dp(14f + 9f)
    val miniCoverTop = slabTop + dp(8f)
    val miniCoverSize = dp(48f)

    // src/player/playerFrame.ts: as big as fits above the Sleeve's 502 dp of words and controls.
    val coverSize = min(width - dp(48f), max(dp(160f), min(min(width - dp(48f), dp(520f)), height - top - bottom - dp(502f))) + dp(24f))
    val coverLeft = (width - coverSize) / 2f
    val coverTop = top + dp(18f + HEADER_HEIGHT + 11f)
}

private const val HEADER_HEIGHT = 46f
private val EASE_OUT = CubicBezierEasing(0.23f, 1f, 0.32f, 1f)

/** The full player with Muse's Sleeve look. It stays built while closed, parked below the screen, so opening it draws at once. */
@Composable
fun FullPlayer(now: NowPlaying, sheet: PlayerSheet, metrics: Metrics, topInset: Dp, bottomInset: Dp) {
    val look = LocalLook.current
    val colours = remember(now.tone, look.dark) { sleeveColours(now.tone, look.dark) }
    val board = animateColorAsState(colours.board, tween(460), label = "board")
    Box(
        Modifier.fillMaxSize()
            .graphicsLayer {
                val p = sheet.progress.value
                transformOrigin = TransformOrigin(0.5f, 0f)
                if (p == 0f) {
                    translationY = size.height
                    alpha = 0f
                } else {
                    translationY = lerp(metrics.slabTop, 0f, p)
                    scaleX = lerp(metrics.slabWidth / size.width, 1f, p)
                    alpha = (p / 0.25f).coerceAtMost(1f)
                }
                shape = RoundedCornerShape(22.dp)
                clip = true
            }
            .drawBehind { drawRect(board.value) }
            .draggable(rememberDraggableState(sheet::dragBy), Orientation.Vertical, onDragStarted = { sheet.grab() }, onDragStopped = { sheet.release(it) }),
    ) {
        val song = now.song
        if (song != null) {
            SleeveBody(
                song, now, sheet, metrics, colours,
                Modifier.fillMaxSize()
                    .graphicsLayer { alpha = ((sheet.progress.value - 0.45f) / 0.5f).coerceIn(0f, 1f) }
                    .padding(start = 24.dp, end = 24.dp, top = topInset + 18.dp, bottom = bottomInset + 14.dp),
            )
        }
    }
}

@Composable
private fun SleeveBody(song: Song, now: NowPlaying, sheet: PlayerSheet, metrics: Metrics, colours: SleeveColours, modifier: Modifier) {
    val density = LocalDensity.current
    val ink = colours.ink
    val soft = ink.copy(alpha = 0.72f)
    val coverDp = with(density) { metrics.coverSize.toDp() }
    val widthDp = with(density) { metrics.width.toDp() }
    Column(modifier) {
        Row(Modifier.fillMaxWidth().height(HEADER_HEIGHT.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(44.dp).tap(sheet::close), contentAlignment = Alignment.CenterStart) { Icon(Glyph.ChevronDown, 24.dp, ink) }
            Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                Label("Playing from", 13.5f, soft, family = Newsreader, italic = true, line = 17f)
                Label("Library", 14f, ink, family = Archivo, weight = FontWeight.SemiBold, line = 18f)
            }
            Box(Modifier.size(44.dp), contentAlignment = Alignment.CenterEnd) { Icon(Glyph.More, 24.dp, ink) }
        }

        Box(Modifier.fillMaxWidth().height(coverDp + 22.dp), contentAlignment = Alignment.Center) {
            Box(Modifier.size(coverDp).shadow(26.dp, RoundedCornerShape(6.dp)).clip(RoundedCornerShape(6.dp)).background(colours.obiInk)) {
                // The flying cover lands here; this one shows only once it has.
                val art = now.art
                if (art != null) Picture(art, Modifier.fillMaxSize().graphicsLayer { alpha = if (sheet.progress.value < 1f) 0f else 1f })
                Obi(song, sheet, colours, coverDp)
            }
        }

        Spacer(Modifier.height(20.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            val scale = ((widthDp.value - 48f) / 342f).coerceIn(0.82f, 1.15f)
            val size = when {
                song.title.length <= 10 -> 38f
                song.title.length <= 14 -> 34f
                song.title.length <= 18 -> 30f
                else -> 28f
            } * scale
            Label(
                song.title, size, ink,
                Modifier.weight(1f).graphicsLayer { clip = true }
                    .basicMarquee(iterations = 1, initialDelayMillis = 2000, spacing = MarqueeSpacing(48.dp), velocity = (32f * size / 15f).dp),
                family = ArchivoWide, weight = FontWeight.SemiBold, line = size * 1.12f, spacing = -0.02f * size,
            )
            Box(Modifier.size(44.dp), contentAlignment = Alignment.CenterEnd) { Icon(Glyph.HeartOutline, 25.dp, ink) }
        }
        Spacer(Modifier.height(7.dp))
        Label(song.artist, 16.5f, ink, family = Archivo, weight = FontWeight.SemiBold, line = 22f)
        if (song.album.isNotEmpty()) Label(song.album, 18f, soft, family = Newsreader, italic = true, line = 22f)

        Spacer(Modifier.weight(3f))
        SeekBar(song, now, ink)
        Spacer(Modifier.height(10.dp))
        Transport(now, colours)
        Spacer(Modifier.height(40.dp)) // the volume slider's room; it is off by default in the Sleeve
        Spacer(Modifier.weight(1f))
        BottomBar(ink)
    }
}

/** The paper band down the cover's left edge with the file's format: the Sleeve's mark. It drops in after the player has opened. */
@Composable
private fun Obi(song: Song, sheet: PlayerSheet, colours: SleeveColours, cover: Dp) {
    val width = (cover * 0.132f).coerceIn(34.dp, 52.dp)
    val k = (width.value / 46f).coerceIn(0.8f, 1.1f)
    val drop = remember { Animatable(0f) }
    val open = sheet.wantsOpen
    LaunchedEffect(open, song.id) {
        if (open) {
            drop.snapTo(0f)
            drop.animateTo(1f, tween(260, delayMillis = 360, easing = EASE_OUT))
        } else {
            drop.snapTo(0f)
        }
    }
    Column(
        Modifier.width(width).fillMaxHeight().graphicsLayer { translationY = (drop.value - 1f) * size.height }.background(colours.obi),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        val lossless = song.format == "FLAC" || song.format == "WAV"
        Box(Modifier.fillMaxWidth().height((44f * k).dp).background(if (lossless) Color(0xFFC3121C) else colours.obiInk), contentAlignment = Alignment.Center) {
            Label(song.format, 15f * k, if (lossless) Color(0xFFF5F6F0) else colours.obi, family = ArchivoNarrow, weight = FontWeight.ExtraBold)
        }
        Spacer(Modifier.height(12.dp))
        Label(if (lossless) "Lossless" else "Compressed", 19f * k, colours.obiInk, Modifier.sideways(), family = Newsreader, italic = true)
        Spacer(Modifier.height(10.dp))
        Label(clock(song.durationMs), 12.5f * k, colours.obiInk, Modifier.sideways(), family = Archivo, weight = FontWeight.SemiBold, tabular = true)
    }
}

/** Text that reads top to bottom, taking a column's room. */
private fun Modifier.sideways() = layout { measurable, _ ->
    val placeable = measurable.measure(Constraints())
    layout(placeable.height, placeable.width) {
        placeable.place((placeable.height - placeable.width) / 2, (placeable.width - placeable.height) / 2)
    }
}.rotate(90f)

/** The Sleeve's "Straight" seek bar: a hairline with minute ticks, a thicker played part and a small upright knob. */
@Composable
private fun SeekBar(song: Song, now: NowPlaying, ink: Color) {
    var scrub by remember { mutableFloatStateOf(-1f) }
    var width by remember { mutableIntStateOf(1) }
    // Whole pixels: the bar redraws when the knob really moves, not four times a second.
    val knob by remember { derivedStateOf { ((if (scrub >= 0f) scrub else now.fraction) * width).roundToInt() } }
    val seconds by remember { derivedStateOf { now.positionMs / 1000 } }
    val soft = ink.copy(alpha = 0.72f)
    Column(Modifier.fillMaxWidth().height(75.dp)) {
        Box(
            Modifier.fillMaxWidth().weight(1f).onSizeChanged { width = it.width }
                .pointerInput(Unit) { detectTapGestures { now.seekTo(it.x / size.width) } }
                .pointerInput(Unit) {
                    detectHorizontalDragGestures(
                        onDragStart = { scrub = it.x / size.width },
                        onDragEnd = { now.seekTo(scrub); scrub = -1f },
                        onDragCancel = { scrub = -1f },
                    ) { change, _ -> scrub = (change.position.x / size.width).coerceIn(0f, 1f) }
                }
                .graphicsLayer { clip = true }
                .drawBehind {
                    val middle = size.height / 2f
                    val x = knob.toFloat()
                    drawRect(ink, Offset(0f, middle - 0.5.dp.toPx()), Size(size.width, 1.dp.toPx()), alpha = 0.3f)
                    val minutes = (song.durationMs / 60_000).toInt()
                    val every = if (minutes > 24) 5 else 1
                    if (minutes / every in 1..24) {
                        for (minute in every..minutes step every) {
                            drawRect(ink, Offset(size.width * minute * 60_000f / song.durationMs, middle - 5.dp.toPx()), Size(1.dp.toPx(), 5.dp.toPx()), alpha = 0.4f)
                        }
                    }
                    drawRect(ink, Offset(0f, middle - 1.5.dp.toPx()), Size(x, 3.dp.toPx()))
                    val tall = (if (scrub >= 0f) 26.dp else 20.dp).toPx()
                    drawRoundRect(ink, Offset(x - 1.5.dp.toPx(), middle - tall / 2f), Size(3.dp.toPx(), tall), CornerRadius(2.dp.toPx()))
                },
        )
        Row(Modifier.fillMaxWidth()) {
            Label(clock(seconds * 1000), 12.5f, soft, tabular = true, line = 16f)
            Spacer(Modifier.weight(1f))
            Label(clock(song.durationMs), 12.5f, soft, tabular = true, line = 16f)
        }
    }
}

@Composable
private fun Transport(now: NowPlaying, colours: SleeveColours) {
    val look = LocalLook.current
    val ink = colours.ink
    Row(Modifier.fillMaxWidth().height(80.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(52.dp), contentAlignment = Alignment.Center) { Icon(Glyph.Shuffle, 25.dp, ink.copy(alpha = 0.5f)) }
        Box(Modifier.size(52.dp).tap(now::previous), contentAlignment = Alignment.Center) { Icon(Glyph.SkipBack, 31.dp, ink) }
        Box(Modifier.size(74.dp).background(look.accent, RoundedCornerShape(17.dp)).tap(now::toggle), contentAlignment = Alignment.Center) {
            Icon(if (now.playing) Glyph.Pause else Glyph.Play, 30.dp, look.onAccent)
        }
        Box(Modifier.size(52.dp).tap(now::next), contentAlignment = Alignment.Center) { Icon(Glyph.SkipForward, 31.dp, ink) }
        Box(Modifier.size(52.dp), contentAlignment = Alignment.Center) { Icon(Glyph.Repeat, 25.dp, ink.copy(alpha = 0.5f)) }
    }
}

/** Lyrics, speed, sleep timer and Up next. Drawn as in Muse; they open nothing in this test. */
@Composable
private fun BottomBar(ink: Color) {
    Row(Modifier.fillMaxWidth().height(56.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        Pill(Glyph.Lyrics, "Lyrics", ink, ring = false)
        Pill(null, "1×", ink, ring = true)
        Pill(Glyph.Moon, "Sleep", ink, ring = false)
        Pill(Glyph.List, "Up next", ink, ring = false)
    }
}

@Composable
private fun Pill(glyph: Int?, word: String, ink: Color, ring: Boolean) {
    Row(
        Modifier.height(38.dp).then(if (ring) Modifier.border(1.dp, ink.copy(alpha = 0.36f), RoundedCornerShape(19.dp)) else Modifier).padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (glyph != null) {
            Icon(glyph, 19.dp, ink)
            Spacer(Modifier.width(6.dp))
        }
        Label(word, 13.5f, ink, family = Archivo, weight = FontWeight.SemiBold)
    }
}

/** The cover on its way between the mini player and the open player: a straight line and a scale, drawn above everything. */
@Composable
fun FlyingCover(now: NowPlaying, sheet: PlayerSheet, metrics: Metrics) {
    val art = now.art ?: return
    val size = with(LocalDensity.current) { metrics.coverSize.toDp() }
    Picture(
        art,
        Modifier.size(size).graphicsLayer {
            val p = sheet.progress.value
            alpha = if (p > 0f && p < 1f) 1f else 0f
            val scale = lerp(metrics.miniCoverSize / metrics.coverSize, 1f, p)
            transformOrigin = TransformOrigin(0f, 0f)
            scaleX = scale
            scaleY = scale
            translationX = lerp(metrics.miniCoverLeft, metrics.coverLeft, p)
            translationY = lerp(metrics.miniCoverTop, metrics.coverTop, p)
            // 12 dp round on the small cover, 6 dp on the big one, as seen on screen.
            shape = RoundedCornerShape(lerp(12f, 6f, p).dp.toPx() / scale)
            clip = true
        },
    )
}
