package com.muse.bench.list

import android.graphics.Canvas
import android.graphics.Paint
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.AnimationState
import androidx.compose.animation.core.animateDecay
import androidx.compose.animation.core.tween
import androidx.compose.animation.splineBasedDecay
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.FlingBehavior
import androidx.compose.foundation.gestures.ScrollScope
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.muse.bench.DarkLook
import com.muse.bench.Glyph
import com.muse.bench.Ionicons
import com.muse.bench.LightLook
import com.muse.bench.Look
import com.muse.bench.RowLook
import com.muse.core.list.SongRow
import com.muse.ui.hot.CoverSource
import com.muse.ui.hot.SongListArgs
import com.muse.ui.hot.SongListDrawer
import kotlin.math.abs
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

// Shared by the list candidates, so that they draw the same picture.

internal const val PRESS_FADE_MS = 120
internal const val BAR_STEP_MS = 50
internal const val VEIL_ALPHA = 0.45f
internal const val CARD_ALPHA = 0.07f
internal const val FAINT_ALPHA = 0.5f
internal const val TILE_GLYPH = 0.42f
internal val PAUSE_SIZE = 20.dp
internal val BARS_WIDTH = 13.dp
internal val BARS_HEIGHT = 16.dp

/** What TalkBack says for a row. */
internal fun SongRow.spoken() = "$title, $about, $duration"

/** Where the " | " marks of a title start; they are drawn fainter. */
internal fun separators(title: String): Sequence<Int> = Regex.fromLiteral(" | ").findAll(title).map { it.range.first }

private val BAR_HALF_PERIODS = floatArrayOf(420f, 560f, 360f)

/** The three moving bars as the spike draws them, at [timeMs]. Allocates nothing. */
internal fun drawBars(canvas: Canvas, height: Float, density: Float, timeMs: Int, paint: Paint) {
    for (i in BAR_HALF_PERIODS.indices) {
        val phase = (timeMs / BAR_HALF_PERIODS[i]) % 2f
        val rise = if (phase > 1f) 2f - phase else phase
        val eased = if (rise < 0.5f) 2f * rise * rise else 1f - (2f - 2f * rise) * (2f - 2f * rise) / 2f
        val bar = (0.25f + 0.75f * eased) * height
        val left = i * 5f * density
        val top = (height - bar) / 2f
        canvas.drawRoundRect(left, top, left + 3f * density, top + bar, 2f * density, 2f * density, paint)
    }
}

/** Candidate `compose`: the spike's LazyColumn and row. */
object ComposeList : SongListDrawer {
    @Composable
    override fun Draw(args: SongListArgs, modifier: Modifier) {
        val look = if (isSystemInDarkTheme()) DarkLook else LightLook
        val list = rememberLazyListState(args.state.firstIndex, args.state.firstOffsetPx)
        DisposableEffect(list, args.state) {
            args.state.onJump = { list.requestScrollToItem(it) }
            onDispose { args.state.onJump = null }
        }
        LaunchedEffect(list, args.state) {
            snapshotFlow { list.firstVisibleItemIndex to list.firstVisibleItemScrollOffset }.collect { (index, offset) ->
                args.state.firstIndex = index
                args.state.firstOffsetPx = offset
            }
        }
        val styles = remember(look) { Styles(look) }
        val padding = with(LocalDensity.current) {
            PaddingValues(RowLook.paddingStart, args.topSpacePx.toDp(), RowLook.paddingEnd, args.bottomSpacePx.toDp())
        }
        LazyColumn(modifier, list, padding, flingBehavior = holdingFling(args.covers)) {
            itemsIndexed(args.rows, key = { _, song -> song.id }, contentType = { _, _ -> "song" }) { index, song ->
                Song(song, song.id == args.currentId, args.playing, args.covers, look, styles, { args.onTap(index) }, { args.onMore(index) })
            }
        }
    }
}

private class Styles(look: Look) {
    val title = TextStyle(color = look.text, fontSize = RowLook.titleSize, fontWeight = RowLook.titleWeight)
    val about = TextStyle(color = look.subtitle, fontSize = RowLook.aboutSize)
    val duration = about.copy(fontFeatureSettings = "tnum")
}

/** Compose's own fling, written out to see its speed: covers are held while it passes one screen height a second. */
@Composable
private fun holdingFling(covers: CoverSource): FlingBehavior {
    val density = LocalDensity.current
    val screen = LocalContext.current.resources.displayMetrics.heightPixels
    return remember(covers, density, screen) {
        val decay = splineBasedDecay<Float>(density)
        object : FlingBehavior {
            override suspend fun ScrollScope.performFling(initialVelocity: Float): Float {
                var left = initialVelocity
                // As Compose's own fling: it moves even with the system's animations switched off.
                if (abs(initialVelocity) > 1f) withContext(FullMotion) {
                    var travelled = 0f
                    try {
                        AnimationState(0f, initialVelocity).animateDecay(decay) {
                            covers.hold(abs(velocity) > screen)
                            val step = value - travelled
                            val used = scrollBy(step)
                            travelled = value
                            left = velocity
                            if (abs(step - used) > 0.5f) cancelAnimation()
                        }
                    } finally {
                        covers.hold(false)
                    }
                }
                return left
            }
        }
    }
}

private object FullMotion : MotionDurationScale {
    override val scaleFactor = 1f
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun Song(
    song: SongRow, current: Boolean, playing: Boolean, covers: CoverSource, look: Look, styles: Styles,
    onTap: () -> Unit, onMore: () -> Unit,
) {
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    // Read only while drawing: the fade costs no recomposition.
    val wash = animateColorAsState(if (pressed) look.card else look.card.copy(alpha = 0f), tween(PRESS_FADE_MS), label = "press")
    val title = remember(song.title, look) {
        buildAnnotatedString {
            append(song.title)
            val faint = SpanStyle(color = look.subtitle.copy(alpha = FAINT_ALPHA))
            separators(song.title).forEach { addStyle(faint, it, it + 3) }
        }
    }
    Row(
        Modifier.fillMaxWidth().heightIn(min = RowLook.minHeight)
            .drawBehind {
                val corner = CornerRadius(RowLook.corner.toPx())
                val out = RowLook.cardOutset.toPx()
                if (current) drawRoundRect(look.text.copy(alpha = CARD_ALPHA), Offset(-out, 0f), Size(size.width + 2 * out, size.height), corner)
                else drawRoundRect(wash.value, cornerRadius = corner)
            }
            .combinedClickable(source, null, role = Role.Button, onLongClickLabel = "More", onLongClick = onMore, onClick = onTap)
            .semantics { contentDescription = song.spoken() }
            .padding(vertical = RowLook.paddingVertical),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(contentAlignment = Alignment.Center) {
            Cover(song.coverKey, covers, look)
            if (current) {
                Box(
                    Modifier.size(RowLook.coverSize).background(Color.Black.copy(alpha = VEIL_ALPHA), RoundedCornerShape(RowLook.coverCorner)),
                    contentAlignment = Alignment.Center,
                ) {
                    if (playing) Bars() else Icon(Glyph.Pause, PAUSE_SIZE, Color.White)
                }
            }
        }
        Spacer(Modifier.width(RowLook.coverGap))
        // The row and the More box say their own words; the texts and signs inside say nothing.
        Column(Modifier.weight(1f).clearAndSetSemantics {}) {
            Line(title, styles.title)
            Row(Modifier.padding(top = RowLook.aboutGap)) {
                Line(AnnotatedString(song.about), styles.about, Modifier.weight(1f, fill = false))
                Line(AnnotatedString(" · ${song.duration}"), styles.duration)
            }
        }
        Box(
            Modifier.size(RowLook.moreWidth, RowLook.moreHeight)
                .clickable(null, null, role = Role.Button, onClick = onMore)
                .semantics { contentDescription = "More for ${song.title}" },
            contentAlignment = Alignment.Center,
        ) {
            Icon(Glyph.More, RowLook.moreSize, look.muted)
        }
    }
}

@Composable
private fun Cover(key: String?, covers: CoverSource, look: Look) {
    val density = LocalDensity.current
    val px = with(density) { RowLook.coverSize.roundToPx() }
    val cornerPx = with(density) { RowLook.coverCorner.roundToPx() }
    val shape = RoundedCornerShape(RowLook.coverCorner)
    var picture by remember(key) { mutableStateOf(key?.let { covers.peek(it, px, cornerPx) }) }
    if (key != null && picture == null) {
        LaunchedEffect(key) { covers.want(key, px, cornerPx) { picture = covers.peek(key, px, cornerPx) } }
    }
    val image = remember(picture) { picture?.asImageBitmap() }
    if (image != null) {
        Box(Modifier.size(RowLook.coverSize).drawBehind { drawImage(image) }.border(1.dp, look.coverEdge, shape))
    } else {
        Box(Modifier.size(RowLook.coverSize).background(look.raised, shape), contentAlignment = Alignment.Center) {
            Icon(Glyph.Notes, RowLook.coverSize * TILE_GLYPH, look.muted)
        }
    }
}

/** Composed only while playing. In a layer of its own, so a step redraws these few dp. */
@Composable
private fun Bars() {
    var time by remember { mutableIntStateOf(0) }
    val paint = remember { Paint(Paint.ANTI_ALIAS_FLAG).apply { color = android.graphics.Color.WHITE } }
    LaunchedEffect(Unit) {
        while (true) {
            delay(BAR_STEP_MS.toLong())
            time += BAR_STEP_MS
        }
    }
    Box(
        Modifier.size(BARS_WIDTH, BARS_HEIGHT).graphicsLayer { clip = true }.drawBehind {
            val now = time
            drawIntoCanvas { drawBars(it.nativeCanvas, size.height, density, now, paint) }
        },
    )
}

/** One line of text that ends in "…" when it does not fit. */
@Composable
private fun Line(text: AnnotatedString, style: TextStyle, modifier: Modifier = Modifier) =
    BasicText(text, modifier, style, maxLines = 1, overflow = TextOverflow.Ellipsis)

@Composable
private fun Icon(glyph: Int, size: Dp, color: Color) {
    val sp = with(LocalDensity.current) { size.toSp() }
    BasicText(
        remember(glyph) { String(Character.toChars(glyph)) }, Modifier.clearAndSetSemantics {},
        TextStyle(color = color, fontSize = sp, fontFamily = Ionicons),
    )
}
