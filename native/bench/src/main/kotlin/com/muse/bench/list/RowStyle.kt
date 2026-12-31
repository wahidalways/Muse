package com.muse.bench.list

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.os.Build
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFontFamilyResolver
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.muse.bench.DarkLook
import com.muse.bench.Glyph
import com.muse.bench.Ionicons
import com.muse.bench.LightLook
import com.muse.bench.Look
import com.muse.bench.RowLook
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.roundToInt

/** The style for the system's light or dark look and text size, with the very typefaces Compose uses for the same text. */
@Composable
internal fun rememberRowStyle(): RowStyle {
    val look = if (isSystemInDarkTheme()) DarkLook else LightLook
    val density = LocalDensity.current
    val fonts = LocalFontFamilyResolver.current
    val semiBold = fonts.resolve(FontFamily.Default, FontWeight.SemiBold).value as Typeface
    val normal = fonts.resolve(FontFamily.Default).value as Typeface
    val icons = fonts.resolve(Ionicons).value as Typeface
    return remember(look, density) { RowStyle(look, density, semiBold, normal, icons) }
}

/** The row's sizes in pixels, its paints and its signs. */
internal class RowStyle(look: Look, density: Density, semiBold: Typeface, normal: Typeface, icons: Typeface) {
    val scale = density.density
    val start: Int
    val end: Int
    val padding: Int
    val cover: Int
    val coverCornerPx: Int
    val coverCorner: Float
    val gap: Int
    val aboutGap: Int
    val moreWidth: Int
    val moreHeight: Int
    val corner: Float
    val outset: Float
    val edge: Float
    val stroke: Paint
    val barsWidth: Int
    val barsHeight: Int
    val titlePaint: TextPaint
    val faintPaint: TextPaint
    val aboutPaint: TextPaint
    val durationPaint: TextPaint
    val more: Sign
    val notes: Sign
    val pause: Sign
    val rowHeight: Int

    val card = look.card.toArgb()
    val current = look.text.copy(alpha = CARD_ALPHA).toArgb()
    val faint = look.subtitle.copy(alpha = FAINT_ALPHA).toArgb()
    val raised = look.raised.toArgb()
    val veil = androidx.compose.ui.graphics.Color.Black.copy(alpha = VEIL_ALPHA).toArgb()
    val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    val barsPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }

    init {
        with(density) {
            start = RowLook.paddingStart.roundToPx()
            end = RowLook.paddingEnd.roundToPx()
            padding = RowLook.paddingVertical.roundToPx()
            cover = RowLook.coverSize.roundToPx()
            coverCornerPx = RowLook.coverCorner.roundToPx()
            coverCorner = RowLook.coverCorner.toPx()
            gap = RowLook.coverGap.roundToPx()
            aboutGap = RowLook.aboutGap.roundToPx()
            moreWidth = RowLook.moreWidth.roundToPx()
            moreHeight = RowLook.moreHeight.roundToPx()
            corner = RowLook.corner.toPx()
            outset = RowLook.cardOutset.toPx()
            edge = ceil(1.dp.toPx())
            stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                this.style = Paint.Style.STROKE
                strokeWidth = edge
                color = look.coverEdge.toArgb()
            }
            barsWidth = BARS_WIDTH.roundToPx()
            barsHeight = BARS_HEIGHT.roundToPx()
            titlePaint = paint(semiBold, RowLook.titleSize.toPx(), look.text.toArgb())
            faintPaint = TextPaint(titlePaint).apply { color = faint }
            aboutPaint = paint(normal, RowLook.aboutSize.toPx(), look.subtitle.toArgb())
            durationPaint = paint(normal, RowLook.aboutSize.toPx(), look.subtitle.toArgb()).apply { fontFeatureSettings = "tnum" }
            more = Sign(Glyph.More, paint(icons, RowLook.moreSize.toPx(), look.muted.toArgb()), moreWidth, moreHeight)
            notes = Sign(Glyph.Notes, paint(icons, (RowLook.coverSize * TILE_GLYPH).toPx(), look.muted.toArgb()), cover, cover)
            pause = Sign(Glyph.Pause, paint(icons, PAUSE_SIZE.toPx(), Color.WHITE), cover, cover)
            val text = line("A", titlePaint, cover).height + aboutGap + line("A", aboutPaint, cover).height
            // shortcut: one height from Latin text; a taller script could need more only far above text size 1.3.
            rowHeight = max(RowLook.minHeight.roundToPx(), 2 * padding + maxOf(cover, text, moreHeight))
        }
    }

    private fun paint(face: Typeface, size: Float, colour: Int) = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = face
        textSize = size
        color = colour
    }

    /** Where something [size] high sits, centred between the row's paddings. */
    fun middle(size: Int) = padding + centre(rowHeight - 2 * padding, size)
}

internal fun centre(space: Int, size: Int) = ((space - size) / 2f).roundToInt()

/** One icon, measured once, centred in a box. */
internal class Sign(code: Int, private val paint: TextPaint, boxWidth: Int, boxHeight: Int) {
    private val text = String(Character.toChars(code))
    private val x: Int
    private val y: Int

    init {
        val measured = line(text, paint, wide(text, paint))
        x = centre(boxWidth, measured.width)
        y = centre(boxHeight, measured.height) + measured.getLineBaseline(0)
    }

    /** [left] and [top] are the box's. */
    fun draw(canvas: Canvas, left: Int, top: Int) = canvas.drawText(text, (left + x).toFloat(), (top + y).toFloat(), paint)
}

internal fun wide(text: CharSequence, paint: TextPaint) = ceil(Layout.getDesiredWidth(text, paint)).toInt()

/** One line ending in "…", with the metrics Compose's text has. */
internal fun line(text: CharSequence, paint: TextPaint, width: Int): StaticLayout =
    StaticLayout.Builder.obtain(text, 0, text.length, paint, max(width, 0))
        .setIncludePad(false)
        .setMaxLines(1)
        .setEllipsize(TextUtils.TruncateAt.END)
        .apply { if (Build.VERSION.SDK_INT >= 28) setUseLineSpacingFromFallbacks(true) }
        .build()
