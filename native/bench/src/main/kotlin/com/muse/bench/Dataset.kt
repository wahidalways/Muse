package com.muse.bench

import android.content.ContentUris
import android.content.Context
import android.net.Uri
import android.provider.MediaStore.Audio.Media
import com.muse.core.list.SongRow
import com.muse.core.text.trackDuration
import kotlin.random.Random

private val BANGLA = listOf(
    "আকাশের ঠিকানা", "বৃষ্টি ভেজা দুপুর", "নদীর ওপারে", "সন্ধ্যার গান", "ফিরে এসো",
    "মনের জানালা", "শরতের মেঘ", "রাতের শেষ ট্রেন", "পুরনো চিঠি", "তোমার জন্য",
    "জোনাকির আলো", "ভোরের পাখি", "একলা পথিক", "স্মৃতির শহর", "নীল খাম",
    "বসন্ত বাতাস", "দূরের পাহাড়", "চাঁদের হাট", "শেষ বিকেল", "ঘরে ফেরা",
)
private val ENGLISH = listOf(
    "Morning Light", "Paper Boats", "The Long Way Home", "Glass River", "Night Drive",
    "Quiet Streets", "Northern Sky", "Small Hours", "Harbour", "Slow Weather",
)

/** Made-up songs with the hard cases a list meets: long, Bangla and " | " titles, and missing covers. */
fun syntheticRows(count: Int = 2000): List<SongRow> {
    val random = Random(20261231)
    return List(count) { i ->
        val words = if (i % 5 == 0) BANGLA else ENGLISH
        var title = words.random(random)
        if (i % 9 == 0) title += " | Part ${i % 12 + 1}"
        if (i % 7 == 0) while (title.length <= 90) title += " " + words.random(random)
        SongRow(
            id = i + 1L,
            title = title,
            about = "Artist ${random.nextInt(1, 120)} · Album ${random.nextInt(1, 300)}",
            duration = trackDuration(random.nextInt(60, 600).toDouble()),
            coverKey = if (i % 4 == 0) null else "tile/${i + 1}",
        )
    }
}

/** Every song Android lists as music, by title, as the spike reads them. Needs music access. */
fun realRows(context: Context): List<SongRow> {
    val columns = arrayOf(Media._ID, Media.TITLE, Media.ARTIST, Media.ALBUM, Media.ALBUM_ID, Media.DURATION)
    val rows = ArrayList<SongRow>()
    context.contentResolver.query(Media.EXTERNAL_CONTENT_URI, columns, "${Media.IS_MUSIC} != 0", null, "${Media.TITLE} COLLATE NOCASE")?.use {
        while (it.moveToNext()) {
            val artist = it.getString(2).takeUnless { name -> name == null || name == "<unknown>" } ?: "Unknown artist"
            val album = it.getString(3) ?: ""
            rows += SongRow(
                id = it.getLong(0),
                title = it.getString(1) ?: "Unknown",
                about = if (album.isEmpty()) artist else "$artist · $album",
                duration = trackDuration(it.getLong(5) / 1000.0),
                coverKey = "song/${it.getLong(0)}/${it.getLong(4)}",
            )
        }
    }
    return rows
}

/** The first song of a minute or longer, by title, and its length: what [SilentLoad] plays. */
fun firstLongSong(context: Context): Pair<Uri, Long>? =
    context.contentResolver.query(
        Media.EXTERNAL_CONTENT_URI, arrayOf(Media._ID, Media.DURATION),
        "${Media.IS_MUSIC} != 0 AND ${Media.DURATION} >= 60000", null, "${Media.TITLE} COLLATE NOCASE",
    )?.use {
        if (it.moveToFirst()) ContentUris.withAppendedId(Media.EXTERNAL_CONTENT_URI, it.getLong(0)) to it.getLong(1) else null
    }
