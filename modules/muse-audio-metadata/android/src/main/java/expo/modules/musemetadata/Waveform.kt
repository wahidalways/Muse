package expo.modules.musemetadata

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.os.ParcelFileDescriptor
import android.os.Process
import android.system.Os
import expo.modules.kotlin.Promise
import expo.modules.musemetadata.formats.AlacDecoder
import expo.modules.musemetadata.formats.Aiff
import expo.modules.musemetadata.formats.Dsd
import expo.modules.musemetadata.formats.DsdToPcm
import expo.modules.musemetadata.formats.WavPackDecoder
import expo.modules.musemetadata.formats.WavPackFile
import java.io.File
import java.io.FileDescriptor
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.channels.FileChannel
import java.security.MessageDigest
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import kotlin.math.log10
import kotlin.math.pow
import kotlin.math.sqrt

// A song's loudness over time, for the waveform seek bar. The whole file
// is never decoded: each bar decodes one short window from the middle of its
// share of the song and takes its RMS. Results are saved in cache/waveforms,
// named by the song and its file's size and time, so a song is measured once
// (again after Settings › Storage clears the cache).

internal object Waveform {
  /** Decoded audio per bar: 120 bars of 75 ms cost about what 60 of 150 ms did. */
  private const val WINDOW_US = 75_000L
  /** DSD's filter runs 100+ steps per sample, so its window is shorter to cost about the same. */
  private const val DSD_WINDOW_US = 25_000L
  private const val MAX_BARS = 1024
  private const val TIMEOUT_US = 10_000L
  /** Sound decoded before a window, unheard: a decoder's first frames after a jump can be half silent. */
  private const val LEAD_US = 60_000L
  /** A decoder that takes and gives nothing for this long is stuck; the bars it did give are kept. */
  private const val STUCK_NS = 2_000_000_000L
  /** A longer stated length is a broken one (some voice notes say 292 million years). */
  private const val MAX_DURATION_US = 7L * 24 * 3600 * 1_000_000
  private const val ALAC_MIME = "audio/alac"
  /** WavPack has no seek index: Muse reads this much at a time looking for the next frame, up to MAX_SCAN. */
  private const val SCAN_BYTES = 64 * 1024
  private const val MAX_SCAN = 1024 * 1024
  private const val MAX_FRAME_BLOCKS = 16
  private const val MAX_FRAME_BYTES = 16 * 1024 * 1024

  /**
   * Decoders measuring one song together, each over its own share of the bars. A first measure is 120 jumps that
   * mostly wait on the decoder, not the CPU: on a OnePlus 9RT six took about 0.3 s, three 0.7 s.
   */
  private const val SHARES = 6

  // One low-priority thread: a song at a time, never in the way of playback or scrolling.
  private val worker = oneThread("muse-waveform")

  /** Songs measured ahead of a skip have a thread of their own: the song shown never waits behind them. */
  private val aheadWorker = oneThread("muse-waveform-ahead")

  private fun oneThread(name: String) = Executors.newSingleThreadExecutor { task ->
    Thread({
      Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
      task.run()
    }, name).apply { isDaemon = true }
  }

  /** The other shares of the song the worker is measuring, at the same low priority. */
  private val helpers = Executors.newFixedThreadPool(SHARES - 1) { task ->
    Thread({
      Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
      task.run()
    }, "muse-waveform-share").apply { isDaemon = true }
  }

  /** Past this many songs the oldest saved go: a byte a bar, so about 1 MB in all. */
  private const val MAX_SAVED = 8000

  /** Promises waiting on a song being measured, so a second ask for it joins the first. */
  private val waiting = HashMap<String, MutableList<Promise>>()

  /** At launch: leaves files/waveforms (1.9.1 and before) and keeps the folder under MAX_SAVED songs. */
  fun trim(context: Context) {
    File(context.filesDir, "waveforms").deleteRecursively()
    val saved = File(context.cacheDir, "waveforms").listFiles() ?: return
    saved.sortedBy { it.lastModified() }.dropLast(MAX_SAVED).forEach { it.delete() }
  }

  /** Always resolves: `bars` values from 0 to 1, or null when the file cannot be read. */
  fun request(context: Context, trackId: String, bars: Int, ahead: Boolean, promise: Promise) {
    val key = "$trackId|$bars|$ahead"
    synchronized(waiting) {
      val joined = waiting[key]
      if (joined != null) {
        joined += promise
        return
      }
      waiting[key] = mutableListOf(promise)
    }
    (if (ahead) aheadWorker else worker).execute {
      val values = runCatching { measure(context, trackId, bars, ahead) }.getOrNull()
      val promises = synchronized(waiting) { waiting.remove(key) }.orEmpty()
      for (each in promises) runCatching { each.resolve(values) }
    }
  }

  /** The song's saved bars, or null when it was not measured yet: a few ms, so quick skips can ask for each song. */
  fun saved(context: Context, trackId: String, bars: Int): List<Double>? = measure(context, trackId, bars, ahead = false, onlySaved = true)

  private fun measure(context: Context, trackId: String, bars: Int, ahead: Boolean, onlySaved: Boolean = false): List<Double>? {
    if (bars !in 1..MAX_BARS) return null
    val uri = TrackFiles.uriOf(context, trackId) ?: return null
    context.contentResolver.openFileDescriptor(uri, "r")?.use { descriptor ->
      val fd = descriptor.fileDescriptor
      val stat = Os.fstat(fd)
      val file = File(File(context.cacheDir, "waveforms"), "${hash("$trackId|${stat.st_size}|${stat.st_mtime}|$bars")}.bin")
      readSaved(file, bars)?.let { return barsOf(it) }
      if (onlySaved) return null
      // Not closed itself: `use` closes the descriptor under it.
      val levels = levelsOf(FileInputStream(fd).channel, fd, bars, ahead) { context.contentResolver.openFileDescriptor(uri, "r") } ?: return null
      val saved = shape(levels) ?: return null
      save(file, saved)
      return barsOf(saved)
    }
    return null
  }

  /** Each bar's RMS, by the reader that suits the file. */
  private fun levelsOf(channel: FileChannel, fd: FileDescriptor, bars: Int, ahead: Boolean, reopen: () -> ParcelFileDescriptor?): DoubleArray? {
    val head = readAt(channel, 0, 16) ?: return null
    val magic = String(head, 0, 4, Charsets.ISO_8859_1)
    return when {
      Aiff.isAiff(head) -> aiffLevels(channel, bars)
      Dsd.isDsd(head) -> dsdLevels(channel, bars)
      magic == "wvpk" -> wavPackLevels(channel, bars)
      // APE frames hold 2 to 27 seconds and only decode whole, so even sampling costs about a full decode.
      magic == "MAC " || magic == "MACF" -> null
      else -> extractorLevels(fd, bars, ahead, reopen)
    }
  }

  /** What Android reads (MP3, AAC, FLAC, WAV, Ogg, Opus) through its decoders; ALAC through Muse's. */
  private fun extractorLevels(fd: FileDescriptor, bars: Int, ahead: Boolean, reopen: () -> ParcelFileDescriptor?): DoubleArray? {
    val extractor = MediaExtractor()
    try {
      extractor.setDataSource(fd)
      val track = (0 until extractor.trackCount).firstOrNull { index ->
        extractor.getTrackFormat(index).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
      } ?: return null
      extractor.selectTrack(track)
      val format = extractor.getTrackFormat(track)
      val mime = format.getString(MediaFormat.KEY_MIME) ?: return null
      val stated = if (format.containsKey(MediaFormat.KEY_DURATION)) format.getLong(MediaFormat.KEY_DURATION) else 0L
      val durationUs = if (stated in 1..MAX_DURATION_US) stated else countedDurationUs(extractor)
      if (durationUs <= 0) return null
      val cookie = format.getByteBuffer("csd-0")
      if (mime == ALAC_MIME && cookie != null) {
        return alacLevels(extractor, format, cookie, durationUs, bars)
      }
      val levels = DoubleArray(bars)
      if (ahead) {
        return if (codecLevels(extractor, format, mime, durationUs, bars, 0 until bars, levels)) levels else null
      }
      val shareOf = { share: Int -> (bars * share / SHARES) until (bars * (share + 1) / SHARES) }
      // Each helper opens the file again: extractors on one descriptor would share its read position.
      val others = (1 until SHARES).map { share ->
        helpers.submit(Callable {
          reopen()?.use { descriptor ->
            val own = MediaExtractor()
            try {
              own.setDataSource(descriptor.fileDescriptor)
              own.selectTrack(track)
              codecLevels(own, own.getTrackFormat(track), mime, durationUs, bars, shareOf(share), levels)
            } finally {
              own.release()
            }
          } ?: false
        })
      }
      val measureHere = { share: Int -> runCatching { codecLevels(extractor, format, mime, durationUs, bars, shareOf(share), levels) }.getOrDefault(false) }
      val first = measureHere(0)
      // Every share is waited for, even after one fails, so none is still writing when the next song starts.
      val rest = others.map { runCatching { it.get() }.getOrDefault(false) }
      // A share that failed (a phone short of decoders) is measured again here, on its own.
      val isWhole = first && rest.withIndex().all { (index, done) -> done || measureHere(index + 1) }
      return if (isWhole) levels else null
    } finally {
      extractor.release()
    }
  }

  /**
   * Measures the bars in [range] into [levels] with a decoder of its own; false when the file will not decode.
   * The windows go through the decoder as one unbroken stream: stopping it at each bar (flush, wait for what it
   * holds) cost 20 ms a bar, 200 ms in some files. Each packet's time says its bar, and comes back on its sound.
   */
  private fun codecLevels(extractor: MediaExtractor, format: MediaFormat, mime: String, durationUs: Long, bars: Int, range: IntRange, levels: DoubleArray): Boolean {
    val codec = MediaCodec.createDecoderByType(mime)
    try {
      codec.configure(format, null, null, 0)
      codec.start()
      val info = MediaCodec.BufferInfo()
      val heard = Array(range.count()) { Level() }
      // The bar each packet fed is for, or -1 for the lead before a window. Packets get even times, one step
      // apart, so a sound's time gives its packet back (Android's MP3 decoder counts its own time from the first).
      val barOf = ArrayList<Int>()
      val stepUs = packetUs(extractor)
      // Opus sounds come one a packet, in order, on a clock of the decoder's own.
      var sounds = 0
      var output = format
      var bar = range.first
      var startUs = 0L
      var isSought = false
      var isHeard = false
      var inputDone = false
      var movedAt = System.nanoTime()
      while (true) {
        var fed = false
        val slot = if (inputDone) -1 else codec.dequeueInputBuffer(0)
        if (slot >= 0) {
          val buffer = codec.getInputBuffer(slot) ?: return false
          var size = -1
          var time = 0L
          while (bar <= range.last) {
            if (!isSought) {
              startUs = windowStart(durationUs, bar, bars, WINDOW_US)
              extractor.seekTo(maxOf(0L, startUs - LEAD_US), MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
              // A fragmented .m4a (YouTube Music) lands up to 10 s early, an Ogg 2 s: passed over, not decoded.
              while (extractor.sampleTime in 0 until startUs - LEAD_US && extractor.advance()) Unit
              isSought = true
            }
            time = extractor.sampleTime
            // At least one packet a bar: a voice note's (120 ms) outlasts the window.
            size = if (time < 0 || (time >= startUs + WINDOW_US && isHeard)) -1 else extractor.readSampleData(buffer, 0)
            if (size >= 0) break
            bar += 1
            isSought = false
            isHeard = false
          }
          if (size < 0) {
            codec.queueInputBuffer(slot, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            inputDone = true
          } else {
            codec.queueInputBuffer(slot, 0, size, barOf.size * stepUs, 0)
            if (time >= startUs) isHeard = true
            barOf += if (time >= startUs) bar - range.first else -1
            extractor.advance()
          }
          fed = true
        }
        // Waits only when nothing could be fed, so the loop never spins.
        val index = codec.dequeueOutputBuffer(info, if (fed) 0 else TIMEOUT_US)
        if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) output = codec.outputFormat
        if (index >= 0) {
          val data = codec.getOutputBuffer(index)
          val packet = if (mime == MediaFormat.MIMETYPE_AUDIO_OPUS) sounds++ else ((info.presentationTimeUs + stepUs / 2) / stepUs).toInt()
          val at = barOf.getOrElse(packet) { -1 }
          // The sound before a window only settles the decoder after the jump.
          if (data != null && info.size > 0 && at >= 0) {
            data.position(info.offset)
            data.limit(info.offset + info.size)
            heard[at].addPcm(data, output.intOr(MediaFormat.KEY_PCM_ENCODING, AudioFormat.ENCODING_PCM_16BIT))
          }
          codec.releaseOutputBuffer(index, false)
          if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) break
        }
        if (fed || index >= 0) movedAt = System.nanoTime() else if (System.nanoTime() - movedAt > STUCK_NS) break
      }
      heard.forEachIndexed { i, level -> levels[range.first + i] = if (level.count > 0) level.rms() else Double.NaN }
      // A short voice note can end before its last share: nothing to hear there is not a failure.
      return heard.any { it.count > 0 } || barOf.none { it >= 0 }
    } finally {
      codec.release()
    }
  }

  /** How long one packet of the song sounds. Not from the first packet: an Opus song's is cut short. */
  private fun packetUs(extractor: MediaExtractor): Long {
    extractor.seekTo(0, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
    extractor.advance()
    val second = extractor.sampleTime
    return (if (extractor.advance()) extractor.sampleTime - second else 0L).takeIf { it > 0 } ?: 20_000L
  }

  /** The song's length by its last packet, for a file that states none (or a broken one: some voice notes). */
  private fun countedDurationUs(extractor: MediaExtractor): Long {
    var last = 0L
    while (extractor.sampleTime >= 0) {
      last = extractor.sampleTime
      if (!extractor.advance()) break
    }
    return last
  }

  /** ALAC (.m4a): Android finds the packets, Muse's decoder (formats/AlacDecoder.kt) decodes them, as in playback. */
  private fun alacLevels(extractor: MediaExtractor, format: MediaFormat, cookie: ByteBuffer, durationUs: Long, bars: Int): DoubleArray {
    val alac = AlacDecoder(ByteArray(cookie.remaining()).also { cookie.duplicate().get(it) })
    val stream = alac.info
    val want = stream.sampleRate.toLong() * stream.channels * WINDOW_US / 1_000_000
    // Room for the biggest packet ALAC allows (stored uncompressed), or what the file says.
    val capacity = maxOf(alac.framesPerPacket * stream.channels * 4 + 1024, format.intOr(MediaFormat.KEY_MAX_INPUT_SIZE, 0))
    val buffer = ByteBuffer.allocateDirect(capacity)
    val packet = ByteArray(capacity)
    val levels = DoubleArray(bars)
    for (bar in 0 until bars) {
      extractor.seekTo(windowStart(durationUs, bar, bars, WINDOW_US), MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
      val level = Level()
      while (level.count < want) {
        buffer.clear()
        val size = extractor.readSampleData(buffer, 0)
        if (size < 0) break
        buffer.get(packet, 0, size)
        extractor.advance()
        val block = alac.decode(packet, 0, size)
        level.addInts(block.samples, block.frames * stream.channels, false)
      }
      levels[bar] = level.rms()
    }
    return levels
  }

  /** AIFF: plain PCM, read straight from the file. */
  private fun aiffLevels(channel: FileChannel, bars: Int): DoubleArray? {
    val info = Aiff.parse(channelReader(channel), channel.size())
    val stream = info.stream
    if (stream.totalFrames <= 0) return null
    val width = Aiff.outputBytesPerSample(info)
    val encoding = when {
      stream.isFloat -> AudioFormat.ENCODING_PCM_FLOAT
      width == 1 -> AudioFormat.ENCODING_PCM_8BIT
      width == 2 -> AudioFormat.ENCODING_PCM_16BIT
      width == 3 -> AudioFormat.ENCODING_PCM_24BIT_PACKED
      else -> AudioFormat.ENCODING_PCM_32BIT
    }
    val count = maxOf(1L, stream.sampleRate.toLong() * WINDOW_US / 1_000_000)
    val levels = DoubleArray(bars)
    for (bar in 0 until bars) {
      val start = minOf(windowStart(stream.totalFrames, bar, bars, count), stream.totalFrames - 1)
      val frames = minOf(count, stream.totalFrames - start).toInt()
      val raw = readAt(channel, info.dataOffset + start * info.frameBytes, frames * info.frameBytes) ?: continue
      val pcm = ByteArray(frames * stream.channels * width)
      Aiff.toPcm(info, raw, 0, frames, pcm, 0)
      val level = Level()
      level.addPcm(ByteBuffer.wrap(pcm), encoding)
      levels[bar] = level.rms()
    }
    return levels
  }

  /** DSD (DSF, DFF): each window filtered to PCM by the player's own filter (formats/Dsd.kt). */
  private fun dsdLevels(channel: FileChannel, bars: Int): DoubleArray {
    val info = Dsd.parse(channelReader(channel), channel.size())
    val channels = info.channels
    val converter = DsdToPcm(info.dsdRate, channels, info.lsbFirst)
    // DSD bytes per channel in a window. DSF is read in whole blocks, so its windows start on one.
    val count = (info.dsdRate / 8L * DSD_WINDOW_US / 1_000_000).toInt()
    val step = if (info.isDsf) info.blockSize.toLong() else 1L
    val frames = ByteArray(count * channels)
    val out = FloatArray(converter.maxOutputFrames(count) * channels)
    val levels = DoubleArray(bars)
    for (bar in 0 until bars) {
      val start = windowStart(info.bytesPerChannel, bar, bars, count.toLong()) / step * step
      val length = minOf(count.toLong(), info.bytesPerChannel - start).toInt()
      if (length <= 0) continue
      val input = if (info.isDsf) {
        // DSF stores a block of each channel in turn: put the bytes back in time order, one per channel.
        val block = info.blockSize
        val blocks = (length + block - 1) / block
        val raw = readAt(channel, info.dataOffset + start * channels, blocks * block * channels) ?: continue
        for (j in 0 until length) {
          for (c in 0 until channels) frames[j * channels + c] = raw[(j / block * channels + c) * block + j % block]
        }
        frames
      } else {
        readAt(channel, info.dataOffset + start * channels, length * channels) ?: continue
      }
      converter.reset()
      val made = converter.convert(input, 0, length, out)
      val level = Level()
      level.addFloats(out, made * channels)
      levels[bar] = level.rms()
    }
    return levels
  }

  /**
   * WavPack: no seek index, so each bar guesses a spot by bytes and decodes
   * the next whole frame there (about half a second to a second of audio).
   */
  private fun wavPackLevels(channel: FileChannel, bars: Int): DoubleArray {
    val size = channel.size()
    val info = WavPackFile.readInfo(channelReader(channel), size)
    val decoder = WavPackDecoder(info)
    val channels = info.stream.channels
    val levels = DoubleArray(bars)
    for (bar in 0 until bars) {
      val guess = info.firstBlockOffset + windowStart(size - info.firstBlockOffset, bar, bars, 0)
      val start = nextWavPackFrame(channel, guess, size) ?: continue
      val frame = wavPackFrameAt(channel, start) ?: continue
      // A damaged frame just leaves its bar empty.
      val block = runCatching { decoder.decodeFrame(frame, frame.size) }.getOrNull() ?: continue
      val level = Level()
      level.addInts(block.samples, block.frames * channels, info.stream.isFloat)
      levels[bar] = level.rms()
    }
    return levels
  }

  /** File position of the first frame (an initial block with samples) at or after [from], within MAX_SCAN. */
  private fun nextWavPackFrame(channel: FileChannel, from: Long, size: Long): Long? {
    var position = from
    while (position + 32 <= size && position - from < MAX_SCAN) {
      val chunk = readAt(channel, position, minOf(SCAN_BYTES.toLong(), size - position).toInt()) ?: return null
      var at = WavPackFile.findHeader(chunk, 0, chunk.size)
      while (at >= 0) {
        val header = WavPackFile.parseHeader(chunk, at)
        if (header != null && header.isInitial && header.blockSamples > 0) return position + at
        at = WavPackFile.findHeader(chunk, at + 1, chunk.size)
      }
      if (chunk.size < SCAN_BYTES) return null
      // Overlap by a header, so one split across two reads is still found.
      position += SCAN_BYTES - 32
    }
    return null
  }

  /** The frame starting at [start]: its blocks through the one marked final (more than one only past stereo). */
  private fun wavPackFrameAt(channel: FileChannel, start: Long): ByteArray? {
    var length = 0L
    repeat(MAX_FRAME_BLOCKS) {
      val header = readAt(channel, start + length, 32)?.let { WavPackFile.parseHeader(it, 0) } ?: return null
      length += header.blockSize
      if (header.isFinal) return if (length <= MAX_FRAME_BYTES) readAt(channel, start, length.toInt()) else null
    }
    return null
  }

  /** Where a bar's window starts, centred in its share of [total] (µs, frames or bytes). */
  private fun windowStart(total: Long, bar: Int, bars: Int, window: Long): Long =
    maxOf(0L, total * (2 * bar + 1) / (2L * bars) - window / 2)

  private fun samplesIn(format: MediaFormat): Long =
    format.intOr(MediaFormat.KEY_SAMPLE_RATE, 44_100).toLong() * format.intOr(MediaFormat.KEY_CHANNEL_COUNT, 2) * WINDOW_US / 1_000_000

  private fun MediaFormat.intOr(key: String, fallback: Int): Int = if (containsKey(key)) getInteger(key) else fallback

  /**
   * Loudness as the ear hears it: decibels between the song's own quiet end (its 5th percentile, 3 dB under,
   * never below -36 dB) and its loudest bar, which is 255. A square root of the level put almost every bar of a
   * mastered song at 70-100% height; this shows verses under choruses. Null for silence.
   */
  private fun shape(levels: DoubleArray): ByteArray? {
    val clean = levels.map { if (it.isFinite() && it > 0.0) it else 0.0 }
    val loudest = clean.maxOrNull() ?: return null
    if (loudest <= 0.0) return null
    val decibels = clean.map { if (it > 0.0) 20 * log10(it / loudest) else -96.0 }
    val floor = maxOf(-36.0, decibels.sorted()[(decibels.size * 0.05).toInt()] - 3.0)
    return ByteArray(decibels.size) {
      val level = ((decibels[it] - floor) / -floor).coerceIn(0.0, 1.0).pow(1.15)
      Math.round((0.06 + 0.94 * level) * 255).toByte()
    }
  }

  private fun barsOf(saved: ByteArray): List<Double> = saved.map { (it.toInt() and 0xFF) / 255.0 }

  private fun readSaved(file: File, bars: Int): ByteArray? =
    runCatching { file.readBytes() }.getOrNull()?.takeIf { it.size == bars }

  /** Through a .part file, so a half-written one is never read. */
  private fun save(file: File, saved: ByteArray) {
    val partial = File(file.parentFile, "${file.name}.part")
    runCatching {
      file.parentFile?.mkdirs()
      partial.writeBytes(saved)
      if (!partial.renameTo(file)) partial.delete()
    }
  }

  private fun hash(text: String): String =
    MessageDigest.getInstance("SHA-1").digest(text.toByteArray()).joinToString("") { "%02x".format(it) }

  /** RMS of the samples added. Any one scale per song will do: bars are compared with the loudest. */
  private class Level {
    private var sum = 0.0
    var count = 0L
      private set

    private fun add(sample: Double) {
      sum += sample * sample
      count += 1
    }

    fun rms(): Double = if (count == 0L) 0.0 else sqrt(sum / count)

    /** Muse's decoders: sign-extended samples, or float bits when [isFloat] (formats/Pcm.kt). */
    fun addInts(samples: IntArray, length: Int, isFloat: Boolean) {
      for (i in 0 until length) add(if (isFloat) Float.fromBits(samples[i]).toDouble() else samples[i].toDouble())
    }

    fun addFloats(samples: FloatArray, length: Int) {
      for (i in 0 until length) add(samples[i].toDouble())
    }

    /** Little-endian PCM in one of Android's encodings (AudioFormat.ENCODING_PCM_*). */
    fun addPcm(data: ByteBuffer, encoding: Int) {
      val pcm = data.order(ByteOrder.LITTLE_ENDIAN)
      when (encoding) {
        AudioFormat.ENCODING_PCM_FLOAT -> {
          while (pcm.remaining() >= 4) add(pcm.float.toDouble())
        }
        AudioFormat.ENCODING_PCM_32BIT -> {
          while (pcm.remaining() >= 4) add(pcm.int.toDouble())
        }
        AudioFormat.ENCODING_PCM_24BIT_PACKED -> {
          while (pcm.remaining() >= 3) {
            val low = pcm.get().toInt() and 0xFF
            val middle = pcm.get().toInt() and 0xFF
            add(((pcm.get().toInt() shl 16) or (middle shl 8) or low).toDouble())
          }
        }
        AudioFormat.ENCODING_PCM_8BIT -> {
          while (pcm.hasRemaining()) add(((pcm.get().toInt() and 0xFF) - 128).toDouble())
        }
        else -> {
          while (pcm.remaining() >= 2) add(pcm.short.toDouble())
        }
      }
    }
  }
}
