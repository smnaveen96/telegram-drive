package app.tele2drive

import android.util.JsonReader
import android.util.JsonToken
import java.io.Reader

/**
 * The list the Mac app keeps of its files: names and subfolders changed in Finder live only there,
 * so reading it makes the phone show the same tree.
 */
class MacIndex(val places: Map<String, Place>, val hidden: Set<Long>) {
    data class Place(val dir: String, val name: String, val macOnly: Boolean, val main: Boolean)

    companion object {
        val EMPTY = MacIndex(emptyMap(), emptySet())

        fun parse(r: Reader): MacIndex {
            val places = HashMap<String, Place>()
            val hidden = HashSet<Long>()
            JsonReader(r).use { j ->
                j.obj { top ->
                    when (top) {
                        "nodes" -> j.arr {
                            var path = ""; var parts = emptyList<Pair<String, Boolean>>()
                            j.obj { k -> when (k) { "path" -> path = j.str(); "parts" -> parts = parts(j); else -> j.skipValue() } }
                            val seg = path.trim('/').split('/')
                            if (seg.size > 1) parts.forEachIndexed { i, (key, locked) ->
                                places[key] = Place(seg.subList(1, seg.size - 1).joinToString("/"), seg.last(), locked || parts.size > 1, i == 0)
                            }
                        }
                        "meta" -> j.obj { m -> if (m == "pastas") j.obj { _ ->
                            var id = 0L; var off = false
                            j.obj { k -> when (k) {
                                "off" -> if (j.peek() == JsonToken.BOOLEAN) off = j.nextBoolean() else j.skipValue()
                                "ref" -> j.obj { f -> if (f == "id") id = j.str().toLongOrNull() ?: 0 else j.skipValue() }
                                else -> j.skipValue()
                            } }
                            if (off) hidden += id
                        } else j.skipValue() }
                        else -> j.skipValue()
                    }
                }
            }
            return MacIndex(places, hidden)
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
