package com.muse.bench

import android.content.ContentUris
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Shader
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.provider.MediaStore.Audio.Media
import android.util.LruCache
import android.util.Size
import com.muse.ui.hot.CoverSource
import java.util.concurrent.Executors

/** The colour of a made-up song's cover. */
fun tileColor(id: Long): Int = Color.HSVToColor(floatArrayOf((id * 47 % 360).toFloat(), 0.45f, 0.65f))

/**
 * Covers for keys "tile/ID" (a plain colour) and "song/ID/ALBUM_ID" (read by Android), corners cut into the picture.
 * Everything but [load] runs on the main thread.
 */
class Covers(context: Context) : CoverSource {
    private data class Want(val key: String, val sizePx: Int, val cornerPx: Int)

    private val resolver = context.applicationContext.contentResolver
    private val main = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor()
    private val cache = object : LruCache<Want, Bitmap>((Runtime.getRuntime().maxMemory() / 8).toInt()) {
        override fun sizeOf(key: Want, value: Bitmap) = value.allocationByteCount
    }
    private val missing = HashSet<Want>()
    private val waiting = LinkedHashMap<Want, MutableList<() -> Unit>>()
    private var busy: Want? = null
    private var held = false

    override fun peek(key: String, sizePx: Int, cornerPx: Int): Bitmap? = cache.get(Want(key, sizePx, cornerPx))

    override fun want(key: String, sizePx: Int, cornerPx: Int, onReady: () -> Unit) {
        val want = Want(key, sizePx, cornerPx)
        // Known to have no picture: calling back again would only make the caller ask again.
        if (want in missing) return
        if (cache.get(want) != null) {
            main.post(onReady)
            return
        }
        // Back to the end of the line: the newest request is what is on screen now.
        val callbacks = waiting.remove(want) ?: mutableListOf()
        callbacks += onReady
        waiting[want] = callbacks
        next()
    }

    override fun hold(fast: Boolean) {
        if (fast != held) Log.i(TAG, "hold=$fast")
        held = fast
        next()
    }

    /** One picture at a time, so [hold] stops everything but the one already being made. */
    private fun next() {
        if (held || busy != null) return
        val want = waiting.keys.lastOrNull() ?: return
        busy = want
        worker.execute {
            val picture = runCatching { load(want) }
                .onFailure { Log.w(TAG, "cover=missing ${want.key} ${it.javaClass.simpleName}") }
                .getOrNull()
            main.post {
                if (picture == null) missing += want else cache.put(want, picture)
                busy = null
                waiting.remove(want)?.forEach { it() }
                next()
            }
        }
    }

    private fun load(want: Want): Bitmap {
        val (kind, id) = want.key.split('/')
        val size = want.sizePx
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        if (kind == "tile") {
            paint.color = tileColor(id.toLong())
        } else {
            val source = read(id.toLong(), want.key.substringAfterLast('/').toLong(), size)
            val scale = size.toFloat() / minOf(source.width, source.height)
            paint.shader = BitmapShader(source, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply {
                setLocalMatrix(android.graphics.Matrix().apply {
                    setScale(scale, scale)
                    postTranslate((size - source.width * scale) / 2f, (size - source.height * scale) / 2f)
                })
            }
        }
        val picture = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val corner = want.cornerPx.toFloat()
        Canvas(picture).drawRoundRect(0f, 0f, size.toFloat(), size.toFloat(), corner, corner, paint)
        picture.prepareToDraw()
        return picture
    }

    private fun read(songId: Long, albumId: Long, size: Int): Bitmap =
        if (Build.VERSION.SDK_INT >= 29) {
            resolver.loadThumbnail(ContentUris.withAppendedId(Media.EXTERNAL_CONTENT_URI, songId), Size(size, size), null)
        } else {
            // shortcut: album art decoded at full size before Android 10; sample it down if an old phone runs short of memory.
            val art = ContentUris.withAppendedId(Uri.parse("content://media/external/audio/albumart"), albumId)
            resolver.openInputStream(art)!!.use { BitmapFactory.decodeStream(it)!! }
        }
}
