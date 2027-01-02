package app.tele2drive

/**
 * The Bin, as the Mac app keeps it (src/lixeira.js there): deleted files stay in Telegram, and small notes in the main
 * channel say what went in and what came out. The newest note about a file decides, whoever wrote it.
 * Keys are "c<channel>:<message>" for a file and "c<channel>:*" for a whole folder, with Telegram's own numbers.
 */
const val BIN_DAYS = 30
const val BIN_MARK = "#t2dbin1"
private const val BIN_TITLE = "🗑 Tele2Drive Bin. Please keep this message."
private const val PER_NOTE = 300

data class BinNote(val into: Boolean, val keys: List<String>, val lot: String = "", val group: String = "") {
    fun texts() = keys.chunked(PER_NOTE).map { part ->
        (listOf(BIN_TITLE, "$BIN_MARK ${if (into) "in" else "out"}") + (if (lot.isNotEmpty() && group.isNotEmpty()) listOf("g $lot ${group.replace(Regex("\\s+"), " ").take(200)}") else emptyList()) +
            part.groupBy({ it.drop(1).substringBefore(':') }, { it.substringAfter(':') }).map { (c, m) -> "$c ${m.joinToString(" ")}" }).joinToString("\n")
    }

    companion object {
        private val GROUP = Regex("^g (\\S+) (.+)$"); private val LINE = Regex("^(\\d+) ([\\d* ]+)$")
        fun parse(text: String): BinNote? {
            val l = text.lines().map { it.trim() }
            val i = l.indexOfFirst { it.startsWith("$BIN_MARK ") }
            if (i < 0) return null
            val into = when (l[i].removePrefix("$BIN_MARK ")) { "in" -> true; "out" -> false; else -> return null }
            var lot = ""; var group = ""; val keys = ArrayList<String>()
            for (x in l.drop(i + 1)) {
                GROUP.find(x)?.let { lot = it.groupValues[1]; group = it.groupValues[2] } ?: LINE.find(x)?.let { m -> m.groupValues[2].split(' ').forEach { n -> if (n == "*" || n.isNotEmpty() && n.all(Char::isDigit)) keys += "c${m.groupValues[1]}:$n" } }
            }
            return if (keys.isEmpty()) null else BinNote(into, keys, lot, group)
        }
    }
}

/** What this phone knows about the Bin. [at] is Telegram's time of the note, in seconds. */
class BinState {
    data class Entry(val on: Boolean, val ev: Long, val at: Long, val lot: String, val group: String)
    private val map = HashMap<String, Entry>()
    /** Everything in the main channel up to this message has been read. */
    var read = 0L

    @Synchronized fun isIn(key: String) = map[key]?.on == true
    @Synchronized fun get(key: String) = map[key]
    @Synchronized fun inside(): Map<String, Entry> = map.filterValues { it.on }
    @Synchronized fun count(channel: Long): Int { val p = "c$channel:"; return map.count { (k, e) -> e.on && k.startsWith(p) && !k.endsWith("*") } }
    @Synchronized fun apply(n: BinNote, ev: Long, at: Long): Boolean {
        var changed = false
        for (k in n.keys) if ((map[k]?.ev ?: 0) < ev) { map[k] = Entry(n.into, ev, at, if (n.into) n.lot else "", if (n.into) n.group else ""); changed = true }
        return changed
    }
    /** Deleted for good. */
    @Synchronized fun gone(keys: Collection<String>) { keys.forEach { k -> map[k]?.let { map[k] = it.copy(on = false) } } }
    @Synchronized fun goneChannel(channel: Long) = gone(map.keys.filter { it.startsWith("c$channel:") })
    /** What has been here for 30 days. [now] must be Telegram's clock. */
    @Synchronized fun due(now: Long) = map.filterValues { it.on && it.at > 0 && now - it.at > BIN_DAYS * 86_400L }.keys.toList()
    @Synchronized fun tidy(now: Long) { map.entries.removeAll { !it.value.on && now - it.value.at > 60 * 86_400L } }
    @Synchronized fun clear() { map.clear(); read = 0 }

    @Synchronized fun save() = buildString { append(read).append('\n'); map.forEach { (k, e) -> append("$k\t${if (e.on) 1 else 0}\t${e.ev}\t${e.at}\t${e.lot}\t${e.group.replace('\t', ' ')}\n") } }
    @Synchronized fun load(text: String) {
        clear()
        val l = text.lines(); read = l.firstOrNull()?.toLongOrNull() ?: return
        l.drop(1).forEach { x -> val p = x.split('\t'); if (p.size == 6) map[p[0]] = Entry(p[1] == "1", p[2].toLongOrNull() ?: 0, p[3].toLongOrNull() ?: 0, p[4], p[5]) }
    }
}

/** One thing in the Bin. A folder is one thing, however many files it holds. */
data class BinItem(val id: String, val keys: List<String>, val name: String, val from: String, val file: DriveFile?, val count: Int, val bytes: Long, val days: Int, val at: Long)

/** Days left, never more than 30. */
fun daysLeft(at: Long, now: Long) = ((at + BIN_DAYS * 86_400L - now + 86_399) / 86_400).toInt().coerceIn(0, BIN_DAYS)

/** Joins what was deleted together as one folder. [title] is the name of a channel's folder, null when it is not on this account. */
fun binItems(inside: Map<String, BinState.Entry>, files: Map<String, DriveFile>, now: Long, title: (Long) -> String?, count: (Long) -> Int): List<BinItem> {
    val out = ArrayList<BinItem>()
    val lots = LinkedHashMap<String, MutableList<String>>()
    for ((k, e) in inside) {
        val channel = k.drop(1).substringBefore(':').toLongOrNull() ?: continue
        val t = title(channel) ?: continue
        if (k.endsWith(":*")) { out += BinItem(k, listOf(k), t, "", null, count(channel), 0, daysLeft(e.at, now), e.at); continue }
        val f = files[k] ?: continue
        if (e.lot.isNotEmpty() && e.group.isNotEmpty()) lots.getOrPut("$channel|${e.lot}|${e.group}") { ArrayList() } += k
        else out += BinItem(k, listOf(k), f.name, join(t, f.dir), f, 1, f.size, daysLeft(e.at, now), e.at)
    }
    for ((id, keys) in lots) {
        val e = inside.getValue(keys[0]); val at = keys.minOf { inside.getValue(it).at }; val t = title(keys[0].drop(1).substringBefore(':').toLong()).orEmpty()
        out += BinItem(id, keys, e.group.substringAfterLast('/'), join(t, e.group.substringBeforeLast('/', "")), null, keys.size, keys.sumOf { files.getValue(it).size }, daysLeft(at, now), at)
    }
    return out.sortedWith(compareByDescending<BinItem> { it.at }.thenBy(byName) { it.name })
}
