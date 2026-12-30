package com.muse.offlineplayer.spike

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.sign

/** Muse's rule for the bar: 48 dp of scrolling one way down folds it, 48 dp back up (or the top of the page) unfolds it. */
class BarFold(private val thresholdPx: Float) : NestedScrollConnection {
    var folded by mutableStateOf(false)
    private var run = 0f

    override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
        val down = -consumed.y
        if (down != 0f) {
            run = if (sign(down) == sign(run)) run + down else down
            if (run > thresholdPx) folded = true else if (run < -thresholdPx) folded = false
        }
        return Offset.Zero
    }
}

private val ROW_GAP_BELOW_DOCK = 16.dp

@Composable
fun LibraryScreen(now: NowPlaying, list: LazyListState, fold: BarFold, top: Dp, dockRoom: Dp, hasAccess: Boolean, onAskAccess: () -> Unit) {
    val look = LocalLook.current
    val density = LocalDensity.current
    val songs = now.songs
    val currentId = now.song?.id

    LaunchedEffect(list) {
        val nearTop = with(density) { 80.dp.roundToPx() }
        snapshotFlow { list.firstVisibleItemIndex == 0 && list.firstVisibleItemScrollOffset <= nearTop }.collect { if (it) fold.folded = false }
    }

    Box(Modifier.fillMaxSize()) {
        LazyColumn(
            state = list,
            modifier = Modifier.fillMaxSize().nestedScroll(fold),
            contentPadding = PaddingValues(start = 24.dp, end = 30.dp, top = top + 18.dp, bottom = dockRoom + ROW_GAP_BELOW_DOCK),
        ) {
            item(key = "header", contentType = "header") { LibraryHeader(songs.size) }
            if (!hasAccess) {
                item(key = "access") {
                    Label("Allow music access to see your songs", 16f, look.text, Modifier.padding(vertical = 24.dp).tap(onAskAccess), weight = FontWeight.SemiBold)
                }
            }
            itemsIndexed(songs, key = { _, song -> song.id }, contentType = { _, _ -> "song" }) { index, song ->
                SongRow(song, current = song.id == currentId, now = now) { now.play(index) }
            }
        }
        SlimBar(list, top)
        if (songs.isNotEmpty()) LetterStrip(Modifier.align(Alignment.CenterEnd).padding(top = top + 52.dp, bottom = dockRoom))
    }
}

@Composable
private fun LibraryHeader(count: Int) {
    val look = LocalLook.current
    Column(Modifier.fillMaxWidth()) {
        Spacer(Modifier.height(26.dp))
        Label("Library", 34f, look.text, weight = FontWeight.Bold, line = 40f, spacing = -1.3f)
        Spacer(Modifier.height(6.dp))
        Label(if (count == 1) "1 song" else "$count songs", 13f, look.subtitle, line = 19f)
        Spacer(Modifier.height(14.dp))
        Row(Modifier.fillMaxWidth().heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically) {
            TabWord("Songs", active = true)
            Spacer(Modifier.width(22.dp))
            TabWord("Albums", active = false)
            Spacer(Modifier.width(22.dp))
            TabWord("Artists", active = false)
            Spacer(Modifier.weight(1f))
            Box(Modifier.width(36.dp), contentAlignment = Alignment.Center) { Icon(Glyph.ArrowUp, 18.dp, look.accent) }
            Label("Title", 14f, look.text, weight = FontWeight.SemiBold)
        }
        Spacer(Modifier.height(10.dp))
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Row(
                Modifier.weight(1f).height(48.dp).background(look.raised, RoundedCornerShape(24.dp))
                    .border(1.dp, look.hairline, RoundedCornerShape(24.dp)).padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Glyph.SearchOutline, 20.dp, look.muted)
                Spacer(Modifier.width(10.dp))
                Label("Search your library", 16f, look.muted)
            }
            Spacer(Modifier.width(8.dp))
            Box(Modifier.size(48.dp).background(look.raised, CircleShape), contentAlignment = Alignment.Center) { Icon(Glyph.Shuffle, 25.dp, look.accent) }
        }
        Spacer(Modifier.height(8.dp))
    }
}

@Composable
private fun TabWord(word: String, active: Boolean) {
    val look = LocalLook.current
    val line = look.accent
    Box(
        Modifier.height(44.dp).drawBehind {
            if (active) drawRoundRect(line, Offset(0f, size.height - 7.dp.toPx()), Size(size.width, 3.dp.toPx()), CornerRadius(2.dp.toPx()))
        },
        contentAlignment = Alignment.Center,
    ) { Label(word, 16f, if (active) look.text else look.subtitle, weight = FontWeight.SemiBold) }
}

@Composable
private fun SongRow(song: Song, current: Boolean, now: NowPlaying, onClick: () -> Unit) {
    val look = LocalLook.current
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    // Read only while drawing: the fade costs no recomposition.
    val wash = animateColorAsState(if (pressed) look.card else Color.Transparent, tween(120), label = "press")
    val playingCard = look.text.copy(alpha = 0.07f)
    val faint = look.subtitle.copy(alpha = 0.5f)
    val title = remember(song.title, faint) {
        // Muse writes the " | " between a story's name and its part in a fainter tone.
        buildAnnotatedString {
            song.title.split(" | ").forEachIndexed { i, part ->
                if (i > 0) withStyle(SpanStyle(color = faint)) { append(" | ") }
                append(part)
            }
        }
    }
    Row(
        Modifier.fillMaxWidth().heightIn(min = 72.dp)
            .drawBehind {
                val corner = CornerRadius(14.dp.toPx())
                val out = 10.dp.toPx()
                if (current) drawRoundRect(playingCard, Offset(-out, 0f), Size(size.width + 2 * out, size.height), corner)
                else drawRoundRect(wash.value, cornerRadius = corner)
            }
            .clickable(source, null, onClick = onClick)
            .padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(contentAlignment = Alignment.Center) {
            Cover(song, 52.dp, 10.dp)
            if (current) {
                Box(Modifier.size(52.dp).background(Color.Black.copy(alpha = 0.45f), RoundedCornerShape(10.dp)), contentAlignment = Alignment.Center) {
                    if (now.playing) EqualizerBars(moving = true) else Icon(Glyph.Pause, 20.dp, Color.White)
                }
            }
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Label(title, 16f, look.text, weight = FontWeight.SemiBold)
            Row(Modifier.padding(top = 3.dp)) {
                val about = if (song.album.isEmpty()) song.artist else "${song.artist} · ${song.album}"
                Label(about, 13f, look.subtitle, Modifier.weight(1f, fill = false))
                if (current) TimeLeft(song, now) else Label(" · ${clock(song.durationMs)}", 13f, look.subtitle, tabular = true)
            }
        }
        Box(Modifier.size(36.dp, 44.dp), contentAlignment = Alignment.Center) { Icon(Glyph.More, 17.dp, look.muted) }
    }
}

/** The playing row counts down, once a second. On its own so only these few letters are laid out again. */
@Composable
private fun TimeLeft(song: Song, now: NowPlaying) {
    val seconds by remember(song.id) { derivedStateOf { (song.durationMs - now.positionMs).coerceAtLeast(0) / 1000 } }
    Label(" · −${clock(seconds * 1000)}", 13f, LocalLook.current.subtitle, tabular = true)
}

/** The slim bar that takes the header's place once the page has scrolled. */
@Composable
private fun SlimBar(list: LazyListState, top: Dp) {
    val look = LocalLook.current
    val density = LocalDensity.current
    val scrolled by remember { derivedStateOf { list.firstVisibleItemIndex > 0 || list.firstVisibleItemScrollOffset > with(density) { 8.dp.toPx() } } }
    val titleGone by remember { derivedStateOf { list.firstVisibleItemIndex > 0 || list.firstVisibleItemScrollOffset > with(density) { 84.dp.toPx() } } }
    val back = animateFloatAsState(if (scrolled) 1f else 0f, tween(110), label = "bar")
    val small = animateFloatAsState(if (titleGone) 1f else 0f, tween(if (titleGone) 160 else 110), label = "title")
    Box(
        Modifier.fillMaxWidth().height(top + 52.dp).drawBehind {
            drawRect(look.page, alpha = back.value)
            drawRect(look.hairline, Offset(0f, size.height - 1f), Size(size.width, 1f), alpha = back.value)
        },
    ) {
        Label(
            "Library", 17f, look.text,
            Modifier.align(Alignment.BottomStart).padding(start = 24.dp, bottom = 15.dp).graphicsLayer { alpha = small.value },
            weight = FontWeight.Bold, spacing = -0.3f,
        )
    }
}

private val LETTERS = listOf("#") + ('A'..'Z').map(Char::toString)

@Composable
private fun LetterStrip(modifier: Modifier = Modifier) {
    val look = LocalLook.current
    Column(modifier.width(26.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        LETTERS.forEach { Label(it, 11f, look.accent, weight = FontWeight.Bold, line = 15f) }
    }
}
