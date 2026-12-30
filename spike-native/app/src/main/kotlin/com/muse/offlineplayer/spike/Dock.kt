package com.muse.offlineplayer.spike

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.MarqueeSpacing
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** The full player's place between closed (0) and open (1). Taps and fingers move it; every moving part reads it while drawing. */
class PlayerSheet(private val scope: CoroutineScope) {
    val progress = Animatable(0f)

    /** How far the sheet travels, in px: set by the screen's size. */
    var travel = 1f
    private var grabbedOpen = false

    // Critically damped and settled in about 360 ms, like Muse's spring.
    private val motion = spring<Float>(dampingRatio = 1f, stiffness = 400f)

    val wantsOpen: Boolean get() = progress.targetValue == 1f

    fun open() = settle(1f, 0f)
    fun close() = settle(0f, 0f)

    fun grab() {
        grabbedOpen = progress.value > 0.5f
    }

    /** [dy] px, down is positive. */
    fun dragBy(dy: Float) {
        scope.launch { progress.snapTo((progress.value - dy / travel).coerceIn(0f, 1f)) }
    }

    /** Muse's rule: the drag plus where the flick would carry it must pass 30% of the way. [velocity] px/s, down is positive. */
    fun release(velocity: Float) {
        val thrown = progress.value - velocity / 1000f * 499f / travel
        val target = if (grabbedOpen) (if (1f - thrown > 0.3f) 0f else 1f) else (if (thrown > 0.3f) 1f else 0f)
        settle(target, -velocity / travel)
    }

    private fun settle(target: Float, velocity: Float) {
        scope.launch { progress.animateTo(target, motion, velocity) }
    }
}

class Tab(val label: String, val filled: Int, val outline: Int)

val TABS = listOf(
    Tab("Home", Glyph.Home, Glyph.HomeOutline),
    Tab("Library", Glyph.Notes, Glyph.NotesOutline),
    Tab("Collections", Glyph.Albums, Glyph.AlbumsOutline),
    Tab("Settings", Glyph.Settings, Glyph.SettingsOutline),
    Tab("Search", Glyph.Search, Glyph.SearchOutline),
)

val DOCK_SIDE = 14.dp
val DOCK_BOTTOM = 10.dp
val MINI_HEIGHT = 68.dp
val TABS_HEIGHT = 56.dp

/**
 * Muse's bar in its Joined style: one glass slab holding the mini player and the tabs.
 * Scrolling down folds it into a tab circle, a song pill and a search circle.
 */
@Composable
fun Dock(backdrop: GraphicsLayer, now: NowPlaying, sheet: PlayerSheet, tab: Int, onTab: (Int) -> Unit, folded: Boolean, onUnfold: () -> Unit, modifier: Modifier = Modifier) {
    val fold = animateFloatAsState(if (folded) 1f else 0f, tween(200), label = "fold")
    // Only one of the two is on screen at rest, so the hidden one takes no touches and costs nothing.
    val showFull by remember { derivedStateOf { fold.value < 1f } }
    val showFolded by remember { derivedStateOf { fold.value > 0f } }
    val song = now.song

    Box(
        modifier.fillMaxWidth().padding(horizontal = DOCK_SIDE)
            // Muse hides the bar once the opening player covers it.
            .graphicsLayer { alpha = if (sheet.progress.value >= 0.25f) 0f else 1f },
        contentAlignment = Alignment.BottomCenter,
    ) {
        if (showFull) {
            Box(
                Modifier.fillMaxWidth()
                    .graphicsLayer { alpha = 1f - fold.value; translationY = fold.value * 6.dp.toPx() }
                    .glass(backdrop, RoundedCornerShape(28.dp)),
            ) {
                Column {
                    if (song != null) MiniShelf(song, now, sheet)
                    TabRow(tab, onTab)
                }
                if (song != null) Seam(now, Modifier.padding(top = 63.dp, start = 16.dp, end = 16.dp))
            }
        }
        if (showFolded) {
            Row(
                Modifier.fillMaxWidth().height(TABS_HEIGHT).graphicsLayer { alpha = fold.value; translationY = (1f - fold.value) * 10.dp.toPx() },
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                val look = LocalLook.current
                Box(Modifier.size(TABS_HEIGHT).glass(backdrop, CircleShape).tap(onUnfold), contentAlignment = Alignment.Center) {
                    Icon(TABS[tab].filled, 24.dp, look.text)
                }
                if (song != null) {
                    Row(
                        Modifier.weight(1f).fillMaxHeight().glass(backdrop, RoundedCornerShape(28.dp)).tap(sheet::open).padding(start = 8.dp, end = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Cover(song, 40.dp, 12.dp, edge = false)
                        Spacer(Modifier.width(10.dp))
                        Column(Modifier.weight(1f)) {
                            Label(song.title, 14f, look.text, weight = FontWeight.SemiBold)
                            Label(song.artist, 12f, look.muted)
                        }
                        Box(Modifier.size(44.dp).tap(now::toggle), contentAlignment = Alignment.Center) { Icon(if (now.playing) Glyph.Pause else Glyph.Play, 24.dp, look.text) }
                        Box(Modifier.size(40.dp, 44.dp).tap(now::next), contentAlignment = Alignment.Center) { Icon(Glyph.Forward, 18.dp, look.text) }
                    }
                } else {
                    Spacer(Modifier.weight(1f))
                }
                Box(Modifier.size(TABS_HEIGHT).glass(backdrop, CircleShape), contentAlignment = Alignment.Center) { Icon(Glyph.SearchOutline, 24.dp, look.text) }
            }
        }
    }
}

@Composable
private fun MiniShelf(song: Song, now: NowPlaying, sheet: PlayerSheet) {
    val look = LocalLook.current
    Row(
        Modifier.fillMaxWidth().height(MINI_HEIGHT)
            .draggable(rememberDraggableState(sheet::dragBy), Orientation.Vertical, onDragStarted = { sheet.grab() }, onDragStopped = { sheet.release(it) })
            .tap(sheet::open)
            .padding(start = 9.dp, end = 8.dp, top = 8.dp, bottom = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // The cover flies to the player's big one, so this one steps aside while the sheet moves.
        Cover(song, 48.dp, 12.dp, Modifier.graphicsLayer { alpha = if (sheet.progress.value > 0f) 0f else 1f }, edge = false)
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            // A long title passes once, then rests. In a layer of its own, so its steps redraw only itself.
            Label(
                song.title, 15f, look.text,
                Modifier.graphicsLayer { clip = true }.basicMarquee(iterations = 1, initialDelayMillis = 2000, spacing = MarqueeSpacing(48.dp), velocity = 32.dp),
                weight = FontWeight.SemiBold,
            )
            Label(song.artist, 13f, look.muted, Modifier.padding(top = 2.dp))
        }
        Spacer(Modifier.width(2.dp))
        Box(Modifier.size(40.dp, 44.dp).tap(now::previous), contentAlignment = Alignment.Center) { Icon(Glyph.Back, 18.dp, look.text) }
        Box(Modifier.size(44.dp).tap(now::toggle), contentAlignment = Alignment.Center) { Icon(if (now.playing) Glyph.Pause else Glyph.Play, if (now.playing) 26.dp else 24.dp, look.text) }
        Box(Modifier.size(40.dp, 44.dp).tap(now::next), contentAlignment = Alignment.Center) { Icon(Glyph.Forward, 18.dp, look.text) }
    }
}

/** The line between mini player and tabs is the song's progress. It moves in whole pixels, so it redraws only when it shows a change. */
@Composable
private fun Seam(now: NowPlaying, modifier: Modifier = Modifier) {
    val look = LocalLook.current
    var width by remember { mutableIntStateOf(0) }
    val filled by remember { derivedStateOf { (now.fraction * width).toInt() } }
    Box(
        modifier.fillMaxWidth().height(2.dp).onSizeChanged { width = it.width }.graphicsLayer { clip = true }.drawBehind {
            drawRect(look.seamTrack)
            drawRect(look.accent, size = Size(filled.toFloat(), size.height), alpha = if (now.playing) 1f else 0.45f)
        },
    )
}

@Composable
private fun TabRow(tab: Int, onTab: (Int) -> Unit) {
    val look = LocalLook.current
    val at = animateFloatAsState(tab.toFloat(), spring(dampingRatio = 0.71f, stiffness = 250f), label = "pill")
    Row(
        Modifier.fillMaxWidth().height(TABS_HEIGHT).padding(horizontal = 4.dp).drawBehind {
            val width = size.width / TABS.size
            val height = 50.dp.toPx()
            val top = (size.height - height) / 2f
            val place = Offset(at.value * width, top)
            val round = CornerRadius(height / 2f)
            if (look.dark) {
                drawRoundRect(Brush.verticalGradient(listOf(Color.White.copy(0.09f), Color.White.copy(0.03f), Color.White.copy(0.06f)), top, top + height), place, Size(width, height), round)
                val line = 1.5.dp.toPx()
                drawRoundRect(
                    Brush.verticalGradient(listOf(Color.White.copy(0.42f), Color.White.copy(0.16f), Color.White.copy(0.42f)), top, top + height),
                    place + Offset(line / 2f, line / 2f), Size(width - line, height - line), round, style = Stroke(line),
                )
            } else {
                drawRoundRect(Color.White.copy(0.94f), place, Size(width, height), round)
                drawRoundRect(Color.Black.copy(0.06f), place, Size(width, height), round, style = Stroke(1.dp.toPx()))
            }
        },
    ) {
        TABS.forEachIndexed { index, item ->
            val active = index == tab
            Column(
                Modifier.weight(1f).fillMaxHeight().tap { onTab(index) },
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
            ) {
                Icon(if (active) item.filled else item.outline, 24.dp, if (active) look.accent else look.text)
                Label(item.label, 10f, if (active) look.accent else look.text, Modifier.padding(top = 1.dp), weight = if (active) FontWeight.Bold else FontWeight.SemiBold)
            }
        }
    }
}
