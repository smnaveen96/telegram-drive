package app.tele2drive

import android.Manifest
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.LruCache
import android.util.Size
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import java.io.File

/** A photo or video in the phone's gallery. */
data class Shot(val id: Long, val uri: Uri, val path: String?, val name: String, val size: Long, val mime: String, val modified: Long, val taken: Long, val album: String, val duration: Int) {
    val isVideo get() = mime.startsWith("video/")
}

class Gallery(private val context: Context) {
    private val cr = context.contentResolver
    private val cache = object : LruCache<String, Bitmap>((Runtime.getRuntime().maxMemory() / 6).toInt()) { override fun sizeOf(k: String, b: Bitmap) = b.allocationByteCount }
    private val gate = Semaphore(6)

    val permissions: Array<String> get() = when {
        Build.VERSION.SDK_INT >= 34 -> arrayOf(Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VIDEO, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED, Manifest.permission.ACCESS_MEDIA_LOCATION)
        Build.VERSION.SDK_INT >= 33 -> arrayOf(Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VIDEO, Manifest.permission.ACCESS_MEDIA_LOCATION)
        else -> arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.ACCESS_MEDIA_LOCATION)
    }
    private fun has(p: String) = context.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED
    val full get() = if (Build.VERSION.SDK_INT >= 33) has(Manifest.permission.READ_MEDIA_IMAGES) && has(Manifest.permission.READ_MEDIA_VIDEO) else has(Manifest.permission.READ_EXTERNAL_STORAGE)
    val some get() = full || Build.VERSION.SDK_INT >= 34 && has(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED)

    suspend fun all(): List<Shot> = withContext(Dispatchers.IO) {
        if (!some) return@withContext emptyList()
        val out = ArrayList<Shot>()
        val c = MediaStore.Files.FileColumns.MEDIA_TYPE
        cr.query(MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL), arrayOf("_id", "_data", "_display_name", "_size", "mime_type", "date_modified", "datetaken", "bucket_display_name", "duration", c), "$c IN (1,3)", null, "date_modified DESC")?.use { q ->
            while (q.moveToNext()) {
                val id = q.getLong(0)
                val base = if (q.getInt(9) == 3) MediaStore.Video.Media.EXTERNAL_CONTENT_URI else MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                val modified = q.getLong(5)
                out += Shot(id, ContentUris.withAppendedId(base, id), q.getString(1), q.getString(2) ?: "photo_$id", q.getLong(3), q.getString(4) ?: "application/octet-stream", modified, q.getLong(6).takeIf { it > 0 } ?: (modified * 1000), q.getString(7) ?: "Other", (q.getLong(8) / 1000).toInt())
            }
        }
        out.sortByDescending { it.taken }
        out
    }

    fun cached(key: String): Bitmap? = cache.get(key)
    fun keep(key: String, b: Bitmap) { cache.put(key, b) }
    suspend fun thumb(uri: Uri): Bitmap? = cache.get(uri.toString()) ?: gate.withPermit { withContext(Dispatchers.IO) { runCatching { cr.loadThumbnail(uri, Size(320, 320), null) }.getOrNull()?.also { cache.put(uri.toString(), it) } } }

    /** A screen-size picture for looking at one photo or video before it is uploaded. */
    suspend fun large(uri: Uri): Bitmap? = withContext(Dispatchers.IO) { runCatching { cr.loadThumbnail(uri, Size(1440, 1440), null) }.getOrNull() }

    /** Saves a downloaded file where the phone's own Gallery and Files apps can see it. */
    suspend fun save(from: File, name: String, mime: String) = withContext(Dispatchers.IO) {
        val (table, dir) = when {
            mime.startsWith("image/") -> MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY) to Environment.DIRECTORY_PICTURES
            mime.startsWith("video/") -> MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY) to Environment.DIRECTORY_MOVIES
            else -> MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY) to Environment.DIRECTORY_DOWNLOADS
        }
        val uri = cr.insert(table, ContentValues().apply { put("_display_name", name); put("mime_type", mime); put("relative_path", "$dir/Tele2Drive"); put("is_pending", 1) }) ?: throw DriveError("The phone couldn't save this file.")
        try {
            cr.openOutputStream(uri)!!.use { o -> from.inputStream().use { it.copyTo(o, 1 shl 20) } }
            cr.update(uri, ContentValues().apply { put("is_pending", 0) }, null, null)
        } catch (e: Exception) { cr.delete(uri, null, null); throw DriveError("The phone couldn't save this file. Check the free space.") }
    }
}
