package com.muse.offlineplayer.spike

import android.content.ContentUris
import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.provider.MediaStore.Audio.Media
import android.util.LruCache
import android.util.Size
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.core.graphics.ColorUtils
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

data class Song(
    val id: Long, val title: String, val artist: String, val album: String,
    val albumId: Long, val durationMs: Long, val format: String,
) {
    val uri: Uri get() = ContentUris.withAppendedId(Media.EXTERNAL_CONTENT_URI, id)

    fun toMediaItem(): MediaItem = MediaItem.Builder()
        .setMediaId(id.toString())
        .setUri(uri)
        .setMediaMetadata(
            MediaMetadata.Builder().setTitle(title).setArtist(artist).setAlbumTitle(album)
                .setArtworkUri(ContentUris.withAppendedId(ALBUM_ART, albumId)).build()
        )
        .build()
}

private val ALBUM_ART: Uri = Uri.parse("content://media/external/audio/albumart")

/** Every song Android lists as music, by title: what Muse's Library shows with its default sort. */
fun loadSongs(context: Context): List<Song> {
    val columns = arrayOf(Media._ID, Media.TITLE, Media.ARTIST, Media.ALBUM, Media.ALBUM_ID, Media.DURATION, Media.MIME_TYPE)
    val songs = ArrayList<Song>()
    context.contentResolver.query(Media.EXTERNAL_CONTENT_URI, columns, "${Media.IS_MUSIC} != 0", null, "${Media.TITLE} COLLATE NOCASE")?.use { rows ->
        while (rows.moveToNext()) {
            val artist = rows.getString(2)
            songs += Song(
                id = rows.getLong(0),
                title = rows.getString(1) ?: "Unknown",
                artist = if (artist == null || artist == "<unknown>") "Unknown artist" else artist,
                album = rows.getString(3) ?: "",
                albumId = rows.getLong(4),
                durationMs = rows.getLong(5),
                format = formatOf(rows.getString(6)),
            )
        }
    }
    return songs
}

private fun formatOf(mime: String?): String = when (mime) {
    "audio/mpeg" -> "MP3"
    "audio/mp4", "audio/m4a", "audio/x-m4a" -> "M4A"
    "audio/flac", "audio/x-flac" -> "FLAC"
    "audio/x-wav", "audio/wav" -> "WAV"
    "audio/ogg" -> "OGG"
    else -> mime?.substringAfter('/')?.removePrefix("x-")?.uppercase()?.take(5) ?: "AUDIO"
}

/**
 * Covers, read from the song files by Android and kept in memory.
 * shortcut: a memory cache only, an eighth of the app's heap; the real app keeps Muse's ready-made cover files on disk.
 */
object Covers {
    /** Stands for "this song has no cover", so it is not asked for again on every scroll past it. */
    val NONE: ImageBitmap = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888).asImageBitmap()

    private val cache = object : LruCache<String, ImageBitmap>((Runtime.getRuntime().maxMemory() / 8).toInt()) {
        override fun sizeOf(key: String, value: ImageBitmap) = value.asAndroidBitmap().allocationByteCount
    }

    fun cached(song: Song, px: Int): ImageBitmap? = cache.get("${song.id}/$px")

    suspend fun load(context: Context, song: Song, px: Int): ImageBitmap = withContext(Dispatchers.IO) {
        val key = "${song.id}/$px"
        cache.get(key) ?: (runCatching { context.contentResolver.loadThumbnail(song.uri, Size(px, px), null).asImageBitmap() }.getOrNull() ?: NONE)
            .also { cache.put(key, it) }
    }
}

/** A cover's colour, which the Sleeve player's paper and ink come from. */
class Tone(val hue: Float, val saturation: Float, val grey: Boolean) {
    companion object {
        val Grey = Tone(0f, 0f, true)

        fun of(cover: ImageBitmap): Tone {
            if (cover === Covers.NONE) return Grey
            val source = cover.asAndroidBitmap()
            val readable = if (source.config == Bitmap.Config.HARDWARE) source.copy(Bitmap.Config.ARGB_8888, false) else source
            val hsl = FloatArray(3)
            ColorUtils.colorToHSL(Bitmap.createScaledBitmap(readable, 1, 1, true).getPixel(0, 0), hsl)
            return Tone(hsl[0], hsl[1], hsl[1] < 0.08f)
        }
    }
}

class SleeveColours(val board: Color, val ink: Color, val obi: Color, val obiInk: Color)

/** src/player/skins/sleeve/edition.ts: flat paper in the cover's hue, ink and the obi strip to match. */
fun sleeveColours(tone: Tone, dark: Boolean): SleeveColours {
    val h = tone.hue
    val s = tone.saturation
    return when {
        tone.grey && dark -> SleeveColours(Color(0xFF141517), Color(0xFFECEBE6), Color(0xFFD8D7D1), Color(0xFF1C1D1A))
        tone.grey -> SleeveColours(Color(0xFFE7E6E0), Color(0xFF1C1D1A), Color(0xFF22231F), Color(0xFFE7E6E0))
        dark -> SleeveColours(
            board = Color.hsl(h, (0.28f + 0.30f * s).coerceIn(0.28f, 0.56f), 0.11f),
            ink = Color.hsl(h, (0.30f + 0.30f * s).coerceIn(0.30f, 0.60f), 0.92f),
            obi = Color.hsl(h, (0.26f + 0.40f * s).coerceIn(0.26f, 0.66f), 0.85f),
            obiInk = Color.hsl(h, (0.36f + 0.26f * s).coerceIn(0.36f, 0.62f), 0.16f),
        )
        else -> SleeveColours(
            board = Color.hsl(h, (0.26f + 0.40f * s).coerceIn(0.26f, 0.66f), 0.85f),
            ink = Color.hsl(h, (0.36f + 0.26f * s).coerceIn(0.36f, 0.62f), 0.16f),
            obi = Color.hsl((h + 30f) % 360f, (0.60f + 0.30f * s).coerceIn(0.60f, 0.88f), 0.58f),
            obiInk = Color.hsl((h + 30f) % 360f, 0.70f, 0.09f),
        )
    }
}

/** What the screens read about playback, and their way to control it. The player itself lives in PlaybackService. */
class NowPlaying : Player.Listener {
    var songs by mutableStateOf<List<Song>>(emptyList())
    private var currentId by mutableLongStateOf(-1L)
    val song: Song? by derivedStateOf { songs.firstOrNull { it.id == currentId } }
    var playing by mutableStateOf(false)
        private set
    var positionMs by mutableLongStateOf(0L)
        private set

    /** The playing song's cover at full size, and its colour. */
    var art by mutableStateOf<ImageBitmap?>(null)
        private set
    var tone by mutableStateOf(Tone.Grey)
        private set

    private var player: Player? = null
    private var queued = false

    val fraction: Float
        get() = song?.takeIf { it.durationMs > 0 }?.let { (positionMs.toFloat() / it.durationMs).coerceIn(0f, 1f) } ?: 0f

    fun attach(player: Player) {
        this.player = player
        player.addListener(this)
        sync()
    }

    fun detach() {
        player?.removeListener(this)
        player = null
        queued = false
    }

    override fun onEvents(player: Player, events: Player.Events) = sync()

    private fun sync() {
        val player = player ?: return
        currentId = player.currentMediaItem?.mediaId?.toLongOrNull() ?: -1L
        // Play was asked for: the button must not flicker back while the song still loads.
        playing = player.playWhenReady && player.playbackState != Player.STATE_ENDED && player.playbackState != Player.STATE_IDLE
        positionMs = player.currentPosition
    }

    /** Called four times a second while a song plays. */
    fun tick() {
        positionMs = player?.currentPosition ?: return
    }

    fun play(index: Int) {
        val player = player ?: return
        if (queued) {
            player.seekTo(index, 0L)
        } else {
            player.setMediaItems(songs.map(Song::toMediaItem), index, 0L)
            queued = true
        }
        player.prepare()
        player.play()
    }

    fun toggle() {
        val player = player ?: return
        if (player.playWhenReady) player.pause() else {
            player.prepare()
            player.play()
        }
    }

    fun next() = player?.seekToNextMediaItem() ?: Unit
    fun previous() = player?.seekToPreviousMediaItem() ?: Unit

    fun seekTo(fraction: Float) {
        val length = song?.durationMs ?: return
        player?.seekTo((fraction.coerceIn(0f, 1f) * length).toLong())
    }

    suspend fun loadArt(context: Context, px: Int) {
        val song = song
        if (song == null) {
            art = null
            tone = Tone.Grey
            return
        }
        val cover = Covers.load(context, song, px)
        tone = withContext(Dispatchers.Default) { Tone.of(cover) }
        art = cover.takeUnless { it === Covers.NONE }
    }
}
