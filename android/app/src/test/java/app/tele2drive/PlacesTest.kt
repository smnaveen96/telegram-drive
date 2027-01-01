package app.tele2drive

import org.junit.Assert.*
import org.junit.Test

class PlacesTest {
    private fun f(id: Long, name: String, dir: String = "", chat: Long = 1, locked: Boolean = false) = DriveFile(chat, id, name, dir, 5, "image/jpeg", 1, id.toInt(), macOnly = locked)

    @Test fun places() {
        val there = listOf(f(9, "a.jpg", "", 2), f(10, "A 2.jpg", "", 2))
        assertEquals(listOf(Spot("", "a 3.jpg"), Spot("", "b"), Spot("", "b 2")), placeAll(listOf(f(1, "a.jpg"), f(2, "b"), f(3, "b")), "", 2, "", there, true).map { it.second })
        // a whole subfolder keeps its shape
        assertEquals(listOf(Spot("New/Trip/Day 1", "x.jpg"), Spot("New", "y.jpg")), placeAll(listOf(f(1, "x.jpg", "All/Trip/Day 1"), f(2, "y.jpg", "All")), "All", 2, "New", emptyList(), false).map { it.second })
        // moving to where it is does nothing, copying there makes a second one
        val here = listOf(f(1, "a.jpg", "Trip"))
        assertTrue(placeAll(here, "Trip", 1, "Trip", here, true).isEmpty())
        assertEquals("a 2.jpg", placeAll(here, "Trip", 1, "Trip", here, false)[0].second.name)
        assertTrue(placeAll(listOf(f(1, "z", locked = true)), "", 2, "", emptyList(), true).isEmpty())
        assertEquals(listOf("All", "Trip 2", "Trip 10"), subfolders(listOf(f(1, "a", "Trip 10/x"), f(2, "a", "Trip 2"), f(3, "a", "All"), f(4, "b")), ""))
        assertEquals(listOf("x"), subfolders(listOf(f(1, "a", "Trip/x/y"), f(2, "a", "Trip"), f(3, "a", "Trips/no")), "Trip"))
    }

    @Test fun updates() {
        assertTrue(newer("1.7", "1.6")); assertTrue(newer("1.10", "1.9")); assertFalse(newer("v1.6.0", "1.6")); assertFalse(newer("1.5", "1.6")); assertFalse(newer("nightly", "1.6"))
        val own = "https://github.com/o/r/releases/download/"
        fun json(url: String, extra: String = "") = """{"tag_name":"v1.7.0","body":"Hi\n- **Move** files\n* Faster",$extra"assets":[{"name":"a-mac.zip","browser_download_url":"${own}a-mac.zip"},{"name":"a.apk","browser_download_url":"$url"}]}"""
        assertEquals(Release("1.7", listOf("Move files", "Faster"), own + "a.apk"), releaseFrom(json(own + "a.apk"), own))
        assertNull(releaseFrom(json("https://elsewhere.example/a.apk"), own)); assertNull(releaseFrom(json(own + "a.apk", "\"draft\":true,"), own)); assertNull(releaseFrom("""{"tag_name":"v1.7.0"}""", own))
    }
}
