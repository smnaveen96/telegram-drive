package app.tele2drive

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tele2drive.ui.DriveTheme
import app.tele2drive.ui.Main
import app.tele2drive.ui.Screen

class Nav : ViewModel() {
    val stack = mutableStateListOf<Screen>(Screen.Home)
    /** Files another app shared with us, waiting for a folder. */
    val incoming = mutableStateOf<List<Uri>>(emptyList())
    /** Pages that were left with "back" and can be returned to. */
    val ahead = mutableStateListOf<Screen>()
    /** "Cancel" was tapped in the notification and needs a question first. */
    val cancelling = mutableStateOf(false)
    fun go(s: Screen) { ahead.clear(); stack += s }
    fun back() { if (stack.size > 1) { val s = stack.removeAt(stack.lastIndex); if (s is Screen.Inside) ahead += s else if (s !is Screen.View) ahead.clear() } else if (stack.last() != Screen.Home) tab(Screen.Home) }
    fun forward() { ahead.removeLastOrNull()?.let { stack += it } }
    /** Back to an open page, or there as a new step. */
    fun to(s: Screen) { val i = stack.indexOf(s); if (i < 0) go(s) else while (stack.lastIndex > i) back() }
    fun tab(s: Screen) { ahead.clear(); stack.clear(); stack += s }
}

class MainActivity : ComponentActivity() {
    private val nav by lazy { ViewModelProvider(this)[Nav::class.java] }

    override fun onCreate(saved: Bundle?) {
        super.onCreate(saved)
        enableEdgeToEdge()
        val app = App.of(this)
        Demo.maybe(app, intent)
        if (saved == null) take(intent)
        setContent { DriveTheme { Main(app, nav, app.backend.auth.collectAsStateWithLifecycle().value) } }
    }

    override fun onNewIntent(i: Intent) { super.onNewIntent(i); setIntent(i); take(i) }

    override fun onStart() { super.onStart(); App.of(this).let { if (it.backend.auth.value is Auth.Ready && it.uploads.hasWork) it.host.start() } }

    @Suppress("DEPRECATION")
    private fun take(i: Intent) {
        if (i.getBooleanExtra("transfers", false)) nav.tab(Screen.Transfers)
        if (i.getBooleanExtra("cancel", false)) { nav.cancelling.value = true; i.removeExtra("cancel") }
        nav.incoming.value = when (i.action) {
            Intent.ACTION_SEND -> listOfNotNull(if (Build.VERSION.SDK_INT >= 33) i.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java) else i.getParcelableExtra(Intent.EXTRA_STREAM))
            Intent.ACTION_SEND_MULTIPLE -> (if (Build.VERSION.SDK_INT >= 33) i.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java) else i.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)).orEmpty()
            else -> return
        }.filter { it.scheme == "content" } // never another app's plain path: it could point into this app's own files
            .filter { it.authority?.startsWith(packageName) != true }
    }
}
