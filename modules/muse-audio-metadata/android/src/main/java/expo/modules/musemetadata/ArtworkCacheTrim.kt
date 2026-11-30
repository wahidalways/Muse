package expo.modules.musemetadata

import java.io.File

/** Past this, saved covers are trimmed (oldest first)... */
internal const val ARTWORK_CACHE_LIMIT = 300L * 1024 * 1024
/** ...down to this, so it does not trim again the next day. */
internal const val ARTWORK_CACHE_TRIMMED = 250L * 1024 * 1024
/** Totalling the folder reads every file's size, so it is done at most this often. */
internal const val ARTWORK_TRIM_INTERVAL_MS = 24L * 60 * 60 * 1000
internal const val ARTWORK_TRIM_MARKER = ".trim-check"

/**
 * Keeps cache/muse-artwork (every saved cover, all its folders) under
 * ARTWORK_CACHE_LIMIT: past it, the oldest files go until it is back under
 * ARTWORK_CACHE_TRIMMED. Each trimmed cover is made again from the song the
 * next time it shows, as after Settings › Storage clears the folder. Checked
 * at most once a day (the marker file's time). Returns the bytes deleted.
 */
internal fun trimArtworkCache(root: File, now: Long = System.currentTimeMillis()): Long {
  val marker = File(root, ARTWORK_TRIM_MARKER)
  if (now - marker.lastModified() in 0 until ARTWORK_TRIM_INTERVAL_MS) {
    return 0
  }
  val files = root.walkTopDown()
    .filter { it.isFile && it != marker }
    .map { Triple(it, it.length(), it.lastModified()) }
    .toList()
  var total = files.sumOf { it.second }
  var deleted = 0L
  if (total > ARTWORK_CACHE_LIMIT) {
    for ((file, size, _) in files.sortedBy { it.third }) {
      if (total <= ARTWORK_CACHE_TRIMMED) {
        break
      }
      if (file.delete()) {
        total -= size
        deleted += size
      }
    }
  }
  root.mkdirs()
  if (!marker.createNewFile()) {
    marker.setLastModified(now)
  }
  return deleted
}
