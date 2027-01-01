package app.tele2drive.ui

import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import androidx.annotation.OptIn
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.FileProvider
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.ProgressiveMediaSource
import androidx.media3.ui.PlayerView
import app.tele2drive.*
import app.tele2drive.R
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
fun Viewer(s: Screen.View) {
    val desk = LocalDesk.current
    val all by remember { desk.app.backend.files(s.folder.id) }.collectAsStateWithLifecycle()
    val look by desk.app.look.collectAsStateWithLifecycle()
    val list = remember(all, look.order) { arrange(all.orEmpty(), s.dir, s.kind, look.order) } // same order as the folder
    if (all == null) { Box(Modifier.fillMaxSize().background(Color.Black), Alignment.Center) { Dots(Color.White, 10.dp) }; return }
    if (list.isEmpty()) { LaunchedEffect(Unit) { desk.nav.back() }; return }
    val pager = rememberPagerState(list.indexOfFirst { it.key == s.key }.coerceAtLeast(0)) { list.size }
    val now = list.getOrNull(pager.settledPage.coerceAtMost(list.lastIndex)) ?: return
    var bars by remember { mutableStateOf(true) }
    var zoomed by remember { mutableStateOf(false) }

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        HorizontalPager(pager, userScrollEnabled = !zoomed, key = { list.getOrNull(it)?.key ?: it }, pageSpacing = 16.dp) { i ->
            val f = list[i]
            when {
                f.isVideo -> if (i == pager.settledPage) Video(f) { bars = it } else Box(Modifier.fillMaxSize(), Alignment.Center) { Thumb(desk.app, f, Modifier.fillMaxWidth(), ContentScale.Fit) }
                f.isImage -> Photo(f, { zoomed = it }) { bars = !bars }
                else -> Other(f)
            }
        }
        if (bars) {
            Row(Modifier.fillMaxWidth().background(androidx.compose.ui.graphics.Brush.verticalGradient(listOf(Color(0xA6000000), Color.Transparent))).statusBarsPadding().padding(12.dp, 8.dp, 12.dp, 22.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
                Dark(R.drawable.ic_back, "Back") { desk.nav.back() }
                Column(Modifier.weight(1f)) { T(now.name, size = 15.5.sp, weight = 600, color = Color.White, lines = 1, middle = true); T(bytes(now.size), size = 13.sp, color = Color(0xCCFFFFFF)) }
                if (!now.macOnly) {
                    Dark(R.drawable.ic_share, "Share") { send(desk, listOf(now), true) }
                    Dark(R.drawable.ic_download, "Save to phone") { saveAll(desk, listOf(now)) }
                }
                if (!now.macOnly) Dark(R.drawable.ic_more, "More") { desk.sheet = {
                    T(now.name, Modifier.padding(bottom = 10.dp), 19.sp, 700, lines = 1, middle = true)
                    SheetRow(R.drawable.ic_move, "Move to") { carry(desk, listOf(now), now.dir, emptyList(), true) }
                    SheetRow(R.drawable.ic_copy, "Copy to") { carry(desk, listOf(now), now.dir, emptyList(), false) }
                } }
                Dark(R.drawable.ic_delete, "Delete") { askDelete(desk, listOf(now)) {} }
            }
            Moving(Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(start = 14.dp, end = 14.dp, top = 66.dp).widthIn(max = 520.dp), uploads = false, floating = true)
        }
    }
}

@Composable
fun Dark(icon: Int, label: String, onClick: () -> Unit) = Box(Modifier.press(label, onClick = onClick).size(44.dp).pane(RoundedCornerShape(50), Color(0x59303238)), Alignment.Center) { Sym(icon, Modifier.size(21.dp), Color.White) }

/** Hands files to another app: to share them, or to open one. */
fun send(desk: Desk, list: List<DriveFile>, share: Boolean) = work(desk, if (list.size == 1) "Getting ${list[0].name.take(28)}" else "Getting ${files(list.size)}") {
    val can = list.filter { !it.macOnly }.take(100)
    if (can.isEmpty()) throw DriveError("This opens only on your Mac.")
    val uris = ArrayList<android.net.Uri>()
    can.forEachIndexed { i, f ->
        if (can.size > 1) desk.busy = "Getting ${i + 1} of ${can.size}"
        val file = desk.app.backend.fetch(f.fileId, 30) { got -> if (can.size == 1 && f.size > 5_000_000) desk.busy = "Getting ${f.name.take(24)}, ${(got * 100 / f.size).coerceIn(0, 100)}%" }
        uris += FileProvider.getUriForFile(desk.app, "${desk.app.packageName}.files", file, f.name)
    }
    val types = can.map { it.mime }.distinct()
    val type = if (types.size == 1) types[0] else if (types.map { it.substringBefore('/') }.distinct().size == 1) types[0].substringBefore('/') + "/*" else "*/*"
    val i = when { !share -> Intent(Intent.ACTION_VIEW).setDataAndType(uris[0], type); uris.size == 1 -> Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, uris[0]); else -> Intent(Intent.ACTION_SEND_MULTIPLE).setType(type).putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris) }
    i.clipData = android.content.ClipData.newRawUri(null, uris[0]).apply { uris.drop(1).forEach { addItem(android.content.ClipData.Item(it)) } }
    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    try { withContext(Dispatchers.Main) { desk.app.startActivity((if (share) Intent.createChooser(i, null) else i).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } }
    catch (_: ActivityNotFoundException) { throw DriveError("No app on this phone opens this kind of file.") }
    if (list.size > 100) desk.message = "Only the first 100 can be shared at once."
}

@Composable
private fun Photo(f: DriveFile, onZoom: (Boolean) -> Unit, onTap: () -> Unit) {
    val app = LocalDesk.current.app
    var got by remember { mutableLongStateOf(0) }
    var error by remember { mutableStateOf<String?>(null) }
    val pic by produceState<Bitmap?>(null, f.key) {
        try {
            val file = app.backend.fetch(f.fileId, 32) { got = it }
            value = withContext(Dispatchers.IO) { ImageDecoder.decodeBitmap(ImageDecoder.createSource(file)) { d, info, _ ->
                d.allocator = ImageDecoder.ALLOCATOR_HARDWARE
                var n = 1; while (maxOf(info.size.width, info.size.height) / n > 4096) n *= 2
                d.setTargetSampleSize(n)
            } }
        } catch (e: CancellationException) { throw e } catch (e: Exception) { error = (e as? DriveError)?.message ?: "This picture can't be shown here. Save it to the phone to open it." }
    }
    var z by remember { mutableFloatStateOf(1f) }
    var off by remember { mutableStateOf(Offset.Zero) }
    Box(Modifier.fillMaxSize()
        .pointerInput(Unit) { detectTapGestures(onDoubleTap = { if (z > 1f) { z = 1f; off = Offset.Zero } else z = 2.6f; onZoom(z > 1f) }, onTap = { onTap() }) }
        .pointerInput(Unit) { awaitEachGesture {
            awaitFirstDown(requireUnconsumed = false)
            do {
                val e = awaitPointerEvent()
                if (e.changes.size > 1 || z > 1f) {
                    z = (z * e.calculateZoom()).coerceIn(1f, 8f)
                    val lim = Offset(size.width * (z - 1) / 2, size.height * (z - 1) / 2)
                    off = (off + e.calculatePan()).let { Offset(it.x.coerceIn(-lim.x, lim.x), it.y.coerceIn(-lim.y, lim.y)) }
                    onZoom(z > 1f)
                    e.changes.forEach { if (it.positionChanged()) it.consume() }
                }
            } while (e.changes.any { it.pressed })
        } }, Alignment.Center) {
        val m = Modifier.fillMaxSize().graphicsLayer { scaleX = z; scaleY = z; translationX = off.x; translationY = off.y }
        pic?.let { Image(it.asImageBitmap(), f.name, m, contentScale = ContentScale.Fit) } ?: Thumb(app, f, m, ContentScale.Fit)
        if (pic == null) Loading(f, got, error)
    }
}

@Composable
private fun BoxScope.Loading(f: DriveFile, got: Long, error: String?) {
    if (error == null) Box(Modifier.align(Alignment.Center).background(Color(0x8C141519), RoundedCornerShape(50)).padding(18.dp, 12.dp)) { Dots(Color.White, 9.dp) }
    Column(Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(40.dp).widthIn(max = 260.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        if (error != null) T(error, color = Color.White, size = 15.sp, align = TextAlign.Center) else Bar(if (f.size > 0) got.toFloat() / f.size else 0f)
    }
}

@OptIn(UnstableApi::class)
@Composable
private fun Video(f: DriveFile, onBars: (Boolean) -> Unit) {
    val app = LocalDesk.current.app
    val c = androidx.compose.ui.platform.LocalContext.current
    var error by remember { mutableStateOf(false) }
    var wait by remember { mutableStateOf(true) }
    val player = remember(f.key) {
        ExoPlayer.Builder(c).build().apply {
            setMediaSource(ProgressiveMediaSource.Factory(TdSource.Factory(app.backend, f)).createMediaSource(MediaItem.fromUri("td://${f.fileId}")))
            addListener(object : Player.Listener { 
                override fun onPlayerError(e: PlaybackException) { error = true }
                override fun onPlaybackStateChanged(state: Int) { wait = state == Player.STATE_BUFFERING || state == Player.STATE_IDLE }
            })
            playWhenReady = true; prepare()
        }
    }
    DisposableEffect(player) { onDispose { player.release(); onBars(true) } }
    LifecycleResumeEffect(player) { onPauseOrDispose { player.pause() } }
    Box(Modifier.fillMaxSize(), Alignment.Center) {
        AndroidView({ PlayerView(it).apply {
            this.player = player; setShowBuffering(PlayerView.SHOW_BUFFERING_NEVER); setShowNextButton(false); setShowPreviousButton(false); keepScreenOn = true
            setControllerVisibilityListener(PlayerView.ControllerVisibilityListener { v -> onBars(v == android.view.View.VISIBLE) })
        } }, Modifier.fillMaxSize().navigationBarsPadding())
        if (wait && !error) Box(Modifier.background(Color(0x8C141519), RoundedCornerShape(50)).padding(18.dp, 12.dp)) { Dots(Color.White, 9.dp) }
        if (error) T("This video can't be played here. Save it to the phone to open it.", Modifier.padding(40.dp), color = Color.White, align = TextAlign.Center)
    }
}

@Composable
private fun Other(f: DriveFile) {
    val desk = LocalDesk.current
    Column(Modifier.fillMaxSize().padding(40.dp), Arrangement.Center, Alignment.CenterHorizontally) {
        Box(Modifier.size(92.dp).pane(RoundedCornerShape(28.dp), Color(0x33FFFFFF)), Alignment.Center) { Sym(iconOf(f), Modifier.size(44.dp), Color.White) }
        T(f.name, Modifier.padding(top = 20.dp, bottom = 4.dp), 18.sp, 600, Color.White, align = TextAlign.Center, lines = 3)
        if (f.macOnly) T("This file is encrypted or split into parts. Open it on your Mac.", color = Color(0xCCFFFFFF), size = 15.sp, align = TextAlign.Center)
        else { T(bytes(f.size), color = Color(0xCCFFFFFF), size = 15.sp); Spacer(Modifier.height(22.dp)); Primary("Open") { send(desk, listOf(f), false) } }
    }
}
