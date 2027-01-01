package app.tele2drive

import org.junit.Assert.assertEquals
import org.junit.Test

class ArrangeTest {
    private fun f(id: Long, name: String, mime: String, size: Long, date: Int, dir: String = "", locked: Boolean = false) = DriveFile(1, id, name, dir, size, mime, date, id.toInt(), macOnly = locked)
    private val all = listOf(f(1, "Trip 10.jpg", "image/jpeg", 50, 100), f(2, "trip 2.jpg", "image/jpeg", 90, 300), f(3, "Clip.mp4", "video/mp4", 900, 200), f(4, "Bill.PDF", "application/pdf", 10, 200), f(5, "Song.m4a", "audio/mp4", 70, 50), f(6, "a.zip", "application/zip", 5, 60), f(7, "Deep.jpg", "image/jpeg", 1, 999, "Sub"))
    private fun ids(k: Kind, o: Order) = arrange(all, "", k, o).map { it.msgId }

    @Test fun orders() {
        assertEquals(listOf(2L, 4, 3, 1, 6, 5), ids(Kind.ALL, Order.NEWEST))
        assertEquals(listOf(5L, 6, 1, 3, 4, 2), ids(Kind.ALL, Order.OLDEST))
        assertEquals(listOf(6L, 4, 3, 5, 2, 1), ids(Kind.ALL, Order.NAME))
        assertEquals(listOf(3L, 2, 5, 1, 4, 6), ids(Kind.ALL, Order.LARGEST))
        assertEquals(listOf(6L, 4, 1, 5, 2, 3), ids(Kind.ALL, Order.SMALLEST))
    }
    @Test fun kinds() {
        assertEquals(listOf(2L, 1), ids(Kind.PHOTOS, Order.NEWEST)); assertEquals(listOf(3L), ids(Kind.VIDEOS, Order.NEWEST))
        assertEquals(listOf(4L), ids(Kind.DOCS, Order.NEWEST)); assertEquals(listOf(5L), ids(Kind.AUDIO, Order.NEWEST)); assertEquals(listOf(6L), ids(Kind.OTHER, Order.NEWEST))
        assertEquals(listOf(7L), arrange(all, "Sub", Kind.ALL, Order.NAME).map { it.msgId })
    }
    @Test fun namesAreAConsistentOrder() {
        val n = listOf("a", "A1", "a01", "a10", "a2", "", "10", "9", "b", "a2b", "é", "a 1", "007", "7")
        for (x in n) for (y in n) { assertEquals(Integer.signum(byName.compare(x, y)), -Integer.signum(byName.compare(y, x))); for (z in n) if (byName.compare(x, y) <= 0 && byName.compare(y, z) <= 0) assert(byName.compare(x, z) <= 0) { "$x $y $z" } }
    }
}
