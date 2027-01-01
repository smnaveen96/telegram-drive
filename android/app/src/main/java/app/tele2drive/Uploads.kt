package app.tele2drive

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentHashMap

enum class Stage { WAITING, SENDING, DONE, FAILED }

data class Upload(
    val id: Long, val uri: String, val path: String?, val name: String, val size: Long, val mime: String, val modified: Long,
    val folderId: Long, val folderPath: String, val inSubfolder: Boolean, val mediaId: Long = 0,
    /** We made this copy ourselves, so it is ours to delete after the upload. */
    val ownCopy: Boolean = false,
    val stage: Stage = Stage.WAITING, val startedAt: Long = 0, val msgId: Long = 0, val error: String? = null,
)

/** A photo or video on this phone that is safely on Telegram. */
data class Stored(val mediaId: Long, val size: Long, val modified: Long, val chatId: Long, val msgId: Long)

/** Everything the queue needs from Android, so its rules can be tested without a phone. */
interface UploadHost {
    fun read(name: String): String?
    fun write(name: String, text: String)
    /** A readable file with the original bytes, plus a small preview. Throws [DriveError] when it can't. */
    suspend fun prepare(u: Upload): Pair<File, File?>
    fun cleanUp(u: Upload, prepared: File?, thumb: File?)
    fun start()
    fun now(): Long
}

class Uploads(private val backend: Backend, private val host: UploadHost, private val parallel: Int = 2) {
    private val _items = MutableStateFlow(load())
    val items: StateFlow<List<Upload>> = _items
    private val _stored = MutableStateFlow(loadStored())
    val stored: StateFlow<Map<Long, Stored>> = _stored
    val progress = MutableStateFlow<Map<Long, Long>>(emptyMap())
    /** False while waiting for Wi-Fi. Set by the app. */
    val allowed = MutableStateFlow(true)
    private val jobs = ConcurrentHashMap<Long, Job>()
    private val dropped = ConcurrentHashMap.newKeySet<Long>()
    private var nextId = (_items.value.maxOfOrNull { it.id } ?: 0) + 1

    /** On hold because the person asked. Remembered, so it stays on hold after the app is closed. */
    private val _paused = MutableStateFlow(host.read("paused") == "yes")
    val paused: StateFlow<Boolean> = _paused

    /** Files still on their way, on hold or not. */
    val hasLeft get() = _items.value.any { it.stage == Stage.WAITING || it.stage == Stage.SENDING }
    /** Something to do right now. */
    val hasWork get() = !_paused.value && hasLeft

    /** The files of this round start here: the ones that are done count for the bar too. */
    var roundFrom = _items.value.filter { it.stage == Stage.WAITING || it.stage == Stage.SENDING }.minOfOrNull { it.id } ?: nextId; private set

    fun pause() { if (hasLeft) hold(true) }
    fun resume() { hold(false); if (hasLeft) host.start() }
    private fun hold(on: Boolean) { if (_paused.value != on) { _paused.value = on; host.write("paused", if (on) "yes" else "no") } }

    @Synchronized
    fun add(list: List<Upload>) {
        if (list.isEmpty()) return
        if (!hasLeft) roundFrom = nextId
        change { old -> old + list.map { it.copy(id = nextId++, stage = Stage.WAITING) } }
        hold(false) // adding files means: go on
        host.start()
    }

    fun retry(id: Long) { edit(id) { if (it.stage == Stage.FAILED) it.copy(stage = Stage.WAITING, error = null, startedAt = 0) else it }; hold(false); host.start() }

    fun cancel(id: Long) {
        val u = _items.value.find { it.id == id } ?: return
        dropped += id
        val job = jobs[id]
        change { l -> l.filterNot { it.id == id } }
        if (job != null) job.cancel() else host.cleanUp(u, null, null)
        progress.update { it - id }
        if (!hasLeft) hold(false)
    }

    fun cancelAll() = _items.value.filter { it.stage != Stage.DONE }.forEach { cancel(it.id) }
    fun clearDone() = change { l -> l.filterNot { it.stage == Stage.DONE } }
    fun forgetStored(ids: Collection<Long>) { _stored.update { it - ids.toSet() }; saveStored() }
    /** Files were moved to another message: "Free up space" still has to find them. */
    fun moved(chat: Long, new: Map<String, Long>) { if (new.isEmpty()) return; _stored.update { m -> m.mapValues { (_, s) -> new["${s.chatId}:${s.msgId}"]?.let { s.copy(chatId = chat, msgId = it) } ?: s } }; saveStored() }
    fun isStored(mediaId: Long, size: Long, modified: Long) = _stored.value[mediaId]?.let { it.size == size && it.modified == modified } == true

    /** Runs until the queue is empty or put on hold. Cancelling stops cleanly: unfinished files go back to waiting. */
    suspend fun run() {
        backend.auth.first { it is Auth.Ready }
        coroutineScope {
            val all = launch { coroutineScope { repeat(parallel) { launch { worker(this@coroutineScope) } } } }
            val guard = launch { _paused.first { it }; all.cancel() }
            all.join(); guard.cancel()
        }
    }

    private suspend fun worker(scope: CoroutineScope) {
        while (true) {
            // Files that were already being sent when the app last stopped come first.
            val u = take() ?: if (jobs.isEmpty()) return else { delay(300); continue }
            val job = scope.launch { one(u) }
            jobs[u.id] = job
            if (u.id in dropped) job.cancel()
            try { job.join() } finally { jobs -= u.id }
        }
    }

    @Synchronized
    private fun take(): Upload? {
        val list = _items.value
        val u = list.find { it.stage == Stage.SENDING && !jobs.containsKey(it.id) && it.id !in claimed } ?: list.find { it.stage == Stage.WAITING && it.id !in claimed } ?: return null
        claimed += u.id
        return u
    }
    private val claimed = ConcurrentHashMap.newKeySet<Long>()

    private suspend fun one(first: Upload) {
        var u = first
        var file: File? = null
        var thumb: File? = null
        try {
            var waits = 0
            while (true) {
                allowed.first { it }
                try {
                    val report = { n: Long -> progress.update { it + (u.id to n) } }
                    // It may have gone through just before the app was stopped: never send it twice.
                    val msgId = when (val f = if (u.startedAt > 0) backend.find(u.folderId, u.name, u.size, u.startedAt, takenIds()) else Found.No) {
                        is Found.Done -> f.msgId
                        is Found.Pending -> untilAllowed { backend.await(u.folderId, f.msgId, report) }
                        Found.No -> {
                            if (file == null) host.prepare(u).let { file = it.first; thumb = it.second }
                            if (file!!.length() != u.size) u = u.copy(size = file!!.length())
                            if (u.size == 0L) throw DriveError("This file is empty.", permanent = true)
                            if (u.size > backend.maxFileSize) throw DriveError("Telegram takes files up to ${backend.maxFileSize / 1_000_000_000} GB. This one is larger.", permanent = true)
                            u = u.copy(stage = Stage.SENDING, startedAt = host.now())
                            edit(u.id) { it.copy(stage = u.stage, startedAt = u.startedAt, size = u.size) }
                            untilAllowed { backend.send(ToSend(u.folderId, u.name, u.size, file!!, thumb, if (u.inSubfolder) "📁 ${u.folderPath}/${u.name}\n$PHONE_MARK" else ""), report) }
                        }
                    }
                    if (msgId == null) { // Wi-Fi went away: try again when it is back
                        u = u.copy(stage = Stage.WAITING, startedAt = 0); edit(u.id) { it.copy(stage = Stage.WAITING, startedAt = 0) }
                        progress.update { it - u.id }
                        continue
                    }
                    if (!backend.isStored(u.folderId, msgId, u.size)) throw DriveError("Telegram has a different size for this file. Try again.")
                    if (u.mediaId != 0L) { _stored.update { it + (u.mediaId to Stored(u.mediaId, u.size, u.modified, u.folderId, msgId)) }; saveStored() }
                    edit(u.id) { it.copy(stage = Stage.DONE, msgId = msgId, error = null) }
                    return
                } catch (e: DriveError) {
                    if (e.permanent || e.retryAfter == 0 && ++waits > 2) throw e
                    u = u.copy(startedAt = if (u.startedAt > 0) u.startedAt else 0)
                    delay(if (e.retryAfter > 0) e.retryAfter * 1000L + 1000 else 5000L * waits)
                }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            edit(u.id) { it.copy(stage = Stage.FAILED, startedAt = 0, error = (e as? DriveError)?.message ?: "This file couldn't be read.") }
        } finally {
            withContext(NonCancellable) {
                if (!_paused.value) progress.update { it - u.id } // on hold the bar stays where it is
                val now = _items.value.find { it.id == u.id }
                // Keep our own copy while the file can still be tried again.
                host.cleanUp(if (now == null || now.stage == Stage.DONE) u else u.copy(ownCopy = false), file, thumb)
                claimed -= u.id
            }
        }
    }

    /** Runs [work], but stops it and returns null as soon as uploading is no longer allowed. */
    private suspend fun untilAllowed(work: suspend () -> Long): Long? = coroutineScope {
        var out: Long? = null
        val job = launch { out = work() }
        val guard = launch { allowed.first { !it }; job.cancel() }
        job.join(); guard.cancel()
        out
    }

    private fun takenIds() = _items.value.mapNotNullTo(HashSet()) { it.msgId.takeIf { m -> m != 0L } }.apply { _stored.value.values.forEach { add(it.msgId) } }

    private fun edit(id: Long, f: (Upload) -> Upload) = change { l -> l.map { if (it.id == id) f(it) else it } }

    @Synchronized
    private fun change(f: (List<Upload>) -> List<Upload>) {
        _items.update(f)
        val a = JSONArray()
        _items.value.forEach { u ->
            a.put(JSONObject().put("id", u.id).put("uri", u.uri).put("path", u.path).put("name", u.name).put("size", u.size).put("mime", u.mime)
                .put("modified", u.modified).put("folderId", u.folderId).put("folderPath", u.folderPath).put("sub", u.inSubfolder).put("mediaId", u.mediaId)
                .put("ownCopy", u.ownCopy).put("stage", u.stage.name).put("startedAt", u.startedAt).put("msgId", u.msgId).put("error", u.error))
        }
        host.write("queue", a.toString())
    }

    private fun load(): List<Upload> = runCatching {
        val a = JSONArray(host.read("queue") ?: return emptyList())
        List(a.length()) { a.getJSONObject(it) }.map { o ->
            Upload(o.getLong("id"), o.getString("uri"), o.optString("path").ifEmpty { null }, o.getString("name"), o.getLong("size"), o.getString("mime"),
                o.getLong("modified"), o.getLong("folderId"), o.getString("folderPath"), o.getBoolean("sub"), o.getLong("mediaId"),
                o.getBoolean("ownCopy"), Stage.valueOf(o.getString("stage")), o.getLong("startedAt"), o.getLong("msgId"), o.optString("error").ifEmpty { null })
        }
    }.getOrDefault(emptyList())

    @Synchronized
    private fun saveStored() {
        val a = JSONArray()
        _stored.value.values.forEach { a.put(JSONArray().put(it.mediaId).put(it.size).put(it.modified).put(it.chatId).put(it.msgId)) }
        host.write("stored", a.toString())
    }

    private fun loadStored(): Map<Long, Stored> = runCatching {
        val a = JSONArray(host.read("stored") ?: return emptyMap())
        List(a.length()) { a.getJSONArray(it) }.associate { it.getLong(0) to Stored(it.getLong(0), it.getLong(1), it.getLong(2), it.getLong(3), it.getLong(4)) }
    }.getOrDefault(emptyMap())
}
