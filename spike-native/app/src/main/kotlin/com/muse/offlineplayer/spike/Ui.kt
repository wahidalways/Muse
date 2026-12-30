package com.muse.offlineplayer.spike

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlurEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

/** One of Muse's looks, with accent Graphite. Values read from src/theme and src/components/Glass.tsx. */
class Look(
    val dark: Boolean,
    val page: Color, val card: Color, val raised: Color, val hairline: Color,
    val text: Color, val muted: Color, val subtitle: Color,
    val accent: Color, val onAccent: Color, val coverEdge: Color,
    val glassTint: Color, val glassFill: Color, val glassEdge: Color, val seamTrack: Color,
)

/** Dark with AMOLED black. */
val DarkLook = Look(
    dark = true,
    page = Color(0xFF000000), card = Color(0xFF161618), raised = Color(0xFF262629), hairline = Color(0xFF3A3A3C),
    text = Color(0xFFF5F5F7), muted = Color(0xFFAEAEB2), subtitle = Color(0xFFC7C7CC),
    accent = Color(0xFFF5F5F7), onAccent = Color(0xFF1F1F1F), coverEdge = Color(0xFF38383A),
    glassTint = Color(37, 37, 37, 112), glassFill = Color(0, 0, 0, 77), glassEdge = Color(255, 255, 255, 26),
    seamTrack = Color(255, 255, 255, 31),
)

val LightLook = Look(
    dark = false,
    page = Color(0xFFF2F2F5), card = Color(0xFFFFFFFF), raised = Color(0xFFE6E6E9), hairline = Color(0xFFDBDBDE),
    text = Color(0xFF1F1F23), muted = Color(0xFF59595C), subtitle = Color(0xFF505053),
    accent = Color(0xFF26302A), onAccent = Color(0xFFFFFFFF), coverEdge = Color(0xFFDDDDE0),
    glassTint = Color(249, 249, 249, 158), glassFill = Color(250, 250, 250, 77), glassEdge = Color(0, 0, 0, 18),
    seamTrack = Color(29, 33, 23, 33),
)

val LocalLook = staticCompositionLocalOf { DarkLook }

val Ionicons = FontFamily(Font(R.font.ionicons))
val ArchivoWide = FontFamily(Font(R.font.archivo_semiexpanded_semibold, FontWeight.SemiBold))
val Archivo = FontFamily(Font(R.font.archivo_semibold, FontWeight.SemiBold))
val ArchivoNarrow = FontFamily(Font(R.font.archivo_condensed_extrabold, FontWeight.ExtraBold))
val Newsreader = FontFamily(Font(R.font.newsreader_italic, FontWeight.Normal, FontStyle.Italic))

/** Ionicons, the icon font Muse uses, by glyph code. */
object Glyph {
    const val Home = 0xf382; const val HomeOutline = 0xf383
    const val Notes = 0xf469; const val NotesOutline = 0xf46a
    const val Albums = 0xf10f; const val AlbumsOutline = 0xf110
    const val Settings = 0xf56b; const val SettingsOutline = 0xf56c
    const val Search = 0xf55f; const val SearchOutline = 0xf563
    const val Play = 0xf4c6; const val Pause = 0xf493
    const val Back = 0xf4c7; const val Forward = 0xf4d0
    const val SkipBack = 0xf4d8; const val SkipForward = 0xf4de
    const val More = 0xf2ce; const val ChevronDown = 0xf232
    const val HeartOutline = 0xf377; const val Shuffle = 0xf583; const val Repeat = 0xf52f
    const val ArrowUp = 0xf145; const val List = 0xf3bb; const val Moon = 0xf461; const val Lyrics = 0xf2b4
}

/** One line of text that ends in "…" when it does not fit. */
@Composable
fun Label(
    text: CharSequence, size: Float, color: Color, modifier: Modifier = Modifier,
    weight: FontWeight = FontWeight.Normal, family: FontFamily? = null, italic: Boolean = false,
    line: Float = 0f, spacing: Float = 0f, tabular: Boolean = false,
) {
    val style = TextStyle(
        color = color, fontSize = size.sp, fontWeight = weight, fontFamily = family,
        fontStyle = if (italic) FontStyle.Italic else FontStyle.Normal,
        lineHeight = if (line > 0f) line.sp else TextUnit.Unspecified,
        letterSpacing = if (spacing != 0f) spacing.sp else TextUnit.Unspecified,
        fontFeatureSettings = if (tabular) "tnum" else null,
    )
    if (text is androidx.compose.ui.text.AnnotatedString) BasicText(text, modifier, style, maxLines = 1, overflow = TextOverflow.Ellipsis)
    else BasicText(text.toString(), modifier, style, maxLines = 1, overflow = TextOverflow.Ellipsis)
}

@Composable
fun Icon(glyph: Int, size: Dp, color: Color, modifier: Modifier = Modifier) {
    val sp = with(LocalDensity.current) { size.toSp() }
    BasicText(remember(glyph) { String(Character.toChars(glyph)) }, modifier, TextStyle(color = color, fontSize = sp, lineHeight = sp, fontFamily = Ionicons))
}

/** A tap without the grey press mark Compose draws by default. */
fun Modifier.tap(onClick: () -> Unit) = clickable(interactionSource = null, indication = null, onClick = onClick)

val GLASS_BLUR = 28.dp

/** Test switch: false draws glass as a solid fill with no blur. Start the app with `--ez blur false`. */
var glassBlur = true

/**
 * Muse's glass: the page behind this piece, blurred, under a tint. [backdrop] holds the page's drawing;
 * it is drawn again here inside a blurring layer, so a scroll re-blurs without any work on the main thread.
 * shortcut: assumes the page starts at the window's top left corner and ignores a moving parent layer; fine for this test.
 */
@Composable
fun Modifier.glass(backdrop: GraphicsLayer, shape: Shape): Modifier {
    val look = LocalLook.current
    val blurred = rememberGraphicsLayer()
    val radius = with(LocalDensity.current) { GLASS_BLUR.toPx() }
    var origin by remember { mutableStateOf(Offset.Zero) }
    return this
        .onGloballyPositioned { origin = it.positionInRoot() }
        .clip(shape)
        .drawBehind {
            if (!glassBlur) { drawRect(look.card); return@drawBehind }
            blurred.renderEffect = BlurEffect(radius, radius, TileMode.Clamp)
            blurred.record { translate(-origin.x, -origin.y) { drawLayer(backdrop) } }
            drawLayer(blurred)
            drawRect(look.glassTint)
            drawRect(look.glassFill)
        }
        .border(1.dp, look.glassEdge, shape)
}

/** A song's cover at [size], or a plain tile with a note while it loads or when the file has none. */
@Composable
fun Cover(song: Song, size: Dp, radius: Dp, modifier: Modifier = Modifier, edge: Boolean = true) {
    val look = LocalLook.current
    val context = LocalContext.current
    val px = with(LocalDensity.current) { size.roundToPx() }
    val art by produceState(Covers.cached(song, px), song.id, px) { if (value == null) value = Covers.load(context, song, px) }
    val shape = RoundedCornerShape(radius)
    Box(modifier.size(size).clip(shape).background(look.raised), contentAlignment = Alignment.Center) {
        val picture = art
        if (picture != null && picture !== Covers.NONE) {
            Image(picture, null, Modifier.fillMaxSize().then(if (edge) Modifier.border(1.dp, look.coverEdge, shape) else Modifier), contentScale = ContentScale.Crop)
        } else {
            Icon(Glyph.Notes, size * 0.42f, look.muted)
        }
    }
}

@Composable
fun Picture(picture: ImageBitmap, modifier: Modifier = Modifier) = Image(picture, null, modifier, contentScale = ContentScale.Crop)

private val BAR_HALF_PERIODS = floatArrayOf(420f, 560f, 360f)

/**
 * The three moving bars on the playing song, 20 steps a second as in Muse. They sit in a clipped layer of their own,
 * so a step redraws these 13x16 dp and nothing around them.
 */
@Composable
fun EqualizerBars(moving: Boolean, modifier: Modifier = Modifier) {
    var step by remember { mutableIntStateOf(0) }
    LaunchedEffect(moving) {
        while (moving) {
            delay(50)
            step++
        }
    }
    Box(modifier.size(13.dp, 16.dp).graphicsLayer { clip = true }.drawBehind {
        val time = step * 50f
        val width = 3.dp.toPx()
        BAR_HALF_PERIODS.forEachIndexed { i, half ->
            val phase = (time / half) % 2f
            val rise = if (phase > 1f) 2f - phase else phase
            val eased = if (rise < 0.5f) 2f * rise * rise else 1f - (2f - 2f * rise) * (2f - 2f * rise) / 2f
            val height = (if (moving) 0.25f + 0.75f * eased else 0.3f) * size.height
            drawRoundRect(Color.White, Offset(i * 5.dp.toPx(), (size.height - height) / 2f), Size(width, height), CornerRadius(2.dp.toPx()))
        }
    })
}

/** 3:45, or 2:27:57 for the long stories. */
fun clock(ms: Long): String {
    val s = (ms / 1000).coerceAtLeast(0)
    return if (s >= 3600) "%d:%02d:%02d".format(s / 3600, s % 3600 / 60, s % 60) else "%d:%02d".format(s / 60, s % 60)
}
