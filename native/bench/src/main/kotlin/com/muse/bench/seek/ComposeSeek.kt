package com.muse.bench.seek

import android.graphics.Paint
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.changedToUpIgnoreConsumed
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.muse.ui.hot.SeekBarArgs
import com.muse.ui.hot.SeekBarDrawer
import kotlinx.coroutines.delay

private val BUBBLE_HEIGHT = 28.dp
private val BUBBLE_PADDING = 10.dp
private val BUBBLE_GAP = 8.dp
private val BUBBLE_TEXT = 13.sp
private val THUMB_WIDTH = 4.dp
private val THUMB_HEIGHT = 56.dp
private const val WAVE_SHARE = 0.86f // of the thumb's height
private const val BAR_SHARE = 0.6f // of the room one bar has
private const val MAX_WAIT_MS = 250L
private const val NO_FINGER = Float.NaN

/** Candidate `compose`: a waveform that redraws only when its played part grows by a pixel or a finger moves. */
object ComposeSeek : SeekBarDrawer {
    @Composable
    override fun Draw(args: SeekBarArgs, modifier: Modifier) {
        val latest by rememberUpdatedState(args)
        var width by remember { mutableIntStateOf(0) }
        // These two are read only while drawing.
        var played by remember { mutableIntStateOf(0) }
        var finger by remember { mutableFloatStateOf(NO_FINGER) }

        LaunchedEffect(args, width) {
            if (width == 0) return@LaunchedEffect
            var position = args.positionMs()
            played = playedPx(position, args.durationMs, width)
            if (!args.playing || args.durationMs <= 0) return@LaunchedEffect
            while (true) {
                // Asleep until the next pixel is due, but never so long that a seek made elsewhere shows late.
                delay(msToNextPixel(position, args.durationMs, width).coerceAtMost(MAX_WAIT_MS))
                // Inside the callback, so the pixel is drawn in this same frame.
                withFrameNanos {
                    position = args.positionMs()
                    played = playedPx(position, args.durationMs, width)
                }
            }
        }

        val density = LocalDensity.current
        val ink = if (Color(args.accent).luminance() > 0.5f) Color.Black else Color.White
        val text = remember(density, ink) {
            Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = ink.toArgb()
                textSize = with(density) { BUBBLE_TEXT.toPx() }
                fontFeatureSettings = "tnum"
            }
        }
        val time = remember { CharArray(TIME_CHARS) }

        Box(
            modifier.height(BUBBLE_HEIGHT + BUBBLE_GAP + THUMB_HEIGHT)
                .onSizeChanged { width = it.width }
                .semantics { contentDescription = "Seek bar" }
                .pointerInput(Unit) {
                    awaitEachGesture {
                        val down = awaitFirstDown()
                        if (latest.durationMs <= 0) return@awaitEachGesture
                        // Taken from the first touch on, so a finger that wanders off the bar doesn't pull the sheet.
                        down.consume()
                        try {
                            finger = down.position.x
                            while (true) {
                                val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: break
                                if (change.isConsumed) break // Android took the touch away
                                change.consume()
                                if (change.changedToUpIgnoreConsumed()) {
                                    val ms = positionAt(change.position.x, size.width, latest.durationMs)
                                    played = playedPx(ms, latest.durationMs, size.width)
                                    latest.onSeek(ms)
                                    break
                                }
                                finger = change.position.x
                            }
                        } finally {
                            finger = NO_FINGER
                        }
                    }
                }
                // A layer of its own, so a step redraws nothing around it.
                .graphicsLayer { clip = true }
                .drawBehind {
                    val held = !finger.isNaN()
                    val x = if (held) finger.coerceIn(0f, size.width) else played.toFloat()
                    drawWave(args.wave, x, Color(args.accent), Color(args.rest))
                    if (held) {
                        val start = writeTime(positionAt(finger, size.width.toInt(), args.durationMs), time)
                        drawBubble(time, start, x, Color(args.accent), text)
                    }
                },
        )
    }
}

private fun DrawScope.drawWave(wave: FloatArray, x: Float, accent: Color, rest: Color) {
    val thumbHeight = THUMB_HEIGHT.toPx()
    val middle = size.height - thumbHeight / 2f
    if (wave.isEmpty()) {
        val line = 3.dp.toPx()
        drawRect(rest, Offset(0f, middle - line / 2f), Size(size.width, line))
        drawRect(accent, Offset(0f, middle - line / 2f), Size(x, line))
    } else {
        val room = size.width / wave.size
        val bar = room * BAR_SHARE
        for (i in wave.indices) {
            val center = (i + 0.5f) * room
            val tall = (wave[i] * thumbHeight * WAVE_SHARE).coerceAtLeast(bar)
            drawRoundRect(if (center < x) accent else rest, Offset(center - bar / 2f, middle - tall / 2f), Size(bar, tall), CornerRadius(bar / 2f))
        }
    }
    val thumb = THUMB_WIDTH.toPx()
    val left = (x - thumb / 2f).coerceIn(0f, maxOf(size.width - thumb, 0f))
    drawRoundRect(accent, Offset(left, middle - thumbHeight / 2f), Size(thumb, thumbHeight), CornerRadius(thumb / 2f))
}

private fun DrawScope.drawBubble(time: CharArray, start: Int, x: Float, color: Color, text: Paint) {
    val count = time.size - start
    val height = BUBBLE_HEIGHT.toPx()
    val words = text.measureText(time, start, count)
    val width = words + 2f * BUBBLE_PADDING.toPx()
    val left = (x - width / 2f).coerceIn(0f, maxOf(size.width - width, 0f))
    drawRoundRect(color, Offset(left, 0f), Size(width, height), CornerRadius(height / 2f))
    val baseline = (height - text.ascent() - text.descent()) / 2f
    drawIntoCanvas { it.nativeCanvas.drawText(time, start, count, left + (width - words) / 2f, baseline, text) }
}
