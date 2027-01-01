package app.tele2drive

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.edit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

data class Release(val version: String, val notes: List<String>, val url: String)

/** "1.6" and "1.6.0" are the same. */
fun newer(a: String, than: String): Boolean {
    fun n(v: String): List<Int>? = v.trim().removePrefix("v").split('.').map { it.toIntOrNull() ?: -1 }.takeIf { -1 !in it }
    val x = n(a) ?: return false; val y = n(than) ?: return false
    for (i in 0 until maxOf(x.size, y.size)) { val d = (x.getOrNull(i) ?: 0) - (y.getOrNull(i) ?: 0); if (d != 0) return d > 0 }
    return false
}

/** Reads GitHub's answer. Only a file from our own page counts. */
fun releaseFrom(json: String, from: String): Release? {
    val j = JSONObject(json)
    if (j.optBoolean("draft") || j.optBoolean("prerelease")) return null
    val files = j.optJSONArray("assets") ?: return null
    val url = (0 until files.length()).map { files.getJSONObject(it) }.firstOrNull { it.optString("name").endsWith(".apk") }?.optString("browser_download_url")?.takeIf { it.startsWith(from) } ?: return null
    val notes = j.optString("body").lines().mapNotNull { Regex("^\\s*[-*]\\s+(.+)").find(it)?.groupValues?.get(1)?.replace("**", "")?.replace("`", "")?.trim() }.take(8)
    return Release(j.getString("tag_name").removePrefix("v").removeSuffix(".0"), notes, url)
}

/** Looks on our GitHub page for a newer version, downloads it and hands it to Android, which asks before it installs. */
class Updater(private val app: App) {
    var api = "https://api.github.com/repos/smnaveen96/telegram-drive/releases/latest"
    var files = "https://github.com/smnaveen96/telegram-drive/releases/download/"
    private val prefs by lazy { app.getSharedPreferences("update", Context.MODE_PRIVATE) }
    private val dir get() = File(app.cacheDir, "update")
    /** The pop-up is open for this version. */
    val offer = MutableStateFlow<Release?>(null)
    /** Downloaded and total bytes, or null when nothing is being downloaded. */
    val progress = MutableStateFlow<Pair<Long, Long>?>(null)
    val problem = MutableStateFlow<String?>(null)
    private var last = 0L

    /** True when there is something newer. By itself it asks at most once an hour, and not within a day after "Later". */
    suspend fun check(asked: Boolean): Boolean = withContext(Dispatchers.IO) {
        val now = System.currentTimeMillis()
        if (!asked && now - last < 3_600_000) return@withContext false
        last = now
        val c = open(api, 0)
        val r = try { if (c.responseCode == 404) null else if (c.responseCode != 200) throw DriveError("The update page isn't answering. Try again later.") else releaseFrom(c.inputStream.reader().readText(), files) } finally { c.disconnect() }
        if (r == null || !newer(r.version, BuildConfig.VERSION_NAME)) { dir.deleteRecursively(); return@withContext false }
        if (asked || now - prefs.getLong(r.version, 0) > 72_000_000) { problem.value = null; offer.value = r }
        true
    }

    fun later() { offer.value?.let { r -> prefs.edit { clear(); putLong(r.version, System.currentTimeMillis()) } }; offer.value = null; problem.value = null }

    private fun open(url: String, from: Long) = (URL(url).openConnection() as HttpURLConnection).apply {
        connectTimeout = 8000; readTimeout = 20_000; setRequestProperty("User-Agent", "Tele2Drive-update"); if (from > 0) setRequestProperty("Range", "bytes=$from-")
    }

    suspend fun install(r: Release) {
        problem.value = null
        if (app.uploads.hasWork || app.downloads.state.value != null) { problem.value = "Files are still uploading or downloading. Update when they have finished."; return }
        if (!app.packageManager.canRequestPackageInstalls()) {
            problem.value = "Allow Tele2Drive to install updates, come back and tap Update again."
            app.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${app.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return
        }
        progress.value = 0L to 0L
        try {
            val apk = withContext(Dispatchers.IO) { download(r).also(::inspect) }
            withContext(Dispatchers.IO) { hand(apk) }
        } catch (e: kotlinx.coroutines.CancellationException) { throw e }
        catch (e: Exception) { problem.value = (e as? DriveError)?.message ?: "The download stopped. Check your connection and try again." } finally { progress.value = null }
    }

    private suspend fun download(r: Release): File {
        dir.mkdirs(); val out = File(dir, "${r.version}.apk"); dir.listFiles()?.filter { it != out }?.forEach { it.delete() }
        for (turn in 1..4) try {
            val c = open(r.url, out.length())
            try {
                if (c.responseCode == 416) return out // all of it is here already
                if (c.responseCode !in 200..206) throw IOException("HTTP ${c.responseCode}")
                val on = c.responseCode == 206; var done = if (on) out.length() else 0L; val total = done + c.contentLengthLong.coerceAtLeast(0)
                java.io.FileOutputStream(out, on).use { o -> c.inputStream.use { i ->
                    val b = ByteArray(1 shl 16)
                    while (true) { kotlinx.coroutines.currentCoroutineContext().ensureActive(); val n = i.read(b); if (n < 0) break; o.write(b, 0, n); done += n; progress.value = done to total }
                } }
                if (total > 0 && done < total) throw IOException("closed early")
                return out
            } finally { c.disconnect() }
        } catch (e: IOException) { if (turn == 4) throw e; delay(1500) }
        throw IOException()
    }

    /** Ours, newer and signed with the same key. Android checks the key again when it installs. */
    private fun inspect(apk: File) {
        val pm = app.packageManager
        val new = pm.getPackageArchiveInfo(apk.path, PackageManager.GET_SIGNING_CERTIFICATES); val old = pm.getPackageInfo(app.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
        val same = new != null && new.packageName == old.packageName && new.longVersionCode > old.longVersionCode && new.signingInfo?.apkContentsSigners?.toSet() == old.signingInfo?.apkContentsSigners?.toSet()
        if (!same) { apk.delete(); throw DriveError("This update is damaged or not ours, so it wasn't installed. Try again later.") }
    }

    private fun hand(apk: File) {
        val pi = app.packageManager.packageInstaller
        pi.mySessions.forEach { runCatching { pi.abandonSession(it.sessionId) } }
        val id = pi.createSession(PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply { setAppPackageName(app.packageName); setSize(apk.length()) })
        pi.openSession(id).use { s ->
            s.openWrite("app", 0, apk.length()).use { o -> apk.inputStream().use { it.copyTo(o, 1 shl 16) }; s.fsync(o) }
            s.commit(PendingIntent.getBroadcast(app, 7, Intent(app, UpdateReceiver::class.java), PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT).intentSender)
        }
    }
}

class UpdateReceiver : BroadcastReceiver() {
    @Suppress("DEPRECATION")
    override fun onReceive(c: Context, i: Intent) {
        if (i.action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            val nm = c.getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(NotificationChannel("updates", "Updates", NotificationManager.IMPORTANCE_DEFAULT))
            nm.notify(3, Notification.Builder(c, "updates").setSmallIcon(R.drawable.ic_notification).setContentTitle("Tele2Drive is updated").setContentText("Tap to open version ${BuildConfig.VERSION_NAME}.").setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(c, 3, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)).build())
            File(c.cacheDir, "update").deleteRecursively(); return
        }
        when (val s = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> (if (Build.VERSION.SDK_INT >= 33) i.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java) else i.getParcelableExtra(Intent.EXTRA_INTENT))?.let { c.startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
            PackageInstaller.STATUS_SUCCESS, PackageInstaller.STATUS_FAILURE_ABORTED -> Unit
            else -> App.of(c).updater.problem.value = if (s == PackageInstaller.STATUS_FAILURE_STORAGE) "There isn't enough free space on the phone." else "Android couldn't install it. Try again."
        }
    }
}
