package app.tele2drive

import org.junit.Assert.*
import org.junit.Test

class BinTest {
    private val day = 86_400L

    @Test fun notes() {
        val n = BinNote(true, listOf("c12:3", "c12:4", "c9:*"), "ab", "Trip/Day 1")
        // word for word what the Mac writes
        assertEquals("🗑 Tele2Drive Bin. Please keep this message.\n#t2dbin1 in\ng ab Trip/Day 1\n12 3 4\n9 *", n.texts().single())
        assertEquals(n, BinNote.parse(n.texts()[0])); assertNull(BinNote.parse("hello")); assertNull(BinNote.parse("#t2dbin1 in")); assertNull(BinNote.parse("#t2dbin1 drop\n1 2"))
        val many = BinNote(false, List(700) { "c1234567890:${1_000_000 + it}" }).texts(); assertEquals(3, many.size); assertTrue(many.all { it.length < 4096 }); assertEquals(700, many.sumOf { BinNote.parse(it)!!.keys.size })
    }

    @Test fun newestNoteDecides() {
        val b = BinState(); val k = listOf("c1:5")
        assertTrue(b.apply(BinNote(true, k), 10, 100)); assertTrue(b.isIn("c1:5")); assertFalse(b.apply(BinNote(false, k), 9, 90)); assertTrue(b.isIn("c1:5"))
        b.apply(BinNote(false, k), 11, 110); assertFalse(b.isIn("c1:5")); b.apply(BinNote(true, k, "x", "A\tB"), 12, 120); assertEquals(1, b.count(1)); b.read = 12
        val c = BinState(); c.load(b.save()); assertEquals(b.inside().keys, c.inside().keys); assertEquals(12, c.read); assertEquals(120, c.get("c1:5")!!.at); c.load("rubbish"); assertTrue(c.inside().isEmpty())
        b.goneChannel(1); assertFalse(b.isIn("c1:5")); assertFalse("an old note doesn't bring it back", b.apply(BinNote(true, k), 12, 120))
    }

    @Test fun thirtyDays() {
        val b = BinState(); b.apply(BinNote(true, listOf("c1:5")), 1, 1000)
        assertTrue(b.due(1000 + 30 * day).isEmpty()); assertEquals(listOf("c1:5"), b.due(1001 + 30 * day))
        assertEquals(30, daysLeft(1000, 1000)); assertEquals(30, daysLeft(1000, 900)); assertEquals(1, daysLeft(1000, 1000 + 29 * day + 5)); assertEquals(0, daysLeft(1000, 1000 + 40 * day))
        b.gone(listOf("c1:5")); b.tidy(1000 + 59 * day); assertNotNull(b.get("c1:5")); b.tidy(1000 + 61 * day); assertNull(b.get("c1:5"))
    }

    @Test fun list() {
        val b = BinState(); fun f(id: Long, name: String, dir: String) = DriveFile(1, id, name, dir, 10, "image/jpeg", 1, 1)
        b.apply(BinNote(true, listOf("c1:5")), 1, 100); b.apply(BinNote(true, listOf("c1:6", "c1:7"), "q", "Trip/Day 1"), 2, 200); b.apply(BinNote(true, listOf("c2:*")), 3, 300); b.apply(BinNote(true, listOf("c3:1")), 4, 400)
        val l = binItems(b.inside(), mapOf("c1:5" to f(5, "a.jpg", "Sub"), "c1:6" to f(6, "b", "Trip/Day 1"), "c1:7" to f(7, "c", "Trip/Day 1/x")), 400, { mapOf(1L to "Camera", 2L to "Goa")[it] }, { 9 })
        assertEquals(listOf("Goa", "Day 1", "a.jpg"), l.map { it.name }); assertEquals(listOf("", "Camera/Trip", "Camera/Sub"), l.map { it.from }); assertEquals(listOf(9, 2, 1), l.map { it.count }); assertEquals(20, l[1].bytes)
    }
}
