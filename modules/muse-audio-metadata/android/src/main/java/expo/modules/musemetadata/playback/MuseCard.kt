package expo.modules.musemetadata.playback

import android.app.PendingIntent
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Shader
import android.os.SystemClock
import android.widget.RemoteViews
import expo.modules.musemetadata.R
import expo.modules.musemetadata.colorsOf
import kotlin.math.max
import kotlin.math.min

/**
 * Muse's own playback card: the cover's deep colour, the song's waveform and a play key in the cover's pale colour.
 * Android draws it from pictures and plain views (RemoteViews), so the wave moves only when the card is sent again.
 */
internal object MuseCard {
  private class Look(val board: Int, val ink: Int, val key: Int, val onKey: Int)

  /** Sleeve's dark edition (src/player/skins/sleeve/edition.ts): keep the numbers in step. */
  private val NEUTRAL = Look(0xFF141517.toInt(), 0xFFECEBE6.toInt(), 0xFFD8D7D1.toInt(), 0xFF1C1D1A.toInt())
  private const val MIN_COLORFULNESS = 0.12

  private val SEEK_ZONES = intArrayOf(
    R.id.muse_card_seek_0, R.id.muse_card_seek_1, R.id.muse_card_seek_2, R.id.muse_card_seek_3, R.id.muse_card_seek_4,
    R.id.muse_card_seek_5, R.id.muse_card_seek_6, R.id.muse_card_seek_7, R.id.muse_card_seek_8, R.id.muse_card_seek_9,
  )

  /** The song's 0..1 bars, null while unknown: a plain line then. */
  @Volatile var waveform: FloatArray? = null

  // The last cover's rounded copy and colours: the card is sent every few seconds with the same one.
  private var artwork: Bitmap? = null
  private var cover: Bitmap? = null
  private var look = NEUTRAL

  @Synchronized
  private fun prepare(context: Context, art: Bitmap?) {
    if (art === artwork && (art == null || cover != null)) return
    artwork = art
    cover = art?.let { rounded(it, (56 * context.resources.displayMetrics.density).toInt()) }
    look = art?.let { lookOf(it) } ?: NEUTRAL
  }

  fun color(context: Context, art: Bitmap?): Int {
    prepare(context, art)
    return look.board
  }

  /** [actions]: previous, play or pause, next, favourite, then one for each tenth of the song. */
  fun views(
    context: Context,
    open: Boolean,
    title: String,
    artist: String,
    art: Bitmap?,
    positionMs: Long,
    durationMs: Long,
    isPlaying: Boolean,
    favorite: Int,
    actions: Array<PendingIntent>,
  ): RemoteViews {
    prepare(context, art)
    val colors = look
    val views = RemoteViews(context.packageName, if (open) R.layout.muse_card_open else R.layout.muse_card_closed)
    val played = if (durationMs > 0) (positionMs.toFloat() / durationMs).coerceIn(0f, 1f) else 0f
    views.setInt(R.id.muse_card_panel, "setColorFilter", colors.board)
    views.setInt(R.id.muse_card_key, "setColorFilter", colors.key)
    views.setInt(R.id.muse_card_glyph, "setColorFilter", colors.onKey)
    views.setImageViewResource(R.id.muse_card_glyph, if (isPlaying) R.drawable.muse_card_pause else R.drawable.muse_card_play)
    views.setContentDescription(R.id.muse_card_toggle, if (isPlaying) "Pause" else "Play")
    views.setInt(R.id.muse_card_next, "setColorFilter", colors.ink)
    views.setTextViewText(R.id.muse_card_title, title)
    views.setTextColor(R.id.muse_card_title, colors.ink)
    val picture = cover
    views.setViewVisibility(R.id.muse_card_cover, if (picture == null) android.view.View.GONE else android.view.View.VISIBLE)
    if (picture != null) views.setImageViewBitmap(R.id.muse_card_cover, picture)
    val density = context.resources.displayMetrics.density
    views.setImageViewBitmap(
      R.id.muse_card_wave,
      if (open) wave(300, 44, 60, played, colors, density) else wave(150, 18, 36, played, colors, density),
    )
    views.setOnClickPendingIntent(R.id.muse_card_toggle, actions[1])
    views.setOnClickPendingIntent(R.id.muse_card_next, actions[2])
    if (!open) return views

    views.setTextViewText(R.id.muse_card_artist, artist)
    views.setTextColor(R.id.muse_card_artist, withAlpha(colors.ink, 0xC8))
    views.setInt(R.id.muse_card_previous, "setColorFilter", colors.ink)
    views.setOnClickPendingIntent(R.id.muse_card_previous, actions[0])
    views.setViewVisibility(R.id.muse_card_favorite, if (favorite < 0) android.view.View.INVISIBLE else android.view.View.VISIBLE)
    views.setImageViewResource(R.id.muse_card_favorite, if (favorite == 1) R.drawable.muse_card_heart_on else R.drawable.muse_card_heart_off)
    views.setContentDescription(R.id.muse_card_favorite, if (favorite == 1) "Remove from Favorites" else "Add to Favorites")
    views.setInt(R.id.muse_card_favorite, "setColorFilter", colors.ink)
    views.setOnClickPendingIntent(R.id.muse_card_favorite, actions[3])
    SEEK_ZONES.forEachIndexed { index, id -> views.setOnClickPendingIntent(id, actions[4 + index]) }

    // Android's own clocks count between two cards; paused, the times are plain text.
    val now = SystemClock.elapsedRealtime()
    val left = max(0L, durationMs - positionMs)
    views.setChronometer(R.id.muse_card_played, now - positionMs, null, isPlaying)
    views.setChronometerCountDown(R.id.muse_card_left, true)
    views.setChronometer(R.id.muse_card_left, now + left, "\u2212%s", isPlaying && durationMs > 0)
    if (!isPlaying || durationMs <= 0) {
      views.setTextViewText(R.id.muse_card_played, clock(positionMs))
      views.setTextViewText(R.id.muse_card_left, if (durationMs > 0) "\u2212" + clock(left) else "")
    }
    for (id in intArrayOf(R.id.muse_card_played, R.id.muse_card_left)) views.setTextColor(id, withAlpha(colors.ink, 0xDC))
    return views
  }

  private fun clock(ms: Long): String {
    val seconds = ms / 1000
    val tail = "%02d".format(java.util.Locale.ROOT, seconds % 60)
    return if (seconds >= 3600) {
      "${seconds / 3600}:${"%02d".format(java.util.Locale.ROOT, seconds / 60 % 60)}:$tail"
    } else {
      "%02d".format(java.util.Locale.ROOT, seconds / 60) + ":" + tail
    }
  }

  private fun wave(widthDp: Int, heightDp: Int, bars: Int, played: Float, colors: Look, density: Float): Bitmap {
    val width = (widthDp * density).toInt()
    val height = (heightDp * density).toInt()
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val on = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = colors.key }
    val off = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = withAlpha(colors.ink, 0x52) }
    val song = waveform
    val place = played * width
    if (song == null || song.isEmpty()) {
      val half = 2 * density
      canvas.drawRoundRect(0f, height / 2f - half, width.toFloat(), height / 2f + half, half, half, off)
      canvas.drawRoundRect(0f, height / 2f - half, max(place, 2 * half), height / 2f + half, half, half, on)
      return bitmap
    }
    val step = width.toFloat() / bars
    val thick = step * 0.56f
    for (bar in 0 until bars) {
      // The loudest of the song's bars that fall in this one.
      val from = bar * song.size / bars
      val level = (from until max(from + 1, (bar + 1) * song.size / bars)).maxOf { song[min(it, song.size - 1)] }
      val tall = max(thick, level.coerceIn(0f, 1f) * height)
      val x = bar * step + (step - thick) / 2
      canvas.drawRoundRect(x, (height - tall) / 2, x + thick, (height + tall) / 2, thick / 2, thick / 2, if (x < place) on else off)
    }
    return bitmap
  }

  /** The middle square of a cover, with round corners. */
  private fun rounded(art: Bitmap, side: Int): Bitmap {
    val scale = side.toFloat() / min(art.width, art.height)
    val shader = BitmapShader(art, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
    shader.setLocalMatrix(Matrix().apply {
      setScale(scale, scale)
      postTranslate((side - art.width * scale) / 2, (side - art.height * scale) / 2)
    })
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply { this.shader = shader }
    val result = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888)
    Canvas(result).drawRoundRect(0f, 0f, side.toFloat(), side.toFloat(), side * 0.21f, side * 0.21f, paint)
    return result
  }

  private fun lookOf(art: Bitmap): Look {
    val small = Bitmap.createScaledBitmap(art, 32, 32, true)
    val colors = colorsOf(small)
    if (small !== art) small.recycle()
    if (colors == null || (colors["colorfulness"] ?: 0.0) < MIN_COLORFULNESS) return NEUTRAL
    val hue = colors.getValue("hue")
    val s = colors["saturation"] ?: 0.6
    return Look(
      board = hsl(hue, (28 + 30 * s).coerceIn(28.0, 56.0), 11.0),
      ink = hsl(hue, (30 + 30 * s).coerceIn(30.0, 60.0), 92.0),
      key = hsl(hue, (26 + 40 * s).coerceIn(26.0, 66.0), 85.0),
      onKey = hsl(hue, (36 + 26 * s).coerceIn(36.0, 62.0), 16.0),
    )
  }

  /** Hue in degrees, saturation and lightness in percent. */
  private fun hsl(hue: Double, saturation: Double, lightness: Double): Int {
    val l = lightness / 100
    val value = l + saturation / 100 * min(l, 1 - l)
    return Color.HSVToColor(floatArrayOf((hue % 360).toFloat(), (2 * (1 - l / value)).toFloat(), value.toFloat()))
  }

  private fun withAlpha(color: Int, alpha: Int) = (color and 0xFFFFFF) or (alpha shl 24)
}
