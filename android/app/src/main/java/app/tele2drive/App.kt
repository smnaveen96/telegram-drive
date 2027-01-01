package app.tele2drive

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.util.AtomicFile
import android.util.Size
import android.webkit.MimeTypeMap
import android.provider.OpenableColumns
import androidx.core.content.edit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID

class App : Application() {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    var makeBackend: () -> Backend = { TdBackend(this) }
    val backend: Backend by lazy { makeBackend() }
    val gallery by lazy { Gallery(this) }
    val host by lazy { PhoneHost(this) }
    val updater by lazy { Updater(this) }
    val uploads: Uploads by lazy {
        Uploads(backend, host).also { u -> scope.launch { combine(unmetered, wifiOnly) { free, only -> free || !only }.collect { u.allowed.value = it } } }
    }
    val downloads by lazy { Downloads(scope, { f, on -> backend.fetch(f.fileId, 24, on) }, { from, f -> gallery.save(from, f.name, f.mime) }) }
    private val prefs by lazy { getSharedPreferences("settings", Context.MODE_PRIVATE) }
    val wifiOnly by lazy { MutableStateFlow(prefs.getBoolean("wifiOnly", true)) }
    val unmetered = MutableStateFlow(true)

    val look by lazy { MutableStateFlow(Look(prefs.getBoolean("list", false), runCatching { Order.valueOf(prefs.getString("order", null)!!) }.getOrDefault(Order.NEWEST))) }
    fun setLook(l: Look) { look.value = l; prefs.edit { putBoolean("list", l.list); putString("order", l.order.name) } }

    fun setWifiOnly(on: Boolean) { wifiOnly.value = on; prefs.edit { putBoolean("wifiOnly", on) } }

    override fun onCreate() {
        super.onCreate()
        val cm = getSystemService(ConnectivityManager::class.java)
        unmetered.value = cm.getNetworkCapabilities(cm.activeNetwork)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED) != false
        cm.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onCapabilitiesChanged(n: Network, c: NetworkCapabilities) { unmetered.value = c.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED) }
        })
    }

    companion object { fun of(c: Context) = c.applicationContext as App }
}

/** Gives the upload queue what it needs from Android. */
class PhoneHost(private val app: App) : UploadHost {
    private val copies = File(app.filesDir, "copies")
    private val thumbs = File(app.cacheDir, "thumbs")
    private fun file(name: String) = AtomicFile(File(app.filesDir, "$name.json"))
    override fun read(name: String) = runCatching { file(name).readFully().decodeToString() }.getOrNull()
    override fun write(name: String, text: String) { file(name).run { val o = startWrite(); try { o.write(text.encodeToByteArray()); finishWrite(o) } catch (e: Exception) { failWrite(o); throw e } } }
    override fun now() = System.currentTimeMillis()
    override fun start() = UploadService.start(app)

    override suspend fun prepare(u: Upload): Pair<File, File?> = withContext(Dispatchers.IO) {
        val direct = u.path?.let(::File)
        val file = if (direct != null && direct.canRead()) direct else {
            if (direct != null && !direct.exists() && u.mediaId != 0L) throw DriveError("This file is no longer on the phone.", permanent = true)
            copy(Uri.parse(u.uri), u.name, u.size)
        }
        file to thumb(u, file)
    }

    /** Copies a shared or picked file into the app, so it can be read even after the other app closes. */
    fun copy(uri: Uri, name: String, size: Long): File {
        if (size > app.filesDir.usableSpace - 300_000_000) throw DriveError("There isn't enough free space on the phone to prepare this file.", permanent = true)
        val dir = File(copies, UUID.randomUUID().toString()).apply { mkdirs() }
        val out = File(dir, name.replace('/', '_'))
        try {
            (app.contentResolver.openInputStream(uri) ?: throw DriveError("This file is no longer on the phone.", permanent = true)).use { i -> out.outputStream().use { i.copyTo(it, 1 shl 20) } }
        } catch (e: Exception) { dir.deleteRecursively(); throw e as? DriveError ?: DriveError("This file couldn't be read.", permanent = true) }
        return out
    }

    private fun thumb(u: Upload, f: File): File? = runCatching {
        val size = Size(320, 320)
        val b = when {
            u.mediaId != 0L -> app.contentResolver.loadThumbnail(Uri.parse(u.uri), size, null)
            u.mime.startsWith("image/") -> android.media.ThumbnailUtils.createImageThumbnail(f, size, null)
            u.mime.startsWith("video/") -> android.media.ThumbnailUtils.createVideoThumbnail(f, size, null)
            else -> return null
        }
        thumbs.mkdirs()
        File(thumbs, "${u.id}.jpg").also { o -> o.outputStream().use { b.compress(android.graphics.Bitmap.CompressFormat.JPEG, 82, it) } }
    }.getOrNull()

    override fun cleanUp(u: Upload, prepared: File?, thumb: File?) {
        thumb?.delete()
        // Only ever delete copies this app made in its own folder, never the person's file.
        listOfNotNull(prepared?.takeIf { it.path != u.path }, u.path?.takeIf { u.ownCopy }?.let(::File)).forEach { if (it.canonicalPath.startsWith(copies.canonicalPath + "/")) it.parentFile?.deleteRecursively() }
    }

    /** Removes copies left behind by an earlier crash. */
    fun sweep(keep: List<Upload>) { val used = keep.mapNotNull { it.path?.let(::File)?.parentFile?.name }.toSet(); copies.listFiles()?.filter { it.name !in used }?.forEach { it.deleteRecursively() } }

    /** Turns files from the Files app or another app's Share menu into uploads. */
    suspend fun incoming(uris: List<Uri>, to: Folder, dir: String): Pair<List<Upload>, String?> = withContext(Dispatchers.IO) {
        var problem: String? = null
        val list = uris.mapNotNull { uri ->
            try {
                var name = uri.lastPathSegment?.substringAfterLast('/') ?: "file"; var size = 0L
                app.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c -> if (c.moveToFirst()) { c.getString(0)?.let { name = it }; size = c.getLong(1) } }
                val mime = app.contentResolver.getType(uri) ?: "application/octet-stream"
                if ('.' !in name) MimeTypeMap.getSingleton().getExtensionFromMimeType(mime)?.let { name += ".$it" }
                val f = copy(uri, name, size)
                upload(uri.toString(), f.path, name, f.length(), mime, 0, to, dir, 0).copy(ownCopy = true)
            } catch (e: Exception) { problem = (e as? DriveError)?.message ?: "A file couldn't be read."; null }
        }
        list to problem
    }

    fun fromGallery(items: List<Shot>, to: Folder, dir: String) = items.map { upload(it.uri.toString(), it.path, it.name, it.size, it.mime, it.modified, to, dir, it.id) }

    private fun upload(uri: String, path: String?, name: String, size: Long, mime: String, modified: Long, to: Folder, dir: String, mediaId: Long) =
        Upload(0, uri, path, name, size, mime, modified, to.id, "/" + listOf(to.title, dir).filter { it.isNotEmpty() }.joinToString("/"), dir.isNotEmpty(), mediaId)
}
