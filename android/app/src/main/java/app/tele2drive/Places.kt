package app.tele2drive

/** Where a file goes: its subfolder inside the folder, and its name there. */
data class Spot(val dir: String, val name: String)

/** Second line of the note on a file: this phone put it there, so the Mac needn't wait for another computer to explain it. */
const val PHONE_MARK = "📱"

fun join(vararg parts: String) = parts.map { it.trim('/') }.filter { it.isNotEmpty() }.joinToString("/")

/** The subfolders right under [dir]. */
fun subfolders(all: List<DriveFile>, dir: String): List<String> = all.mapNotNull { f ->
    when { f.dir == dir -> null; dir.isEmpty() -> f.dir; f.dir.startsWith("$dir/") -> f.dir.removePrefix("$dir/"); else -> null }?.substringBefore('/')?.ifEmpty { null }
}.distinct().sortedWith(byName)

/**
 * Names for [files] in [dir]. What was chosen in [from] keeps its subfolders. A name that is already there gets a number, as on the Mac.
 * When moving, a file that is already in the right place is left out.
 */
fun placeAll(files: List<DriveFile>, from: String, chat: Long, dir: String, there: List<DriveFile>, move: Boolean): List<Pair<DriveFile, Spot>> {
    val taken = there.mapTo(HashSet()) { "${it.dir}/${it.name}".lowercase() }
    return files.filter { !it.macOnly }.mapNotNull { f ->
        val to = join(dir, f.dir.removePrefix(from))
        if (move && f.chatId == chat && f.dir == to) return@mapNotNull null
        val dot = f.name.lastIndexOf('.').takeIf { it > 0 } ?: f.name.length
        var name = f.name; var n = 2
        while (!taken.add("$to/$name".lowercase())) name = "${f.name.substring(0, dot)} ${n++}${f.name.substring(dot)}"
        f to Spot(to, name)
    }
}
