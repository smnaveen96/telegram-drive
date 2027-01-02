package app.tele2drive.ui

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.provider.MediaStore
import android.text.format.DateUtils
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.*
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.ui.graphics.graphicsLayer
import app.tele2drive.*
import app.tele2drive.R
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val Card = RoundedCornerShape(24.dp)

@Composable
fun Title(text: String, sub: String? = null, back: Boolean = false, close: (() -> Unit)? = null, trail: (@Composable () -> Unit)? = null, right: @Composable RowScope.() -> Unit = {}) {
    val desk = LocalDesk.current
    // Back, name and buttons share one line, so nothing floats above the title on its own.
    Row(Modifier.fillMaxWidth().padding(start = 2.dp, end = 2.dp, bottom = 16.dp).heightIn(min = 58.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
        if (close != null) Round(R.drawable.ic_close, "Cancel", onClick = close) else if (back) Round(R.drawable.ic_back, "Back") { desk.nav.back() }
        Column(Modifier.weight(1f).padding(start = if (back || close != null) 4.dp else 0.dp)) {
            trail?.invoke()
            T(text, size = if (back || close != null) 22.sp else 30.sp, weight = 700, lines = if (back || close != null) 1 else 2)
            if (sub != null) T(sub, Modifier.padding(top = 1.dp), if (back || close != null) 13.5.sp else 15.sp, color = LocalPal.current.muted, lines = 1)
        }
        right()
    }
}

/** Looks at Telegram now. The arrows turn while it is busy, then a line says what it found. */
@Composable
fun Sync(folder: Folder? = null) {
    val desk = LocalDesk.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    val turn = remember { androidx.compose.animation.core.Animatable(0f) }
    LaunchedEffect(busy) {
        if (busy) while (true) turn.animateTo(turn.value + 360f, androidx.compose.animation.core.tween(900, easing = androidx.compose.animation.core.LinearEasing))
        else if (turn.value % 360f != 0f) { turn.animateTo((turn.value / 360f).toInt() * 360f + 360f, androidx.compose.animation.core.tween(300)); turn.snapTo(0f) }
    }
    fun total(): Int? = if (folder != null) desk.app.backend.files(folder.id).value?.size else desk.app.backend.folders.value?.sumOf { it.count ?: 0 }
    Round(R.drawable.ic_sync, if (busy) "Syncing" else "Sync now", icon = Modifier.graphicsLayer { rotationZ = turn.value }) {
        if (!busy) scope.launch {
            busy = true
            val before = total()
            try {
                desk.app.backend.sync(folder?.id)
                val new = (total() ?: 0) - (before ?: total() ?: 0)
                desk.message = when { new > 0 -> if (new == 1) "1 new file" else "$new new files"; new < 0 -> "${files(-new)} removed"; else -> "Everything is up to date" }
            } catch (e: app.tele2drive.DriveError) { desk.message = e.message } finally { busy = false }
        }
    }
}

@Composable
private fun pad() = WindowInsets.systemBars.asPaddingValues().let { PaddingValues(start = 18.dp, end = 18.dp, top = it.calculateTopPadding() + 6.dp, bottom = it.calculateBottomPadding() + 104.dp) }

// ---------- drive ----------
@Composable
fun Home(folders: List<Folder>?) {
    val desk = LocalDesk.current
    val online by desk.app.backend.online.collectAsStateWithLifecycle()
    LazyVerticalGrid(GridCells.Adaptive(104.dp), contentPadding = pad(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item(span = { GridItemSpan(maxLineSpan) }) {
            val n = folders?.mapNotNull { it.count }?.sum()
            Column { Title("Tele2Drive", when { !online -> "Connecting"; folders == null || folders.isEmpty() -> null; else -> "${folders.size} ${if (folders.size == 1) "folder" else "folders"}, ${files(n ?: 0)}" }) { Round(R.drawable.ic_delete, "Bin") { desk.nav.go(Screen.Bin) }; Sync() }; Moving() }
        }
        items(folders.orEmpty(), key = { it.id }) { f ->
            val menu = { desk.sheet = { FolderSheet(desk, f) } }
            Box(Modifier.fillMaxWidth()) {
                Column(Modifier.fillMaxWidth().press(onLong = menu, onClick = { desk.nav.go(Screen.Inside(f)) }).padding(vertical = 14.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    FolderArt(Modifier.width(84.dp))
                    T(f.title, Modifier.padding(top = 9.dp), 14.5.sp, 500, lines = 2, align = TextAlign.Center)
                    if (f.count != null) T(if (f.count == 0) "Empty" else files(f.count), size = 13.sp, color = LocalPal.current.muted)
                    else Dots(size = 4.dp, modifier = Modifier.padding(top = 5.dp))
                }
                Box(Modifier.align(Alignment.TopEnd).press("More for ${f.title}", onClick = menu).size(38.dp), Alignment.Center) { Sym(R.drawable.ic_more, Modifier.size(20.dp), LocalPal.current.muted) }
            }
        }
        if (folders == null) item(span = { GridItemSpan(maxLineSpan) }) { Box(Modifier.padding(top = 120.dp), Alignment.Center) { Dots(size = 10.dp) } }
        if (folders?.isEmpty() == true) item(span = { GridItemSpan(maxLineSpan) }) { Empty("No folders yet", "Tap + to make your first one. It appears on your Mac too.", Modifier.padding(top = 70.dp)) {} }
    }
}

/** What can be done with a folder: long press, or its three dots. */
@Composable
private fun FolderSheet(desk: Desk, f: Folder) {
    val go = { a: () -> Unit -> desk.sheet = null; a() }
    T(f.title, Modifier.padding(bottom = 10.dp), 21.sp, 700, lines = 1)
    SheetRow(R.drawable.ic_folder, "Open") { go { desk.nav.go(Screen.Inside(f)) } }
    SheetRow(R.drawable.ic_upload, "Upload here") { go { desk.into = f; desk.adding = true } }
    if (f.count != 0) SheetRow(R.drawable.ic_download, "Save all to phone") { go { saveFolder(desk, f) } }
    SheetRow(R.drawable.ic_rename, "Rename") { go { desk.renaming = f } }
    SheetRow(R.drawable.ic_delete, "Move to Bin", danger = true) { go {
        toBin(desk, "“${f.title.take(28)}” moved to the Bin") { desk.app.backend.deleteFolder(f.id) }
    } }
}

/** What can be done with one file: the three dots in the list. */
@Composable
private fun FileSheet(desk: Desk, f: DriveFile, open: () -> Unit, select: () -> Unit) {
    val go = { a: () -> Unit -> desk.sheet = null; a() }
    T(f.name, Modifier.padding(bottom = 2.dp), 19.sp, 700, lines = 1, middle = true)
    T("${bytes(f.size)}, ${day(f.date)}", Modifier.padding(bottom = 10.dp), 14.sp, color = LocalPal.current.muted)
    SheetRow(iconOf(f), "Open") { go(open) }
    if (!f.macOnly) { SheetRow(R.drawable.ic_download, "Save to phone") { go { saveAll(desk, listOf(f)) } }; SheetRow(R.drawable.ic_share, "Share") { go { send(desk, listOf(f), true) } } }
    SheetRow(R.drawable.ic_move, "Move to") { go { carry(desk, listOf(f), f.dir, emptyList(), true) } }
    SheetRow(R.drawable.ic_copy, "Copy to") { go { carry(desk, listOf(f), f.dir, emptyList(), false) } }
    SheetRow(R.drawable.ic_select, "Select") { go(select) }
    SheetRow(R.drawable.ic_delete, "Move to Bin", danger = true) { go { delete(desk, listOf(f)) } }
}

// ---------- inside a folder ----------
@Composable
fun Inside(s: Screen.Inside) {
    val desk = LocalDesk.current
    val app = desk.app
    val scope = rememberCoroutineScope()
    val all by remember(s.folder.id) { app.backend.files(s.folder.id) }.collectAsStateWithLifecycle()
    val look by app.look.collectAsStateWithLifecycle()
    var kind by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(Kind.ALL) }
    val everything = remember(all, s.dir) { all?.filter { it.dir == s.dir } }
    val kinds = remember(everything) { everything.orEmpty().groupingBy { it.kind }.eachCount().toSortedMap() }
    if (kind != Kind.ALL && everything != null && kind !in kinds) kind = Kind.ALL // the last file of this kind was deleted
    val here = remember(all, s.dir, kind, look.order) { all?.let { arrange(it, s.dir, kind, look.order) } }
    val subs = remember(all, s.dir) { all.orEmpty().map { it.dir }.filter { it != s.dir && (s.dir.isEmpty() || it.startsWith(s.dir + "/")) }.map { it.removePrefix(s.dir).trimStart('/').substringBefore('/') }.filter { it.isNotEmpty() }.groupingBy { it }.eachCount().toSortedMap() }
    var picked by remember { mutableStateOf(setOf<String>()) }
    var choosing by remember { mutableStateOf(false) }
    LaunchedEffect(choosing) { desk.selecting = choosing }
    DisposableEffect(Unit) { onDispose { desk.selecting = false } }
    fun leave() { choosing = false; picked = emptySet() }
    BackHandler(choosing) { leave() }
    fun flip(k: String) { choosing = true; picked = if (k in picked) picked - k else picked + k }
    fun open(f: DriveFile) = desk.nav.go(Screen.View(s.folder, s.dir, f.key, kind))
    fun tap(f: DriveFile) { if (choosing) flip(f.key) else open(f) }
    fun path(d: String) = listOf(s.dir, d).filter(String::isNotEmpty).joinToString("/")
    // everything that can be ticked, in the order it is shown; a subfolder stands for all files in it
    val keys = remember(here, subs, kind) { (if (kind == Kind.ALL) subs.keys.map { "d:$it" } else emptyList()) + here.orEmpty().map { it.key } }
    val chosen = remember(all, picked, keys) {
        val dirs = picked.filter { it.startsWith("d:") }.map { path(it.drop(2)) }
        here.orEmpty().filter { it.key in picked } + all.orEmpty().filter { f -> dirs.any { f.dir == it || f.dir.startsWith("$it/") } }
    }
    val ticked = keys.count { it in picked }
    val grid = rememberLazyGridState()
    val feel = androidx.compose.ui.platform.LocalHapticFeedback.current
    val near = with(androidx.compose.ui.platform.LocalDensity.current) { 90.dp.toPx() }
    val nowKeys by rememberUpdatedState(keys); val nowList by rememberUpdatedState(look.list)
    var push by remember { mutableFloatStateOf(0f) }
    var finger by remember { mutableStateOf<androidx.compose.ui.geometry.Offset?>(null) }
    var from by remember { mutableStateOf<String?>(null) }
    var before by remember { mutableStateOf(setOf<String>()) }
    val side = with(androidx.compose.ui.platform.LocalDensity.current) { 18.dp.toPx() } // the grid counts from inside its margins
    fun keyAt(o: androidx.compose.ui.geometry.Offset): String? = grid.layoutInfo.visibleItemsInfo.firstOrNull { i -> val x = o.x - side - i.offset.x; val y = o.y - grid.layoutInfo.beforeContentPadding - i.offset.y; x >= 0 && x < i.size.width && y >= 0 && y < i.size.height }
        ?.key?.let { it as? String }?.let { if (nowList) it.removePrefix("l:") else it }?.takeIf { it in nowKeys }
    fun reach(o: androidx.compose.ui.geometry.Offset) {
        val a = nowKeys.indexOf(from); val b = keyAt(o)?.let(nowKeys::indexOf) ?: return
        if (a >= 0) picked = before + nowKeys.subList(minOf(a, b), maxOf(a, b) + 1)
    }
    LaunchedEffect(push != 0f) { while (push != 0f) { grid.scrollBy(push); finger?.let(::reach); kotlinx.coroutines.delay(16) } }

    Box(Modifier.fillMaxSize()) {
        LazyVerticalGrid(GridCells.Adaptive(104.dp), Modifier.pointerInput(Unit) {
            // hold a file to choose it, keep the finger down and slide to take the ones you pass
            detectDragGesturesAfterLongPress(
                onDragStart = { o -> keyAt(o)?.let { k -> feel.performHapticFeedback(androidx.compose.ui.hapticfeedback.HapticFeedbackType.LongPress); from = k; before = picked; choosing = true; picked = picked + k } },
                onDragEnd = { from = null; push = 0f; finger = null }, onDragCancel = { from = null; push = 0f; finger = null },
            ) { c, _ -> if (from != null) { c.consume(); finger = c.position; reach(c.position); push = when { c.position.y < near * 1.6f -> -14f; c.position.y > size.height - near * 1.6f -> 14f; else -> 0f } } }
        }, grid, contentPadding = pad(), horizontalArrangement = Arrangement.spacedBy(5.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            val wide: LazyGridItemSpanScope.() -> GridItemSpan = { GridItemSpan(maxLineSpan) }
            item(span = wide) { Column {
                if (choosing) Title(if (ticked == 0) "Select items" else "$ticked selected", if (chosen.isEmpty()) null else "${files(chosen.size)}, ${bytes(chosen.sumOf { it.size })}", close = { leave() }) {
                    Secondary(if (ticked == keys.size && keys.isNotEmpty()) "Select none" else "Select all", small = true) { picked = if (ticked == keys.size) emptySet() else keys.toSet() }
                } else Title(s.dir.substringAfterLast('/').ifEmpty { s.folder.title }, here?.let { l -> if (l.isEmpty()) null else "${files(l.size)}, ${bytes(l.sumOf { it.size })}" }, back = true, trail = { Trail(s.folder, s.dir) }) {
                    Sync(s.folder); if (keys.isNotEmpty()) Secondary("Select", small = true) { choosing = true }
                }
                Moving()
            } }
            if (!everything.isNullOrEmpty()) item(span = wide) {
                Row(Modifier.padding(bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    androidx.compose.foundation.lazy.LazyRow(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                        if (kinds.size > 1) items(listOf(Kind.ALL) + kinds.keys) { k -> Chip(k.label, k == kind, if (k == Kind.ALL) null else kinds[k]) { kind = k; picked = emptySet() } }
                        else item { T(look.order.label, Modifier.padding(start = 2.dp, top = 9.dp), 14.5.sp, 500, LocalPal.current.muted) }
                    }
                    Spacer(Modifier.width(8.dp))
                    Round(R.drawable.ic_sort, "Sort") { desk.sheet = { SortSheet(desk) } }
                    Spacer(Modifier.width(7.dp))
                    Round(if (look.list) R.drawable.ic_grid else R.drawable.ic_list, if (look.list) "Show as grid" else "Show as list") { app.setLook(look.copy(list = !look.list)) }
                }
            }
            if (kind == Kind.ALL) items(subs.keys.toList(), key = { "d:$it" }) { d ->
                val k = "d:$d"; val on = k in picked
                Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(if (on) LocalPal.current.accent.copy(alpha = .18f) else Color.Transparent)) {
                    Column(Modifier.fillMaxWidth().press(onClick = { if (choosing) flip(k) else desk.nav.go(Screen.Inside(s.folder, path(d))) }).padding(vertical = 10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        FolderArt(Modifier.width(76.dp)); T(d, Modifier.padding(top = 7.dp), 14.sp, 500, lines = 1); T(files(subs[d] ?: 0), size = 12.5.sp, color = LocalPal.current.muted)
                    }
                    if (choosing) Tick(on, Modifier.align(Alignment.TopEnd).padding(6.dp))
                }
            }
            if (kind == Kind.ALL && subs.isNotEmpty()) item(span = wide) { Spacer(Modifier.height(8.dp)) }
            if (look.list) items(here.orEmpty(), key = { "l:" + it.key }, span = { GridItemSpan(maxLineSpan) }) { f ->
                Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(LocalPal.current.group).clickable { tap(f) }.padding(9.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(50.dp).clip(RoundedCornerShape(10.dp)).background(LocalPal.current.fill), Alignment.Center) {
                        if (f.isImage || f.isVideo) Thumb(app, f, Modifier.fillMaxSize()) else Sym(iconOf(f), Modifier.size(24.dp), LocalPal.current.accentText)
                        if (f.isVideo) Box(Modifier.size(22.dp).background(Color(0x80000000), RoundedCornerShape(50)), Alignment.Center) { Sym(R.drawable.ic_play, Modifier.size(15.dp), Color.White) }
                    }
                    Column(Modifier.weight(1f).padding(horizontal = 13.dp)) { T(f.name, size = 15.sp, weight = 500, lines = 1, middle = true); T("${bytes(f.size)}, ${day(f.date)}", size = 13.sp, color = LocalPal.current.muted, lines = 1) }
                    if (choosing) Tick(f.key in picked, Modifier.padding(end = 6.dp))
                    else Box(Modifier.press("More for ${f.name}") { desk.sheet = { FileSheet(desk, f, { open(f) }) { flip(f.key) } } }.size(44.dp), Alignment.Center) { Sym(R.drawable.ic_more, Modifier.size(22.dp), LocalPal.current.muted) }
                }
            } else items(here.orEmpty(), key = { it.key }) { f ->
                Box(Modifier.aspectRatio(1f).clip(RoundedCornerShape(12.dp)).background(LocalPal.current.group).clickable(onClickLabel = f.name) { tap(f) }) {
                    if (f.isImage || f.isVideo) { Thumb(app, f, Modifier.fillMaxSize()); Marks(f.isVideo, f.duration, choosing, f.key in picked) }
                    else {
                        Column(Modifier.fillMaxSize().padding(10.dp), Arrangement.Center, Alignment.CenterHorizontally) {
                            Sym(iconOf(f), Modifier.size(32.dp), LocalPal.current.accentText)
                            T(f.name, Modifier.padding(top = 7.dp), 12.5.sp, 500, lines = 2, align = TextAlign.Center)
                        }
                        Marks(false, 0, choosing, f.key in picked)
                    }
                }
            }
            if (here == null) item(span = wide) { Box(Modifier.fillMaxWidth().padding(top = 90.dp), Alignment.Center) { Dots(size = 10.dp) } }
            else if (here.isEmpty() && subs.isEmpty()) item(span = wide) { Empty("This folder is empty", if (s.dir.isEmpty()) "Tap + to add photos, videos or files." else "Tap + to add something. The folder is saved with its first file.", Modifier.padding(top = 60.dp)) {} }
        }
        if (choosing) Actions(chosen.isNotEmpty(), chosen.any { !it.macOnly },
            share = { val l = chosen; leave(); send(desk, l, true) },
            save = { val l = chosen; leave(); saveAll(desk, l) },
            carry = { move -> carry(desk, chosen, s.dir, picked.filter { it.startsWith("d:") }.map { path(it.drop(2)) }, move) { leave() } },
            delete = { delete(desk, chosen, picked.filter { it.startsWith("d:") }.map { path(it.drop(2)) }); leave() })
    }
}

@Composable
private fun SortSheet(desk: Desk) {
    val look by desk.app.look.collectAsStateWithLifecycle()
    T("Sort by", Modifier.padding(bottom = 8.dp), 21.sp, 700)
    Order.entries.forEach { o ->
        Row(Modifier.fillMaxWidth().press { desk.app.setLook(look.copy(order = o)); desk.sheet = null }.heightIn(min = 50.dp), verticalAlignment = Alignment.CenterVertically) {
            T(o.label, Modifier.weight(1f), weight = if (o == look.order) 600 else 400)
            if (o == look.order) Sym(R.drawable.ic_check, Modifier.size(22.dp), LocalPal.current.accentText, "Chosen")
        }
    }
}

/** Runs one long job with a message on top and a button that stops it. */
fun work(desk: Desk, first: String, run: suspend () -> Unit) {
    if (desk.stop != null) { desk.message = "Wait until this is done, or stop it first."; return }
    val job = desk.app.scope.launch(start = kotlinx.coroutines.CoroutineStart.LAZY) {
        desk.busy = first
        try { run() } catch (e: kotlinx.coroutines.CancellationException) { desk.message = "Stopped"; throw e } catch (e: Exception) { desk.message = e.message ?: "That didn't work. Try again." } finally { desk.busy = null; desk.stop = null }
    }
    desk.stop = { job.cancel() }
    job.start()
}

fun saveAll(desk: Desk, list: List<DriveFile>) = desk.app.downloads.add(list)
fun saveFolder(desk: Desk, f: Folder) = work(desk, "Looking in ${f.title.take(24)}") { desk.app.backend.reload(f.id); saveAll(desk, desk.app.backend.files(f.id).value.orEmpty()) }

/** Into the Bin: no question, but a way back. */
fun delete(desk: Desk, list: List<DriveFile>, dirs: List<String> = emptyList()) = toBin(desk, if (list.size == 1) "Moved to the Bin" else "${list.size} files moved to the Bin") { desk.app.backend.delete(list, dirs) }

private fun toBin(desk: Desk, done: String, run: suspend () -> List<String>) {
    desk.app.scope.launch {
        desk.busy = "Moving to the Bin"
        try { val k = run(); desk.say(done) { desk.app.scope.launch { desk.busy = "Putting back"; try { desk.app.backend.putBack(k); desk.message = "Put back" } catch (e: Exception) { desk.message = e.message } finally { desk.busy = null } } } }
        catch (e: Exception) { desk.message = e.message } finally { desk.busy = null }
    }
}

@Composable
private fun BoxScope.Actions(some: Boolean, here: Boolean, share: () -> Unit, save: () -> Unit, carry: (Boolean) -> Unit, delete: () -> Unit) {
    Row(Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(18.dp, 12.dp).widthIn(max = 420.dp).fillMaxWidth().glass(RoundedCornerShape(50), .86f).padding(horizontal = 10.dp, vertical = 5.dp), Arrangement.SpaceEvenly, Alignment.CenterVertically) {
        val one: @Composable RowScope.(Int, String, Boolean, Color, () -> Unit) -> Unit = { icon, name, on, tint, run ->
            Column(Modifier.press(enabled = on, onClick = run).weight(1f).padding(vertical = 7.dp), horizontalAlignment = Alignment.CenterHorizontally) { Sym(icon, Modifier.size(24.dp), tint); T(name, Modifier.padding(top = 2.dp), 12.5.sp, 500, tint, lines = 1) }
        }
        one(R.drawable.ic_download, "Save", some && here, LocalPal.current.text, save)
        one(R.drawable.ic_share, "Share", some && here, LocalPal.current.text, share)
        one(R.drawable.ic_move, "Move", some && here, LocalPal.current.text) { carry(true) }
        one(R.drawable.ic_copy, "Copy", some && here, LocalPal.current.text) { carry(false) }
        one(R.drawable.ic_delete, "Delete", some, LocalPal.current.danger, delete)
    }
}

@Composable
fun BoxScope.Marks(video: Boolean, duration: Int, selecting: Boolean, on: Boolean, stored: Boolean = false, number: Int = 0) {
    if (on) Box(Modifier.matchParentSize().background(Color(0x591466E0)))
    if (video || stored) Row(Modifier.align(Alignment.BottomCenter).fillMaxWidth().background(Brush.verticalGradient(listOf(Color.Transparent, Color(0x99000000)))).padding(8.dp, 10.dp, 8.dp, 6.dp), verticalAlignment = Alignment.CenterVertically) {
        if (video) { Sym(R.drawable.ic_play, Modifier.size(16.dp), Color.White); if (duration > 0) T(clock(duration), Modifier.padding(start = 2.dp), 12.sp, 600, Color.White) }
        Spacer(Modifier.weight(1f))
        if (stored) Sym(R.drawable.ic_clouddone, Modifier.size(18.dp), Color.White, "Already uploaded")
    }
    if (selecting) Tick(on, Modifier.align(Alignment.TopEnd).padding(6.dp), number)
}

private fun day(sec: Int) = java.time.Instant.ofEpochSecond(sec.toLong()).atZone(java.time.ZoneId.systemDefault()).toLocalDate().let { it.format(java.time.format.DateTimeFormatter.ofPattern(if (it.year == java.time.LocalDate.now().year) "d MMM" else "d MMM yyyy")) }

fun iconOf(f: DriveFile) = when { f.macOnly -> R.drawable.ic_lock; f.mime.startsWith("audio/") -> R.drawable.ic_music; f.isVideo -> R.drawable.ic_movie; f.isImage -> R.drawable.ic_photos; else -> R.drawable.ic_file }

@Composable
fun Thumb(app: App, f: DriveFile, modifier: Modifier, scale: ContentScale = ContentScale.Crop) {
    val key = "t:${f.key}"
    val small = remember(f.key) { f.mini?.let { BitmapFactory.decodeByteArray(it, 0, it.size) } }
    var over by remember(f.key) { mutableStateOf(f.thumbId == 0) }
    val pic by produceState<Bitmap?>(app.gallery.cached(key), f.key, f.thumbId) {
        if (value == null && f.thumbId != 0) value = runCatching { withContext(Dispatchers.IO) { BitmapFactory.decodeFile(app.backend.fetch(f.thumbId, 8).path) }?.also { app.gallery.keep(key, it) } }.getOrNull()
        over = true
    }
    val b = pic ?: small
    if (b != null) Image(b.asImageBitmap(), f.name, modifier, contentScale = scale) else Box(modifier, Alignment.Center) { if (over) Sym(iconOf(f), Modifier.size(28.dp), LocalPal.current.muted) else Dots(size = 6.dp) }
}

@Composable
fun AllowButton(ask: () -> Unit) {
    val c = androidx.compose.ui.platform.LocalContext.current
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Primary("Allow", onClick = ask)
        Secondary("Open phone settings", small = true) { c.startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:${c.packageName}"))) }
    }
}

// ---------- transfers ----------
@Composable
fun Transfers() {
    val desk = LocalDesk.current
    val up = desk.app.uploads
    val items by up.items.collectAsStateWithLifecycle()
    val progress by up.progress.collectAsStateWithLifecycle()
    val allowed by up.allowed.collectAsStateWithLifecycle()
    val paused by up.paused.collectAsStateWithLifecycle()
    val saving by desk.app.downloads.state.collectAsStateWithLifecycle()
    val order = remember(items) { items.sortedWith(compareBy<Upload> { listOf(Stage.SENDING, Stage.FAILED, Stage.WAITING, Stage.DONE).indexOf(it.stage) }.thenBy { if (it.stage == Stage.DONE) -it.id else it.id }) }
    val left = items.filter { it.stage == Stage.WAITING || it.stage == Stage.SENDING }
    LazyColumn(contentPadding = pad(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            Title("Transfers", if (left.isEmpty() && items.isNotEmpty()) "All done" else null) {
                if (left.isEmpty() && items.any { it.stage == Stage.DONE }) Secondary("Clear", small = true) { up.clearDone() }
            }
            Moving()
        }
        if (left.isNotEmpty() && !allowed) item { Row(Modifier.fillMaxWidth().pane(Card, LocalPal.current.group).padding(16.dp), verticalAlignment = Alignment.CenterVertically) { T("You're on mobile data.", Modifier.weight(1f), 15.sp); Secondary("Upload anyway", small = true) { desk.app.setWifiOnly(false) } } }
        if (items.isEmpty() && saving == null) item { Empty("Nothing uploading", "Tap the plus button to upload photos, videos or files.", Modifier.padding(top = 80.dp)) }
        items(order, key = { it.id }) { u ->
            val p = LocalPal.current
            Column(Modifier.fillMaxWidth().animateItem().pane(RoundedCornerShape(20.dp), p.group).padding(14.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(44.dp).clip(RoundedCornerShape(12.dp)).background(p.fill), Alignment.Center) {
                        val b by produceState<Bitmap?>(null, u.id) { if (u.mediaId != 0L) value = desk.app.gallery.thumb(android.net.Uri.parse(u.uri)) }
                        b?.let { Image(it.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) } ?: Sym(if (u.mime.startsWith("video/")) R.drawable.ic_movie else R.drawable.ic_file, Modifier.size(22.dp), p.muted)
                    }
                    Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                        T(u.name, size = 15.sp, weight = 500, lines = 1, middle = true)
                        val n = progress[u.id] ?: 0
                        T(when (u.stage) { Stage.DONE -> "Uploaded to ${u.folderPath.trim('/')}"; Stage.FAILED -> u.error ?: "Didn't upload"; Stage.WAITING -> if (paused) "Paused, ${bytes(u.size)}" else "Waiting, ${bytes(u.size)}"; Stage.SENDING -> if (paused) "Paused, ${if (n > 0) "${bytes(n.coerceAtMost(u.size))} of " else ""}${bytes(u.size)}" else if (n > 0) "${bytes(n.coerceAtMost(u.size))} of ${bytes(u.size)}" else "Starting, ${bytes(u.size)}" },
                            size = 13.sp, color = if (u.stage == Stage.FAILED) p.danger else p.muted, lines = 3)
                    }
                    when (u.stage) {
                        Stage.DONE -> Sym(R.drawable.ic_clouddone, Modifier.size(24.dp), p.good, "Uploaded")
                        Stage.FAILED -> { Round(R.drawable.ic_retry, "Try again") { up.retry(u.id) }; Spacer(Modifier.width(6.dp)); Round(R.drawable.ic_close, "Remove") { up.cancel(u.id) } }
                        else -> Round(R.drawable.ic_close, "Cancel") { cancelUploads(desk, listOf(u)) }
                    }
                }
                if (u.stage == Stage.SENDING) Bar(if (u.size > 0) (progress[u.id] ?: 0).toFloat() / u.size else 0f, Modifier.padding(top = 12.dp), paused)
            }
        }
    }
}

// ---------- settings ----------
@Composable
private fun Group(content: @Composable ColumnScope.() -> Unit) = Column(Modifier.fillMaxWidth().pane(Card, LocalPal.current.group).padding(horizontal = 18.dp, vertical = 6.dp), content = content)

@Composable
private fun Line(title: String, note: String? = null, right: @Composable () -> Unit = {}) = Row(Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
    Column(Modifier.weight(1f).padding(end = 12.dp)) { T(title, weight = 500); if (note != null) T(note, size = 13.5.sp, color = LocalPal.current.muted) }
    right()
}

@Composable
private fun Rule() = Box(Modifier.fillMaxWidth().height(.7.dp).background(LocalPal.current.line))

@Composable
fun Settings() {
    val desk = LocalDesk.current
    val app = desk.app
    val scope = rememberCoroutineScope()
    val me by app.backend.me.collectAsStateWithLifecycle()
    val wifi by app.wifiOnly.collectAsStateWithLifecycle()
    var cache by remember { mutableStateOf<Long?>(null) }
    LaunchedEffect(Unit) { cache = app.backend.cacheSize() }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(pad()), Arrangement.spacedBy(14.dp)) {
        Title("Settings")
        Group { Line("Upload on Wi-Fi only", "Saves your mobile data") { Toggle(wifi, "Upload on Wi-Fi only", app::setWifiOnly) } }
        Group {
            Line("Free up space", "Remove uploaded photos from this phone") { Secondary("Review", small = true) { desk.nav.go(Screen.FreeUp) } }
            Rule()
            Line("Previews on this phone", cache?.let(::bytes) ?: "Checking") { Secondary("Clear", small = true) { scope.launch { runCatching { app.backend.clearCache() }; cache = app.backend.cacheSize(); desk.message = "Cleared" } } }
        }
        Group { Line(me.ifEmpty { "Telegram" }, "Signed in") { Secondary("Sign out", small = true) {
            desk.ask = Ask("Sign out of Telegram?", if (app.uploads.hasLeft) "Uploads that haven't finished will stop. Your files stay on Telegram." else "Your files stay on Telegram and on your Mac.", "Sign out", true) { desk.gaveUp = true; app.uploads.cancelAll(); app.downloads.cancel(); app.scope.launch { runCatching { app.backend.signOut() } }; desk.nav.tab(Screen.Home) }
        } } }
        Group { Line("Version ${BuildConfig.VERSION_NAME}", "New versions come from our GitHub page") {
            var busy by remember { mutableStateOf(false) }
            Secondary(if (busy) "Checking" else "Check", small = true) { if (!busy) scope.launch { busy = true; try { if (!app.updater.check(true)) desk.message = "You have the latest version" } catch (e: Exception) { desk.message = (e as? DriveError)?.message ?: "No connection right now." } finally { busy = false } } }
        } }
        T("Still in testing. Keep another copy of anything you can't lose.", Modifier.padding(horizontal = 8.dp), 13.5.sp, color = LocalPal.current.muted)
    }
}

// ---------- free up space ----------
@Composable
fun FreeUp() {
    val desk = LocalDesk.current
    val app = desk.app
    val scope = rememberCoroutineScope()
    var round by remember { mutableIntStateOf(0) }
    var on by remember { mutableStateOf(setOf<Long>()) }
    // Only files that Telegram confirms again, right now, with exactly the same size.
    val safe by produceState<List<Shot>?>(null, round) {
        value = null
        val known = app.uploads.stored.value
        val out = app.gallery.all().filter { s -> known[s.id]?.let { it.size == s.size && it.modified == s.modified && app.backend.isStored(it.chatId, it.msgId, it.size) } == true }
        on = out.map { it.id }.toSet(); value = out
    }
    var asked by remember { mutableStateOf(emptyList<Long>()) }
    val confirm = rememberLauncherForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { r ->
        if (r.resultCode == Activity.RESULT_OK) { val n = safe.orEmpty().filter { it.id in asked }.sumOf { it.size }; app.uploads.forgetStored(asked); desk.message = "${bytes(n)} freed"; round++ }
    }
    val sel = safe.orEmpty().filter { it.id in on }
    Box(Modifier.fillMaxSize()) {
        LazyVerticalGrid(GridCells.Adaptive(88.dp), contentPadding = pad(), horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            item(span = { GridItemSpan(maxLineSpan) }) { Title("Free up space", when { safe == null -> "Checking with Telegram"; safe!!.isEmpty() -> null; else -> "These are safely on Telegram. Untick any you want to keep on this phone." }, back = true) }
            if (safe == null) item(span = { GridItemSpan(maxLineSpan) }) { Box(Modifier.padding(top = 80.dp), Alignment.Center) { Dots(size = 10.dp) } }
            else if (safe!!.isEmpty()) item(span = { GridItemSpan(maxLineSpan) }) { Empty("Nothing to remove", "Photos and videos you upload with this app appear here.", Modifier.padding(top = 60.dp)) }
            items(safe.orEmpty(), key = { it.id }) { s ->
                Box(Modifier.aspectRatio(1f).clip(RoundedCornerShape(11.dp)).background(LocalPal.current.group).press(s.name) { on = if (s.id in on) on - s.id else on + s.id }) {
                    val b by produceState(app.gallery.cached(s.uri.toString()), s.id) { if (value == null) value = app.gallery.thumb(s.uri) }
                    b?.let { Image(it.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) } ?: Box(Modifier.fillMaxSize(), Alignment.Center) { Dots(size = 6.dp) }
                    Marks(s.isVideo, s.duration, true, s.id in on)
                }
            }
        }
        if (sel.isNotEmpty()) Primary("Remove ${files(sel.size)}, ${bytes(sel.sumOf { it.size })}", Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(18.dp, 12.dp).fillMaxWidth(), danger = true) {
            // Android shows its own question before anything is deleted.
            val batch = sel.take(500); asked = batch.map { it.id }
            confirm.launch(IntentSenderRequest.Builder(MediaStore.createDeleteRequest(app.contentResolver, batch.map { it.uri }).intentSender).build())
        }
    }
}

// ---------- bin ----------
@Composable
fun Bin() {
    val desk = LocalDesk.current
    val app = desk.app
    val all by app.backend.bin.collectAsStateWithLifecycle()
    var picked by remember { mutableStateOf(setOf<String>()) }
    val chosen = all.orEmpty().filter { it.id in picked }
    val choosing = chosen.isNotEmpty()
    BackHandler(choosing) { picked = emptySet() }
    fun run(l: List<BinItem>, busy: String, done: String, what: suspend (List<String>) -> Unit) {
        picked = emptySet()
        app.scope.launch { desk.busy = busy; try { what(l.flatMap { it.keys }); desk.message = done } catch (e: Exception) { desk.message = e.message } finally { desk.busy = null } }
    }
    fun named(l: List<BinItem>) = if (l.size == 1) "“${l[0].name.take(40)}”" else "${l.size} items"
    Box(Modifier.fillMaxSize()) {
        LazyVerticalGrid(GridCells.Adaptive(104.dp), contentPadding = pad(), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            val wide: LazyGridItemSpanScope.() -> GridItemSpan = { GridItemSpan(maxLineSpan) }
            item(span = wide) { Column {
                if (choosing) Title("${chosen.size} selected", bytes(chosen.sumOf { it.bytes }).takeIf { chosen.any { it.bytes > 0 } }, close = { picked = emptySet() }) {
                    Secondary(if (chosen.size == all?.size) "Select none" else "Select all", small = true) { picked = if (chosen.size == all?.size) emptySet() else all.orEmpty().map { it.id }.toSet() }
                } else Title("Bin", all?.size?.takeIf { it > 0 }?.let { if (it == 1) "1 item" else "$it items" }, back = true) {
                    if (!all.isNullOrEmpty()) Secondary("Empty Bin", small = true) {
                        val l = all.orEmpty()
                        desk.ask = Ask("Empty the Bin?", "${if (l.size == 1) "The item in it is" else "All ${l.size} items in it are"} deleted from Telegram for good. This can't be undone.", "Empty Bin", true) { run(l, "Emptying the Bin", "The Bin is empty", app.backend::deleteNow) }
                    }
                }
                if (!all.isNullOrEmpty()) T("After 30 days, items here are deleted for good.", size = 14.sp, color = LocalPal.current.muted)
            } }
            items(all.orEmpty(), key = { it.id }) { b ->
                val p = LocalPal.current; val f = b.file; val on = b.id in picked
                Column(Modifier.fillMaxWidth().press(onClick = { picked = if (on) picked - b.id else picked + b.id }), horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(Modifier.fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(12.dp)).background(p.group), Alignment.Center) {
                        when { f == null -> FolderArt(Modifier.fillMaxWidth(.66f)); f.isImage || f.isVideo -> Thumb(app, f, Modifier.fillMaxSize()); else -> Sym(iconOf(f), Modifier.size(34.dp), p.accentText) }
                        Marks(f?.isVideo == true, f?.duration ?: 0, choosing, on)
                    }
                    T(b.name, Modifier.padding(top = 6.dp, start = 2.dp, end = 2.dp), 13.5.sp, 500, lines = 1, middle = true)
                    T(if (b.days == 0) "Today" else if (b.days == 1) "1 day left" else "${b.days} days left", size = 12.5.sp, color = if (b.days <= 3) p.danger else p.muted, lines = 1)
                }
            }
            if (all == null) item(span = wide) { Box(Modifier.fillMaxWidth().padding(top = 90.dp), Alignment.Center) { Dots(size = 10.dp) } }
            else if (all!!.isEmpty()) item(span = wide) { Column(Modifier.fillMaxWidth().padding(top = 130.dp), horizontalAlignment = Alignment.CenterHorizontally) { Sym(R.drawable.ic_delete, Modifier.size(46.dp), LocalPal.current.muted); T("The Bin is empty", Modifier.padding(top = 14.dp), 17.sp, 500, LocalPal.current.muted) } }
        }
        if (choosing) Row(Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(18.dp, 12.dp).widthIn(max = 420.dp).fillMaxWidth(), Arrangement.spacedBy(10.dp)) {
            val l = chosen
            Box(Modifier.weight(1f).glass(RoundedCornerShape(50), .86f)) { Secondary("Delete now", Modifier.fillMaxWidth(), danger = true) {
                desk.ask = Ask("Delete ${named(l)} now?", "${if (l.size == 1) "It is" else "They are"} deleted from Telegram for good. This can't be undone.", "Delete now", true) { run(l, "Deleting", "Deleted", app.backend::deleteNow) }
            } }
            Primary("Put back", Modifier.weight(1f), R.drawable.ic_putback) { run(l, "Putting back", if (l.size == 1) "${named(l)} put back" else "${l.size} items put back", app.backend::putBack) }
        }
    }
}
