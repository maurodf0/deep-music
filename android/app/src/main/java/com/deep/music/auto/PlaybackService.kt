package com.deep.music.auto

import android.app.PendingIntent
import android.content.Intent
import android.os.Bundle
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.deep.music.MainActivity
import com.deep.music.R
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.MoreExecutors

/**
 * Servizio di riproduzione: notifica, lock screen, cuffie Bluetooth e
 * Android Auto. Funziona anche ad interfaccia chiusa (il motore Node e la coda
 * nativa vivono nel processo dell'app).
 */
@OptIn(UnstableApi::class)
class PlaybackService : MediaLibraryService() {
    private var session: MediaLibrarySession? = null
    private val bg = MoreExecutors.listeningDecorator(PlayerHub.io)

    override fun onCreate() {
        super.onCreate()
        PlayerHub.init(this)
        setMediaNotificationProvider(
            DefaultMediaNotificationProvider.Builder(this).build().apply { setSmallIcon(R.drawable.ic_stat_deep) },
        )
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        session = MediaLibrarySession.Builder(this, PlayerHub.player, Callback())
            .setSessionActivity(open)
            .build()
        PlayerHub.session = session
        CastHub.init(this)
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo) = session

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Se non sta suonando, chiudendo l'app dalle recenti si ferma tutto.
        if (PlayerHub.active?.playWhenReady != true) stopSelf()
    }

    override fun onDestroy() {
        PlayerHub.session = null
        session?.release()
        session = null
        super.onDestroy()
    }

    private inner class Callback : MediaLibrarySession.Callback {
        override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo): MediaSession.ConnectionResult =
            MediaSession.ConnectionResult.AcceptedResultBuilder(session)
                .setAvailableSessionCommands(
                    MediaSession.ConnectionResult.DEFAULT_SESSION_AND_LIBRARY_COMMANDS.buildUpon().add(Likes.command).build(),
                )
                .setCustomLayout(Likes.layout())
                .build()

        override fun onCustomCommand(
            session: MediaSession, controller: MediaSession.ControllerInfo, customCommand: SessionCommand, args: Bundle,
        ): ListenableFuture<SessionResult> {
            if (customCommand.customAction == Likes.ACTION) Likes.toggle()
            return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
        }

        override fun onGetLibraryRoot(
            session: MediaLibrarySession, browser: MediaSession.ControllerInfo, params: LibraryParams?,
        ): ListenableFuture<LibraryResult<MediaItem>> {
            val extras = Bundle().apply {
                putBoolean("android.media.browse.SEARCH_SUPPORTED", true)
                putInt("android.media.browse.CONTENT_STYLE_BROWSABLE_HINT", 2)
                putInt("android.media.browse.CONTENT_STYLE_PLAYABLE_HINT", 1)
            }
            val root = AutoTree.folder(AutoTree.ROOT, "Deep")
            return Futures.immediateFuture(LibraryResult.ofItem(root, LibraryParams.Builder().setExtras(extras).build()))
        }

        override fun onGetChildren(
            session: MediaLibrarySession, browser: MediaSession.ControllerInfo, parentId: String,
            page: Int, pageSize: Int, params: LibraryParams?,
        ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> = bg.submit<LibraryResult<ImmutableList<MediaItem>>> {
            try {
                val all = AutoTree.children(parentId)
                val from = (page * pageSize).coerceAtMost(all.size)
                val to = (from + pageSize).coerceAtMost(all.size)
                LibraryResult.ofItemList(all.subList(from, to), params)
            } catch (e: Exception) {
                LibraryResult.ofError(LibraryResult.RESULT_ERROR_IO)
            }
        }

        override fun onGetItem(
            session: MediaLibrarySession, browser: MediaSession.ControllerInfo, mediaId: String,
        ): ListenableFuture<LibraryResult<MediaItem>> =
            Futures.immediateFuture(LibraryResult.ofItem(AutoTree.folder(mediaId, mediaId), null))

        override fun onSearch(
            session: MediaLibrarySession, browser: MediaSession.ControllerInfo, query: String, params: LibraryParams?,
        ): ListenableFuture<LibraryResult<Void>> {
            bg.execute {
                val n = try { AutoTree.search(query).size } catch (_: Exception) { 0 }
                session.notifySearchResultChanged(browser, query, n, params)
            }
            return Futures.immediateFuture(LibraryResult.ofVoid())
        }

        override fun onGetSearchResult(
            session: MediaLibrarySession, browser: MediaSession.ControllerInfo, query: String,
            page: Int, pageSize: Int, params: LibraryParams?,
        ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> = bg.submit<LibraryResult<ImmutableList<MediaItem>>> {
            try {
                val all = AutoTree.search(query)
                val from = (page * pageSize).coerceAtMost(all.size)
                LibraryResult.ofItemList(all.subList(from, (from + pageSize).coerceAtMost(all.size)), params)
            } catch (e: Exception) {
                LibraryResult.ofError(LibraryResult.RESULT_ERROR_IO)
            }
        }

        /** durante il Cast gli indirizzi del telefono (127.0.0.1) non valgono per il Chromecast */
        private fun forCast(items: List<MediaItem>): List<MediaItem> =
            if (CastHub.isCasting) items.map { CastHub.castable(it) } else items

        /**
         * La coda in riproduzione usa l'indirizzo web della copertina (come quando il
         * brano parte dall'app): il content:// serve solo a sfogliare in Android Auto.
         * Senza copertina nel brano si ripiega sulla miniatura del video.
         */
        private fun withPlayingArt(items: List<MediaItem>): List<MediaItem> = items.map { m ->
            val raw = m.mediaMetadata.extras?.getString("art")?.takeIf { it.isNotBlank() }
                ?: m.mediaMetadata.artworkUri?.takeIf { it.scheme?.startsWith("http") == true }?.toString()
                ?: AutoTree.videoId(m.mediaId).takeIf { it.isNotBlank() && m.localConfiguration != null }
                    ?.let { "https://i.ytimg.com/vi/$it/hqdefault.jpg" }
            if (raw == null) m else m.buildUpon()
                .setMediaMetadata(m.mediaMetadata.buildUpon().setArtworkUri(android.net.Uri.parse(raw)).build())
                .build()
        }

        /** Scelta di un elemento in auto o richiesta vocale: costruisce la coda nativa. */
        override fun onSetMediaItems(
            mediaSession: MediaSession, controller: MediaSession.ControllerInfo,
            mediaItems: MutableList<MediaItem>, startIndex: Int, startPositionMs: Long,
        ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> = bg.submit<MediaSession.MediaItemsWithStartPosition> {
            val first = mediaItems.getOrNull(maxOf(0, startIndex)) ?: mediaItems.first()
            val query = first.requestMetadata.searchQuery
            val (items, idx) = when {
                query != null -> AutoTree.queueForSearch(query.toString())
                mediaItems.size > 1 && mediaItems.all { it.localConfiguration != null } -> mediaItems to startIndex
                else -> AutoTree.queueFor(first.mediaId)
            }
            PlayerHub.markNative()
            MediaSession.MediaItemsWithStartPosition(forCast(withPlayingArt(items)), idx, 0)
        }

        override fun onAddMediaItems(
            mediaSession: MediaSession, controller: MediaSession.ControllerInfo, mediaItems: MutableList<MediaItem>,
        ): ListenableFuture<MutableList<MediaItem>> = bg.submit<MutableList<MediaItem>> {
            mediaItems.flatMap { m ->
                if (m.localConfiguration != null) listOf(m) else AutoTree.queueFor(m.mediaId).first.take(1)
            }.let { forCast(withPlayingArt(it)) }.toMutableList()
        }

        /** "Riprendi" da Android Auto / scheda multimediale di sistema. */
        override fun onPlaybackResumption(
            mediaSession: MediaSession, controller: MediaSession.ControllerInfo,
        ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> = bg.submit<MediaSession.MediaItemsWithStartPosition> {
            val (items, idx) = AutoTree.queueForSearch("")
            PlayerHub.markNative()
            MediaSession.MediaItemsWithStartPosition(forCast(withPlayingArt(items)), idx, 0)
        }
    }
}
