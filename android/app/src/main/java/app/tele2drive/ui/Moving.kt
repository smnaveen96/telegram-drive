package app.tele2drive.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.*
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tele2drive.R
import app.tele2drive.Stage

/** What one progress line shows. A part of null means: nobody knows how long, so the bar just moves. */
private data class Way(val text: String, val part: Float?, val paused: Boolean = false)

/** The progress lines for uploads and downloads, with Pause and Cancel on them. Takes no room when nothing is on its way. */
@Composable
fun Moving(modifier: Modifier = Modifier, uploads: Boolean = true, floating: Boolean = false) {
    val desk = LocalDesk.current
    val up = desk.app.uploads; val down = desk.app.downloads
    val items by up.items.collectAsStateWithLifecycle()
    val progress by up.progress.collectAsStateWithLifecycle()
    val upPaused by up.paused.collectAsStateWithLifecycle()
    val allowed by up.allowed.collectAsStateWithLifecycle()
    val online by desk.app.backend.online.collectAsStateWithLifecycle()
    val saving by down.state.collectAsStateWithLifecycle()
    val downPaused by down.paused.collectAsStateWithLifecycle()

    val left = items.filter { it.stage == Stage.WAITING || it.stage == Stage.SENDING }
    val sending = if (left.isEmpty()) null else {
        val round = items.filter { it.id >= up.roundFrom && it.stage != Stage.FAILED }
        val rest = left.sumOf { (it.size - (progress[it.id] ?: 0)).coerceAtLeast(0) }
        val all = round.sumOf { it.size }.coerceAtLeast(1)
        Way(when { upPaused -> "Upload paused, ${files(left.size)}, ${bytes(rest)} left"; !allowed -> "Waiting for Wi-Fi, ${files(left.size)}"; !online -> "Waiting for a connection, ${files(left.size)}"; else -> "Uploading ${files(left.size)}, ${bytes(rest)} left" }, 1f - rest.toFloat() / all, upPaused)
    }
    val getting = saving?.let { s -> Way(when { downPaused -> "Download paused, ${files(s.left)}, ${bytes(s.total - s.done)} left"; !online -> "Waiting for a connection, ${files(s.left)}"; else -> "Downloading ${files(s.left)}, ${bytes(s.total - s.done)} left" }, if (s.total > 0) s.done.toFloat() / s.total else 0f, downPaused) }

    Column(modifier) {
        if (uploads) {
            Line(desk.preparing?.let { Way("Preparing ${files(it)}", null) }, floating, null, null)
            Line(sending, floating, { if (upPaused) up.resume() else up.pause() }) {
                cancelUploads(desk, left)
            }
        }
        Line(getting, floating, { if (downPaused) down.resume() else down.pause() }) {
            val s = saving
            if (s == null || s.total <= MUCH && s.left <= 5) down.cancel()
            else desk.ask = Ask(if (s.left == 1) "Cancel this download?" else "Cancel ${s.left} downloads?", "${bytes(s.done)} of ${bytes(s.total)} is done. Files already saved stay on your phone.", "Yes, cancel", true, "Keep going") { down.cancel() }
        }
    }
}

/** A small cancel is done at once. When there is something to lose, more than 20 MB or more than 5 files, it asks first. */
const val MUCH = 20_000_000L
fun cancelUploads(desk: Desk, l: List<app.tele2drive.Upload>) {
    val up = desk.app.uploads
    val all = up.items.value.filter { it.stage == Stage.WAITING || it.stage == Stage.SENDING }
    val stop = { if (l.size >= all.size) { desk.gaveUp = true; up.cancelAll() } else l.forEach { up.cancel(it.id) } }
    val total = l.sumOf { it.size }
    if (l.isEmpty() || total <= MUCH && l.size <= 5) return stop()
    desk.ask = Ask(if (l.size == 1) "Cancel this upload?" else "Cancel ${l.size} uploads?", "${bytes(l.sumOf { up.progress.value[it.id] ?: 0 })} of ${bytes(total)} is done. The originals stay on your phone.", "Yes, cancel", true, "Keep going", stop)
}

@Composable
private fun ColumnScope.Line(now: Way?, floating: Boolean, pause: (() -> Unit)?, cancel: (() -> Unit)?) {
    var last by remember { mutableStateOf<Way?>(null) }
    if (now != null) last = now
    val p = LocalPal.current
    AnimatedVisibility(now != null, enter = fadeIn(tween(200)) + expandVertically(tween(280)), exit = fadeOut(tween(160)) + shrinkVertically(tween(240))) {
        val w = now ?: last ?: return@AnimatedVisibility
        val shape = RoundedCornerShape(20.dp)
        Column(Modifier.padding(bottom = 12.dp).fillMaxWidth().then(if (floating) Modifier.glass(shape, .86f) else Modifier.pane(shape, p.group)).padding(start = 16.dp, end = 8.dp, top = if (pause == null) 14.dp else 4.dp, bottom = 14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                T(w.text, Modifier.weight(1f).padding(end = 6.dp), 14.5.sp, 500, lines = 2)
                if (pause != null) Box(Modifier.press(if (w.paused) "Resume" else "Pause", onClick = pause).size(44.dp), Alignment.Center) { Box(Modifier.size(34.dp).background(p.fill, RoundedCornerShape(50)), Alignment.Center) { Sym(if (w.paused) R.drawable.ic_play else R.drawable.ic_pause, Modifier.size(19.dp)) } }
                if (cancel != null) Box(Modifier.press("Cancel", onClick = cancel).size(44.dp), Alignment.Center) { Box(Modifier.size(34.dp).background(p.fill, RoundedCornerShape(50)), Alignment.Center) { Sym(R.drawable.ic_close, Modifier.size(18.dp)) } }
            }
            val m = Modifier.padding(top = if (pause == null) 11.dp else 4.dp, end = 8.dp)
            if (w.part != null) Bar(w.part, m, w.paused) else Busy(m)
        }
    }
}

/** A bar that only says: working on it. */
@Composable
private fun Busy(modifier: Modifier) {
    val p = LocalPal.current
    val x by rememberInfiniteTransition(label = "busy").animateFloat(-.35f, 1f, infiniteRepeatable(tween(1300, easing = FastOutSlowInEasing)), label = "x")
    Box(modifier.fillMaxWidth().height(5.dp).clip(RoundedCornerShape(50)).background(p.track).drawBehind { drawRoundRect(p.accent, Offset(size.width * x, 0f), Size(size.width * .35f, size.height), CornerRadius(size.height / 2)) })
}
