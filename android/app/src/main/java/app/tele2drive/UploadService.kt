package app.tele2drive

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import android.os.PowerManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.sample
import kotlinx.coroutines.launch
import app.tele2drive.ui.MUCH

/** Keeps uploads going while the app is closed or the screen is off. */
class UploadService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private var work: Job? = null
    private var lock: PowerManager.WakeLock? = null
    private val app get() = App.of(this)
    private val nm by lazy { getSystemService(NotificationManager::class.java) }

    override fun onBind(i: Intent?): IBinder? = null

    @OptIn(FlowPreview::class)
    override fun onStartCommand(i: Intent?, flags: Int, startId: Int): Int {
        nm.createNotificationChannel(NotificationChannel("uploads", "Uploads", NotificationManager.IMPORTANCE_LOW))
        try { startForeground(1, notification("Getting ready", null, 0, 0), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC) }
        catch (_: Exception) { stopSelf(); return START_NOT_STICKY } // Android refused: uploads continue when the app is opened
        when (i?.action) { "pause" -> app.uploads.pause(); "resume" -> app.uploads.resume(); "cancel" -> app.uploads.cancelAll() }
        nm.cancel(2)
        if (work?.isActive != true) {
            lock = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Tele2Drive:uploads").apply { setReferenceCounted(false); acquire(6 * 60 * 60 * 1000L) }
            val u = app.uploads
            val total = u.items.value.count { it.stage == Stage.WAITING || it.stage == Stage.SENDING }.let { u.items.value.count { d -> d.stage == Stage.DONE } to it }
            work = scope.launch {
                val show = launch {
                    combine(u.items, u.progress, u.allowed) { items, p, ok -> Triple(items, p, ok) }.sample(700).collect { (items, p, ok) ->
                        val left = items.filter { it.stage == Stage.WAITING || it.stage == Stage.SENDING }
                        if (left.isEmpty()) return@collect
                        val done = (items.count { it.stage == Stage.DONE } - total.first).coerceAtLeast(0)
                        val bytes = left.sumOf { it.size }.coerceAtLeast(1)
                        val sent = left.sumOf { p[it.id] ?: 0 }
                        val text = if (!ok) "Waiting for Wi-Fi" else "${left.size} ${if (left.size == 1) "file" else "files"} left"
                        nm.notify(1, notification(text, left.firstOrNull { it.stage == Stage.SENDING }?.name, if (left.size == 1) (sent * 100 / bytes).toInt() else done, if (left.size == 1) 100 else done + left.size, true, "pause", "cancel"))
                    }
                }
                u.run()
                show.cancel()
                finish()
            }
        }
        return START_NOT_STICKY
    }

    private fun finish() {
        val items = app.uploads.items.value
        // Something was added in the last instant: carry on.
        if (app.uploads.hasWork) { work = null; start(this); return }
        val failed = items.count { it.stage == Stage.FAILED }
        stopForeground(STOP_FOREGROUND_REMOVE)
        val left = items.count { it.stage == Stage.WAITING || it.stage == Stage.SENDING }
        if (left > 0) nm.notify(2, notification("Uploads paused", if (left == 1) "1 file left" else "$left files left", 0, 0, false, "resume", "cancel"))
        else if (failed > 0) nm.notify(2, notification(if (failed == 1) "1 file didn't upload" else "$failed files didn't upload", "Open Tele2Drive to try again.", 0, 0, false))
        stopSelf()
    }

    /** Too much to throw away with one tap: the app asks first. */
    private fun big() = app.uploads.items.value.filter { it.stage == Stage.WAITING || it.stage == Stage.SENDING }.let { l -> l.size > 5 || l.sumOf { it.size } > MUCH }

    private fun notification(title: String, text: String?, now: Int, max: Int, ongoing: Boolean = true, vararg does: String): Notification =
        Notification.Builder(this, "uploads").setSmallIcon(R.drawable.ic_notification).setContentTitle(title).setContentText(text).setOngoing(ongoing).setOnlyAlertOnce(true).setAutoCancel(!ongoing)
            .setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).putExtra("transfers", true), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            .apply {
                if (max > 0) setProgress(max, now, false)
                does.forEach { a -> addAction(Notification.Action.Builder(null, a.replaceFirstChar(Char::uppercase), if (a == "cancel" && big()) PendingIntent.getActivity(this@UploadService, 9, Intent(this@UploadService, MainActivity::class.java).putExtra("transfers", true).putExtra("cancel", true), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT) else PendingIntent.getForegroundService(this@UploadService, a.hashCode(), Intent(this@UploadService, UploadService::class.java).setAction(a), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)).build()) }
            }.build()

    /** Android allows about six hours a day in the background. The queue is saved and goes on when the app is opened. */
    override fun onTimeout(startId: Int, fgsType: Int) {
        work?.cancel()
        stopForeground(STOP_FOREGROUND_REMOVE)
        nm.notify(2, notification("Uploads paused", "Open Tele2Drive to continue.", 0, 0, false))
        stopSelf()
    }

    override fun onDestroy() { scope.cancel(); lock?.release(); super.onDestroy() }

    companion object {
        fun start(c: Context) { runCatching { c.startForegroundService(Intent(c, UploadService::class.java)) } }
    }
}
