package app.tele2drive.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.chrisbanes.haze.HazeInput
import dev.chrisbanes.haze.glass.GlassStyle
import dev.chrisbanes.haze.glass.hazeGlass

/** Real glass: bends and blurs whatever is behind it. For bars and sheets that float over content. */
@Composable
fun Modifier.glass(shape: RoundedCornerShape, solid: Float = 0f): Modifier {
    val p = LocalPal.current
    val style = remember(p, shape) { GlassStyle.regular.then { shape(shape); tint(p.glassTint); backgroundColor(p.back) } }
    // [solid] keeps words readable when pictures pass behind.
    return hazeGlass(input = HazeInput.Backdrop(LocalHaze.current), style = style).background(p.back.copy(alpha = solid), shape)
        .border(.7.dp, Brush.verticalGradient(listOf(p.rim.copy(alpha = if (p.dark) .22f else .9f), p.rimLow)), shape)
}

/** A light pane for controls that sit in the page itself. */
@Composable
fun Modifier.pane(shape: RoundedCornerShape, fill: Color = LocalPal.current.fill): Modifier {
    val p = LocalPal.current
    return background(fill, shape).border(.7.dp, Brush.verticalGradient(listOf(p.rim, p.rimLow)), shape)
}

@Composable
fun Modifier.press(label: String? = null, enabled: Boolean = true, onLong: (() -> Unit)? = null, onClick: () -> Unit): Modifier {
    val source = remember { MutableInteractionSource() }
    val down by source.collectIsPressedAsState()
    val s by animateFloatAsState(if (down) .975f else 1f, spring(.9f, 900f), label = "press")
    return graphicsLayer { scaleX = s; scaleY = s; alpha = if (enabled) 1f else .45f }
        .then(if (label != null) Modifier.semantics { contentDescription = label } else Modifier)
        .then(if (onLong == null) Modifier.clickable(source, null, enabled, role = Role.Button, onClick = onClick) else Modifier.combinedClickable(source, null, enabled, role = Role.Button, onLongClick = onLong, onClick = onClick))
}

private val Pill = RoundedCornerShape(50)

@Composable
fun Primary(text: String, modifier: Modifier = Modifier, icon: Int? = null, enabled: Boolean = true, busy: Boolean = false, danger: Boolean = false, onClick: () -> Unit) {
    val p = LocalPal.current
    val (a, b) = if (danger) Color(0xFFE5534A) to Color(0xFFC0271B) else p.accentTop to p.accent
    Row(modifier.press(enabled = enabled && !busy, onClick = onClick).height(50.dp).background(Brush.verticalGradient(listOf(a, b)), Pill)
        .border(.8.dp, Brush.verticalGradient(listOf(Color(0x99FFFFFF), Color(0x26FFFFFF))), Pill).padding(horizontal = 24.dp), Arrangement.Center, Alignment.CenterVertically) {
        if (busy) Dots(Color.White, 7.dp) else {
            if (icon != null) { Sym(icon, Modifier.size(20.dp), Color.White); Spacer(Modifier.width(8.dp)) }
            T(text, weight = 600, color = Color.White, lines = 1)
        }
    }
}

@Composable
fun Secondary(text: String, modifier: Modifier = Modifier, icon: Int? = null, small: Boolean = false, danger: Boolean = false, onClick: () -> Unit) {
    Row(modifier.press(onClick = onClick).heightIn(min = if (small) 38.dp else 50.dp).pane(Pill).padding(horizontal = if (small) 15.dp else 24.dp), Arrangement.Center, Alignment.CenterVertically) {
        if (icon != null) { Sym(icon, Modifier.size(18.dp)); Spacer(Modifier.width(7.dp)) }
        T(text, size = if (small) 14.sp else 16.sp, weight = 500, color = if (danger) LocalPal.current.danger else LocalPal.current.text, lines = 1)
    }
}

@Composable
fun Round(id: Int, label: String, modifier: Modifier = Modifier, floating: Boolean = false, tint: Color = LocalPal.current.text, icon: Modifier = Modifier, onClick: () -> Unit) {
    val m = modifier.press(label, onClick = onClick).size(46.dp)
    Box(if (floating) m.glass(Pill) else m.pane(Pill), Alignment.Center) { Sym(id, icon.size(22.dp), tint) }
}

@Composable
fun Toggle(on: Boolean, label: String, onChange: (Boolean) -> Unit) {
    val p = LocalPal.current
    val x by animateDpAsState(if (on) 22.dp else 2.dp, spring(.85f, 700f), label = "toggle")
    Box(Modifier.semantics { contentDescription = label }.clickable(remember { MutableInteractionSource() }, null, role = Role.Switch) { onChange(!on) }.size(58.dp, 30.dp).clip(Pill)
        .background(if (on) Brush.horizontalGradient(listOf(p.accent, p.accentTop)) else SolidColor(p.track))) {
        Box(Modifier.offset(x, 2.dp).size(34.dp, 26.dp).background(Color.White, Pill))
    }
}

/** Three dots, one after the other: working on it. The same sign as in the Mac app. */
@Composable
fun Dots(color: Color = LocalPal.current.muted, size: Dp = 8.dp, modifier: Modifier = Modifier) {
    val t = androidx.compose.animation.core.rememberInfiniteTransition(label = "dots")
    val a by t.animateFloat(0f, 1f, androidx.compose.animation.core.infiniteRepeatable(tween(1150, easing = androidx.compose.animation.core.LinearEasing)), label = "a")
    androidx.compose.foundation.Canvas(modifier.semantics { contentDescription = "Loading" }.size(size * 4.6f, size * 2)) {
        val d = size.toPx()
        repeat(3) { i ->
            val x = (a - i * .13f + 1f) % 1f
            val up = if (x < .6f) kotlin.math.sin(x / .6f * Math.PI).toFloat() else 0f
            drawCircle(color.copy(alpha = color.alpha * (.3f + .7f * up)), d / 2, Offset(this.size.width / 2 + (i - 1) * d * 1.75f, this.size.height / 2 - up * d * .4f))
        }
    }
}

@Composable
fun Bar(part: Float, modifier: Modifier = Modifier, paused: Boolean = false) {
    val p = LocalPal.current
    val w by animateFloatAsState(part.coerceIn(0f, 1f), tween(300), label = "bar")
    Box(modifier.fillMaxWidth().height(5.dp).clip(Pill).background(p.track)) { Box(Modifier.fillMaxHeight().fillMaxWidth(w).background(Brush.horizontalGradient(if (paused) listOf(p.muted, p.muted) else listOf(p.accent, p.accentTop)), Pill)) }
}

@Composable
fun Field(value: String, onChange: (String) -> Unit, label: String, modifier: Modifier = Modifier, hint: String = "", type: KeyboardType = KeyboardType.Text, secret: Boolean = false, focus: Boolean = false, onDone: () -> Unit) {
    val p = LocalPal.current
    val fr = remember { FocusRequester() }
    if (focus) LaunchedEffect(Unit) { runCatching { fr.requestFocus() } }
    Column(modifier) {
        T(label, Modifier.padding(start = 6.dp, bottom = 7.dp), 14.sp, 500, p.muted)
        var held by remember { mutableStateOf(androidx.compose.ui.text.input.TextFieldValue(value, androidx.compose.ui.text.TextRange(value.length))) } // starts with the cursor at the end
        if (held.text != value) held = androidx.compose.ui.text.input.TextFieldValue(value, androidx.compose.ui.text.TextRange(value.length))
        BasicTextField(held, { held = it; if (it.text != value) onChange(it.text) }, Modifier.fillMaxWidth().focusRequester(fr).pane(RoundedCornerShape(16.dp)).padding(horizontal = 16.dp, vertical = 15.dp), textStyle = style(17.sp, 400, p.text), singleLine = true,
            cursorBrush = SolidColor(p.accentTop), visualTransformation = if (secret) PasswordVisualTransformation() else VisualTransformation.None,
            keyboardOptions = KeyboardOptions(keyboardType = type, imeAction = ImeAction.Done, autoCorrectEnabled = false), keyboardActions = KeyboardActions(onDone = { onDone() }),
            decorationBox = { inner -> Box { if (value.isEmpty()) T(hint, color = p.muted.copy(alpha = .75f), size = 17.sp); inner() } })
    }
}

/** A glass panel that slides up from the bottom. */
@Composable
fun Sheet(open: Boolean, onClose: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    Box(Modifier.fillMaxSize()) {
        AnimatedVisibility(open, enter = fadeIn(tween(200)), exit = fadeOut(tween(160))) {
            Box(Modifier.fillMaxSize().background(Color(0x66000000)).clickable(remember { MutableInteractionSource() }, null, onClickLabel = "Close", onClick = onClose))
        }
        AnimatedVisibility(open, Modifier.align(Alignment.BottomCenter), enter = slideInVertically(spring(.9f, 420f)) { it } + fadeIn(tween(120)), exit = slideOutVertically(tween(190)) { it } + fadeOut(tween(190))) {
            Column(Modifier.imePadding().navigationBarsPadding().padding(12.dp).widthIn(max = 460.dp).fillMaxWidth().glass(RoundedCornerShape(34.dp)).clickable(remember { MutableInteractionSource() }, null) {}.padding(24.dp), content = content)
        }
    }
    if (open) androidx.activity.compose.BackHandler(onBack = onClose)
}

@Composable
fun SheetRow(icon: Int, title: String, note: String? = null, danger: Boolean = false, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().press(onClick = onClick).padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(46.dp).pane(Pill), Alignment.Center) { Sym(icon, Modifier.size(22.dp), if (danger) LocalPal.current.danger else LocalPal.current.accentText) }
        Column(Modifier.padding(start = 14.dp).weight(1f)) { T(title, weight = 500, color = if (danger) LocalPal.current.danger else LocalPal.current.text); if (note != null) T(note, size = 13.5.sp, color = LocalPal.current.muted) }
    }
}

// Same closed folder as the Mac app, on a 96 by 78 grid.
private const val FolderBack = "M8 19A11 11 0 0 1 19 8h13.500c3 0 5.800 1.200 7.900 3.300l1.700 1.700c1.300 1.300 3 2 4.800 2H77a11 11 0 0 1 11 11v33a11 11 0 0 1-11 11H19A11 11 0 0 1 8 59z"
private const val FolderFront = "M8.0 35.0C8.0 28.3 12.3 24.0 19.0 24.0L77.0 24.0C83.7 24.0 88.0 28.3 88.0 35.0L88.0 59.0C88.0 65.7 83.7 70.0 77.0 70.0L19.0 70.0C12.3 70.0 8.0 65.7 8.0 59.0Z"
private const val FolderRim = "M8.6 35.0C8.6 28.7 12.7 24.6 19.1 24.6L77.0 24.6C83.3 24.6 87.5 28.7 87.5 35.0L87.5 59.0C87.5 65.3 83.3 69.5 77.0 69.5L19.1 69.5C12.7 69.5 8.6 65.3 8.6 59.0Z"

/** The folder from the Mac app. */
@Composable
fun FolderArt(modifier: Modifier) {
    val p = LocalPal.current
    Box(modifier.aspectRatio(96f / 78f).drawWithCache {
        val u = size.width / 96f
        fun shape(d: String) = androidx.compose.ui.graphics.vector.PathParser().parsePathString(d).toPath().apply {
            transform(androidx.compose.ui.graphics.Matrix().apply { scale(u, u) })
        }
        val back = shape(FolderBack); val front = shape(FolderFront); val rim = shape(FolderRim)
        val backFill = Brush.verticalGradient(if (p.dark) listOf(Color(0xFF2F80E6), Color(0xFF1854C4)) else listOf(Color(0xFF3A8FF0), Color(0xFF1C62D8)), 8 * u, 70 * u)
        val frontFill = Brush.verticalGradient(if (p.dark) listOf(Color(0xFF7CC2FB), Color(0xFF3380EA)) else listOf(Color(0xFF8FD0FF), Color(0xFF3F8FF5)), 24 * u, 70 * u)
        val rimFill = Brush.verticalGradient(listOf(Color(0xF2FFFFFF), Color(0x4DFFFFFF)), 24 * u, 70 * u)
        onDrawBehind {
            drawPath(back, backFill)
            drawPath(front, frontFill)
            drawPath(rim, rimFill, style = Stroke(1.1f * u))
        }
    })
}

@Composable
fun Tick(on: Boolean, modifier: Modifier = Modifier, number: Int = 0) {
    val p = LocalPal.current
    Box(modifier.size(24.dp).background(if (on) Brush.verticalGradient(listOf(p.accentTop, p.accent)) else SolidColor(Color(0x4D000000)), CircleShape).border(1.5.dp, Color.White, CircleShape), Alignment.Center) {
        if (on) { if (number > 0) T(if (number > 999) "999" else "$number", size = if (number > 99) 9.sp else 12.sp, weight = 700, color = Color.White, lines = 1) else Sym(app.tele2drive.R.drawable.ic_check, Modifier.size(16.dp), Color.White) }
    }
}

@Composable
fun Note(text: String?, modifier: Modifier = Modifier) { if (text != null) T(text, modifier.padding(horizontal = 6.dp), 14.sp, color = LocalPal.current.danger) }

@Composable
fun Empty(title: String, text: String, modifier: Modifier = Modifier, action: @Composable () -> Unit = {}) {
    Column(modifier.fillMaxWidth().padding(horizontal = 40.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        FolderArt(Modifier.width(92.dp))
        T(title, Modifier.padding(top = 20.dp), 19.sp, 600, align = TextAlign.Center)
        T(text, Modifier.padding(top = 6.dp, bottom = 22.dp), 15.sp, color = LocalPal.current.muted, align = TextAlign.Center)
        action()
    }
}

@Composable
fun Chip(text: String, on: Boolean, count: Int? = null, onClick: () -> Unit) {
    val p = LocalPal.current
    Row(Modifier.press(onClick = onClick).height(38.dp).then(if (on) Modifier.background(p.text, Pill) else Modifier.pane(Pill)).padding(horizontal = 15.dp), verticalAlignment = Alignment.CenterVertically) {
        T(text, size = 14.sp, weight = 500, color = if (on) p.back else p.text, lines = 1)
        if (count != null) T("$count", Modifier.padding(start = 6.dp), 13.sp, color = if (on) p.back.copy(alpha = .65f) else p.muted, lines = 1)
    }
}

fun bytes(n: Long): String = when {
    n < 1000 -> "$n bytes"
    n < 1_000_000 -> "${n / 1000} KB"
    n < 1_000_000_000 -> "%.1f MB".format(n / 1e6)
    else -> "%.2f GB".format(n / 1e9)
}
fun files(n: Int) = if (n == 1) "1 file" else "$n files"
fun clock(s: Int) = if (s >= 3600) "%d:%02d:%02d".format(s / 3600, s / 60 % 60, s % 60) else "%d:%02d".format(s / 60, s % 60)
