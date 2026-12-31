package com.deep.music.auto

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import okhttp3.Request
import java.io.File
import java.security.MessageDigest

/**
 * Android Auto non scarica copertine da URL web: le espone come content://.
 * Il provider scarica (una volta) e serve il file dalla cache.
 */
class ArtProvider : ContentProvider() {
    companion object {
        const val AUTHORITY = "com.deep.music.art"

        fun uri(url: String?): Uri? {
            if (url.isNullOrBlank()) return null
            return Uri.Builder().scheme("content").authority(AUTHORITY)
                .appendPath("img").appendQueryParameter("u", url).build()
        }

        /** Indirizzo web della copertina: quello dentro il content:// oppure l'indirizzo stesso. */
        fun webUrl(uri: Uri?): String? {
            if (uri == null) return null
            val url = if (uri.authority == AUTHORITY) uri.getQueryParameter("u") else uri.toString()
            return url?.takeIf { it.startsWith("http") }
        }
    }

    override fun onCreate() = true

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor? {
        val url = uri.getQueryParameter("u") ?: return null
        val ctx = context ?: return null
        val dir = File(ctx.cacheDir, "art").apply { mkdirs() }
        val hash = MessageDigest.getInstance("SHA-1").digest(url.toByteArray()).joinToString("") { "%02x".format(it) }
        val file = File(dir, "$hash.img")
        if (!file.exists() || file.length() == 0L) {
            val tmp = File(dir, "$hash.tmp")
            Bridge.http.newCall(Request.Builder().url(url).build()).execute().use { res ->
                if (!res.isSuccessful) return null
                tmp.outputStream().use { res.body!!.byteStream().copyTo(it) }
            }
            tmp.renameTo(file)
        }
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
    }

    override fun getType(uri: Uri) = "image/jpeg"
    override fun query(u: Uri, p: Array<out String>?, s: String?, a: Array<out String>?, o: String?): Cursor? = null
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, s: String?, a: Array<out String>?) = 0
    override fun update(uri: Uri, v: ContentValues?, s: String?, a: Array<out String>?) = 0
}
