package com.muse.bench

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import com.muse.bench.list.BareList
import com.muse.bench.list.ComposeList
import com.muse.bench.list.DrawnList
import com.muse.bench.list.RecyclerList
import com.muse.bench.seek.ComposeSeek
import com.muse.bench.sheet.ComposeSheet
import com.muse.core.list.SongRow
import com.muse.ui.hot.NowShowing
import com.muse.ui.hot.PlayerSheetArgs
import com.muse.ui.hot.SeekBarArgs
import com.muse.ui.hot.SongListArgs
import com.muse.ui.hot.SongListState
import kotlin.math.abs
import kotlin.math.sin

const val TAG = "MuseBench"
private val BAR_HEIGHT = 132.dp

/**
 * Draws one way of doing a song list, a player sheet or a seek bar, for measuring.
 * `--es part list|sheet|seek --es candidate NAME --es data real|synthetic --ez play true|false [--ei jump N]`
 */
class BenchActivity : ComponentActivity() {
    private val part by lazy { intent.getStringExtra("part") ?: "list" }
    private val candidate by lazy { intent.getStringExtra("candidate") ?: "none" }
    private val data by lazy { intent.getStringExtra("data") ?: "synthetic" }
    private val play by lazy { intent.getBooleanExtra("play", false) }

    private val covers by lazy { Covers(this) }
    private val listState = SongListState()
    private val wave = FloatArray(120) { 0.15f + 0.85f * abs(sin(it * 0.7f) * sin(it * 0.13f)) }
    private var rows by mutableStateOf<List<SongRow>?>(null)
    private var showing by mutableIntStateOf(3) // the row the list marks and the sheet shows
    private var silent by mutableStateOf<SilentLoad?>(null)

    private val music = if (Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_AUDIO else Manifest.permission.READ_EXTERNAL_STORAGE

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        load()
        setContent { Screen() }
    }

    override fun onStart() {
        super.onStart()
        startSilent()
    }

    override fun onStop() {
        silent?.release()
        silent = null
        super.onStop()
    }

    private fun hasAccess() = checkSelfPermission(music) == PackageManager.PERMISSION_GRANTED

    /** Real songs, and the silent player on one of them, both need music access. */
    private fun needsAccess() = (data == "real" || play) && !hasAccess()

    private fun load() {
        if (rows != null || needsAccess()) return
        // shortcut: read on the main thread so the start line and the rows come before the first frame; the bench only.
        val loaded = if (data == "real") realRows(this) else syntheticRows()
        rows = loaded
        Log.i(TAG, "part=$part candidate=$candidate data=$data rows=${loaded.size} play=$play")
    }

    private fun startSilent() {
        if (play && silent == null && hasAccess()) silent = SilentLoad(this)
    }

    @Composable
    private fun Screen() {
        val look = if (isSystemInDarkTheme()) DarkLook else LightLook
        val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
            load()
            startSilent()
        }
        Box(Modifier.fillMaxSize().background(look.page)) {
            val songs = rows
            if (songs == null) {
                BasicText(
                    "Allow music access",
                    Modifier.align(Alignment.Center).clickable { ask.launch(music) }.padding(24.dp),
                    TextStyle(color = look.text, fontSize = 16.sp),
                )
            } else {
                Candidate(songs, look)
            }
        }
    }

    @Composable
    private fun Candidate(songs: List<SongRow>, look: Look) {
        val density = LocalDensity.current
        val top = WindowInsets.statusBars.getTop(density)
        val navigation = WindowInsets.navigationBars.getBottom(density)
        val bottom = with(density) { BAR_HEIGHT.roundToPx() } + navigation
        val current = songs.getOrNull(showing)
        val full = Modifier.fillMaxSize()

        val positionMs = { silent?.positionMs() ?: 0L }
        val durationMs = silent?.durationMs?.takeIf { it > 0 } ?: 180_000L
        val seekTo: (Long) -> Unit = { silent?.seekTo(it) }

        val list = SongListArgs(
            songs, current?.id, play, listState, covers, top, bottom,
            onTap = { Log.i(TAG, "tap index=$it") },
            onMore = { Log.i(TAG, "more index=$it") },
        )
        val seek = SeekBarArgs(durationMs, positionMs, play, wave, look.accent.toArgb(), look.seamTrack.toArgb(), seekTo)
        val now = NowShowing(
            current?.id ?: 0L, current?.title ?: "", current?.about?.substringBefore(" · ") ?: "", current?.coverKey,
            durationMs, tileColor(current?.id ?: 0L), look.page.toArgb(),
        )
        val step: (Int) -> Unit = { if (songs.isNotEmpty()) showing = (showing + it).mod(songs.size) }
        val sheet = PlayerSheetArgs(
            now, play, positionMs, covers, ComposeSeek, wave, bottom,
            onNext = { step(1) }, onPrevious = { step(-1) }, onPlayPause = {}, onSeek = seekTo,
        )

        val jump = minOf(intent.getIntExtra("jump", -1), songs.lastIndex)
        LaunchedEffect(Unit) {
            if (jump >= 0) {
                repeat(2) { withFrameNanos {} } // the second callback comes after the first frame is drawn
                listState.jumpTo(jump)
            }
        }

        // One line a candidate, e.g.  "list/NAME" -> NameList.Draw(list, full)   (also: seek, sheet)
        when ("$part/$candidate") {
            "list/compose" -> ComposeList.Draw(list, full)
            "list/recycler" -> RecyclerList.Draw(list, full)
            "list/drawn" -> DrawnList.Draw(list, full)
            "list/bare" -> BareList.Draw(list, full)
            "sheet/compose" -> ComposeSheet.Draw(sheet, full)
            "seek/compose" -> Box(full, contentAlignment = Alignment.Center) {
                ComposeSeek.Draw(seek, Modifier.fillMaxWidth().padding(horizontal = 24.dp))
            }
            else -> Box(full, contentAlignment = Alignment.Center) {
                BasicText("No such candidate: $candidate", style = TextStyle(color = look.text, fontSize = 16.sp))
            }
        }

        // The Solid bar style over the bottom edge. An open sheet covers it, as the real player will.
        Box(Modifier.fillMaxSize().zIndex(if (part == "sheet") -1f else 0f), contentAlignment = Alignment.BottomCenter) {
            Box(Modifier.fillMaxWidth().height(with(density) { bottom.toDp() }).background(look.card)) {
                Box(Modifier.fillMaxWidth().height(1.dp).background(look.hairline))
            }
        }
    }
}
