package app.tele2drive

import kotlinx.coroutines.flow.StateFlow
import java.io.File

data class Folder(val id: Long, val title: String, val count: Int? = null)

/** One file in a folder. [dir] is the subfolder inside the folder ("" when it sits at the top). */
data class DriveFile(
    val chatId: Long, val msgId: Long, val name: String, val dir: String, val size: Long, val mime: String,
    val date: Int, val fileId: Int, val thumbId: Int = 0, val mini: ByteArray? = null,
    val duration: Int = 0, val macOnly: Boolean = false,
) {
    val key get() = "$chatId:$msgId"
    val isImage get() = mime.startsWith("image/") && !macOnly
    val isVideo get() = mime.startsWith("video/") && !macOnly
    override fun equals(other: Any?) = other is DriveFile && key == other.key && name == other.name && dir == other.dir && fileId == other.fileId && thumbId == other.thumbId
    override fun hashCode() = key.hashCode()
}

enum class Kind(val label: String) { ALL("All"), PHOTOS("Photos"), VIDEOS("Videos"), DOCS("Documents"), AUDIO("Audio"), OTHER("Other") }
enum class Order(val label: String) { NEWEST("Newest first"), OLDEST("Oldest first"), NAME("Name"), LARGEST("Largest first"), SMALLEST("Smallest first") }
/** How folders are shown. Remembered on this phone. */
data class Look(val list: Boolean = false, val order: Order = Order.NEWEST)

private val DOCS = setOf("pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "rtf", "csv", "md", "epub", "odt", "ods", "odp", "pages", "numbers", "key")
val DriveFile.kind get() = when {
    mime.startsWith("image/") -> Kind.PHOTOS
    mime.startsWith("video/") -> Kind.VIDEOS
    mime.startsWith("audio/") -> Kind.AUDIO
    name.substringAfterLast('.', "").lowercase() in DOCS || mime.startsWith("text/") -> Kind.DOCS
    else -> Kind.OTHER
}

/** Numbers inside names count as numbers, so "Trip 2" comes before "Trip 10". */
val byName = Comparator<String> { a, b ->
    var i = 0; var j = 0; var c = 0
    while (c == 0 && i < a.length && j < b.length) {
        if (a[i].isDigit() && b[j].isDigit()) {
            val x = a.substring(i).takeWhile { it.isDigit() }; val y = b.substring(j).takeWhile { it.isDigit() }
            i += x.length; j += y.length
            val p = x.trimStart('0'); val q = y.trimStart('0')
            c = if (p.length != q.length) p.length - q.length else p.compareTo(q)
        } else { c = a[i].lowercaseChar().compareTo(b[j].lowercaseChar()); i++; j++ }
    }
    if (c != 0) c else (a.length - i) - (b.length - j)
}

/** The one order used by the folder and by swiping through its files. */
fun arrange(all: List<DriveFile>, dir: String, kind: Kind, order: Order): List<DriveFile> {
    val l = all.filter { it.dir == dir && (kind == Kind.ALL || it.kind == kind) }
    val recent = compareByDescending<DriveFile> { it.date }.thenByDescending { it.msgId }
    return l.sortedWith(when (order) {
        Order.NEWEST -> recent
        Order.OLDEST -> compareBy<DriveFile> { it.date }.thenBy { it.msgId }
        Order.NAME -> compareBy(byName, DriveFile::name)
        Order.LARGEST -> compareByDescending<DriveFile> { it.size }.then(recent)
        Order.SMALLEST -> compareBy<DriveFile> { it.size }.then(recent)
    })
}

sealed interface Auth {
    data object Loading : Auth
    data object NeedKey : Auth
    data object NeedPhone : Auth
    data class NeedCode(val where: String, val email: Boolean = false) : Auth
    data class NeedPassword(val hint: String) : Auth
    data class Blocked(val why: String) : Auth
    data object Ready : Auth
}

/** An error whose message can be shown as it is. [retryAfter] is in seconds. */
class DriveError(message: String, val retryAfter: Int = 0, val permanent: Boolean = false) : Exception(message)

data class ToSend(val chatId: Long, val name: String, val size: Long, val file: File, val thumb: File?, val caption: String)

sealed interface Found {
    data object No : Found
    data class Done(val msgId: Long) : Found
    data class Pending(val msgId: Long) : Found
}

interface Backend {
    val auth: StateFlow<Auth>
    val online: StateFlow<Boolean>
    val me: StateFlow<String>
    val folders: StateFlow<List<Folder>?>
    val maxFileSize: Long

    suspend fun useKey(id: Int, hash: String)
    suspend fun sendPhone(phone: String)
    suspend fun sendCode(code: String)
    suspend fun resendCode()
    suspend fun sendPassword(password: String)
    suspend fun signOut()

    fun files(folderId: Long): StateFlow<List<DriveFile>?>
    suspend fun reload(folderId: Long)
    /** Looks at Telegram now: one folder, or the list of folders and how much is in each. */
    suspend fun sync(folderId: Long? = null) { if (folderId != null) reload(folderId) }
    suspend fun newFolder(title: String): Folder
    suspend fun renameFolder(folderId: Long, title: String)
    /** Puts the folder and everything in it into the Bin. Returns what [putBack] needs to undo it. */
    suspend fun deleteFolder(folderId: Long): List<String>
    /** Into the Bin. What lies in one of [dirs] is kept together there as that folder. */
    suspend fun delete(files: List<DriveFile>, dirs: List<String> = emptyList()): List<String>
    /** What is in the Bin, newest first. Null until it was read. */
    val bin: StateFlow<List<BinItem>?>
    suspend fun putBack(keys: List<String>)
    /** Deletes from Telegram for good. */
    suspend fun deleteNow(keys: List<String>)
    /** Copies files inside Telegram, nothing is downloaded or uploaded. When moving, each original goes once its copy is confirmed. */
    suspend fun copy(list: List<Pair<DriveFile, Spot>>, to: Long, move: Boolean, done: (DriveFile, Long) -> Unit)

    /** Downloads the whole file and returns it. Cancelling the caller stops the download. */
    suspend fun fetch(fileId: Int, priority: Int = 16, onProgress: (Long) -> Unit = {}): File
    /** Makes sure [length] bytes from [offset] are on the phone and returns the (possibly partial) file. */
    suspend fun fetchRange(fileId: Int, offset: Long, length: Long): File

    /** Sends a file and returns only once Telegram has confirmed it. Cancelling removes the unsent message. */
    suspend fun send(what: ToSend, onProgress: (Long) -> Unit): Long
    /** After a restart: was this file sent, or is it still being sent? */
    suspend fun find(chatId: Long, name: String, size: Long, since: Long, notThese: Set<Long>): Found
    suspend fun await(chatId: Long, msgId: Long, onProgress: (Long) -> Unit): Long
    /** True only if the message is on Telegram's side and holds exactly [size] bytes. */
    suspend fun isStored(chatId: Long, msgId: Long, size: Long): Boolean
    suspend fun clearCache()
    suspend fun cacheSize(): Long
}
