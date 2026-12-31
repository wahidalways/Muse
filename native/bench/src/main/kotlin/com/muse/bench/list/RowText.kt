package com.muse.bench.list

import android.graphics.Bitmap
import android.graphics.Canvas
import android.text.Layout
import com.muse.core.list.SongRow
import kotlin.math.max
import kotlin.math.min

/** One song's words, cut to a column [column] pixels wide and measured. Drawing them measures and allocates nothing. */
internal class RowText(val song: SongRow, private val style: RowStyle, column: Int) {
    /** Set only while the row is on screen, so that the cover cache alone decides what stays in memory. */
    var picture: Bitmap? = null

    // shortcut: pieces run left to right; a right-to-left title with a " | " in it would need Android's own layout.
    /** The title, split at its " | " marks: every second piece is a mark. */
    private val pieces: Array<String>
    private val pieceX: FloatArray
    private val titleY: Int
    private val about: String
    private val aboutY: Int
    private val duration = " · ${song.duration}"
    private val durationX: Int
    private val durationY: Int

    init {
        val titleLine = line(song.title, style.titlePaint, column)
        val title = cut(song.title, titleLine)
        val cuts = listOf(0) + separators(song.title).flatMap { sequenceOf(it, it + 3) }.map { min(it, title.length) } + title.length
        pieces = Array(cuts.size - 1) { title.substring(cuts[it], cuts[it + 1]) }
        pieceX = FloatArray(pieces.size)
        for (i in 1 until pieces.size) pieceX[i] = pieceX[i - 1] + style.titlePaint.measureText(pieces[i - 1])

        val durationWidth = wide(duration, style.durationPaint)
        val durationLine = line(duration, style.durationPaint, durationWidth)
        durationX = min(wide(song.about, style.aboutPaint), max(column - durationWidth, 0))
        val aboutLine = line(song.about, style.aboutPaint, durationX)
        about = cut(song.about, aboutLine)

        val top = style.middle(titleLine.getLineBottom(0) + style.aboutGap + max(aboutLine.getLineBottom(0), durationLine.getLineBottom(0)))
        val under = top + titleLine.getLineBottom(0) + style.aboutGap
        titleY = top + titleLine.getLineBaseline(0)
        aboutY = under + aboutLine.getLineBaseline(0)
        durationY = under + durationLine.getLineBaseline(0)
    }

    /** [top] is the row's. */
    fun draw(canvas: Canvas, left: Int, top: Int) {
        for (i in pieces.indices) {
            canvas.drawText(pieces[i], left + pieceX[i], (top + titleY).toFloat(), if (i % 2 == 0) style.titlePaint else style.faintPaint)
        }
        canvas.drawText(about, left.toFloat(), (top + aboutY).toFloat(), style.aboutPaint)
        canvas.drawText(duration, (left + durationX).toFloat(), (top + durationY).toFloat(), style.durationPaint)
    }
}

/** What is left of [text] in [line], as Android cut it. */
private fun cut(text: String, line: Layout) =
    if (line.getEllipsisCount(0) == 0) text else text.substring(0, line.getEllipsisStart(0)) + "…"
