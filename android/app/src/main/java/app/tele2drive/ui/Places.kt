package app.tele2drive.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tele2drive.*
import app.tele2drive.R
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.exp

/** Where you are, above the name: each step can be tapped. */
@Composable
fun Trail(folder: Folder, dir: String) {
    val nav = LocalDesk.current.nav
    val up = if (dir.isEmpty()) emptyList() else listOf("") + dir.split('/').dropLast(1).runningReduceOrNull { a, b -> "$a/$b" }.orEmpty()
    val scroll = rememberScrollState()
    LaunchedEffect(scroll.maxValue) { scroll.scrollTo(scroll.maxValue) }
    Row(Modifier.horizontalScroll(scroll), verticalAlignment = Alignment.CenterVertically) {
        T("Drive", Modifier.press { nav.to(Screen.Home) }.padding(vertical = 5.dp), 13.5.sp, 500, LocalPal.current.accentText, 1)
        up.forEach { d ->
            Sym(R.drawable.ic_back, Modifier.padding(horizontal = 2.dp).size(13.dp).graphicsLayer { rotationZ = 180f }, LocalPal.current.muted)
            T(d.substringAfterLast('/').ifEmpty { folder.title }, Modifier.press { nav.to(Screen.Inside(folder, d)) }.padding(vertical = 5.dp).widthIn(max = 150.dp), 13.5.sp, 500, LocalPal.current.accentText, 1)
        }
    }
}

private fun <T> List<T>.runningReduceOrNull(f: (T, T) -> T): List<T>? = if (isEmpty()) null else runningReduce(f)

/** Asks for a place and then moves or copies there. [from] is the subfolder in which [list] was chosen, [dirs] the subfolders that go as a whole. */
fun carry(desk: Desk, list: List<DriveFile>, from: String, dirs: List<String>, move: Boolean, after: () -> Unit = {}) {
    if (list.isEmpty()) return
    if (list.all { it.macOnly }) { desk.message = "This can only be ${if (move) "moved" else "copied"} on your Mac."; return }
    desk.sheet = { Where(desk, list, from, dirs, move, after) }
}

@Composable
private fun Where(desk: Desk, list: List<DriveFile>, from: String, dirs: List<String>, move: Boolean, after: () -> Unit) {
    val home = list[0].chatId
    val folders by desk.app.backend.folders.collectAsStateWithLifecycle()
    var at by remember(list) { mutableStateOf<Folder?>(null) }
    var dir by remember(list) { mutableStateOf("") }
    var naming by remember(list) { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val inside by remember(at?.id) { at?.let { desk.app.backend.files(it.id) } ?: MutableStateFlow(emptyList()) }.collectAsStateWithLifecycle()
    val word = if (move) "Move" else "Copy"
    val close = { desk.sheet = null }

    if (naming) {
        var name by remember { mutableStateOf("") }
        var busy by remember { mutableStateOf(false) }
        var error by remember { mutableStateOf<String?>(null) }
        val make = {
            val n = name.trim().trim('.').trim()
            if (n.isEmpty() || busy) Unit
            else if (n.any { it in "/\\:*?\"<>|" }) error = "A name can't contain / \\ : * ? \" < > |"
            else if (at != null) { dir = subfolders(inside.orEmpty(), dir).firstOrNull { it.equals(n, true) }?.let { join(dir, it) } ?: join(dir, n); naming = false }
            else if (folders.orEmpty().any { it.title.equals(n, true) }) error = "You already have a folder with this name."
            else { busy = true; error = null; scope.launch { try { at = desk.app.backend.newFolder(n); dir = ""; naming = false } catch (e: DriveError) { error = e.message } finally { busy = false } } }
        }
        T("New folder", size = 21.sp, weight = 700)
        Spacer(Modifier.height(18.dp))
        Field(name, { name = it.take(100) }, if (at == null) "Name" else "Name, inside ${dir.substringAfterLast('/').ifEmpty { at!!.title }}", focus = true, onDone = { make() })
        Note(error, Modifier.padding(top = 10.dp))
        Row(Modifier.padding(top = 20.dp), Arrangement.spacedBy(10.dp)) {
            Secondary("Back", Modifier.weight(1f)) { naming = false }
            Primary("Create", Modifier.weight(1f), enabled = name.isNotBlank(), busy = busy) { make() }
        }
        return
    }

    Row(verticalAlignment = Alignment.CenterVertically) {
        if (at != null) { Round(R.drawable.ic_back, "Back") { if (dir.isEmpty()) at = null else dir = dir.substringBeforeLast('/', "") }; Spacer(Modifier.width(12.dp)) }
        Column(Modifier.weight(1f)) {
            T(at?.let { dir.substringAfterLast('/').ifEmpty { it.title } } ?: "$word ${files(list.size)} to", size = 21.sp, weight = 700, lines = 1)
            at?.let { a -> T(listOf("Drive", a.title).plus(dir.split('/').filter { it.isNotEmpty() }).dropLast(1).joinToString(" › "), size = 13.5.sp, color = LocalPal.current.muted, lines = 1) }
        }
    }
    val subs = subfolders(inside.orEmpty(), dir).filter { at?.id != home || join(dir, it) !in dirs } // never into itself
    Column(Modifier.padding(top = 12.dp).fillMaxWidth().heightIn(min = if (at == null) 0.dp else 110.dp, max = 330.dp).verticalScroll(rememberScrollState())) {
        if (at == null) folders.orEmpty().forEach { f -> SheetRow(R.drawable.ic_folder, f.title) { at = f; dir = "" } }
        else {
            subs.forEach { d -> SheetRow(R.drawable.ic_folder, d) { dir = join(dir, d) } }
            if (inside == null) Dots(modifier = Modifier.align(Alignment.CenterHorizontally).padding(top = 20.dp))
        }
        SheetRow(R.drawable.ic_newfolder, "New folder") { naming = true }
    }
    Row(Modifier.padding(top = 16.dp), Arrangement.spacedBy(10.dp)) {
        Secondary("Cancel", Modifier.weight(1f), onClick = close)
        val a = at
        Primary("$word here", Modifier.weight(1f), enabled = a != null && !(move && a.id == home && dir == from)) { if (a != null) { close(); after(); go(desk, list, from, a, dir, move) } }
    }
}

private fun go(desk: Desk, list: List<DriveFile>, from: String, to: Folder, dir: String, move: Boolean) {
    val doing = if (move) "Moving" else "Copying"
    work(desk, if (list.size == 1) "$doing ${list[0].name.take(24)}" else "$doing ${files(list.size)}") {
        val b = desk.app.backend
        b.reload(to.id)
        val plan = placeAll(list, from, to.id, dir, b.files(to.id).value.orEmpty(), move)
        val new = HashMap<String, Long>()
        try { b.copy(plan, to.id, move) { f, id -> new[f.key] = id; if (plan.size > 1) desk.busy = "$doing ${(new.size + 1).coerceAtMost(plan.size)} of ${plan.size}" } }
        finally { if (move) desk.app.uploads.moved(to.id, new) }
        val skipped = list.count { it.macOnly }
        val place = dir.substringAfterLast('/').ifEmpty { to.title }
        desk.message = (if (plan.isEmpty()) "Already in $place" else "${files(plan.size)} ${if (move) "moved" else "copied"} to $place") + if (skipped > 0) ". ${files(skipped)} can only be ${if (move) "moved" else "copied"} on your Mac." else ""
    }
}

// ---------- two fingers sideways ----------
private class Turn { var part by mutableFloatStateOf(0f); var back by mutableStateOf(true) }

/**
 * Two fingers sideways go back and forward, as on the Mac: the edge swells towards them, stays where they rest, and the
 * page turns when they lift. Pulling back calls it off.
 */
@Composable
fun TwoFingers(can: (Boolean) -> Boolean, turn: (Boolean) -> Unit, content: @Composable () -> Unit) {
    val t = remember { Turn() }
    val scope = rememberCoroutineScope()
    val canNow by rememberUpdatedState(can); val turnNow by rememberUpdatedState(turn)
    val settle = remember { Animatable(0f) }
    Box(Modifier.fillMaxSize().pointerInput(Unit) {
        val slack = 14.dp.toPx(); val need = 96.dp.toPx()
        awaitEachGesture {
            awaitFirstDown(false, PointerEventPass.Initial)
            var x = 0f; var side = 0f; var up = 0f; var lock = 0; var two = false; val recent = ArrayDeque<Pair<Long, Float>>()
            while (true) {
                val e = awaitPointerEvent(PointerEventPass.Initial)
                val down = e.changes.filter { it.pressed }
                if (two && down.size < 2 || down.isEmpty()) {
                    if (lock == 1) e.changes.forEach { it.consume() }
                    if (t.part > 0f) {
                        val now = e.changes[0].uptimeMillis
                        val push = recent.filter { now - it.first < 90 }.sumOf { it.second.toDouble() }.toFloat() * if (t.back) 1 else -1
                        val yes = push > -8.dp.toPx() && t.part + push / need >= 1f
                        if (yes) { t.part = t.part.coerceAtLeast(1f); turnNow(t.back) }
                        scope.launch { settle.snapTo(t.part); settle.animateTo(0f, tween(220, if (yes) 90 else 0, FastOutSlowInEasing)) { t.part = value } }
                    }
                    // the finger that is still down does nothing more
                    while (lock == 1 && currentEvent.changes.any { it.pressed }) awaitPointerEvent(PointerEventPass.Initial).changes.forEach { it.consume() }
                    break
                }
                if (down.size != 2) continue
                if (!two) { two = true; scope.launch { settle.stop() }; t.part = 0f; continue }
                val dx = down.map { it.positionChange().x }.average().toFloat(); val dy = down.map { it.positionChange().y }.average().toFloat()
                side += abs(dx); up += abs(dy)
                if (lock == 0 && side + up > slack) lock = if (side > up * 1.2f) 1 else 2
                if (lock != 1) continue
                e.changes.forEach { it.consume() }
                x += dx; val now = down[0].uptimeMillis; recent.addLast(now to dx); while (now - recent.first().first > 90) recent.removeFirst()
                val back = x > 0
                t.back = back
                t.part = if (canNow(back)) ((abs(x) - slack) / need).coerceAtLeast(0f) else 0f
            }
        }
    }) {
        content()
        val p = LocalPal.current
        val far = t.part; val reach = if (far <= 1f) far else 1f + .16f * (1f - exp(1f - far))
        if (reach > .02f) Box(Modifier.align(if (t.back) Alignment.CenterStart else Alignment.CenterEnd).size(84.dp, 260.dp).graphicsLayer { scaleX = if (t.back) 1f else -1f }) {
            val fill = if (far >= 1f) p.accent else if (p.dark) Color(0xFF3A3C44) else Color(0xFFDFE3EC)
            Canvas(Modifier.fillMaxSize()) {
                val deep = 62.dp.toPx() * reach; val mid = size.height / 2; val half = mid * (.72f + .28f * reach.coerceAtMost(1f))
                drawPath(Path().apply { moveTo(0f, mid - half); cubicTo(0f, mid - half * .5f, deep, mid - half * .46f, deep, mid); cubicTo(deep, mid + half * .46f, 0f, mid + half * .5f, 0f, mid + half); close() }, fill, alpha = (reach * 1.6f).coerceAtMost(1f))
            }
            Sym(R.drawable.ic_back, Modifier.align(Alignment.CenterStart).graphicsLayer { translationX = (-26 + 42 * reach).dp.toPx(); alpha = (reach * 1.3f).coerceAtMost(1f) }.size(26.dp), if (far >= 1f) Color.White else p.text)
        }
    }
}
