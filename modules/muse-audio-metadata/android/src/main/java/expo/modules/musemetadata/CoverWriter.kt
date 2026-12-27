package expo.modules.musemetadata

import android.content.Context
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import android.system.Os
import com.kyant.taglib.Picture
import com.kyant.taglib.TagLib
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.util.zip.CRC32

private const val FRONT = "Front Cover"
private const val WORK_FOLDER = "cover-writes"

/**
 * Puts a chosen cover into the song's own file, as its front cover, so other players show it too. The file's own
 * pictures stay behind it, so taking the cover out again brings them back.
 *
 * The song is never edited where it lies. A copy is, then the copy is read back: the cover must be there and every
 * byte of sound the same. Only then is it written over the song (in place: a new file would get a new id, and lose its
 * plays, playlists and rating). The checked copy stays until that is done, so a phone that dies halfway finishes at
 * the next start.
 */
internal object CoverWriter {
  /**
   * `add` becomes the front cover (null: none) and the picture Muse wrote before (`remove`, its CRC-32) goes.
   * Returns the CRC-32 of the picture now in the file, or 0 for none. Throws when the song is left as it was.
   */
  @Synchronized
  fun write(context: Context, trackId: String, add: File?, remove: Long): Long {
    val uri = TrackFiles.uriOf(context, trackId) ?: throw IllegalStateException("Song not found.")
    val folder = File(context.filesDir, WORK_FOLDER).apply { mkdirs() }
    val copy = File(folder, "$trackId.part")
    try {
      val size = context.contentResolver.openFileDescriptor(uri, "r")?.use { it.statSize } ?: throw IllegalStateException("Song not found.")
      val cover = add?.readBytes()
      check(folder.usableSpace > size + (cover?.size ?: 0) + 50_000_000) { "Not enough free space." }
      open(context, uri).use { input -> FileOutputStream(copy).use { input.copyTo(it, 1 shl 20) } }
      val written = cover?.let(::crcOf) ?: 0
      if (!putCover(copy, cover, remove)) return written
      val target = pathOf(context, uri)
      File(folder, "$trackId.path").writeText(target.orEmpty())
      val ready = File(folder, "$trackId.ready")
      check(copy.renameTo(ready)) { "The cover could not be written." }
      // The copy carries the song's date: with a new one the song would jump to the top of lists sorted by it.
      target?.let { File(it).lastModified() }?.takeIf { it > 0 }?.let(ready::setLastModified)
      // Opened first: when Android says no, nothing has been touched and the copy goes.
      try {
        overwrite(context, uri, ready, target)
      } catch (error: SecurityException) {
        forget(folder, trackId)
        throw error
      }
      forget(folder, trackId)
      target?.let { MediaScannerConnection.scanFile(context, arrayOf(it), null, null) }
      return written
    } finally {
      copy.delete()
    }
  }

  /** The change itself, on the copy. False when the file is that way already; throws when the result is not exactly right. */
  internal fun putCover(copy: File, cover: ByteArray?, remove: Long): Boolean {
    val sound = soundOf(copy) ?: throw IllegalStateException("Muse cannot check this kind of file.")
    // TagLib passes over some covers Muse shows (Snaptube's M4A files give theirs no type), and would drop them.
    val known = picturesIn(copy)
    val pictures = known + musePicturesIn(copy).filter { own -> known.none { it.data.contentEquals(own.bytes) } }
      .map { Picture(it.bytes, "", if (it.type == 3) FRONT else "Other", mimeOf(it.bytes)) }
    val kept = pictures.filter { crcOf(it.data) != remove && !(cover != null && it.data.contentEquals(cover)) }
    val next = if (cover != null) {
      // Another front cover beside it, and a player could pick that one.
      listOf(Picture(cover, "", FRONT, mimeOf(cover))) + kept.map { if (it.pictureType == FRONT) it.copy(pictureType = "Other") else it }
    } else {
      kept.mapIndexed { index, picture -> if (index == 0 && kept.none { it.pictureType == FRONT }) picture.copy(pictureType = FRONT) else picture }
    }
    if (next.size == pictures.size && next.indices.all { next[it].pictureType == pictures[it].pictureType && next[it].data.contentEquals(pictures[it].data) }) {
      return false
    }
    check(withFd(copy, ParcelFileDescriptor.MODE_READ_WRITE) { TagLib.savePictures(it, next.toTypedArray()) }) { "The cover could not be written." }
    val now = picturesIn(copy)
    check(now.size == next.size && now.indices.all { now[it].data.contentEquals(next[it].data) }) { "The cover did not read back." }
    val shown = musePicturesIn(copy)
    check(cover == null || (shown.isNotEmpty() && shown[0].bytes.contentEquals(cover))) { "The cover is not the first one." }
    check(soundOf(copy) == sound) { "The sound would have changed." }
    return true
  }

  /** At launch: writes a song whose checked copy was still being put in place, if the song is still where it was. */
  @Synchronized
  fun finish(context: Context) {
    val folder = File(context.filesDir, WORK_FOLDER)
    folder.listFiles { file -> file.name.endsWith(".ready") }?.forEach { ready ->
      val trackId = ready.name.removeSuffix(".ready")
      val path = runCatching { File(folder, "$trackId.path").readText() }.getOrNull()
      val uri = TrackFiles.uriOf(context, trackId)
      if (uri != null && path != null && path == pathOf(context, uri).orEmpty()) {
        runCatching { overwrite(context, uri, ready, path) }.onFailure { return@forEach }
        MediaScannerConnection.scanFile(context, arrayOf(path), null, null)
      }
      forget(folder, trackId)
    }
    folder.listFiles { file -> file.name.endsWith(".part") }?.forEach { it.delete() }
  }

  private fun forget(folder: File, trackId: String) {
    File(folder, "$trackId.ready").delete()
    File(folder, "$trackId.path").delete()
  }

  private fun open(context: Context, uri: Uri) =
    context.contentResolver.openInputStream(uri) ?: throw IllegalStateException("Song not found.")

  private fun overwrite(context: Context, uri: Uri, from: File, path: String?) {
    val descriptor = context.contentResolver.openFileDescriptor(uri, "rw") ?: throw SecurityException("Android did not open the song.")
    descriptor.use {
      FileOutputStream(it.fileDescriptor).channel.let { out ->
        FileInputStream(from).channel.use { input ->
          var at = 0L
          out.position(0)
          while (at < input.size()) at += input.transferTo(at, input.size() - at, out)
          out.truncate(input.size())
        }
      }
      Os.fsync(it.fileDescriptor)
    }
    path?.let { File(it).setLastModified(from.lastModified()) }
  }

  /** The file's path, or null for one from a picked folder. */
  private fun pathOf(context: Context, uri: Uri): String? = runCatching {
    context.contentResolver.query(uri, arrayOf(MediaStore.MediaColumns.DATA), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
  }.getOrNull()

  private fun picturesIn(file: File) = withFd(file, ParcelFileDescriptor.MODE_READ_ONLY) { TagLib.getPictures(it) }.toList()

  private fun musePicturesIn(file: File) = FileInputStream(file).use { readFilePictures(it.channel) }

  /** TagLib closes the descriptor it is given. */
  private fun <T> withFd(file: File, mode: Int, block: (Int) -> T): T = block(ParcelFileDescriptor.open(file, mode).detachFd())

  private fun crcOf(bytes: ByteArray): Long = CRC32().apply { update(bytes) }.value

  private fun mimeOf(bytes: ByteArray) = if (FilePicture(-1, bytes).extension == "png") "image/png" else "image/jpeg"

  /** Every sound packet and its time, as one number; null for a file Android cannot take apart (APE, WavPack, DSD). */
  internal fun soundOf(file: File): String? {
    val extractor = MediaExtractor()
    try {
      extractor.setDataSource(file.path)
      val track = (0 until extractor.trackCount).firstOrNull {
        extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
      } ?: return null
      extractor.selectTrack(track)
      val crc = CRC32()
      // A packet past this throws, and the song is left alone.
      val buffer = ByteBuffer.allocateDirect(4 shl 20)
      var packets = 0
      var lastUs = 0L
      // Not told by the time: some M4A files start a little before 0.
      while (true) {
        buffer.clear()
        val read = extractor.readSampleData(buffer, 0)
        if (read < 0) break
        buffer.position(0)
        buffer.limit(read)
        crc.update(buffer)
        packets += 1
        lastUs = extractor.sampleTime
        if (!extractor.advance()) break
      }
      return if (packets == 0) null else "$packets|$lastUs|${crc.value}"
    } catch (_: Exception) {
      return null
    } finally {
      extractor.release()
    }
  }
}
