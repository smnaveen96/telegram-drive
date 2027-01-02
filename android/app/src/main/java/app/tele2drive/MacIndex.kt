package app.tele2drive

import android.util.JsonReader
import android.util.JsonToken
import java.io.Reader

/**
 * The list the Mac app keeps of its files: names and subfolders changed in Finder live only there,
 * so reading it makes the phone show the same tree.
 */
class MacIndex(val places: Map<String, Place>, val hidden: Set<Long>, /** The newest note about each whole folder that the Mac had read. */ val folderNotes: Map<Long, Long> = emptyMap()) {
    data class Place(val dir: String, val name: String, val macOnly: Boolean, val main: Boolean)

    companion object {
        val EMPTY = MacIndex(emptyMap(), emptySet())

        fun parse(r: Reader): MacIndex {
            val places = HashMap<String, Place>()
            val hidden = HashSet<Long>()
            val notes = HashMap<Long, Long>()
            val binned = HashMap<String, Place>()
            JsonReader(r).use { j ->
                j.obj { top ->
                    when (top) {
                        "nodes" -> nodes(j, places)
                        "meta" -> j.obj { m -> if (m == "pastas") j.obj { _ ->
                            var id = 0L; var off = false
                            j.obj { k -> when (k) {
                                "off" -> if (j.peek() == JsonToken.BOOLEAN) off = j.nextBoolean() else j.skipValue()
                                "ref" -> j.obj { f -> if (f == "id") id = j.str().toLongOrNull() ?: 0 else j.skipValue() }
                                else -> j.skipValue()
                            } }
                            if (off) hidden += id
                        } else if (m == "lixo") j.obj { key ->
                            // what is in the Bin still has its name and subfolder
                            var ev = 0L
                            j.obj { k -> when (k) { "ev" -> ev = j.str().toLongOrNull() ?: 0; "nos" -> nodes(j, binned); else -> j.skipValue() } }
                            if (key.endsWith(":*")) key.drop(1).removeSuffix(":*").toLongOrNull()?.let { notes[it] = ev }
                        } else j.skipValue() }
                        else -> j.skipValue()
                    }
                }
            }
            binned.forEach { (k, p) -> if (k !in places) places[k] = p }
            return MacIndex(places, hidden, notes)
        }

        private fun nodes(j: JsonReader, places: HashMap<String, Place>) = j.arr {
            var path = ""; var parts = emptyList<Pair<String, Boolean>>()
            j.obj { k -> when (k) { "path" -> path = j.str(); "parts" -> parts = parts(j); else -> j.skipValue() } }
            val seg = path.trim('/').split('/')
            if (seg.size > 1) parts.forEachIndexed { i, (key, locked) ->
                places[key] = Place(seg.subList(1, seg.size - 1).joinToString("/"), seg.last(), locked || parts.size > 1, i == 0)
            }
        }

        private fun parts(j: JsonReader): List<Pair<String, Boolean>> {
            val out = ArrayList<Pair<String, Boolean>>()
            j.arr {
                var msg = 0L; var chat = ""; var locked = false
                j.obj { k -> when (k) {
                    "msgId" -> msg = j.str().toLongOrNull() ?: 0
                    "chat" -> j.obj { c -> if (c == "id") chat = j.str() else j.skipValue() }
                    "cx" -> { locked = j.peek() != JsonToken.NULL; j.skipValue() }
                    else -> j.skipValue()
                } }
                out += "$chat:$msg" to locked
            }
            return out
        }

        private inline fun JsonReader.obj(f: (String) -> Unit) { if (peek() != JsonToken.BEGIN_OBJECT) return skipValue(); beginObject(); while (hasNext()) f(nextName()); endObject() }
        private inline fun JsonReader.arr(f: () -> Unit) { if (peek() != JsonToken.BEGIN_ARRAY) return skipValue(); beginArray(); while (hasNext()) f(); endArray() }
        private fun JsonReader.str(): String = if (peek() == JsonToken.STRING || peek() == JsonToken.NUMBER) nextString() else { skipValue(); "" }
    }
}
