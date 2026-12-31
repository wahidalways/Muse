package com.muse.core.list

/** One song as a list row shows it. */
data class SongRow(
    val id: Long,
    val title: String,
    val about: String,
    val duration: String,
    val coverKey: String?,
)
