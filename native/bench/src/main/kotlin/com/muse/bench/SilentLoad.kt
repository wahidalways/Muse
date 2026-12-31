package com.muse.bench

import android.content.Context
import android.util.Log
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer

/**
 * Real decoding in silence: volume 0, no audio focus, no media session, so the phone's volume and the owner's
 * players are left alone. Needs music access.
 */
class SilentLoad(context: Context) {
    private val player = ExoPlayer.Builder(context).build()

    /** 0 when the phone has no song of a minute or longer. */
    var durationMs = 0L
        private set

    init {
        player.volume = 0f
        player.setAudioAttributes(
            AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(),
            /* handleAudioFocus = */ false,
        )
        player.addListener(object : Player.Listener {
            private var logged = false

            // Once: a rebuffer or a seek starts it "playing" again.
            override fun onIsPlayingChanged(isPlaying: Boolean) {
                if (isPlaying && !logged) {
                    logged = true
                    Log.i(TAG, "silent=playing")
                }
            }

            // The measuring tool looks for this: without it a dead player passes for a playing run.
            override fun onPlayerError(error: PlaybackException) {
                Log.e(TAG, "silent=error ${error.errorCodeName}")
            }
        })
        val song = firstLongSong(context)
        if (song == null) {
            Log.e(TAG, "silent=error no-song")
        } else {
            durationMs = song.second
            player.repeatMode = Player.REPEAT_MODE_ONE
            player.setMediaItem(MediaItem.fromUri(song.first))
            player.prepare()
            player.play()
        }
    }

    fun positionMs(): Long = player.currentPosition
    fun seekTo(ms: Long) = player.seekTo(ms)
    fun release() = player.release()
}
