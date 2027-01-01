package app.tele2drive.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.tele2drive.Auth
import app.tele2drive.Backend
import app.tele2drive.R
import kotlinx.coroutines.launch

@Composable
fun Login(backend: Backend, auth: Auth) {
    val scope = rememberCoroutineScope()
    var busy by remember(auth) { mutableStateOf(false) }
    var error by remember(auth::class) { mutableStateOf<String?>(null) }
    fun go(work: suspend () -> Unit) { if (busy) return; busy = true; error = null; scope.launch { try { work() } catch (e: Exception) { error = e.message } finally { busy = false } } }

    Column(Modifier.fillMaxSize().ambient().systemBarsPadding().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 28.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Spacer(Modifier.height(64.dp))
        Image(painterResource(R.drawable.logo), null, Modifier.size(96.dp))
        when (auth) {
            Auth.Loading, Auth.Ready -> { Spacer(Modifier.height(40.dp)); Dots() }
            Auth.NeedKey -> {
                var id by rememberSaveable("id"); var hash by rememberSaveable("hash")
                val links = LocalUriHandler.current
                Head("Connect Telegram", "Use the same key as on your Mac. You'll find it at my.telegram.org, under API development tools. Keep it private.")
                val send = { if (id.toIntOrNull() == null || !hash.trim().matches(Regex("[0-9a-fA-F]{32}"))) error = "Check both values. api_id is a number, api_hash has 32 letters and digits." else go { backend.useKey(id.trim().toInt(), hash.trim()) } }
                Field(id, { id = it.filter(Char::isDigit).take(10) }, "api_id", type = KeyboardType.Number) {}
                Spacer(Modifier.height(16.dp))
                Field(hash, { hash = it.trim().take(32) }, "api_hash", type = KeyboardType.Password, secret = true, onDone = send)
                Note(error, Modifier.padding(top = 12.dp))
                Spacer(Modifier.height(24.dp))
                Primary("Continue", Modifier.fillMaxWidth(), enabled = id.isNotEmpty() && hash.isNotEmpty(), busy = busy, onClick = send)
                Spacer(Modifier.height(12.dp))
                Secondary("Open my.telegram.org", Modifier.fillMaxWidth()) { links.openUri("https://my.telegram.org") }
            }
            Auth.NeedPhone -> {
                var phone by rememberSaveable("phone", "+91 ")
                Head("Your phone number", "Use the number of your Telegram account.")
                val send = { go { backend.sendPhone("+" + phone.filter(Char::isDigit)) } }
                Field(phone, { phone = "+" + it.filter { c -> c.isDigit() || c == ' ' }.trimStart().take(20) }, "Phone number", type = KeyboardType.Phone, focus = true, onDone = send)
                Note(error, Modifier.padding(top = 12.dp))
                Spacer(Modifier.height(24.dp))
                Primary("Send code", Modifier.fillMaxWidth(), enabled = phone.count(Char::isDigit) >= 8, busy = busy, onClick = send)
            }
            is Auth.NeedCode -> {
                var code by rememberSaveable("code")
                Head("Enter the code", auth.where)
                val send = { go { backend.sendCode(code.trim()) } }
                Field(code, { code = it.take(12) }, "Code", type = KeyboardType.Number, focus = true, onDone = send)
                Note(error, Modifier.padding(top = 12.dp))
                Spacer(Modifier.height(24.dp))
                Primary("Continue", Modifier.fillMaxWidth(), enabled = code.length >= 4, busy = busy, onClick = send)
                Spacer(Modifier.height(12.dp))
                Secondary("Send another way", Modifier.fillMaxWidth()) { go { backend.resendCode() } }
            }
            is Auth.NeedPassword -> {
                var pass by remember { mutableStateOf("") }
                Head("Two-step password", if (auth.hint.isEmpty()) "Your Telegram account has an extra password." else "Hint: ${auth.hint}")
                val send = { go { backend.sendPassword(pass) } }
                Field(pass, { pass = it }, "Password", type = KeyboardType.Password, secret = true, focus = true, onDone = send)
                Note(error, Modifier.padding(top = 12.dp))
                Spacer(Modifier.height(24.dp))
                Primary("Sign in", Modifier.fillMaxWidth(), enabled = pass.isNotEmpty(), busy = busy, onClick = send)
            }
            is Auth.Blocked -> {
                Head("One more step", auth.why)
                Note(error)
                Primary("Try again", Modifier.fillMaxWidth(), busy = busy) { go { backend.signOut() } }
            }
        }
        Spacer(Modifier.height(32.dp))
    }
}

@Composable
private fun rememberSaveable(key: String, start: String = "") = androidx.compose.runtime.saveable.rememberSaveable(key = "login-$key") { mutableStateOf(start) }

@Composable
private fun Head(title: String, text: String) {
    T(title, Modifier.padding(top = 26.dp), 28.sp, 700, align = TextAlign.Center)
    T(text, Modifier.padding(top = 8.dp, bottom = 28.dp), 15.5.sp, color = LocalPal.current.muted, align = TextAlign.Center)
}
