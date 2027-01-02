package app.tele2drive

import android.content.Context
import android.os.Build
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import org.drinkless.tdlib.Client
import org.drinkless.tdlib.TdApi
import java.io.File
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

private const val INDEX_NAME = "teledisco-indice.json"
private const val MAIN_MARK = "#teledisco-v1"
private const val MAIN_ABOUT = "Tele2Drive storage. Do not delete the messages here. $MAIN_MARK"
private const val FOLDER_ABOUT = "Tele2Drive folder. Whatever you send here shows up in the folder on your computer. #teledisco-pasta"
private const val SERVER_ID = 1L shl 20

class TdBackend(context: Context) : Backend {
    private val root = File(context.filesDir, "td")
    private val vault = Vault(context)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    @Volatile private lateinit var client: Client

    override val auth = MutableStateFlow<Auth>(Auth.Loading)
    override val online = MutableStateFlow(true)
    override val me = MutableStateFlow("")
    override val folders = MutableStateFlow<List<Folder>?>(null)
    @Volatile override var maxFileSize = 2_000_000_000L; private set

    private class Chan(val chatId: Long, val superId: Long, @Volatile var title: String)
    private val groups = ConcurrentHashMap<Long, TdApi.Supergroup>()
    private val chans = ConcurrentHashMap<Long, Chan>()
    private val counts = ConcurrentHashMap<Long, Int>()
    private val lists = ConcurrentHashMap<Long, MutableStateFlow<List<DriveFile>?>>()
    private val raw = ConcurrentHashMap<Long, ConcurrentHashMap<Long, TdApi.Message>>()
    private val loading = ConcurrentHashMap<Long, Job>()
    private val sends = ConcurrentHashMap<Long, CompletableDeferred<Long>>()
    /** Sent before anyone was listening for it: temporary number to the real one, or to the error. */
    private val early = ConcurrentHashMap<Long, Any>()
    private val watchers = ConcurrentHashMap<Int, MutableSet<(TdApi.File) -> Unit>>()
    @Volatile private var mainChat = 0L
    @Volatile private var index = MacIndex.EMPTY
    @Volatile private var ready = false
    private var indexJob: Job? = null
    private val binFile = android.util.AtomicFile(File(context.filesDir, "bin.txt"))
    private val inBin = BinState().apply { runCatching { load(binFile.readFully().decodeToString()) } }
    private val binned = ConcurrentHashMap<String, DriveFile>()
    private var binJob: Job? = null
    private val binLock = kotlinx.coroutines.sync.Mutex()
    override val bin = MutableStateFlow<List<BinItem>?>(null)
    private var showJob: Job? = null

    init {
        runCatching { Client.execute(TdApi.SetLogVerbosityLevel(0)) }
        open()
    }

    private fun open() { client = Client.create(::onUpdate, null, null) }

    private suspend fun <T : TdApi.Object> ask(f: TdApi.Function<T>): T = suspendCancellableCoroutine { c ->
        client.send(f) { r ->
            if (!c.isActive) return@send
            if (r is TdApi.Error) c.resumeWithException(plain(r)) else @Suppress("UNCHECKED_CAST") c.resume(r as T)
        }
    }

    private fun plain(e: TdApi.Error): DriveError {
        val m = e.message.orEmpty()
        val wait = Regex("retry after (\\d+)", RegexOption.IGNORE_CASE).find(m)?.groupValues?.get(1)?.toInt() ?: 0
        return when {
            wait > 0 -> DriveError("Telegram asks to wait ${if (wait < 120) "$wait seconds" else "${wait / 60} minutes"}.", wait)
            "PHONE_NUMBER_INVALID" in m -> DriveError("Check the phone number.")
            "PHONE_NUMBER_BANNED" in m -> DriveError("Telegram has blocked this number.")
            "PHONE_CODE_INVALID" in m || "EMAIL_CODE_INVALID" in m || "CODE_INVALID" in m -> DriveError("That code isn't right.")
            "PHONE_CODE_EXPIRED" in m || "CODE_EXPIRED" in m -> DriveError("That code has expired. Get a new one.")
            "PASSWORD_HASH_INVALID" in m -> DriveError("That password isn't right.")
            "API_ID" in m -> DriveError("Telegram didn't accept this key. Check both values.")
            "NOT_ENOUGH_RIGHTS" in m || "CHAT_WRITE_FORBIDDEN" in m || "not found" in m.lowercase() -> DriveError("Telegram couldn't find this folder or file.")
            else -> DriveError(m.ifEmpty { "Telegram returned error ${e.code}." })
        }
    }

    // ---------- signing in ----------
    private fun onUpdate(u: TdApi.Object) {
        when (u) {
            is TdApi.UpdateAuthorizationState -> onAuth(u.authorizationState)
            is TdApi.UpdateConnectionState -> online.value = u.state is TdApi.ConnectionStateReady || u.state is TdApi.ConnectionStateUpdating
            is TdApi.UpdateOption -> Unit
            is TdApi.UpdateSupergroup -> { groups[u.supergroup.id] = u.supergroup; showSoon() }
            is TdApi.UpdateNewChat -> (u.chat.type as? TdApi.ChatTypeSupergroup)?.takeIf { it.isChannel }?.let {
                chans[u.chat.id] = Chan(u.chat.id, it.supergroupId, u.chat.title); showSoon()
            }
            is TdApi.UpdateChatTitle -> chans[u.chatId]?.let { it.title = u.title; showSoon() }
            is TdApi.UpdateNewMessage -> arrived(u.message)
            is TdApi.UpdateMessageSendSucceeded -> {
                raw[u.message.chatId]?.remove(u.oldMessageId)
                arrived(u.message)
                sends.remove(u.oldMessageId)?.complete(u.message.id) ?: early.put(u.oldMessageId, u.message.id)
            }
            is TdApi.UpdateMessageSendFailed -> {
                val w = plain(u.error).let { e -> (u.message.sendingState as? TdApi.MessageSendingStateFailed)?.retryAfter?.toInt()?.takeIf { it > 0 }?.let { DriveError(e.message!!, it) } ?: e }
                // A failed message would stay in the channel as a broken entry on this phone.
                client.send(TdApi.DeleteMessages(u.message.chatId, longArrayOf(u.message.id), true)) {}
                raw[u.message.chatId]?.remove(u.oldMessageId)
                sends.remove(u.oldMessageId)?.completeExceptionally(w) ?: early.put(u.oldMessageId, w)
            }
            is TdApi.UpdateMessageContent -> raw[u.chatId]?.get(u.messageId)?.let { it.content = u.newContent; show(u.chatId) }
            is TdApi.UpdateDeleteMessages -> if (u.isPermanent && !u.fromCache) {
                raw[u.chatId]?.let { m -> u.messageIds.forEach(m::remove); show(u.chatId) }
                keysOf(u.chatId, u.messageIds.toList()).filter(inBin::isIn).let { if (it.isNotEmpty()) { inBin.gone(it); binSoon() } }
                if (isFolder(u.chatId)) count(u.chatId)
            }
            is TdApi.UpdateFile -> watchers[u.file.id]?.forEach { it(u.file) }
        }
    }

    private fun onAuth(s: TdApi.AuthorizationState) {
        ready = s is TdApi.AuthorizationStateReady
        when (s) {
            is TdApi.AuthorizationStateWaitTdlibParameters -> {
                val key = vault.get("api")?.decodeToString()?.split(':')
                if (key == null || key.size != 2) auth.value = Auth.NeedKey
                else scope.launch { runCatching { parameters(key[0].toInt(), key[1]) }.onFailure { auth.value = Auth.Blocked(it.message ?: "Telegram couldn't start.") } }
            }
            is TdApi.AuthorizationStateWaitPhoneNumber -> auth.value = Auth.NeedPhone
            is TdApi.AuthorizationStateWaitCode -> auth.value = Auth.NeedCode(when (val t = s.codeInfo.type) {
                is TdApi.AuthenticationCodeTypeTelegramMessage -> "Telegram sent a code to your Telegram app."
                is TdApi.AuthenticationCodeTypeCall, is TdApi.AuthenticationCodeTypeMissedCall, is TdApi.AuthenticationCodeTypeFlashCall -> "Telegram will call you with the code."
                is TdApi.AuthenticationCodeTypeFragment -> "Get the code at ${t.url}."
                else -> "Telegram sent the code by text message."
            })
            is TdApi.AuthorizationStateWaitEmailCode -> auth.value = Auth.NeedCode("Telegram sent a code to ${s.codeInfo.emailAddressPattern}.", email = true)
            is TdApi.AuthorizationStateWaitPassword -> auth.value = Auth.NeedPassword(s.passwordHint.orEmpty())
            is TdApi.AuthorizationStateWaitRegistration -> auth.value = Auth.Blocked("This number has no Telegram account yet. Create one in the Telegram app first.")
            is TdApi.AuthorizationStateWaitEmailAddress, is TdApi.AuthorizationStateWaitPremiumPurchase -> auth.value = Auth.Blocked("Telegram wants an extra step for this number. Sign in to the Telegram app once, then try again here.")
            is TdApi.AuthorizationStateReady -> { auth.value = Auth.Ready; scope.launch { afterSignIn() } }
            is TdApi.AuthorizationStateClosed -> { forget(); open() }
            else -> auth.value = Auth.Loading
        }
    }

    private suspend fun parameters(id: Int, hash: String) {
        ask(TdApi.SetTdlibParameters().apply {
            databaseDirectory = File(root, "db").path; filesDirectory = File(root, "files").path; databaseEncryptionKey = vault.databaseKey()
            useFileDatabase = true; useChatInfoDatabase = true; useMessageDatabase = true; useSecretChats = false
            apiId = id; apiHash = hash; systemLanguageCode = Locale.getDefault().language.ifEmpty { "en" }
            deviceModel = "${Build.MANUFACTURER} ${Build.MODEL}"; systemVersion = "Android ${Build.VERSION.RELEASE}"; applicationVersion = BuildConfig.VERSION_NAME
        })
    }

    override suspend fun useKey(id: Int, hash: String) { parameters(id, hash); vault.put("api", "$id:$hash".encodeToByteArray()) }

    override suspend fun sendPhone(phone: String) {
        try { ask(TdApi.SetAuthenticationPhoneNumber(phone, null)) } catch (e: DriveError) {
            if ("this key" in e.message!!) { vault.put("api", null); ask(TdApi.Close()) }
            throw e
        }
    }

    override suspend fun sendCode(code: String) {
        if ((auth.value as? Auth.NeedCode)?.email == true) ask(TdApi.CheckAuthenticationEmailCode(TdApi.EmailAddressAuthenticationCode(code))) else ask(TdApi.CheckAuthenticationCode(code))
    }
    override suspend fun resendCode() { ask(TdApi.ResendAuthenticationCode(TdApi.ResendCodeReasonUserRequest())) }
    override suspend fun sendPassword(password: String) { ask(TdApi.CheckAuthenticationPassword(password)) }
    override suspend fun signOut() { if (ready) ask(TdApi.LogOut()) else ask(TdApi.Close()) }

    private fun forget() {
        groups.clear(); chans.clear(); counts.clear(); raw.clear(); lists.values.forEach { it.value = null }; lists.clear()
        loading.values.forEach { it.cancel() }; loading.clear()
        sends.values.forEach { it.completeExceptionally(DriveError("You signed out.")) }; sends.clear()
        folders.value = null; me.value = ""; mainChat = 0; index = MacIndex.EMPTY
        inBin.clear(); binned.clear(); bin.value = null; binFile.delete()
    }

    private suspend fun afterSignIn() {
        runCatching {
            val u = ask(TdApi.GetMe())
            me.value = listOf(u.firstName, u.lastName).filter { !it.isNullOrBlank() }.joinToString(" ")
            maxFileSize = if (u.isPremium) 4_000_000_000L else 2_000_000_000L
        }
        runCatching { ask(TdApi.SetOption("use_storage_optimizer", TdApi.OptionValueBoolean(true))) }
        for (list in listOf(TdApi.ChatListMain(), TdApi.ChatListArchive())) {
            while (ready) if (runCatching { ask(TdApi.LoadChats(list, 100)) }.isFailure) break // fails with "not found" at the end
        }
        if (!ready) return
        findMain()
        loadIndex()
        runCatching { readBin() }
        if (folders.value == null) folders.value = emptyList()
        showFolders()
        folders.value.orEmpty().forEach { count(it.id) }
        showBin()
        runCatching { emptyDue() }
    }

    // ---------- folders: private channels the person created, as on the Mac ----------
    private fun mine(c: Chan): Boolean {
        val g = groups[c.superId] ?: return false
        return g.isChannel && g.status is TdApi.ChatMemberStatusCreator && g.usernames?.activeUsernames.isNullOrEmpty() && g.usernames?.editableUsername.isNullOrEmpty()
    }
    private fun isFolder(chatId: Long) = chans[chatId]?.let { mine(it) && it.chatId != mainChat && !inBin.isIn("c${it.superId}:*") && !hidden(it.superId) } == true
    /** Taken out of the drive on the Mac. A list from before the folder was put back here doesn't count. */
    private fun hidden(id: Long) = id in index.hidden && inBin.get("c$id:*").let { it == null || it.on || it.ev <= (index.folderNotes[id] ?: 0) }

    private suspend fun findMain() {
        chans.values.filter { it.title == "Tele2Drive" && mine(it) }.forEach { c ->
            val about = runCatching { ask(TdApi.GetSupergroupFullInfo(c.superId)).description }.getOrNull().orEmpty()
            if (MAIN_MARK in about) mainChat = c.chatId
        }
    }

    private fun showSoon() {
        if (folders.value == null) return
        synchronized(this) { if (showJob?.isActive == true) return; showJob = scope.launch { delay(250); showFolders() } }
    }
    private fun showFolders() { folders.value = chans.values.filter { isFolder(it.chatId) }.map { Folder(it.chatId, it.title, counts[it.chatId]?.let { n -> (n - inBin.count(it.superId)).coerceAtLeast(0) }) }.sortedBy { it.title.lowercase() } }

    private fun count(chatId: Long) = scope.launch {
        runCatching {
            counts[chatId] = listOf(TdApi.SearchMessagesFilterDocument(), TdApi.SearchMessagesFilterPhotoAndVideo(), TdApi.SearchMessagesFilterAudio())
                .sumOf { ask(TdApi.GetChatMessageCount(chatId, null, it, false)).count }
            showSoon(); if (!isFolder(chatId)) binSoon()
        }
    }

    override suspend fun newFolder(title: String): Folder {
        val c = ask(TdApi.CreateNewSupergroupChat(title, false, true, FOLDER_ABOUT, null, 0, false))
        counts[c.id] = 0
        chans[c.id] = Chan(c.id, (c.type as TdApi.ChatTypeSupergroup).supergroupId, c.title)
        showFolders()
        return Folder(c.id, c.title, 0)
    }

    override suspend fun renameFolder(folderId: Long, title: String) {
        ask(TdApi.SetChatTitle(folderId, title)); chans[folderId]?.title = title; showFolders()
    }

    override suspend fun deleteFolder(folderId: Long): List<String> {
        if (!isFolder(folderId)) throw DriveError("This folder is no longer in the drive.") // only ever a private channel this person created
        val k = listOf("c${chans.getValue(folderId).superId}:*")
        note(BinNote(true, k)); return k
    }

    // ---------- the Mac's list of names and subfolders ----------
    private suspend fun loadIndex() {
        if (mainChat == 0L) return
        runCatching {
            val found = ask(TdApi.SearchChatMessages(mainChat, null, INDEX_NAME, null, 0, 0, 20, TdApi.SearchMessagesFilterDocument())).messages +
                ask(TdApi.GetChatHistory(mainChat, 0, 0, 20, false)).messages
            val doc = found.filterNotNull().filter { (it.content as? TdApi.MessageDocument)?.document?.fileName == INDEX_NAME }.maxByOrNull { it.id } ?: return
            val f = fetch((doc.content as TdApi.MessageDocument).document.document.id, 20)
            index = withContext(Dispatchers.IO) { f.reader().buffered().use(MacIndex::parse) }
            runCatching { ask(TdApi.DeleteFile((doc.content as TdApi.MessageDocument).document.document.id)) }
            raw.keys.forEach(::show); showSoon(); binned.clear(); binSoon()
        }
    }

    // ---------- files ----------
    override fun files(folderId: Long): StateFlow<List<DriveFile>?> {
        val flow = lists.getOrPut(folderId) { MutableStateFlow(null) }
        if (raw[folderId] == null && ready) scope.launch { runCatching { reload(folderId) } }
        return flow
    }

    override suspend fun reload(folderId: Long) {
        val job = synchronized(this) {
            loading[folderId]?.takeIf { it.isActive } ?: scope.launch {
                val seen = HashSet<Long>()
                val map = raw.getOrPut(folderId) { ConcurrentHashMap() }
                var from = 0L
                while (true) {
                    val page = ask(TdApi.GetChatHistory(folderId, from, 0, 100, false)).messages.filterNotNull()
                    if (page.isEmpty()) break
                    page.forEach { map[it.id] = it; seen += it.id }
                    from = page.minOf { it.id }
                    show(folderId)
                }
                map.keys.filter { it !in seen && it < (seen.maxOrNull() ?: Long.MAX_VALUE) }.forEach(map::remove)
                show(folderId)
            }.also { loading[folderId] = it }
        }
        job.join()
    }

    override suspend fun sync(folderId: Long?) {
        if (!ready || !online.value) throw DriveError("No connection to Telegram right now.")
        kotlinx.coroutines.withTimeoutOrNull(60_000) {
            if (mainChat == 0L) findMain()
            loadIndex()
            runCatching { readBin() }.onSuccess { runCatching { emptyDue() } }
            if (folderId != null) reload(folderId)
            chans.values.filter { isFolder(it.chatId) }.map { count(it.chatId) }.forEach { it.join() }
            showFolders(); showBin()
        } ?: throw DriveError("Telegram is slow to answer. Try again in a moment.")
    }

    private fun arrived(m: TdApi.Message) {
        raw[m.chatId]?.let { it[m.id] = m; show(m.chatId) }
        if (m.chatId == mainChat && (m.content as? TdApi.MessageDocument)?.document?.fileName == INDEX_NAME && m.sendingState == null)
            synchronized(this) { indexJob?.cancel(); indexJob = scope.launch { delay(1500); loadIndex() } }
        if (m.chatId == mainChat && m.sendingState == null) learn(listOf(m))
        if (m.sendingState == null && isFolder(m.chatId)) count(m.chatId)
    }

    private fun show(chatId: Long) {
        val m = raw[chatId] ?: return
        lists.getOrPut(chatId) { MutableStateFlow(null) }.value = m.values.asSequence().filter { it.sendingState == null && !isBinned(chatId, it.id) }.mapNotNull(::toFile).sortedWith(compareByDescending<DriveFile> { it.date }.thenByDescending { it.msgId }).toList()
    }

    private fun toFile(m: TdApi.Message): DriveFile? {
        val c = m.content
        val caption: String
        var f = when (c) {
            is TdApi.MessageDocument -> c.document.let { d -> caption = c.caption.text; DriveFile(m.chatId, m.id, d.fileName, "", d.document.size, mimeOf(d.fileName, d.mimeType), m.date, d.document.id, jpeg(d.thumbnail), d.minithumbnail?.data) }
            is TdApi.MessageVideo -> c.video.let { d -> caption = c.caption.text; DriveFile(m.chatId, m.id, d.fileName.ifEmpty { "video_${m.id / SERVER_ID}.mp4" }, "", d.video.size, d.mimeType.ifEmpty { "video/mp4" }, m.date, d.video.id, jpeg(d.thumbnail), d.minithumbnail?.data, d.duration) }
            is TdApi.MessageAnimation -> c.animation.let { d -> caption = c.caption.text; DriveFile(m.chatId, m.id, d.fileName.ifEmpty { "gif_${m.id / SERVER_ID}.mp4" }, "", d.animation.size, d.mimeType.ifEmpty { "video/mp4" }, m.date, d.animation.id, jpeg(d.thumbnail), d.minithumbnail?.data, d.duration) }
            is TdApi.MessageAudio -> c.audio.let { d -> caption = c.caption.text; DriveFile(m.chatId, m.id, d.fileName.ifEmpty { "${d.title.ifEmpty { "audio_${m.id / SERVER_ID}" }}.mp3" }, "", d.audio.size, d.mimeType.ifEmpty { "audio/mpeg" }, m.date, d.audio.id, jpeg(d.albumCoverThumbnail), d.albumCoverMinithumbnail?.data, d.duration) }
            is TdApi.MessagePhoto -> {
                caption = c.caption.text
                val big = c.photo.sizes.maxByOrNull { it.width * it.height } ?: return null
                val small = c.photo.sizes.filter { it.width >= 300 }.minByOrNull { it.width } ?: big
                DriveFile(m.chatId, m.id, "photo_${m.id / SERVER_ID}.jpg", "", big.photo.size, "image/jpeg", m.date, big.photo.id, small.photo.id, c.photo.minithumbnail?.data)
            }
            else -> return null
        }
        val place = index.places["${chans[m.chatId]?.superId}:${m.id / SERVER_ID}"]
        when {
            place != null -> { if (!place.main) return null; f = f.copy(name = place.name, dir = place.dir, macOnly = place.macOnly, mime = mimeOf(place.name, f.mime)) }
            caption.startsWith("🔒 ") -> f = f.copy(macOnly = true)
            caption.startsWith("📁 ") -> {
                val part = Regex(" \\(part[e]? (\\d+)(/\\d+)?\\)$").find(caption)
                if (part != null && part.groupValues[1] != "1") return null
                val seg = caption.removePrefix("📁 ").substringBefore('\n').let { if (part != null) it.removeSuffix(part.value) else it }.trim().trim('/').split('/')
                if (seg.size > 1) f = f.copy(name = seg.last(), dir = seg.subList(1, seg.size - 1).joinToString("/"), macOnly = part != null)
            }
        }
        return f
    }
    private fun jpeg(t: TdApi.Thumbnail?) = t?.takeIf { it.format is TdApi.ThumbnailFormatJpeg || it.format is TdApi.ThumbnailFormatPng || it.format is TdApi.ThumbnailFormatWebp }?.file?.id ?: 0

    // ---------- the Bin ----------
    private fun keysOf(chatId: Long, ids: List<Long>) = chans[chatId]?.superId?.let { s -> ids.map { "c$s:${it / SERVER_ID}" } }.orEmpty()
    private fun isBinned(chatId: Long, msgId: Long) = keysOf(chatId, listOf(msgId)).any(inBin::isIn)
    private fun chanOf(key: String): Chan? { val id = key.drop(1).substringBefore(':').toLongOrNull(); return chans.values.firstOrNull { it.superId == id && it.chatId != mainChat && mine(it) } }
    private fun keepBin() { runCatching { binFile.startWrite().let { o -> try { o.write(inBin.save().encodeToByteArray()); binFile.finishWrite(o) } catch (e: Exception) { binFile.failWrite(o) } } } }
    /** Telegram's clock, so a wrong clock on the phone never empties the Bin too early. */
    private suspend fun serverTime() = (ask(TdApi.GetOption("unix_time")) as? TdApi.OptionValueInteger)?.value?.takeIf { it > 1_600_000_000 } ?: throw DriveError("No connection to Telegram right now.")

    private fun learn(l: List<TdApi.Message>) {
        var new = false
        l.sortedBy { it.id }.forEach { m -> (m.content as? TdApi.MessageText)?.let { BinNote.parse(it.text.text) }?.let { if (inBin.apply(it, m.id / SERVER_ID, m.date.toLong())) new = true } }
        if (new) { keepBin(); raw.keys.forEach(::show); if (folders.value != null) showFolders(); binSoon() }
    }

    /** Reads the notes written since last time, by the Mac too. */
    private suspend fun readBin() {
        if (mainChat == 0L) return
        val got = ArrayList<TdApi.Message>(); val since = inBin.read; var top = since
        if (since == 0L) {
            var from = 0L
            while (true) { val p = ask(TdApi.SearchChatMessages(mainChat, null, BIN_MARK, null, from, 0, 100, TdApi.SearchMessagesFilterEmpty())); got += p.messages.filterNotNull(); from = p.nextFromMessageId; if (from == 0L) break }
        }
        var from = 0L; var n = 0
        while (true) {
            val page = ask(TdApi.GetChatHistory(mainChat, from, 0, 100, false)).messages.filterNotNull()
            if (page.isEmpty()) break
            got += page; n += page.size; top = maxOf(top, page.maxOf { if (it.sendingState == null) it.id / SERVER_ID else 0 }); from = page.minOf { it.id }
            if (from / SERVER_ID <= since || since == 0L && n >= 200) break
        }
        learn(got.filter { it.sendingState == null })
        if (top > since) { inBin.read = top; keepBin() }
    }

    /** Writes a note and waits until Telegram has it. [arrived] has taken it in by then. */
    private suspend fun note(n: BinNote) = withContext(NonCancellable) {
        if (!ready || !online.value) throw DriveError("No connection to Telegram right now.")
        if (mainChat == 0L) mainFor()
        for (t in n.texts()) {
            val m = ask(TdApi.SendMessage().apply { chatId = mainChat; options = TdApi.MessageSendOptions().apply { disableNotification = true; fromBackground = true }; inputMessageContent = TdApi.InputMessageText(TdApi.FormattedText(t, emptyArray()), TdApi.LinkPreviewOptions().apply { isDisabled = true }, false) })
            sends.getOrPut(m.id) { CompletableDeferred() }
            kotlinx.coroutines.withTimeoutOrNull(60_000) { follow(m) {} } ?: throw DriveError("Telegram is slow to answer. Try again in a moment.")
        }
    }
    /** The main channel holds the Mac's list and these notes. Without a Mac so far, the phone makes it. */
    private suspend fun mainFor() {
        findMain()
        if (mainChat != 0L) return
        for (c in chans.values.filter { it.title == "Tele2Drive" && mine(it) }) ask(TdApi.GetSupergroupFullInfo(c.superId)) // can't be read right now: then don't make a second one
        val c = ask(TdApi.CreateNewSupergroupChat("Tele2Drive", false, true, MAIN_ABOUT, null, 0, false))
        chans[c.id] = Chan(c.id, (c.type as TdApi.ChatTypeSupergroup).supergroupId, c.title); mainChat = c.id; showFolders()
    }

    private fun binSoon() = synchronized(this) { binJob?.cancel(); binJob = scope.launch { delay(200); runCatching { showBin() } } }
    private suspend fun showBin() {
        if (!ready) return
        val inside = inBin.inside()
        binned.keys.filter { it !in inside }.forEach(binned::remove)
        val gone = ArrayList<String>()
        inside.keys.filter { !it.endsWith("*") && !binned.containsKey(it) }.groupBy(::chanOf).forEach { (c, keys) ->
            if (c != null) keys.chunked(100).forEach { l ->
                val m = ask(TdApi.GetMessages(c.chatId, l.map { it.substringAfter(':').toLong() * SERVER_ID }.toLongArray())).messages
                l.forEachIndexed { i, k -> val x = m.getOrNull(i); if (x == null) gone += k else toFile(x)?.let { binned[k] = it } }
            }
        }
        if (gone.isNotEmpty()) { inBin.gone(gone); keepBin(); showSoon() }
        bin.value = binItems(inBin.inside(), binned, serverTime(), { id -> chanOf("c$id:*")?.title }, { id -> chanOf("c$id:*")?.let { c -> counts[c.chatId]?.minus(inBin.count(id)) ?: 0.also { count(c.chatId) } } ?: 0 })
    }

    override suspend fun delete(files: List<DriveFile>, dirs: List<String>): List<String> {
        val left = files.toMutableSet(); val all = ArrayList<String>()
        for (d in dirs.sortedBy { it.length }) {
            val l = left.filter { it.dir == d || it.dir.startsWith("$d/") }; if (l.isEmpty()) continue
            left -= l.toSet()
            val k = l.groupBy { it.chatId }.flatMap { (c, x) -> keysOf(c, x.map { it.msgId }) }
            note(BinNote(true, k, java.util.UUID.randomUUID().toString().take(8), d)); all += k
        }
        val k = left.groupBy { it.chatId }.flatMap { (c, x) -> keysOf(c, x.map { it.msgId }) }
        if (k.isNotEmpty()) { note(BinNote(true, k)); all += k }
        return all
    }

    override suspend fun putBack(keys: List<String>) { keys.filter(inBin::isIn).let { if (it.isEmpty()) throw DriveError("This is no longer in the Bin."); note(BinNote(false, it)) }; showBin() }

    override suspend fun deleteNow(keys: List<String>) = binLock.lock().let { try {
        for (k in keys.filter { it.endsWith(":*") && inBin.isIn(it) }) chanOf(k)?.let { c -> // only ever a private channel this person created
            ask(TdApi.DeleteChat(c.chatId)); inBin.goneChannel(c.superId)
            chans.remove(c.chatId); raw.remove(c.chatId); counts.remove(c.chatId); lists[c.chatId]?.value = emptyList()
        }
        keys.filter { !it.endsWith(":*") && inBin.isIn(it) }.groupBy(::chanOf).forEach { (c, l) -> if (c != null) {
            erase(c.chatId, l.map { it.substringAfter(':').toLong() * SERVER_ID }); inBin.gone(l)
        } }
    } finally { binLock.unlock(); keepBin(); showFolders(); showBin() } }

    private suspend fun emptyDue() {
        val now = serverTime(); inBin.tidy(now)
        inBin.due(now).let { if (it.isNotEmpty()) deleteNow(it) }
    }

    private suspend fun erase(chat: Long, ids: List<Long>) = ids.chunked(100).forEach { l -> ask(TdApi.DeleteMessages(chat, l.toLongArray(), true)); raw[chat]?.let { m -> l.forEach(m::remove); show(chat) } }

    private fun fileIn(c: TdApi.MessageContent): TdApi.File? = when (c) { is TdApi.MessageDocument -> c.document.document; is TdApi.MessageVideo -> c.video.video; is TdApi.MessageAnimation -> c.animation.animation; is TdApi.MessageAudio -> c.audio.audio; is TdApi.MessagePhoto -> c.photo.sizes.maxByOrNull { it.width * it.height }?.photo; else -> null }
    /** The name Telegram itself keeps with the file; without one it has to go into the note. */
    private fun ownName(c: TdApi.MessageContent) = when (c) { is TdApi.MessageDocument -> c.document.fileName; is TdApi.MessageVideo -> c.video.fileName; is TdApi.MessageAnimation -> c.animation.fileName; is TdApi.MessageAudio -> c.audio.fileName; else -> "" }
    private fun note(c: TdApi.MessageContent) = when (c) { is TdApi.MessageDocument -> c.caption; is TdApi.MessageVideo -> c.caption; is TdApi.MessageAnimation -> c.caption; is TdApi.MessageAudio -> c.caption; is TdApi.MessagePhoto -> c.caption; else -> null }?.text.orEmpty()

    private class Move(val file: DriveFile, val note: String?, val oldNote: Boolean)

    override suspend fun copy(list: List<Pair<DriveFile, Spot>>, to: Long, move: Boolean, done: (DriveFile, Long) -> Unit) {
        val title = chans[to]?.title ?: throw DriveError("This folder is no longer in the drive.")
        val all = list.filter { !it.first.macOnly }.sortedBy { it.first.msgId }.map { (f, s) ->
            val c = (raw[f.chatId]?.get(f.msgId) ?: ask(TdApi.GetMessage(f.chatId, f.msgId))).content
            Move(f, if (s.dir.isEmpty() && s.name == ownName(c)) null else "📁 /${join(title, s.dir, s.name)}\n$PHONE_MARK", note(c).startsWith("📁 "))
        }
        // Files that need no note go a hundred at a time, the others one by one.
        val steps = all.filter { it.note == null }.groupBy { it.file.chatId to it.oldNote }.values.flatMap { it.chunked(100) } + all.filter { it.note != null }.map { listOf(it) }
        var failed = 0; var why: DriveError? = null
        for (step in steps) {
            var rest = step; var waited = 0
            while (rest.isNotEmpty()) {
                kotlinx.coroutines.currentCoroutineContext().ensureActive()
                var pause = 0
                // Once asked for, a step is seen through to its end, so "Stop" never leaves half of it behind.
                rest = withContext(NonCancellable) {
                    val got = try { copyStep(rest, to) } catch (e: DriveError) { rest.map { it to Result.failure(e) } }
                    val good = got.mapNotNull { (m, r) -> r.getOrNull()?.let { m.file to it } }
                    if (move) good.groupBy({ it.first.chatId }, { it.first.msgId }).forEach { (c, ids) -> erase(c, ids) } // the file lives on as its copy
                    good.forEach { (f, id) -> done(f, id) }
                    val bad = got.filter { it.second.isFailure }
                    pause = bad.maxOfOrNull { (it.second.exceptionOrNull() as? DriveError)?.retryAfter ?: 0 } ?: 0
                    if (bad.isNotEmpty() && (pause == 0 || waited + pause > 900)) { failed += bad.size; why = bad[0].second.exceptionOrNull() as? DriveError; emptyList() } else bad.map { it.first }
                }
                if (rest.isNotEmpty()) { waited += pause; delay(pause * 1000L + 500) }
            }
        }
        if (failed > 0) throw DriveError(if (all.size == 1) why?.message ?: "That didn't work. Try again." else "${if (failed == 1) "1 file" else "$failed files"} couldn't be ${if (move) "moved" else "copied"}. ${why?.message.orEmpty()}".trim())
    }

    private suspend fun copyStep(step: List<Move>, to: Long): List<Pair<Move, Result<Long>>> {
        val how = TdApi.MessageSendOptions().apply { disableNotification = true; fromBackground = true }
        val first = step[0]
        val sent: List<TdApi.Message?> = if (first.note != null) listOf(ask(TdApi.SendMessage().apply {
            chatId = to; options = how
            inputMessageContent = TdApi.InputMessageForwarded().apply { fromChatId = first.file.chatId; messageId = first.file.msgId; copyOptions = TdApi.MessageCopyOptions(true, true, TdApi.FormattedText(first.note, emptyArray()), false) }
        })) else ask(TdApi.ForwardMessages(to, null, first.file.chatId, step.map { it.file.msgId }.toLongArray(), how, true, first.oldNote)).messages.toList()
        sent.forEach { m -> if (m != null) sends.getOrPut(m.id) { CompletableDeferred() } }
        return step.mapIndexed { i, s -> s to try {
            val id = kotlinx.coroutines.withTimeoutOrNull(120_000) { follow(sent.getOrNull(i) ?: throw DriveError("Telegram couldn't copy this file.")) {} } ?: throw DriveError("Telegram is slow to answer. Try again in a moment.")
            // The original is only let go for a copy that really holds the same file.
            val size = fileIn(ask(TdApi.GetMessage(to, id)).content)?.size
            if (size != s.file.size) throw DriveError("The copy isn't complete.")
            Result.success(id)
        } catch (e: DriveError) { Result.failure(e) } }
    }

    private suspend fun <T> watching(fileId: Int, seen: (TdApi.File) -> Unit, work: suspend () -> T): T {
        val set = watchers.getOrPut(fileId) { ConcurrentHashMap.newKeySet() }
        set += seen
        try { return work() } finally { set -= seen }
    }

    override suspend fun fetch(fileId: Int, priority: Int, onProgress: (Long) -> Unit): File = watching(fileId, { onProgress(it.local.downloadedSize) }) {
        try {
            val f = ask(TdApi.DownloadFile(fileId, priority, 0, 0, true))
            if (!f.local.isDownloadingCompleted) throw DriveError("The download stopped. Try again.")
            File(f.local.path)
        } catch (e: CancellationException) { client.send(TdApi.CancelDownloadFile(fileId, false)) {}; throw e }
    }

    override suspend fun fetchRange(fileId: Int, offset: Long, length: Long): File {
        val f = ask(TdApi.DownloadFile(fileId, 32, offset, length, true))
        return File(f.local.path)
    }

    // ---------- sending ----------
    override suspend fun send(what: ToSend, onProgress: (Long) -> Unit): Long {
        val m = ask(TdApi.SendMessage().apply {
            chatId = what.chatId
            options = TdApi.MessageSendOptions().apply { disableNotification = true; fromBackground = true }
            inputMessageContent = TdApi.InputMessageDocument().apply {
                // Always as a file: Telegram never shrinks it.
                document = TdApi.InputDocument().apply {
                    document = TdApi.InputFileLocal(what.file.path); disableContentTypeDetection = true
                    thumbnail = what.thumb?.let { TdApi.InputThumbnail(TdApi.InputFileLocal(it.path), 0, 0) }
                }
                caption = TdApi.FormattedText(what.caption, emptyArray())
            }
        })
        return follow(m, onProgress)
    }

    override suspend fun await(chatId: Long, msgId: Long, onProgress: (Long) -> Unit): Long {
        val m = ask(TdApi.GetMessage(chatId, msgId))
        return if (m.sendingState == null) m.id else follow(m, onProgress)
    }

    private suspend fun follow(m: TdApi.Message, onProgress: (Long) -> Unit): Long {
        val done = sends.getOrPut(m.id) { CompletableDeferred() }
        // It may have finished between the answer and the line above.
        when (val r = early.remove(m.id)) { is Long -> done.complete(r); is DriveError -> done.completeExceptionally(r) }
        val fileId = (m.content as? TdApi.MessageDocument)?.document?.document?.id ?: 0
        try {
            return watching(fileId, { onProgress(it.remote.uploadedSize) }) {
                val check = scope.launch {
                    while (true) { // safety net for a missed update
                        delay(20_000)
                        val now = try { ask(TdApi.GetMessage(m.chatId, m.id)) } catch (_: DriveError) { null }
                        if (now == null && !done.isCompleted) {
                            delay(3000)
                            if (!done.isCompleted) done.completeExceptionally(DriveError("The upload was interrupted."))
                        }
                    }
                }
                try { done.await() } finally { check.cancel() }
            }
        } catch (e: CancellationException) {
            withContext(NonCancellable) { sends -= m.id; runCatching { ask(TdApi.DeleteMessages(m.chatId, longArrayOf(m.id), true)) } }
            throw e
        }
    }

    override suspend fun find(chatId: Long, name: String, size: Long, since: Long, notThese: Set<Long>): Found {
        var from = 0L
        var pending: Found = Found.No
        while (true) {
            val page = ask(TdApi.GetChatHistory(chatId, from, 0, 100, false)).messages.filterNotNull()
            if (page.isEmpty()) return pending
            for (m in page) {
                if (m.date < since / 1000 - 120) return pending
                val d = (m.content as? TdApi.MessageDocument)?.document ?: continue
                if (m.id in notThese || sends.containsKey(m.id) || d.document.size.let { if (it == 0L) d.document.expectedSize else it } != size || d.fileName.take(20) != name.take(20)) continue
                if (m.sendingState == null) return Found.Done(m.id)
                if (m.sendingState is TdApi.MessageSendingStatePending) pending = Found.Pending(m.id)
            }
            from = page.minOf { it.id }
        }
    }

    override suspend fun isStored(chatId: Long, msgId: Long, size: Long): Boolean {
        if (isBinned(chatId, msgId) || chans[chatId]?.let { inBin.isIn("c${it.superId}:*") } == true) return false // it may be gone soon
        val m = try { ask(TdApi.GetMessage(chatId, msgId)) } catch (_: DriveError) { return false }
        val f = (m.content as? TdApi.MessageDocument)?.document?.document ?: return false
        return m.sendingState == null && f.size == size && !f.remote.id.isNullOrEmpty()
    }

    override suspend fun clearCache() { ask(TdApi.OptimizeStorage(0, 0, 0, 0, null, null, null, false, 0)) }
    override suspend fun cacheSize(): Long = withContext(Dispatchers.IO) { File(root, "files").walkBottomUp().filter { it.isFile }.sumOf { it.length() } }
}

private val MIMES = mapOf("jpg" to "image/jpeg", "jpeg" to "image/jpeg", "png" to "image/png", "webp" to "image/webp", "gif" to "image/gif", "heic" to "image/heic", "heif" to "image/heif", "avif" to "image/avif",
    "mp4" to "video/mp4", "mov" to "video/quicktime", "mkv" to "video/x-matroska", "webm" to "video/webm", "3gp" to "video/3gpp", "m4v" to "video/mp4",
    "mp3" to "audio/mpeg", "m4a" to "audio/mp4", "wav" to "audio/wav", "flac" to "audio/flac", "ogg" to "audio/ogg", "pdf" to "application/pdf")
fun mimeOf(name: String, given: String?): String = MIMES[name.substringAfterLast('.', "").lowercase()] ?: given?.ifEmpty { null } ?: "application/octet-stream"
