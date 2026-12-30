package com.muse.offlineplayer.spike

import android.Manifest
import android.content.ComponentName
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

/**
 * A throwaway test: Muse's Library, glass bar, mini player and Sleeve player drawn natively, playing through
 * Muse's own Kotlin player parts, to measure against Muse 2.1.1 and Poweramp on the same phone.
 */
class MainActivity : ComponentActivity() {
    private val now = NowPlaying()
    private var controller: ListenableFuture<MediaController>? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        glassBlur = intent.getBooleanExtra("blur", true)
        setContent { Gate(now) }
    }

    override fun onStart() {
        super.onStart()
        val future = MediaController.Builder(this, SessionToken(this, ComponentName(this, PlaybackService::class.java))).buildAsync()
        controller = future
        future.addListener({ if (!future.isCancelled) now.attach(future.get()) }, ContextCompat.getMainExecutor(this))
    }

    override fun onStop() {
        now.detach()
        controller?.let(MediaController::releaseFuture)
        controller = null
        super.onStop()
    }
}

/** Asks for the music permission once, reads the songs, and shows the app either way. */
@Composable
private fun Gate(now: NowPlaying) {
    val context = LocalContext.current
    val music = if (Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_AUDIO else Manifest.permission.READ_EXTERNAL_STORAGE
    var hasAccess by remember { mutableStateOf(context.checkSelfPermission(music) == PackageManager.PERMISSION_GRANTED) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        hasAccess = context.checkSelfPermission(music) == PackageManager.PERMISSION_GRANTED
    }
    val wanted = if (Build.VERSION.SDK_INT >= 33) arrayOf(music, Manifest.permission.POST_NOTIFICATIONS) else arrayOf(music)
    LaunchedEffect(Unit) { if (!hasAccess) ask.launch(wanted) }
    LaunchedEffect(hasAccess) { if (hasAccess) now.songs = withContext(Dispatchers.IO) { loadSongs(context) } }
    MuseTest(now, hasAccess) { ask.launch(wanted) }
}

@Composable
private fun MuseTest(now: NowPlaying, hasAccess: Boolean, onAskAccess: () -> Unit) {
    val look = if (isSystemInDarkTheme()) DarkLook else LightLook
    CompositionLocalProvider(LocalLook provides look) {
        val context = LocalContext.current
        val density = LocalDensity.current
        val scope = rememberCoroutineScope()
        val sheet = remember { PlayerSheet(scope) }
        val top = WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
        val bottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
        val window = LocalWindowInfo.current.containerSize
        val metrics = remember(window, top, bottom, density) {
            with(density) { Metrics(window.width.toFloat(), window.height.toFloat(), top.toPx(), bottom.toPx(), this.density) }
        }
        sheet.travel = metrics.slabTop

        val backdrop = rememberGraphicsLayer()
        val list = rememberLazyListState()
        val fold = remember(density) { BarFold(with(density) { 48.dp.toPx() }) }
        var tab by rememberSaveable { mutableIntStateOf(1) }

        LaunchedEffect(now.playing) {
            while (now.playing) {
                now.tick()
                delay(250)
            }
        }
        val coverPx = metrics.coverSize.roundToInt()
        LaunchedEffect(now.song?.id, coverPx) { now.loadArt(context, coverPx) }
        BackHandler(enabled = sheet.wantsOpen) { sheet.close() }

        Box(Modifier.fillMaxSize().background(Color.Black)) {
            // The app steps back a little while the player rises over it: a scale of what is already drawn, nothing redrawn.
            Box(Modifier.fillMaxSize().graphicsLayer {
                val scale = 1f - 0.06f * sheet.progress.value
                scaleX = scale
                scaleY = scale
            }) {
                // The page is recorded into [backdrop] as it is drawn, so the glass above can draw it again, blurred.
                Box(
                    Modifier.fillMaxSize()
                        .drawWithContent {
                            if (!glassBlur) { drawContent(); return@drawWithContent }
                            backdrop.record { this@drawWithContent.drawContent() }
                            drawLayer(backdrop)
                        }
                        .background(look.page),
                ) {
                    if (tab == 1) {
                        LibraryScreen(now, list, fold, top, bottom + DOCK_BOTTOM + MINI_HEIGHT + TABS_HEIGHT, hasAccess, onAskAccess)
                    } else {
                        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Label("${TABS[tab].label} is not part of this test", 16f, look.muted) }
                    }
                }
                Dock(
                    backdrop, now, sheet, tab,
                    onTab = { tab = it; fold.folded = false },
                    folded = fold.folded && tab == 1,
                    onUnfold = { fold.folded = false },
                    modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = bottom + DOCK_BOTTOM),
                )
            }
            Box(Modifier.fillMaxSize().drawBehind { drawRect(Color.Black, alpha = 0.45f * sheet.progress.value) })
            FullPlayer(now, sheet, metrics, top, bottom)
            FlyingCover(now, sheet, metrics)
        }
    }
}
