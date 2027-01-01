package app.tele2drive

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.File

/** What is being saved to the phone: how many files are left, and how far it is. */
data class Saving(val left: Int, val total: Long, val done: Long)

/** Files on their way from Telegram to the phone, one after the other. */
class Downloads(private val scope: CoroutineScope, private val fetch: suspend (DriveFile, (Long) -> Unit) -> File, private val store: suspend (File, DriveFile) -> Unit) {
    private class Item(val file: DriveFile)
    private val queue = ArrayDeque<Item>()
    private var job: Job? = null
    private var total = 0L; private var before = 0L
    private var saved = 0; private var failed = 0; private var skipped = 0
    val state = MutableStateFlow<Saving?>(null)
    val paused = MutableStateFlow(false)
    /** One line about how it ended, for the screen to show. */
    val result = MutableStateFlow<String?>(null)

    @Synchronized
    fun add(list: List<DriveFile>) {
        val can = list.filter { !it.macOnly && queue.none { q -> q.file.key == it.key } }
        if (list.all { it.macOnly }) { result.value = if (list.isEmpty()) "This folder is empty." else "This opens only on your Mac."; return }
        skipped += list.count { it.macOnly }
        if (can.isEmpty()) return
        can.forEach { queue += Item(it); total += it.size }
        paused.value = false // asking for more means: go on
        show(0)
        if (job == null) { val j = scope.launch(start = kotlinx.coroutines.CoroutineStart.LAZY) { run() }; job = j; j.start() }
    }

    fun pause() { if (state.value != null) paused.value = true }
    fun resume() { paused.value = false }

    @Synchronized
    fun cancel() { if (job == null) return; job?.cancel(); end("Download cancelled") }

    @Synchronized private fun show(got: Long) { state.value = if (queue.isEmpty()) null else Saving(queue.size, total, maxOf(before + got, state.value?.done ?: 0).coerceAtMost(total)) }
    @Synchronized private fun next() = queue.firstOrNull()
    @Synchronized private fun finished(i: Item, ok: Boolean) { if (queue.firstOrNull() !== i) return; queue.removeFirst(); before += i.file.size; if (ok) saved++ else failed++; show(0) }
    @Synchronized private fun end(text: String?) { queue.clear(); job = null; total = 0; before = 0; saved = 0; failed = 0; skipped = 0; paused.value = false; state.value = null; result.value = text }
    @Synchronized private fun endIfEmpty(): Boolean {
        if (queue.isNotEmpty()) return false
        end(when { failed > 0 -> "${count(failed)} couldn't be saved. Check the connection and free space."; skipped > 0 -> "Saved ${count(saved)}. ${count(skipped)} can only be opened on your Mac."; saved == 1 -> "Saved to the phone"; else -> "Saved $saved files to the phone" })
        return true
    }
    private fun count(n: Int) = if (n == 1) "1 file" else "$n files"

    private suspend fun run() {
        while (true) {
            kotlinx.coroutines.currentCoroutineContext().ensureActive()
            val i = next() ?: if (endIfEmpty()) return else continue
            paused.first { !it }
            var file: File? = null; var ok = true
            // Holding lets go of the connection. Telegram keeps the part that is here, so it goes on from there.
            kotlinx.coroutines.coroutineScope {
                val work = launch { try { file = fetch(i.file) { show(it) } } catch (e: CancellationException) { throw e } catch (_: Exception) { ok = false } }
                val guard = launch { paused.first { it }; work.cancel() }
                work.join(); guard.cancel()
            }
            val f = file
            if (f == null && ok) continue // on hold: the same file again
            if (f != null) try { store(f, i.file) } catch (e: CancellationException) { throw e } catch (_: Exception) { ok = false }
            finished(i, ok)
        }
    }
}
