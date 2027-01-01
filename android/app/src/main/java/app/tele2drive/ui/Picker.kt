package app.tele2drive.ui

import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Bitmap
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tele2drive.*
import app.tele2drive.R
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private sealed interface Source { val name: String }
private data object Recents : Source { override val name = "Recents" }
private data object Videos : Source { override val name = "Videos" }
private data class Album(override val name: String) : Source

private fun section(taken: Long, today: LocalDate): String {
    val d = Instant.ofEpochMilli(taken).atZone(ZoneId.systemDefault()).toLocalDate()
    return when {
        d == today -> "Today"
        d == today.minusDays(1) -> "Yesterday"
        d.isAfter(today.minusDays(7)) && d.isBefore(today) -> "This week"
        else -> d.format(DateTimeFormatter.ofPattern(if (d.year == today.year) "MMMM" else "MMMM yyyy"))
    }
}

/** Choosing from the gallery the way a chat app does it: recent photos by day, albums in the title, a tray of what you chose, then send. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun Picker(to: String, done: (List<Shot>) -> Unit) {
    val desk = LocalDesk.current
    val p = LocalPal.current
    val g = desk.app.gallery
    var access by remember { mutableIntStateOf(0) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { access++ }
    val shots by produceState<List<Shot>?>(null, access) { value = g.all() }
    val stored by desk.app.uploads.stored.collectAsStateWithLifecycle()
    var from by remember { mutableStateOf<Source>(Recents) }
    var picked by remember { mutableStateOf(listOf<Long>()) } // in the order they were tapped
    var looking by remember { mutableStateOf<Long?>(null) }
    LaunchedEffect(Unit) { if (!g.full) ask.launch(g.permissions) }
    val byId = remember(shots) { shots.orEmpty().associateBy { it.id } }
    val place = remember(picked) { picked.withIndex().associate { (i, id) -> id to i + 1 } }
    val sel = remember(picked, byId) { picked.mapNotNull { byId[it] } }
    val today = remember { LocalDate.now() }
    val list = remember(shots, from) { shots.orEmpty().filter { when (val f = from) { Recents -> true; Videos -> it.isVideo; is Album -> it.album == f.name } } }
    val groups = remember(list) { list.groupBy { section(it.taken, today) } }
    fun safe(s: Shot) = stored[s.id]?.let { it.size == s.size && it.modified == s.modified } == true
    fun flip(id: Long) { picked = if (id in place) picked - id else picked + id }
    BackHandler(picked.isNotEmpty() && looking == null) { picked = emptyList() }

    Box(Modifier.fillMaxSize().ambient()) {
        Column(Modifier.fillMaxSize().statusBarsPadding()) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Round(R.drawable.ic_close, "Close") { desk.nav.back() }
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Row(Modifier.press { desk.sheet = { Albums(g, shots.orEmpty(), from) { from = it; desk.sheet = null } } }.padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                        T(from.name, Modifier.weight(1f, false), 18.sp, 600, lines = 1); Sym(R.drawable.ic_down, Modifier.size(22.dp), label = "Choose an album")
                    }
                    T("Upload to $to", size = 13.sp, color = p.muted, lines = 1)
                }
                Spacer(Modifier.width(46.dp))
            }
            val foot = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
            LazyVerticalGrid(GridCells.Fixed(4), Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 2.dp, end = 2.dp, bottom = foot + if (picked.isEmpty()) 16.dp else 116.dp), horizontalArrangement = Arrangement.spacedBy(2.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                groups.forEach { (name, day) ->
                    item(key = "h:$name", span = { GridItemSpan(maxLineSpan) }) {
                        val fresh = day.filter { !safe(it) }
                        val all = fresh.isNotEmpty() && fresh.all { it.id in place }
                        Row(Modifier.fillMaxWidth().padding(start = 14.dp, end = 6.dp, top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            T(name, Modifier.weight(1f), 15.sp, 600)
                            // Files that are already uploaded are left out, so nothing goes up twice by accident.
                            if (fresh.isNotEmpty()) Box(Modifier.press("${if (all) "Clear" else "Select"} $name") { val ids = fresh.map { it.id }; picked = if (all) picked - ids.toSet() else picked + ids.filter { it !in place } }.height(44.dp).padding(horizontal = 10.dp), Alignment.Center) { T(if (all) "Clear" else "Select all", size = 14.sp, weight = 500, color = p.accentText) }
                            else Spacer(Modifier.height(44.dp))
                        }
                    }
                    items(day, key = { it.id }) { s ->
                        val on = s.id in place
                        Box(Modifier.aspectRatio(1f).background(p.group).semantics { contentDescription = s.name }.combinedClickable(onLongClickLabel = "Look closer", onLongClick = { looking = s.id }) { flip(s.id) }) {
                            Small(g, s, Modifier.fillMaxSize())
                            Marks(s.isVideo, s.duration, true, on, safe(s), place[s.id] ?: 0)
                        }
                    }
                }
                if (shots == null) item(span = { GridItemSpan(maxLineSpan) }) { Box(Modifier.padding(top = 120.dp), Alignment.Center) { Dots() } }
                else if (!g.some && access > 0) item(span = { GridItemSpan(maxLineSpan) }) { Empty("Allow photo access", "Tele2Drive needs it to upload your photos and videos.", Modifier.padding(top = 90.dp)) { AllowButton { ask.launch(g.permissions) } } }
                else if (list.isEmpty() && g.some) item(span = { GridItemSpan(maxLineSpan) }) { Empty("Nothing here", "Photos and videos on this phone show up here.", Modifier.padding(top = 90.dp)) }
                if (!g.full && g.some) item(span = { GridItemSpan(maxLineSpan) }) { Column(Modifier.padding(top = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) { T("Only the photos you allowed are shown.", size = 14.sp, color = p.muted); Spacer(Modifier.height(10.dp)); Secondary("Show more", small = true) { ask.launch(g.permissions) } } }
            }
        }
        AnimatedVisibility(sel.isNotEmpty() && looking == null, Modifier.align(Alignment.BottomCenter), enter = slideInVertically(tween(300)) { it } + fadeIn(tween(160)), exit = slideOutVertically(tween(220)) { it } + fadeOut(tween(160))) {
            Box(Modifier.fillMaxWidth().background(p.back, RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)).border(.7.dp, p.line, RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp))) {
                Tray(g, sel, null, { looking = it }, Modifier.navigationBarsPadding().padding(start = 14.dp, end = 14.dp, top = 13.dp, bottom = 10.dp)) { done(sel) }
            }
        }
        looking?.let { id ->
            // From the tray you look through what you chose; from the grid, through the whole album.
            val pages = remember(id) { if (id in place) sel else list }
            Closer(g, pages, id, place, sel, { flip(it) }, { looking = null }) { done(it) }
        }
    }
}

@Composable
private fun Albums(g: Gallery, shots: List<Shot>, now: Source, choose: (Source) -> Unit) {
    val p = LocalPal.current
    val all = remember(shots) {
        listOf(Recents to shots, Videos to shots.filter { it.isVideo }).filter { it.second.isNotEmpty() } + shots.groupBy { it.album }.entries.sortedByDescending { it.value.size }.map { Album(it.key) to it.value }
    }
    T("Albums", Modifier.padding(bottom = 10.dp), 21.sp, 700)
    LazyColumn(Modifier.heightIn(max = 460.dp)) {
        items(all) { (src, l) ->
            Row(Modifier.fillMaxWidth().press { choose(src) }.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Small(g, l.first(), Modifier.size(58.dp).clip(RoundedCornerShape(12.dp)).background(p.fill))
                Column(Modifier.weight(1f).padding(horizontal = 14.dp)) { T(src.name, weight = 500, lines = 1); T("${l.size}", size = 13.5.sp, color = p.muted) }
                if (src == now) Sym(R.drawable.ic_check, Modifier.size(22.dp), p.accentText, "Chosen")
            }
        }
    }
}

@Composable
private fun Small(g: Gallery, s: Shot, modifier: Modifier) {
    val b by produceState(g.cached(s.uri.toString()), s.id) { value = g.cached(s.uri.toString()) ?: g.thumb(s.uri) }
    Box(modifier) { b?.let { Image(it.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) } }
}

/** What you chose, in order, with the send button at the end. */
@Composable
private fun Tray(g: Gallery, sel: List<Shot>, now: Long?, open: (Long) -> Unit, modifier: Modifier = Modifier, dark: Boolean = false, send: () -> Unit) {
    val p = LocalPal.current
    val row = rememberLazyListState()
    LaunchedEffect(sel.size) { if (now == null && sel.isNotEmpty()) row.animateScrollToItem(sel.lastIndex) }
    LaunchedEffect(now) { sel.indexOfFirst { it.id == now }.let { if (it >= 0) row.animateScrollToItem(it) } }
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            LazyRow(state = row, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                itemsIndexed(sel, key = { _, s -> s.id }) { i, s ->
                    Small(g, s, Modifier.animateItem().press("Look at ${i + 1}") { open(s.id) }.size(48.dp).clip(RoundedCornerShape(10.dp)).then(if (s.id == now) Modifier.border(2.dp, p.accentTop, RoundedCornerShape(10.dp)) else Modifier))
                }
            }
            T("${sel.size} selected, ${bytes(sel.sumOf { it.size })}", Modifier.padding(top = 6.dp, start = 2.dp), 13.sp, 500, if (dark) Color(0xCCFFFFFF) else p.muted, lines = 1)
        }
        Spacer(Modifier.width(12.dp))
        Box(Modifier.press("Upload ${files(sel.size)}", onClick = send).size(60.dp).background(Brush.verticalGradient(listOf(p.accentTop, p.accent)), RoundedCornerShape(50)).pane(RoundedCornerShape(50), Color.Transparent), Alignment.Center) { Sym(R.drawable.ic_upload, Modifier.size(27.dp), Color.White) }
    }
}

/** One photo at a time, before it is sent. */
@Composable
private fun Closer(g: Gallery, pages: List<Shot>, first: Long, place: Map<Long, Int>, sel: List<Shot>, flip: (Long) -> Unit, close: () -> Unit, send: (List<Shot>) -> Unit) {
    val desk = LocalDesk.current
    val c = LocalContext.current
    val scope = rememberCoroutineScope()
    val pager = rememberPagerState(pages.indexOfFirst { it.id == first }.coerceAtLeast(0)) { pages.size }
    val now = pages.getOrNull(pager.currentPage) ?: return
    BackHandler(onBack = close)
    Box(Modifier.fillMaxSize().background(Color.Black)) {
        HorizontalPager(pager, key = { pages[it].id }, pageSpacing = 14.dp) { i ->
            val s = pages[i]
            val b by produceState<Bitmap?>(g.cached(s.uri.toString()), s.id) { g.large(s.uri)?.let { value = it } }
            Box(Modifier.fillMaxSize(), Alignment.Center) {
                b?.let { Image(it.asImageBitmap(), s.name, Modifier.fillMaxSize(), contentScale = ContentScale.Fit) }
                if (s.isVideo) Dark(R.drawable.ic_play, "Play") {
                    try { c.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(s.uri, s.mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)) } catch (_: ActivityNotFoundException) { desk.message = "No app on this phone plays this video." }
                }
            }
        }
        Row(Modifier.fillMaxWidth().background(Brush.verticalGradient(listOf(Color(0xA6000000), Color.Transparent))).statusBarsPadding().padding(14.dp, 8.dp, 14.dp, 24.dp), verticalAlignment = Alignment.CenterVertically) {
            Dark(R.drawable.ic_back, "Back", close)
            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) { T(now.name, size = 15.sp, weight = 600, color = Color.White, lines = 1, middle = true); T(bytes(now.size), size = 13.sp, color = Color(0xCCFFFFFF)) }
            Box(Modifier.press(if (now.id in place) "Remove from selection" else "Add to selection") { flip(now.id) }.size(48.dp), Alignment.Center) { Tick(now.id in place, Modifier.size(30.dp), place[now.id] ?: 0) }
        }
        Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().background(Brush.verticalGradient(listOf(Color.Transparent, Color(0xCC000000)))).navigationBarsPadding().padding(start = 12.dp, end = 12.dp, top = 30.dp, bottom = 10.dp)) {
            // Nothing chosen yet: the button sends just the one on screen.
            Tray(g, sel.ifEmpty { listOf(now) }, now.id, { id -> pages.indexOfFirst { it.id == id }.let { if (it >= 0) scope.launch { pager.animateScrollToPage(it) } } }, dark = true) { send(sel.ifEmpty { listOf(now) }) }
        }
    }
}
