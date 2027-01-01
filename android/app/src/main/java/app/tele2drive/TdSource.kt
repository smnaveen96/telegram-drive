package app.tele2drive

import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.BaseDataSource
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import kotlinx.coroutines.runBlocking
import java.io.IOException
import java.io.RandomAccessFile

/** Lets a video play while it is still downloading, one piece at a time. */
@OptIn(UnstableApi::class)
class TdSource(private val backend: Backend, private val fileId: Int, private val size: Long) : BaseDataSource(true) {
    private var pos = 0L
    private var left = 0L
    private var readyTo = 0L
    private var file: RandomAccessFile? = null
    private var uri: Uri? = null

    override fun open(spec: DataSpec): Long {
        uri = spec.uri; pos = spec.position; readyTo = pos
        left = if (spec.length == C.LENGTH_UNSET.toLong()) size - pos else minOf(spec.length, size - pos)
        if (left < 0) throw IOException("Past the end")
        transferInitializing(spec); transferStarted(spec)
        return left
    }

    override fun read(b: ByteArray, off: Int, len: Int): Int {
        if (left == 0L) return C.RESULT_END_OF_INPUT
        if (pos >= readyTo) {
            val want = minOf(2L shl 20, size - pos)
            val f = try { runBlocking { backend.fetchRange(fileId, pos, want) } } catch (e: InterruptedException) { throw java.io.InterruptedIOException() } catch (e: Exception) { throw IOException(e) }
            file?.close(); file = RandomAccessFile(f, "r"); readyTo = pos + want
        }
        val r = file!!
        r.seek(pos)
        val n = r.read(b, off, minOf(len.toLong(), left, readyTo - pos).toInt())
        if (n <= 0) throw IOException("Missing data")
        pos += n; left -= n; bytesTransferred(n)
        return n
    }

    override fun getUri() = uri
    override fun close() { file?.close(); file = null; if (uri != null) { uri = null; transferEnded() } }

    class Factory(private val b: Backend, private val f: DriveFile) : DataSource.Factory { override fun createDataSource() = TdSource(b, f.fileId, f.size) }
}
