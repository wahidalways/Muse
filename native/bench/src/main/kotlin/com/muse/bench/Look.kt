package com.muse.bench

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.muse.ui.R

/** Muse's look with accent Graphite, as the spike's Ui.kt has it, without the glass colours. */
class Look(
    val dark: Boolean,
    val page: Color, val card: Color, val raised: Color, val hairline: Color,
    val text: Color, val muted: Color, val subtitle: Color,
    val accent: Color, val onAccent: Color, val coverEdge: Color, val seamTrack: Color,
)

val DarkLook = Look(
    dark = true,
    page = Color(0xFF000000), card = Color(0xFF161618), raised = Color(0xFF262629), hairline = Color(0xFF3A3A3C),
    text = Color(0xFFF5F5F7), muted = Color(0xFFAEAEB2), subtitle = Color(0xFFC7C7CC),
    accent = Color(0xFFF5F5F7), onAccent = Color(0xFF1F1F1F), coverEdge = Color(0xFF38383A),
    seamTrack = Color(255, 255, 255, 31),
)

val LightLook = Look(
    dark = false,
    page = Color(0xFFF2F2F5), card = Color(0xFFFFFFFF), raised = Color(0xFFE6E6E9), hairline = Color(0xFFDBDBDE),
    text = Color(0xFF1F1F23), muted = Color(0xFF59595C), subtitle = Color(0xFF505053),
    accent = Color(0xFF26302A), onAccent = Color(0xFFFFFFFF), coverEdge = Color(0xFFDDDDE0),
    seamTrack = Color(29, 33, 23, 33),
)

val Ionicons = FontFamily(Font(R.font.ionicons))
val ArchivoWide = FontFamily(Font(R.font.archivo_semiexpanded_semibold, FontWeight.SemiBold))
val Archivo = FontFamily(Font(R.font.archivo_semibold, FontWeight.SemiBold))
val ArchivoNarrow = FontFamily(Font(R.font.archivo_condensed_extrabold, FontWeight.ExtraBold))
val Newsreader = FontFamily(Font(R.font.newsreader_italic, FontWeight.Normal, FontStyle.Italic))

/** Ionicons glyph codes a song row and a player use. */
object Glyph {
    const val Notes = 0xf469
    const val Play = 0xf4c6
    const val Pause = 0xf493
    const val SkipBack = 0xf4d8
    const val SkipForward = 0xf4de
    const val More = 0xf2ce
    const val ChevronDown = 0xf232
}

/** The spike's Library row. */
object RowLook {
    val minHeight = 72.dp
    val paddingStart = 24.dp
    val paddingEnd = 30.dp
    val paddingVertical = 8.dp
    val corner = 14.dp
    val cardOutset = 10.dp
    val coverSize = 52.dp
    val coverCorner = 10.dp
    val coverGap = 12.dp
    val aboutGap = 3.dp
    val titleSize = 16.sp
    val titleWeight = FontWeight.SemiBold
    val aboutSize = 13.sp
    val moreWidth = 36.dp
    val moreHeight = 44.dp
    val moreSize = 17.dp
}
