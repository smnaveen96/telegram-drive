package app.tele2drive

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import java.io.File
import kotlin.random.Random

/** A pretend Telegram, so every screen can be tested without anyone's account. Start with: --es demo ready|key|empty */
object Demo {
    fun maybe(app: App, i: Intent) { i.getStringExtra("feed")?.let { app.updater.api = "$it/latest"; app.updater.files = it }; i.getStringExtra("demo")?.let { mode -> val b = DemoBackend(app, mode, i.getIntExtra("slow", 1)); app.makeBackend = { b } } }
}

class DemoBackend(private val app: App, mode: String, private val slow: Int = 1) : Backend {
    override val auth = MutableStateFlow<Auth>(if (mode == "key") Auth.NeedKey else Auth.Ready)
    override val online = MutableStateFlow(true)
    override val me = MutableStateFlow("Asha Rao")
    override val maxFileSize = 2_000_000_000L
    private val dir = File(app.filesDir, "td/files/demo").apply { mkdirs() }
    private val content = HashMap<Int, File>()
    private var next = 100
    private val lists = HashMap<Long, MutableStateFlow<List<DriveFile>?>>()
    override val folders = MutableStateFlow<List<Folder>?>(if (mode == "wait") null else if (mode == "empty") emptyList() else listOf(Folder(1, "Camera", 24), Folder(2, "Documents", 5), Folder(3, "Family videos", 2), Folder(4, "Music", 0), Folder(5, "Trip to Coorg December 2026", 12)))

    private fun pic(seed: Int, w: Int, h: Int): File = File(dir, "pic$seed-$w.jpg").also { f ->
        if (f.exists()) return@also
        val r = Random(seed); val b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); val c = Canvas(b)
        fun col(v: Float) = android.graphics.Color.HSVToColor(floatArrayOf(r.nextFloat() * 360, .35f + r.nextFloat() * .4f, v))
        c.drawPaint(Paint().apply { shader = LinearGradient(0f, 0f, 0f, h.toFloat(), col(.95f), col(.6f), Shader.TileMode.CLAMP) })
        repeat(4) { n -> val p = android.graphics.Path(); val y = h * (.45f + n * .13f); p.moveTo(0f, y + r.nextInt(h / 8)); p.cubicTo(w * .3f, y - r.nextInt(h / 5), w * .6f, y + r.nextInt(h / 6), w.toFloat(), y - r.nextInt(h / 7)); p.lineTo(w.toFloat(), h.toFloat()); p.lineTo(0f, h.toFloat()); c.drawPath(p, Paint(1).apply { color = col(.75f - n * .13f) }) }
        f.outputStream().use { b.compress(Bitmap.CompressFormat.JPEG, 88, it) }
    }

    private fun file(chat: Long, name: String, f: File, thumb: File? = null, sub: String = "", dur: Int = 0, mac: Boolean = false): DriveFile {
        val id = next++; content[id] = f; val t = thumb?.let { next++.also { i -> content[i] = it } } ?: 0
        return DriveFile(chat, id.toLong(), name, sub, f.length(), mimeOf(name, null), 1_798_000_000 - id, id, t, duration = dur, macOnly = mac)
    }

    private val waiting = mode == "wait" || mode == "slowfiles"
    override fun files(folderId: Long) = if (waiting) MutableStateFlow<List<DriveFile>?>(null) else lists.getOrPut(folderId) { MutableStateFlow(when (folderId) {
        1L -> List(22) { file(1, "IMG_202612${10 + it}_1842.jpg", pic(it, 1600, 1200), pic(it, 320, 240)) } + file(1, "IMG_edited.jpg", pic(40, 1600, 1200), pic(40, 320, 240), "Edited") + (File(app.filesDir, "demo.mp4").takeIf { it.exists() }?.let { listOf(file(1, "VID_20261228_184210.mp4", it, pic(50, 320, 240), dur = 6)) } ?: emptyList())
        2L -> listOf("Passport scan.pdf", "House agreement final signed copy with all pages.pdf", "Budget 2027.xlsx", "Voice note.m4a").map { n -> file(2, n, File(dir, n).apply { writeText(n.repeat(9000)) }) } + file(2, "Private.zip", File(dir, "Private.zip").apply { writeText("x".repeat(90000)) }, mac = true)
        5L -> List(12) { file(5, "DSC_$it.jpg", pic(60 + it, 1200, 1600), pic(60 + it, 320, 427)) }
        else -> emptyList()
    }) }
    override suspend fun reload(folderId: Long) {}
    override suspend fun sync(folderId: Long?) { delay(1500) }
    override suspend fun useKey(id: Int, hash: String) { delay(400); auth.value = Auth.NeedPhone }
    override suspend fun sendPhone(phone: String) { delay(400); if (phone.length < 13) throw DriveError("Check the phone number."); auth.value = Auth.NeedCode("Telegram sent a code to your Telegram app.") }
    override suspend fun sendCode(code: String) { delay(400); if (code != "12345") throw DriveError("That code isn't right."); auth.value = Auth.NeedPassword("first pet") }
    override suspend fun resendCode() {}
    override suspend fun sendPassword(password: String) { delay(400); auth.value = Auth.Ready }
    override suspend fun signOut() { auth.value = Auth.NeedKey }
    override suspend fun newFolder(title: String) = Folder(next++.toLong(), title, 0).also { n -> delay(500); folders.value = (folders.value.orEmpty() + n).sortedBy { it.title } }
    override suspend fun renameFolder(folderId: Long, title: String) { delay(700); folders.value = folders.value?.map { if (it.id == folderId) it.copy(title = title) else it } }
    private val gone = ArrayList<Triple<BinItem, List<DriveFile>, Folder?>>()
    override val bin = MutableStateFlow<List<BinItem>?>(if (mode == "wait") null else emptyList())
    private fun into(b: BinItem, l: List<DriveFile>, f: Folder?) { gone.add(0, Triple(b, l, f)); bin.value = gone.map { it.first } }
    init { if (mode == "ready") files(1).value!!.takeLast(4).forEachIndexed { i, f -> into(BinItem(f.key, listOf(f.key), f.name, "Camera", f, 1, f.size, listOf(0, 2, 11, 24)[i], i.toLong()), listOf(f), null) } }
    override suspend fun deleteFolder(folderId: Long): List<String> {
        delay(700); val f = folders.value!!.first { it.id == folderId }; folders.value = folders.value?.filter { it.id != folderId }
        into(BinItem("c$folderId:*", listOf("c$folderId:*"), f.title, "", null, f.count ?: 0, 0, 30, 99), emptyList(), f); return listOf("c$folderId:*")
    }
    override suspend fun putBack(keys: List<String>) {
        delay(300)
        gone.filter { it.first.keys.any(keys::contains) }.forEach { g -> gone -= g; g.second.groupBy { it.chatId }.forEach { (c, l) -> files(c).let { it.value = it.value.orEmpty() + l } }; g.third?.let { f -> folders.value = (folders.value.orEmpty() + f).sortedBy { it.title } } }
        bin.value = gone.map { it.first }
    }
    override suspend fun deleteNow(keys: List<String>) { delay(300); gone.removeAll { it.first.keys.any(keys::contains) }; bin.value = gone.map { it.first } }
    override suspend fun delete(files: List<DriveFile>, dirs: List<String>): List<String> { erase(files); for (d in dirs) { val l = files.filter { it.dir == d || it.dir.startsWith("$d/") }; into(BinItem("g" + next++, l.map { it.key }, d.substringAfterLast('/'), "", null, l.size, l.sumOf { it.size }, 30, 99), l, null) }
        files.filter { f -> dirs.none { f.dir == it || f.dir.startsWith("$it/") } }.forEach { into(BinItem(it.key, listOf(it.key), it.name, it.dir, it, 1, it.size, 30, 99), listOf(it), null) }; return files.map { it.key } }
    private suspend fun erase(files: List<DriveFile>) { delay(300); files.groupBy { it.chatId }.forEach { (c, l) -> val k = l.map { it.key }; lists[c]?.let { it.value = it.value?.filter { f -> f.key !in k } } } }
    override suspend fun copy(list: List<Pair<DriveFile, Spot>>, to: Long, move: Boolean, done: (DriveFile, Long) -> Unit) {
        for ((f, s) in list) {
            delay(150L * slow); val id = next++.toLong()
            files(to).let { it.value = listOf(f.copy(chatId = to, msgId = id, name = s.name, dir = s.dir)) + it.value.orEmpty() }
            folders.value = folders.value?.map { if (it.id == to) it.copy(count = (it.count ?: 0) + 1) else it }
            if (move) erase(listOf(f)); done(f, id)
        }
    }
    override suspend fun fetch(fileId: Int, priority: Int, onProgress: (Long) -> Unit): File { val got = content[fileId]; if (priority == 24 && got != null) for (n in 1..10) { delay(80L * slow); onProgress(got.length() * n / 10) }; delay((if (priority > 20) 500L else 60L) * slow); return content[fileId] ?: throw DriveError("Not found") }
    override suspend fun fetchRange(fileId: Int, offset: Long, length: Long) = content[fileId] ?: throw DriveError("Not found")
    override suspend fun send(what: ToSend, onProgress: (Long) -> Unit): Long {
        for (i in 1..20) { delay(120L * slow); onProgress(what.size * i / 20) }
        if ("fail" in what.name) throw DriveError("Telegram couldn't find this folder or file.", permanent = true)
        val keep = File(dir, "${next}_${what.name}"); what.file.copyTo(keep, true)
        val f = file(what.chatId, what.name, keep, what.thumb?.let { t -> File(dir, "t$next.jpg").also { t.copyTo(it, true) } }).copy(date = (System.currentTimeMillis() / 1000).toInt())
        files(what.chatId).let { it.value = listOf(f) + it.value.orEmpty() }
        folders.value = folders.value?.map { if (it.id == what.chatId) it.copy(count = (it.count ?: 0) + 1) else it }
        return f.msgId
    }
    override suspend fun find(chatId: Long, name: String, size: Long, since: Long, notThese: Set<Long>) = files(chatId).value?.find { it.name == name && it.size == size && it.msgId !in notThese }?.let { Found.Done(it.msgId) } ?: Found.No
    override suspend fun await(chatId: Long, msgId: Long, onProgress: (Long) -> Unit) = msgId
    override suspend fun isStored(chatId: Long, msgId: Long, size: Long) = files(chatId).value?.any { it.msgId == msgId && it.size == size } == true
    override suspend fun clearCache() {}
    override suspend fun cacheSize() = 48_300_000L
}
