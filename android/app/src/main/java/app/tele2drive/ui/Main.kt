package app.tele2drive.ui

import android.Manifest
import android.net.Uri
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tele2drive.join
import app.tele2drive.subfolders
import app.tele2drive.App
import app.tele2drive.Auth
import app.tele2drive.Folder
import app.tele2drive.Nav
import app.tele2drive.R
import app.tele2drive.Shot
import app.tele2drive.Stage
import dev.chrisbanes.haze.hazeSource
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

sealed interface Screen {
    data object Home : Screen
    data object Transfers : Screen
    data object Settings : Screen
    data class Inside(val folder: Folder, val dir: String = "") : Screen
    data class Pick(val folder: Folder, val dir: String) : Screen
    data class View(val folder: Folder, val dir: String, val key: String, val kind: app.tele2drive.Kind = app.tele2drive.Kind.ALL) : Screen
    data object FreeUp : Screen
    data object Bin : Screen
}

private fun depth(s: Screen) = when (s) { is Screen.Inside -> 1 + if (s.dir.isEmpty()) 0 else s.dir.count { it == '/' } + 1; is Screen.View -> 90; is Screen.Pick -> 91; Screen.FreeUp, Screen.Bin -> 1; else -> 0 }

/** Things any screen can ask for: a short message, an upload, a new folder. */
class Desk(val app: App, val nav: Nav) {
    var message by mutableStateOf<String?>(null)
    /** Undo for the message it was said with. */
    var undo by mutableStateOf<Pair<String, () -> Unit>?>(null)
    fun say(text: String, back: () -> Unit) { undo = text to back; message = text }
    /** The plus: what to add? */
    var adding by mutableStateOf(false)
    /** "gallery" or "files", chosen on the drive page and still waiting for a folder. */
    var way by mutableStateOf<String?>(null)
    var naming by mutableStateOf(false)
    /** The new folder goes in here. Null: it becomes a folder of the drive. */
    var namingIn by mutableStateOf<Screen.Inside?>(null)
    /** The folder that is getting a new name. */
    var renaming by mutableStateOf<Folder?>(null)
    /** Stops what [busy] talks about. */
    var stop by mutableStateOf<(() -> Unit)?>(null)
    /** Upload to this folder: set from its menu. */
    var into by mutableStateOf<Folder?>(null)
    var ask by mutableStateOf<Ask?>(null)
    var busy by mutableStateOf<String?>(null)
    /** How many chosen files are being read before they can be sent. */
    var preparing by mutableStateOf<Int?>(null)
    /** The uploads were cancelled by hand, so they did not "finish". */
    var gaveUp = false
    /** A sheet the current screen wants to show. It is drawn above the screen, so its glass can see what is behind. */
    var sheet by mutableStateOf<(@Composable ColumnScope.() -> Unit)?>(null)
    /** Set when the current screen is choosing files: the bottom tabs step aside. */
    var selecting by mutableStateOf(false)
}
class Ask(val title: String, val text: String, val yes: String, val danger: Boolean = false, val no: String = "Cancel", val run: () -> Unit)
val LocalDesk = compositionLocalOf<Desk> { error("no desk") }

@Composable
fun Main(app: App, nav: Nav, auth: Auth) {
    if (auth !is Auth.Ready) return Login(app.backend, auth)
    val desk = remember { Desk(app, nav) }
    val scope = rememberCoroutineScope()
    val folders by app.backend.folders.collectAsStateWithLifecycle()
    val incoming by nav.incoming
    LaunchedEffect(Unit) { app.host.sweep(app.uploads.items.value); if (app.uploads.hasWork) app.host.start() }
    LaunchedEffect(Unit) { app.downloads.result.collect { if (it != null) { desk.message = it; app.downloads.result.value = null } } }
    LaunchedEffect(Unit) {
        var before = 0
        app.uploads.items.collect { l ->
            val left = l.count { it.stage == Stage.WAITING || it.stage == Stage.SENDING }
            if (before > 0 && left == 0) {
                desk.message = when { desk.gaveUp -> "Upload cancelled"; l.any { it.id >= app.uploads.roundFrom && it.stage == Stage.FAILED } -> "Some files didn't upload. See Transfers."; else -> "Upload finished" }
                desk.gaveUp = false
            }
            before = left
        }
    }
    LaunchedEffect(desk.message) { if (desk.message != null) { delay(if (desk.undo?.first == desk.message) 7000 else 3200); desk.message = null; desk.undo = null } }

    val notify = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {}
    fun askNotify() { if (Build.VERSION.SDK_INT >= 33 && app.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) notify.launch(Manifest.permission.POST_NOTIFICATIONS) }
    fun bring(uris: List<Uri>, to: Folder, dir: String) {
        if (uris.isEmpty()) return
        app.scope.launch {
            desk.preparing = uris.size
            val (list, problem) = try { app.host.incoming(uris, to, dir) } finally { desk.preparing = null }
            app.uploads.add(list)
            problem?.let { desk.message = it }
        }
        askNotify()
    }
    var pickTo by remember { mutableStateOf<Pair<Folder, String>?>(null) }
    val docs = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { u -> pickTo?.let { bring(u, it.first, it.second) } }

    fun fill(way: String, to: Folder, dir: String) { if (way == "gallery") nav.go(Screen.Pick(to, dir)) else { pickTo = to to dir; docs.launch(arrayOf("*/*")) } }

    // The page follows the finger and waits for it, where Android can tell (14 and newer).
    val leaving = remember { androidx.compose.animation.core.Animatable(0f) }
    androidx.activity.compose.PredictiveBackHandler(nav.stack.size > 1 || nav.stack.last() != Screen.Home) { moves ->
        try { moves.collect { leaving.snapTo(it.progress) }; nav.back() } finally { scope.launch { leaving.animateTo(0f, tween(240)) } }
    }
    LaunchedEffect(nav.cancelling.value) { if (nav.cancelling.value) { nav.cancelling.value = false; cancelUploads(desk, app.uploads.items.value.filter { it.stage == Stage.WAITING || it.stage == Stage.SENDING }) } }
    androidx.lifecycle.compose.LifecycleStartEffect(Unit) { val j = scope.launch { while (true) { runCatching { app.updater.check(false) }; delay(3_600_000) } }; onStopOrDispose { j.cancel() } }

    val places = androidx.compose.runtime.saveable.rememberSaveableStateHolder() // each screen keeps its scroll position while you look at a photo
    CompositionLocalProvider(LocalDesk provides desk) {
        val calm = desk.sheet == null && desk.ask == null && !desk.adding && !desk.naming && desk.renaming == null && desk.way == null && !desk.selecting && nav.stack.last().let { it !is Screen.View && it !is Screen.Pick }
        TwoFingers({ back -> calm && if (back) nav.stack.size > 1 || nav.stack.last() != Screen.Home else nav.ahead.isNotEmpty() }, { back -> if (back) nav.back() else nav.forward() }) { Box(Modifier.fillMaxSize().ambient()) {
            AnimatedContent(nav.stack.last(), Modifier.fillMaxSize().graphicsLayer { val x = leaving.value; translationX = x * 36.dp.toPx(); scaleX = 1f - .07f * x; scaleY = scaleX; if (x > 0f) { shape = RoundedCornerShape(36.dp * x); clip = true } }.hazeSource(LocalHaze.current).ambient(), transitionSpec = {
                // Deeper screens slide in from the right, going back slides them out; choosing photos rises from below.
                val deep = depth(targetState) - depth(initialState)
                val e = androidx.compose.animation.core.CubicBezierEasing(.22f, 1f, .36f, 1f)
                when {
                    targetState is Screen.Pick -> (slideInVertically(tween(380, easing = e)) { it } togetherWith fadeOut(tween(200))).apply { targetContentZIndex = 1f }
                    initialState is Screen.Pick -> (fadeIn(tween(200)) togetherWith slideOutVertically(tween(280)) { it }).apply { targetContentZIndex = -1f }
                    deep == 0 -> fadeIn(tween(200)) togetherWith fadeOut(tween(120))
                    deep > 0 -> (slideInHorizontally(tween(360, easing = e)) { it / 5 } + fadeIn(tween(220))) togetherWith (slideOutHorizontally(tween(360, easing = e)) { -it / 12 } + fadeOut(tween(140)))
                    else -> (slideInHorizontally(tween(360, easing = e)) { -it / 12 } + fadeIn(tween(220))) togetherWith (slideOutHorizontally(tween(300, easing = e)) { it / 5 } + fadeOut(tween(140)))
                }
            }, contentKey = { it }, label = "screen") { s ->
                places.SaveableStateProvider(s.toString()) { when (s) {
                    Screen.Home -> Home(folders)
                    Screen.Transfers -> Transfers()
                    Screen.Settings -> Settings()
                    is Screen.Inside -> Inside(s)
                    is Screen.Pick -> Picker(s.dir.substringAfterLast('/').ifEmpty { s.folder.title }) { shots: List<Shot> -> app.uploads.add(app.host.fromGallery(shots, s.folder, s.dir)); nav.back(); askNotify() }
                    is Screen.View -> Viewer(s)
                    Screen.FreeUp -> FreeUp()
                    Screen.Bin -> Bin()
                } }
            }
            val top = nav.stack.last()
            if (top is Screen.Home || top is Screen.Transfers || top is Screen.Settings || top is Screen.Inside && !desk.selecting) Bottom(top, folders)

            desk.busy?.let { Toast(it, true, desk.stop) } ?: desk.message?.let { m -> Toast(m, false, undo = desk.undo?.takeIf { it.first == m }?.let { u -> { desk.message = null; desk.undo = null; u.second() } }) }

            // what to add?
            val open = (nav.stack.last() as? Screen.Inside) ?: desk.into?.let { Screen.Inside(it) }
            Sheet(desk.adding, { desk.adding = false; desk.into = null }) {
                T(if (open == null) "Add" else "Add to ${open.dir.substringAfterLast('/').ifEmpty { open.folder.title }}", size = 21.sp, weight = 700, lines = 1)
                Spacer(Modifier.height(14.dp))
                Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), Arrangement.SpaceEvenly) {
                    val take = { w: String -> desk.adding = false; desk.into = null; if (open != null) fill(w, open.folder, open.dir) else desk.way = w }
                    Way(R.drawable.ic_photos, "Gallery", Color(0xFF9A5CF0), Color(0xFF7036D8)) { take("gallery") }
                    Way(R.drawable.ic_file, "Files", Color(0xFF4A95F7), Color(0xFF1C63DA)) { take("files") }
                    Way(R.drawable.ic_newfolder, "New folder", Color(0xFF3FBF7A), Color(0xFF178A4C)) { desk.adding = false; desk.into = null; desk.namingIn = open; desk.naming = true }
                }
            }
            // which folder?
            val picking = desk.way != null || incoming.isNotEmpty()
            Sheet(picking && !desk.naming, { desk.way = null; nav.incoming.value = emptyList() }) {
                T(if (incoming.isNotEmpty()) "Save ${files(incoming.size)} to" else "Upload to", size = 21.sp, weight = 700)
                Column(Modifier.padding(top = 14.dp).heightIn(max = 380.dp).verticalScroll(rememberScrollState())) {
                    folders.orEmpty().forEach { f -> SheetRow(R.drawable.ic_folder, f.title) {
                        if (incoming.isNotEmpty()) { bring(incoming, f, ""); nav.incoming.value = emptyList() } else desk.way?.let { fill(it, f, "") }
                        desk.way = null
                    } }
                    SheetRow(R.drawable.ic_newfolder, "New folder") { desk.namingIn = null; desk.naming = true }
                }
            }
            var lastSheet by remember { mutableStateOf<(@Composable ColumnScope.() -> Unit)?>(null) }
            desk.sheet?.let { lastSheet = it }
            Sheet(desk.sheet != null, { desk.sheet = null }) { lastSheet?.invoke(this) }
            // new folder
            Sheet(desk.naming, { desk.naming = false }) {
                var name by remember { mutableStateOf("") }
                var busy by remember { mutableStateOf(false) }
                var error by remember { mutableStateOf<String?>(null) }
                val make = {
                    val inside = desk.namingIn
                    val n = if (inside == null) name.trim() else name.trim().trim('.').trim()
                    if (n.isEmpty() || busy) Unit
                    else if (n.any { it in "/\\:*?\"<>|" }) error = "A name can't contain / \\ : * ? \" < > |"
                    else if (inside != null) {
                        val there = subfolders(app.backend.files(inside.folder.id).value.orEmpty(), inside.dir)
                        if (there.any { it.equals(n, true) }) error = "You already have a folder with this name here."
                        else { desk.naming = false; nav.go(Screen.Inside(inside.folder, join(inside.dir, n))) }
                    }
                    else if (folders.orEmpty().any { it.title.equals(n, true) }) error = "You already have a folder with this name."
                    else { busy = true; error = null; scope.launch { try { app.backend.newFolder(n); desk.naming = false } catch (e: Exception) { error = e.message } finally { busy = false } } }
                }
                T("New folder", size = 21.sp, weight = 700)
                Spacer(Modifier.height(18.dp))
                Field(name, { name = it.take(100) }, desk.namingIn?.let { "Name, inside ${it.dir.substringAfterLast('/').ifEmpty { it.folder.title }}" } ?: "Name", focus = true, onDone = { make() })
                Note(error, Modifier.padding(top = 10.dp))
                Row(Modifier.padding(top = 20.dp), Arrangement.spacedBy(10.dp)) {
                    Secondary("Cancel", Modifier.weight(1f)) { desk.naming = false }
                    Primary("Create", Modifier.weight(1f), enabled = name.isNotBlank(), busy = busy) { make() }
                }
            }
            // a new name for a folder
            var lastName by remember { mutableStateOf<Folder?>(null) }
            desk.renaming?.let { lastName = it }
            Sheet(desk.renaming != null, { desk.renaming = null }) {
                val f = lastName ?: return@Sheet
                var name by remember(f) { mutableStateOf(f.title) }
                var busy by remember { mutableStateOf(false) }
                var error by remember { mutableStateOf<String?>(null) }
                val save = {
                    val n = name.trim()
                    if (busy || n.isEmpty()) Unit
                    else if (n == f.title) desk.renaming = null
                    else if (n.any { it in "/\\:*?\"<>|" }) error = "A name can't contain / \\ : * ? \" < > |"
                    else if (folders.orEmpty().any { it.id != f.id && it.title.equals(n, true) }) error = "You already have a folder with this name."
                    else { busy = true; error = null; scope.launch { try { app.backend.renameFolder(f.id, n); desk.renaming = null; desk.message = "Renamed" } catch (e: Exception) { error = e.message } finally { busy = false } } }
                }
                T("Rename folder", size = 21.sp, weight = 700)
                Spacer(Modifier.height(18.dp))
                Field(name, { name = it.take(100) }, "Name", focus = true, onDone = { save() })
                Note(error, Modifier.padding(top = 10.dp))
                Row(Modifier.padding(top = 20.dp), Arrangement.spacedBy(10.dp)) {
                    Secondary("Cancel", Modifier.weight(1f)) { desk.renaming = null }
                    Primary("Rename", Modifier.weight(1f), enabled = name.isNotBlank(), busy = busy) { save() }
                }
            }
            // a newer version
            val offer by app.updater.offer.collectAsStateWithLifecycle()
            val got by app.updater.progress.collectAsStateWithLifecycle()
            val problem by app.updater.problem.collectAsStateWithLifecycle()
            var lastOffer by remember { mutableStateOf<app.tele2drive.Release?>(null) }
            offer?.let { lastOffer = it }
            Sheet(offer != null, { if (got == null) app.updater.later() }) {
                T("Version ${lastOffer?.version} is ready", size = 21.sp, weight = 700)
                Column(Modifier.padding(top = 10.dp).heightIn(max = 260.dp).verticalScroll(rememberScrollState()), Arrangement.spacedBy(6.dp)) {
                    lastOffer?.notes.orEmpty().forEach { n -> Row { T("•", Modifier.padding(end = 9.dp), 15.5.sp, color = LocalPal.current.muted); T(n, size = 15.5.sp, color = LocalPal.current.muted) } }
                }
                got?.let { (done, total) -> T(if (total > 0 && done >= total) "Ready. Android asks you to confirm." else "Downloading, ${bytes(done)}${if (total > 0) " of ${bytes(total)}" else ""}", Modifier.padding(top = 18.dp, bottom = 9.dp), 14.sp, color = LocalPal.current.muted); Bar(if (total > 0) done.toFloat() / total else 0f) }
                Note(problem, Modifier.padding(top = 14.dp))
                Row(Modifier.padding(top = 22.dp), Arrangement.spacedBy(10.dp)) {
                    Secondary("Later", Modifier.weight(1f)) { if (got == null) app.updater.later() }
                    Primary(if (problem != null) "Try again" else "Update", Modifier.weight(1f), busy = got != null) { lastOffer?.let { r -> app.scope.launch { app.updater.install(r) } } }
                }
            }
            // are you sure?
            var lastAsk by remember { mutableStateOf<Ask?>(null) }
            desk.ask?.let { lastAsk = it }
            Sheet(desk.ask != null, { desk.ask = null }) {
                T(lastAsk?.title ?: "", size = 21.sp, weight = 700)
                T(lastAsk?.text ?: "", Modifier.padding(top = 8.dp, bottom = 22.dp), 15.5.sp, color = LocalPal.current.muted)
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Secondary(lastAsk?.no ?: "Cancel", Modifier.weight(1f)) { desk.ask = null }
                    Primary(lastAsk?.yes ?: "", Modifier.weight(1f), danger = lastAsk?.danger == true) { val a = desk.ask; desk.ask = null; a?.run?.invoke() }
                }
            }
        } }
    }
}

@Composable
private fun Way(icon: Int, name: String, a: Color, b: Color, onClick: () -> Unit) = Column(Modifier.press(onClick = onClick).padding(8.dp).width(92.dp), horizontalAlignment = Alignment.CenterHorizontally) {
    Box(Modifier.size(64.dp).background(Brush.verticalGradient(listOf(a, b)), RoundedCornerShape(50)).pane(RoundedCornerShape(50), Color.Transparent), Alignment.Center) { Sym(icon, Modifier.size(28.dp), Color.White) }
    T(name, Modifier.padding(top = 9.dp), 14.5.sp, 500, lines = 1)
}

@Composable
private fun BoxScope.Toast(text: String, busy: Boolean, stop: (() -> Unit)? = null, undo: (() -> Unit)? = null) {
    Row(Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(12.dp).glass(RoundedCornerShape(50), .86f).padding(horizontal = 20.dp, vertical = 13.dp), verticalAlignment = Alignment.CenterVertically) {
        if (busy) { Dots(LocalPal.current.text, 6.dp); Spacer(Modifier.width(12.dp)) }
        T(text, if (stop != null || undo != null) Modifier.weight(1f, false) else Modifier, size = 15.sp, weight = 500, lines = 2)
        if (undo != null) Box(Modifier.padding(start = 6.dp).press(onClick = undo).padding(horizontal = 10.dp, vertical = 6.dp)) { T("Undo", size = 15.sp, weight = 700, color = LocalPal.current.accentText) }
        if (stop != null) Box(Modifier.padding(start = 8.dp).press("Stop", onClick = stop).size(34.dp), Alignment.Center) { Sym(R.drawable.ic_close, Modifier.size(18.dp)) }
    }
}

@Composable
private fun BoxScope.Bottom(top: Screen, folders: List<Folder>?) {
    val desk = LocalDesk.current
    val p = LocalPal.current
    val items by desk.app.uploads.items.collectAsStateWithLifecycle()
    val left = items.count { it.stage == Stage.WAITING || it.stage == Stage.SENDING }
    Row(Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(start = 18.dp, end = 18.dp, bottom = 12.dp).fillMaxWidth().widthIn(max = 520.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
        if (top is Screen.Inside) Spacer(Modifier.width(1.dp)) else Row(Modifier.glass(RoundedCornerShape(50)).padding(5.dp)) {
            Tab(R.drawable.ic_drive, "Drive", top is Screen.Home) { desk.nav.tab(Screen.Home) }
            Tab(R.drawable.ic_transfers, "Transfers", top is Screen.Transfers, left) { desk.nav.tab(Screen.Transfers) }
            Tab(R.drawable.ic_settings, "Settings", top is Screen.Settings) { desk.nav.tab(Screen.Settings) }
        }
        val add = { if (top !is Screen.Inside && folders.isNullOrEmpty()) desk.naming = true else desk.adding = true }
        Box(Modifier.press("Add", onClick = add).size(62.dp).background(Brush.verticalGradient(listOf(p.accentTop, p.accent)), RoundedCornerShape(50)).pane(RoundedCornerShape(50), Color.Transparent), Alignment.Center) { Sym(R.drawable.ic_add, Modifier.size(30.dp), Color.White) }
    }
}

@Composable
private fun Tab(icon: Int, name: String, on: Boolean, badge: Int = 0, onClick: () -> Unit) {
    val p = LocalPal.current
    val c = if (on) p.accentText else p.text
    Box {
        Column(Modifier.press(onClick = onClick).background(if (on) p.track.copy(alpha = .14f) else Color.Transparent, RoundedCornerShape(50)).padding(vertical = 6.dp).width(82.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Sym(icon, Modifier.size(24.dp), c); T(name, size = 11.5.sp, weight = 500, color = c, lines = 1)
        }
        if (badge > 0) Box(Modifier.align(Alignment.TopEnd).padding(end = 18.dp, top = 3.dp).background(p.accent, RoundedCornerShape(50)).padding(horizontal = 5.dp).defaultMinSize(minWidth = 9.dp), Alignment.Center) { T(if (badge > 99) "99+" else "$badge", size = 10.5.sp, weight = 600, color = Color.White) }
    }
}
