package app.tele2drive.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import app.tele2drive.R
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.rememberHazeState

class Palette(
    val dark: Boolean, val back: Color, val text: Color, val muted: Color, val accentText: Color, val fill: Color, val group: Color,
    val line: Color, val rim: Color, val rimLow: Color, val glow1: Color, val glow2: Color, val danger: Color, val glassTint: Color, val track: Color,
) {
    val accent = Color(0xFF1466E0)
    val accentTop = Color(0xFF3F8DFA)
    val good = Color(0xFF34C468)
}

private val Light = Palette(false, Color(0xFFF1F3F8), Color(0xFF18181B), Color(0xFF5C5C63), Color(0xFF0F5BCB), Color(0xD9FFFFFF), Color(0xB3FFFFFF), Color(0x17141E3C), Color(0xFFFFFFFF), Color(0x1A141E3C),
    Color(0x4D40A0FF), Color(0x29465AFF), Color(0xFFC0271B), Color(0xB8FFFFFF), Color(0x26141E3C))
private val Dark = Palette(true, Color(0xFF101115), Color(0xFFF5F5F7), Color(0xFFB0B1BA), Color(0xFF7AB8FF), Color(0x1FFFFFFF), Color(0x12FFFFFF), Color(0x1AFFFFFF), Color(0x4DFFFFFF), Color(0x14FFFFFF),
    Color(0x662D6FE8), Color(0x3D5A46DC), Color(0xFFFF8A7E), Color(0xA62B2F3D), Color(0x33FFFFFF))

val LocalPal = compositionLocalOf { Dark }
val LocalHaze = compositionLocalOf<HazeState> { error("no haze") }

@OptIn(ExperimentalTextApi::class)
private fun inter(w: Int) = Font(R.font.inter, FontWeight(w), variationSettings = FontVariation.Settings(FontVariation.weight(w)))
private val Inter = FontFamily(inter(400), inter(500), inter(600), inter(700))

@Composable
fun DriveTheme(content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalPal provides if (isSystemInDarkTheme()) Dark else Light, LocalHaze provides rememberHazeState(), content = content)
}

@Composable
fun T(text: String, modifier: Modifier = Modifier, size: TextUnit = 16.sp, weight: Int = 400, color: Color = LocalPal.current.text, lines: Int = Int.MAX_VALUE, align: TextAlign = TextAlign.Start, middle: Boolean = false) {
    BasicText(text, modifier, style = style(size, weight, color, align), maxLines = lines, overflow = if (middle) TextOverflow.MiddleEllipsis else TextOverflow.Ellipsis)
}

fun style(size: TextUnit, weight: Int, color: Color, align: TextAlign = TextAlign.Start) = TextStyle(
    color = color, fontSize = size, fontWeight = FontWeight(weight), fontFamily = Inter, textAlign = align,
    lineHeight = if (size.value > 22) 1.15.em else 1.35.em, letterSpacing = if (size.value > 22) (-0.022).em else if (size.value > 15) (-0.011).em else 0.em,
)

@Composable
fun Sym(id: Int, modifier: Modifier = Modifier, color: Color = LocalPal.current.text, label: String? = null) = Image(painterResource(id), label, modifier, colorFilter = ColorFilter.tint(color))

/** The same blue light from the logo that the Mac app has behind its glass. */
@Composable
fun Modifier.ambient(): Modifier {
    val p = LocalPal.current
    return drawBehind {
        drawRect(p.back)
        drawRect(Brush.radialGradient(listOf(p.glow1, Color.Transparent), Offset(size.width * .12f, 0f), size.width * 1.05f))
        drawRect(Brush.radialGradient(listOf(p.glow2, Color.Transparent), Offset(size.width * .95f, size.height), size.width * .95f))
    }
}
