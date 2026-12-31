package com.muse.bench.sheet

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.util.lerp
import com.muse.bench.Archivo
import com.muse.bench.ArchivoWide
import com.muse.bench.DarkLook
import com.muse.bench.Glyph
import com.muse.bench.Ionicons
import com.muse.bench.LightLook
import com.muse.bench.Look
import com.muse.ui.hot.CoverSource
import com.muse.ui.hot.NowShowing
import com.muse.ui.hot.PlayerSheetArgs
import com.muse.ui.hot.PlayerSheetDrawer
import com.muse.ui.hot.SeekBarArgs
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

private const val GLYPH_SHUFFLE = 0xf583
private const val GLYPH_REPEAT = 0xf52f

private val SIDE = 24.dp
private val MINI_HEIGHT = 64.dp
private val MINI_SIDE = 12.dp
private val MINI_COVER = 44.dp
private val MINI_CORNER = 10.dp
private val COVER_CORNER = 12.dp
private val END_SPACE = 24.dp
// What the open sheet needs under its cover, besides the phone's own bar.
private val CONTROLS = 250.dp
private val WORDS = 70.sp
private const val TOP_SHARE = 0.15f // banners sit there, so nothing to touch does

private const val SONG_CHANGE_MS = 300
private const val SHEET_SHOWN_BY = 0.25f // of the way up
private const val COVER_SHOWN_BY = 0.2f
private const val WORDS_FROM = 0.45f
private const val WORDS_TAKE = 0.5f
private const val PASS = 0.3f // Muse's rule: a drag and its throw must pass this share of the way
private const val THROW_S = 0.499f

/** Candidate `compose`: the spike's player without its blur. Moving parts read their place in their layers only. */
object ComposeSheet : PlayerSheetDrawer {
    @Composable
    override fun Draw(args: PlayerSheetArgs, modifier: Modifier) {
        val look = if (isSystemInDarkTheme()) DarkLook else LightLook
        val density = LocalDensity.current
        val screen = LocalWindowInfo.current.containerSize
        val top = WindowInsets.statusBars.getTop(density)
        val navigation = WindowInsets.navigationBars.getBottom(density)
        val metrics = remember(screen, top, navigation, args.bottomSpacePx, density) { Metrics(screen, top, navigation, args.bottomSpacePx, density) }
        val scope = rememberCoroutineScope()
        val sheet = remember { SheetMotion(scope) }
        sheet.travel = metrics.miniTop
        val songs = remember { SongMotion(args.now, scope) }
        LaunchedEffect(args.now) { songs.show(args.now, slide = sheet.open) }

        BackHandler(sheet.open) { sheet.settle(false) }
        Box(modifier) {
            Mini(args, sheet, look, Modifier.offset { IntOffset(0, metrics.miniTop.roundToInt()) })
            Player(args, sheet, songs, metrics, look)
            Covers(args.covers, sheet, songs, metrics, look)
        }
    }
}

/** Where the cover is when closed and when open, in px. */
private class Metrics(screen: IntSize, top: Int, navigation: Int, bottomSpace: Int, density: Density) {
    private val dp = density.density
    val width = screen.width.toFloat()
    val miniTop = screen.height - bottomSpace - MINI_HEIGHT.value * dp
    val miniCover = MINI_COVER.value * dp
    val miniLeft = MINI_SIDE.value * dp
    val miniCoverTop = miniTop + (MINI_HEIGHT - MINI_COVER).value * dp / 2f
    val coverTop = max(top + SIDE.value * dp, screen.height * TOP_SHARE)
    private val under = navigation + CONTROLS.value * dp + with(density) { WORDS.toPx() }
    val cover = max(min(width - 2f * SIDE.value * dp, screen.height - coverTop - under), 120f * dp).roundToInt()
    val coverLeft = (width - cover) / 2f
}

/** The sheet's place between closed (0) and open (1). */
private class SheetMotion(private val scope: CoroutineScope) {
    val progress = Animatable(0f).apply { updateBounds(0f, 1f) }
    var travel = 1f // px

    /** Where it is, or is going. */
    var open by mutableStateOf(false)
        private set

    fun settle(open: Boolean, velocity: Float = 0f) {
        this.open = open
        // Critically damped and settled in about 360 ms, like Muse's spring.
        // It ends within a pixel of its place: the usual threshold would jump the last 1% of the screen.
        scope.launch { progress.animateTo(if (open) 1f else 0f, spring(stiffness = 400f, visibilityThreshold = 0.0005f), velocity) }
    }

    /** [dy] px, down is positive. */
    fun dragBy(dy: Float) {
        scope.launch { progress.snapTo((progress.value - dy / travel).coerceIn(0f, 1f)) }
    }

    /** [velocity] px/s, down is positive. */
    fun release(velocity: Float) {
        val thrown = progress.value - velocity * THROW_S / travel
        settle(if (open) thrown > 1f - PASS else thrown > PASS, -velocity / travel)
    }
}

@Composable
private fun Modifier.dragsSheet(sheet: SheetMotion) =
    draggable(rememberDraggableState(sheet::dragBy), Orientation.Vertical, onDragStopped = { sheet.release(it) })

private class Slot(val index: Int, val now: NowShowing)

/**
 * The songs side by side, and the place on that line the screen shows. At rest there is one song; during a change
 * there are more, and a change on top of a change goes on from where the last one was.
 */
private class SongMotion(first: NowShowing, private val scope: CoroutineScope) {
    val position = Animatable(0f)
    var slots by mutableStateOf(listOf(Slot(0, first)))
        private set
    private var target = 0
    private var step = 1

    fun show(now: NowShowing, slide: Boolean) {
        val same = slots.any { it.index == target && it.now.id == now.id }
        if (!same) target += step
        step = 1
        slots = (slots.filter { it.index != target } + Slot(target, now)).sortedBy { it.index }
        if (!same) settle(slide)
    }

    /** Remembers which side the next song comes from, then asks for it. */
    fun change(step: Int, ask: () -> Unit) {
        this.step = step
        ask()
    }

    /** [share] of the screen's width, right is positive. */
    fun dragBy(share: Float) {
        scope.launch { position.snapTo((position.value - share).coerceIn(target - 1f, target + 1f)) }
    }

    /** A finger let go. The new song arrives a frame or two later; when none does, the cover goes back. */
    fun release() {
        scope.launch {
            repeat(3) { withFrameNanos {} }
            if (!position.isRunning) settle(true)
        }
    }

    private fun settle(slide: Boolean) {
        scope.launch {
            if (slide) position.animateTo(target.toFloat(), tween(SONG_CHANGE_MS, easing = LinearOutSlowInEasing))
            else position.snapTo(target.toFloat())
            slots = slots.filter { it.index == target }
        }
    }
}

@Composable
private fun Mini(args: PlayerSheetArgs, sheet: SheetMotion, look: Look, modifier: Modifier) {
    Row(
        modifier.fillMaxWidth().height(MINI_HEIGHT)
            .graphicsLayer {
                alpha = 1f - (sheet.progress.value / SHEET_SHOWN_BY).coerceAtMost(1f)
                compositingStrategy = CompositingStrategy.ModulateAlpha
            }
            .background(look.card)
            .dragsSheet(sheet)
            .clickable(null, null, role = Role.Button) { sheet.settle(true) }
            .semantics { contentDescription = "Open player" }
            // The cover itself is drawn by Covers.
            .padding(start = MINI_SIDE + MINI_COVER + MINI_SIDE, end = MINI_SIDE),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Line(args.now.title, 15.sp, look.text, Modifier.weight(1f))
        Spacer(Modifier.width(MINI_SIDE))
        PlayButton(args, 24.dp, look.text, Modifier.size(44.dp))
    }
}

/** The open player without its cover. It stays built while closed, parked below the screen, so opening it draws at once. */
@Composable
private fun Player(args: PlayerSheetArgs, sheet: SheetMotion, songs: SongMotion, metrics: Metrics, look: Look) {
    val density = LocalDensity.current
    Box(
        Modifier.fillMaxSize()
            .graphicsLayer {
                val p = sheet.progress.value
                translationY = if (p == 0f) size.height else lerp(metrics.miniTop, 0f, p)
                alpha = if (p == 0f) 0f else 1f
            }
            .dragsSheet(sheet),
    ) {
        Box(
            Modifier.fillMaxSize().graphicsLayer {
                alpha = (sheet.progress.value / SHEET_SHOWN_BY).coerceAtMost(1f)
                compositingStrategy = CompositingStrategy.ModulateAlpha
            },
        ) {
            // The lowest is solid and each one above it fades in over it, so the page never shows through.
            songs.slots.forEachIndexed { order, slot ->
                key(slot.index) {
                    val brush = remember(slot.now) { Brush.verticalGradient(listOf(Color(slot.now.colorTop), Color(slot.now.colorBottom))) }
                    val lowest by rememberUpdatedState(order == 0)
                    Box(
                        Modifier.fillMaxSize()
                            .graphicsLayer {
                                alpha = if (lowest) 1f else (songs.position.value - slot.index + 1f).coerceIn(0f, 1f)
                                compositingStrategy = CompositingStrategy.ModulateAlpha
                            }
                            .drawBehind { drawRect(brush) },
                    )
                }
            }
        }
        val top = with(density) { metrics.coverTop.toDp() }
        val bottom = with(density) { WindowInsets.navigationBars.getBottom(density).toDp() }
        Column(
            Modifier.fillMaxSize()
                .graphicsLayer {
                    alpha = ((sheet.progress.value - WORDS_FROM) / WORDS_TAKE).coerceIn(0f, 1f)
                    compositingStrategy = CompositingStrategy.ModulateAlpha
                }
                .padding(start = SIDE, end = SIDE, top = top, bottom = bottom + END_SPACE),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            CoverTouch(args, songs, metrics)
            Spacer(Modifier.height(24.dp))
            Box(Modifier.fillMaxWidth()) {
                songs.slots.forEach { slot ->
                    key(slot.index) {
                        Column(
                            Modifier.graphicsLayer {
                                alpha = (1f - abs(songs.position.value - slot.index)).coerceAtLeast(0f)
                                compositingStrategy = CompositingStrategy.ModulateAlpha
                            },
                        ) {
                            Line(slot.now.title, 26.sp, look.text, family = ArchivoWide)
                            Line(slot.now.artist, 16.sp, look.subtitle, Modifier.padding(top = 4.dp), family = Archivo)
                        }
                    }
                }
            }
            Spacer(Modifier.weight(1f))
            Seek(args, sheet, look)
            Spacer(Modifier.height(12.dp))
            Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                val small = Modifier.size(52.dp)
                IconButton(GLYPH_SHUFFLE, "Shuffle", 25.dp, look.muted, small) {}
                IconButton(Glyph.SkipBack, "Previous", 31.dp, look.text, small) { songs.change(-1, args.onPrevious) }
                PlayButton(args, 30.dp, look.onAccent, Modifier.size(74.dp).background(look.accent, RoundedCornerShape(17.dp)))
                IconButton(Glyph.SkipForward, "Next", 31.dp, look.text, small) { songs.change(1, args.onNext) }
                IconButton(GLYPH_REPEAT, "Repeat", 25.dp, look.muted, small) {}
            }
        }
    }
}

/** The cover's place on the open sheet: takes the sideways swipe. The picture is drawn by [Covers], over the sheet. */
@Composable
private fun CoverTouch(args: PlayerSheetArgs, songs: SongMotion, metrics: Metrics) {
    val latest by rememberUpdatedState(args)
    val dragged = remember { floatArrayOf(0f) }
    val dragState = rememberDraggableState { dx ->
        dragged[0] += dx / metrics.width
        songs.dragBy(dx / metrics.width)
    }
    Box(
        Modifier.size(with(LocalDensity.current) { metrics.cover.toDp() })
            .draggable(
                dragState, Orientation.Horizontal,
                onDragStarted = { dragged[0] = 0f },
                onDragStopped = { velocity ->
                    val thrown = dragged[0] + velocity * THROW_S / metrics.width
                    if (thrown < -PASS) songs.change(1, latest.onNext)
                    if (thrown > PASS) songs.change(-1, latest.onPrevious)
                    songs.release()
                },
            )
            .semantics { contentDescription = "Cover" },
    )
}

/** Tells the seek bar it is paused while the sheet is closed, so a hidden bar draws nothing. */
@Composable
private fun Seek(args: PlayerSheetArgs, sheet: SheetMotion, look: Look) {
    val showing by remember { derivedStateOf { sheet.progress.value > 0f } }
    val seek = remember(args, showing, look) {
        SeekBarArgs(
            args.now.durationMs, args.positionMs, args.playing && showing, args.wave,
            look.accent.toArgb(), look.text.copy(alpha = 0.28f).toArgb(), args.onSeek,
        )
    }
    args.seekBar.Draw(seek, Modifier.fillMaxWidth())
}

/** The cover, on the mini player, on the open sheet and on its one path between them. Only drawn: touches pass through it. */
@Composable
private fun Covers(source: CoverSource, sheet: SheetMotion, songs: SongMotion, metrics: Metrics, look: Look) {
    Box(
        Modifier.size(with(LocalDensity.current) { metrics.cover.toDp() }).graphicsLayer {
            val p = sheet.progress.value
            transformOrigin = TransformOrigin(0f, 0f)
            scaleX = lerp(metrics.miniCover / metrics.cover, 1f, p)
            scaleY = scaleX
            translationX = lerp(metrics.miniLeft, metrics.coverLeft, p)
            translationY = lerp(metrics.miniCoverTop, metrics.coverTop, p)
        },
    ) {
        songs.slots.forEach { slot ->
            key(slot.index) {
                Cover(
                    slot.now.coverKey, source, sheet, metrics, look,
                    Modifier.graphicsLayer { translationX = (slot.index - songs.position.value) * metrics.width },
                )
            }
        }
    }
}

/** The mini player's own sharp picture, and the full one that fades in over it as the sheet starts to rise. */
@Composable
private fun Cover(key: String?, source: CoverSource, sheet: SheetMotion, metrics: Metrics, look: Look, modifier: Modifier) {
    val density = LocalDensity.current
    // The full one is asked for first: during a song change it is the one on screen.
    val full = picture(key, source, metrics.cover, with(density) { COVER_CORNER.roundToPx() })
    val small = picture(key, source, metrics.miniCover.roundToInt(), with(density) { MINI_CORNER.roundToPx() })
    val image = small.value
    val large = full.value
    Box(modifier.fillMaxSize()) {
        if (image != null) {
            Box(
                Modifier.fillMaxSize()
                    .graphicsLayer { alpha = if (sheet.progress.value < COVER_SHOWN_BY) 1f else 0f }
                    .drawBehind { drawImage(image, dstSize = IntSize(metrics.cover, metrics.cover)) },
            )
        }
        if (large != null) {
            Box(
                Modifier.fillMaxSize()
                    .graphicsLayer {
                        alpha = if (image == null) 1f else (sheet.progress.value / COVER_SHOWN_BY).coerceAtMost(1f)
                        compositingStrategy = CompositingStrategy.ModulateAlpha
                    }
                    .drawBehind { drawImage(large) },
            )
        } else {
            Box(
                // The small picture stretched over an open sheet would be a blur, so the plain tile stands in.
                Modifier.fillMaxSize()
                    .graphicsLayer { alpha = if (image == null || sheet.progress.value >= COVER_SHOWN_BY) 1f else 0f }
                    .drawBehind { drawRoundRect(look.raised, cornerRadius = CornerRadius(COVER_CORNER.toPx())) },
                contentAlignment = Alignment.Center,
            ) {
                Icon(Glyph.Notes, with(density) { (metrics.cover * 0.42f).toDp() }, look.muted)
            }
        }
    }
}

@Composable
private fun picture(key: String?, source: CoverSource, sizePx: Int, cornerPx: Int): State<ImageBitmap?> {
    fun ready() = key?.let { source.peek(it, sizePx, cornerPx)?.asImageBitmap() }
    val picture = remember(key, sizePx, cornerPx) { mutableStateOf(ready()) }
    if (key != null && picture.value == null) {
        LaunchedEffect(key, sizePx, cornerPx) { source.want(key, sizePx, cornerPx) { picture.value = ready() } }
    }
    return picture
}

@Composable
private fun PlayButton(args: PlayerSheetArgs, size: Dp, color: Color, modifier: Modifier) =
    IconButton(if (args.playing) Glyph.Pause else Glyph.Play, if (args.playing) "Pause" else "Play", size, color, modifier, args.onPlayPause)

@Composable
private fun IconButton(glyph: Int, label: String, size: Dp, color: Color, modifier: Modifier, onClick: () -> Unit) {
    Box(
        modifier.clickable(null, null, role = Role.Button, onClick = onClick).semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        Icon(glyph, size, color)
    }
}

@Composable
private fun Icon(glyph: Int, size: Dp, color: Color) {
    val sp = with(LocalDensity.current) { size.toSp() }
    BasicText(
        remember(glyph) { String(Character.toChars(glyph)) }, Modifier.clearAndSetSemantics {},
        TextStyle(color = color, fontSize = sp, fontFamily = Ionicons),
    )
}

/** One line of text that ends in "…" when it does not fit. */
@Composable
private fun Line(text: String, size: TextUnit, color: Color, modifier: Modifier = Modifier, family: FontFamily? = null) =
    BasicText(
        text, modifier, TextStyle(color = color, fontSize = size, fontWeight = FontWeight.SemiBold, fontFamily = family),
        maxLines = 1, overflow = TextOverflow.Ellipsis,
    )
