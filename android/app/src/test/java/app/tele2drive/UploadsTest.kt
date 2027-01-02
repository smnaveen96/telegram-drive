package app.tele2drive

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runTest
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

@OptIn(ExperimentalCoroutinesApi::class)
class UploadsTest {
    @get:Rule val tmp = TemporaryFolder()

    class Remote { val messages = LinkedHashMap<Long, ToSend>(); var next = 1L; val pending = HashMap<Long, ToSend>() }

    inner class Fake(val r: Remote) : Backend {
        override val auth = MutableStateFlow<Auth>(Auth.Ready); override val online = MutableStateFlow(true); override val me = MutableStateFlow(""); override val folders = MutableStateFlow<List<Folder>?>(null); override val maxFileSize = 5000L
        var fail: (ToSend) -> DriveError? = { null }; var took = 1000L; var active = 0; var most = 0; var wrongSize = false
        override suspend fun send(what: ToSend, onProgress: (Long) -> Unit): Long { active++; most = maxOf(most, active); try { delay(took); fail(what)?.let { throw it }; onProgress(what.size); return r.next++.also { r.messages[it] = what } } finally { active-- } }
        override suspend fun find(chatId: Long, name: String, size: Long, since: Long, notThese: Set<Long>): Found = r.messages.entries.find { it.value.name == name && it.value.size == size && it.key !in notThese }?.let { Found.Done(it.key) } ?: r.pending.entries.find { it.value.name == name }?.let { Found.Pending(it.key) } ?: Found.No
        override suspend fun await(chatId: Long, msgId: Long, onProgress: (Long) -> Unit): Long { delay(500); val w = r.pending.remove(msgId)!!; return r.next++.also { r.messages[it] = w } }
        override suspend fun isStored(chatId: Long, msgId: Long, size: Long) = !wrongSize && r.messages[msgId]?.size == size
        override suspend fun useKey(id: Int, hash: String) {} ; override suspend fun sendPhone(phone: String) {} ; override suspend fun sendCode(code: String) {} ; override suspend fun resendCode() {} ; override suspend fun sendPassword(password: String) {} ; override suspend fun signOut() {}
        override fun files(folderId: Long) = MutableStateFlow<List<DriveFile>?>(null); override suspend fun reload(folderId: Long) {} ; override suspend fun newFolder(title: String) = Folder(1, title); override suspend fun renameFolder(folderId: Long, title: String) {}
        override suspend fun deleteFolder(folderId: Long) = emptyList<String>()
        override suspend fun delete(files: List<DriveFile>, dirs: List<String>) = emptyList<String>()
        override val bin = MutableStateFlow<List<BinItem>?>(null)
        override suspend fun putBack(keys: List<String>) {}
        override suspend fun deleteNow(keys: List<String>) {}
        override suspend fun copy(list: List<Pair<DriveFile, Spot>>, to: Long, move: Boolean, done: (DriveFile, Long) -> Unit) = Unit
        override suspend fun fetch(fileId: Int, priority: Int, onProgress: (Long) -> Unit) = File(""); override suspend fun fetchRange(fileId: Int, offset: Long, length: Long) = File(""); override suspend fun clearCache() {} ; override suspend fun cacheSize() = 0L
    }

    inner class Host(val disk: HashMap<String, String> = HashMap()) : UploadHost {
        val cleaned = ArrayList<Pair<String, Boolean>>()
        override fun read(name: String) = disk[name]; override fun write(name: String, text: String) { disk[name] = text }
        override suspend fun prepare(u: Upload): Pair<File, File?> { val f = File(u.path!!); if (!f.exists()) throw DriveError("This file is no longer on the phone.", permanent = true); return f to null }
        override fun cleanUp(u: Upload, prepared: File?, thumb: File?) { cleaned += u.name to u.ownCopy }
        override fun start() {} ; override fun now() = 1_000_000L
    }

    private fun up(name: String, size: Int = 100, media: Long = 0, sub: Boolean = false, own: Boolean = false): Upload {
        val f = File(tmp.root, name).apply { writeBytes(ByteArray(size)) }
        return Upload(0, "u:$name", f.path, name, size.toLong(), "image/jpeg", 5, 7, if (sub) "/Cam/2026" else "/Cam", sub, media, own)
    }

    @Test fun everythingArrivesOnce() = runTest {
        val r = Remote(); val b = Fake(r); val q = Uploads(b, Host())
        q.add(List(9) { up("a$it.jpg", media = it + 1L) }); q.run()
        assertEquals(9, r.messages.size); assertEquals(2, b.most)
        assertTrue(q.items.value.all { it.stage == Stage.DONE }); assertEquals(9, q.stored.value.size)
        assertTrue(q.isStored(3, 100, 5)); assertFalse("an edited photo counts as new", q.isStored(3, 101, 5))
    }

    @Test fun killedAfterSendingDoesNotSendTwice() = runTest {
        val r = Remote(); val h = Host(); val q = Uploads(Fake(r), h)
        q.add(listOf(up("a.jpg", media = 1)))
        val job = launch { q.run() }; advanceTimeBy(500)
        r.messages[r.next++] = ToSend(7, "a.jpg", 100, File("x"), null, "") // Telegram got it, but the app died before hearing so
        val disk = HashMap(h.disk); job.cancel(); job.join()
        val q2 = Uploads(Fake(r), Host(disk)); assertTrue(q2.hasWork); q2.run()
        assertEquals(1, r.messages.size); assertEquals(Stage.DONE, q2.items.value.single().stage)
    }

    @Test fun killedWhileSendingPicksUpThePendingMessage() = runTest {
        val r = Remote(); val h = Host(); val q = Uploads(Fake(r), h)
        q.add(listOf(up("a.jpg"))); val job = launch { q.run() }; advanceTimeBy(500); val disk = HashMap(h.disk); job.cancel(); job.join()
        r.pending[-5] = ToSend(7, "a.jpg", 100, File("x"), null, "")
        val q2 = Uploads(Fake(r), Host(disk)); q2.run()
        assertEquals(1, r.messages.size); assertTrue(r.pending.isEmpty())
    }

    @Test fun twoFilesWithTheSameNameBothArrive() = runTest {
        val r = Remote(); val b = Fake(r); var first = true
        b.fail = { if (first) { first = false; DriveError("x", retryAfter = 3) } else null }
        val q = Uploads(b, Host()); q.add(listOf(up("a.jpg", media = 1), up("a.jpg", media = 2))); q.run()
        assertEquals(2, r.messages.size); assertEquals(2, q.items.value.map { it.msgId }.toSet().size)
    }

    @Test fun waitsWhenTelegramSaysSoAndRetries() = runTest {
        val r = Remote(); val b = Fake(r); var n = 0; b.fail = { if (n++ < 4) DriveError("wait", retryAfter = 30) else null }
        val q = Uploads(b, Host()); q.add(listOf(up("a.jpg"))); q.run()
        assertEquals(1, r.messages.size); assertTrue(testScheduler.currentTime >= 4 * 30_000)
    }

    @Test fun permanentProblemsFailWithAReasonAndCanBeRetried() = runTest {
        val r = Remote(); val q = Uploads(Fake(r), Host())
        q.add(listOf(up("big.mp4", 6000), up("empty.txt", 0), up("gone.jpg", own = true), up("ok.jpg"))); File(tmp.root, "gone.jpg").delete(); q.run()
        val by = q.items.value.associateBy { it.name }
        assertEquals(Stage.DONE, by["ok.jpg"]!!.stage)
        listOf("big.mp4", "empty.txt", "gone.jpg").forEach { assertEquals(it, Stage.FAILED, by[it]!!.stage); assertNotNull(by[it]!!.error) }
        File(tmp.root, "gone.jpg").writeBytes(ByteArray(100)); q.retry(by["gone.jpg"]!!.id); q.run()
        assertEquals(2, r.messages.size)
    }

    @Test fun ownCopyIsKeptUntilItWorks() = runTest {
        val h = Host(); val b = Fake(Remote()); b.fail = { DriveError("no", permanent = true) }
        val q = Uploads(b, h); q.add(listOf(up("a.pdf", own = true))); q.run()
        assertEquals(listOf("a.pdf" to false), h.cleaned)
        b.fail = { null }; q.retry(q.items.value[0].id); q.run(); assertEquals("a.pdf" to true, h.cleaned.last())
    }

    @Test fun cancelStopsAndForgets() = runTest {
        val r = Remote(); val q = Uploads(Fake(r), Host())
        q.add(List(4) { up("a$it.jpg") }); val job = launch { q.run() }; advanceTimeBy(500)
        q.cancel(q.items.value[0].id); q.cancel(q.items.value.last().id); job.join()
        assertEquals(listOf("a1.jpg", "a2.jpg"), r.messages.values.map { it.name }.sorted()); assertEquals(2, q.items.value.size)
    }

    @Test fun losingWifiPausesThenContinues() = runTest {
        val r = Remote(); val b = Fake(r); val q = Uploads(b, Host()); q.add(listOf(up("a.jpg")))
        val job = launch { q.run() }; advanceTimeBy(500); q.allowed.value = false; advanceTimeBy(60_000)
        assertEquals(0, r.messages.size); assertEquals(0, b.active); assertEquals(Stage.WAITING, q.items.value[0].stage)
        q.allowed.value = true; job.join(); assertEquals(1, r.messages.size)
    }

    @Test fun aWrongSizeIsNeverCalledSafe() = runTest {
        val b = Fake(Remote()).apply { wrongSize = true }; val q = Uploads(b, Host()); q.add(listOf(up("a.jpg", media = 1))); q.run()
        assertEquals(Stage.FAILED, q.items.value[0].stage); assertTrue(q.stored.value.isEmpty())
    }

    @Test fun subfolderTravelsInTheCaptionTheMacUnderstands() = runTest {
        val r = Remote(); val q = Uploads(Fake(r), Host()); q.add(listOf(up("a.jpg", sub = true), up("b.jpg"))); q.run()
        assertEquals(setOf("📁 /Cam/2026/a.jpg\n📱", ""), r.messages.values.map { it.caption }.toSet())
    }

    @Test fun addingWhileRunningIsPickedUp() = runTest {
        val r = Remote(); val q = Uploads(Fake(r), Host()); q.add(listOf(up("a.jpg"))); val job = launch { q.run() }; advanceTimeBy(300); q.add(listOf(up("b.jpg"))); job.join(); assertEquals(2, r.messages.size)
    }

    @Test fun pauseStopsKeepsEverythingAndGoesOnOnce() = runTest {
        val r = Remote(); val h = Host(); val b = Fake(r); val q = Uploads(b, h); q.add(List(5) { up("p$it.jpg", media = it + 1L) })
        val job = launch { q.run() }; advanceTimeBy(1500); q.pause(); job.join() // the round ends by itself
        assertEquals(2, r.messages.size); assertEquals(0, b.active); assertFalse(q.hasWork); assertTrue(q.hasLeft)
        assertTrue("still on hold after a restart", Uploads(Fake(r), Host(HashMap(h.disk))).paused.value)
        q.resume(); q.run(); assertEquals(5, r.messages.size); assertTrue(q.items.value.all { it.stage == Stage.DONE })
    }

    @Test fun addingOrCancellingEndsAPause() = runTest {
        val r = Remote(); val q = Uploads(Fake(r), Host()); q.add(listOf(up("a.jpg"))); q.pause(); assertTrue(q.paused.value)
        q.add(listOf(up("b.jpg"))); assertFalse(q.paused.value); q.pause(); q.cancelAll(); assertFalse(q.paused.value); q.pause(); assertFalse("nothing to hold", q.paused.value)
    }

    private fun drive(n: Int, size: Long = 100) = DriveFile(1, n.toLong(), "f$n.jpg", "", size, "image/jpeg", 0, n)

    @Test fun downloadsPauseResumeAndCancel() = runTest {
        val stored = ArrayList<String>(); val asked = ArrayList<Int>(); var failing = -1
        val d = Downloads(backgroundScope, { f, on -> asked += f.fileId; delay(500); on(50); delay(500); if (f.fileId == failing) throw DriveError("x"); File("x") }, { _, f -> stored += f.name })
        d.add(List(3) { drive(it) }); advanceTimeBy(1600); assertEquals(Saving(2, 300, 150), d.state.value)
        d.pause(); advanceTimeBy(5000); assertEquals(listOf("f0.jpg"), stored); assertEquals(150L, d.state.value!!.done)
        d.resume(); advanceTimeBy(2100); assertEquals(3, stored.size); assertEquals(listOf(0, 1, 1, 2), asked); assertNull(d.state.value); assertEquals("Saved 3 files to the phone", d.result.value)
        d.add(List(3) { drive(it) }); advanceTimeBy(300); d.pause(); advanceTimeBy(100); d.cancel(); advanceTimeBy(3000); assertEquals(3, stored.size); assertNull(d.state.value); assertFalse(d.paused.value); assertEquals("Download cancelled", d.result.value)
        failing = 1; d.add(List(2) { drive(it) }); advanceTimeBy(300); d.add(listOf(drive(1), drive(7))); advanceTimeBy(4000); assertEquals(5, stored.size); assertTrue(d.result.value!!.startsWith("1 file couldn't be saved"))
    }
}
