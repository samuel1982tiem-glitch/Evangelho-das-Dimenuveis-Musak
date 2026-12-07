package com.dimenuvel.musak;

import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.content.Intent;
import android.os.Bundle;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.ServiceCompat;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.session.CommandButton;
import androidx.media3.session.DefaultMediaNotificationProvider;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
import androidx.media3.session.SessionCommand;
import androidx.media3.session.SessionCommands;
import androidx.media3.session.SessionResult;
import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;
import java.util.Collections;

public class MusakPlaybackService extends MediaSessionService {
    private static final String CHANNEL_ID = "musak_playback_channel";
    private static final String ACTION_STOP = "com.dimenuvel.musak.ACTION_STOP";
    private static final SessionCommand STOP_COMMAND = new SessionCommand(ACTION_STOP, Bundle.EMPTY);

    private ExoPlayer player;
    private MediaSession mediaSession;

    @SuppressLint("UnsafeOptInUsageError")
    @Override
    public void onCreate() {
        super.onCreate();

        setShowNotificationForIdlePlayer(SHOW_NOTIFICATION_FOR_IDLE_PLAYER_NEVER);

        DefaultMediaNotificationProvider notificationProvider =
            new DefaultMediaNotificationProvider.Builder(this)
                .setChannelId(CHANNEL_ID)
                .setChannelName(R.string.notification_channel_name)
                .build();
        notificationProvider.setSmallIcon(R.drawable.ic_stat_musak);
        setMediaNotificationProvider(notificationProvider);

        AudioAttributes audioAttributes = new AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .build();

        player = new ExoPlayer.Builder(this)
            .setAudioAttributes(audioAttributes, true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_LOCAL)
            .build();

        player.setRepeatMode(Player.REPEAT_MODE_OFF);
        player.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if (playbackState == Player.STATE_ENDED && player.getRepeatMode() == Player.REPEAT_MODE_OFF) {
                    stopAndClearNotification();
                } else if (playbackState == Player.STATE_IDLE && player.getMediaItemCount() == 0) {
                    clearNotificationAndStopForeground();
                }
            }
        });

        Intent openAppIntent = new Intent(this, MainActivity.class);
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent sessionActivity = PendingIntent.getActivity(
            this,
            0,
            openAppIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        CommandButton stopButton = new CommandButton.Builder(CommandButton.ICON_STOP)
            .setDisplayName(getString(R.string.action_stop))
            .setSessionCommand(STOP_COMMAND)
            .build();

        mediaSession = new MediaSession.Builder(this, player)
            .setSessionActivity(sessionActivity)
            .setCallback(new MusakSessionCallback())
            .build();
        mediaSession.setCustomLayout(Collections.singletonList(stopButton));
    }

    private boolean isSongActive(@Nullable Player p) {
        if (p == null || p.getMediaItemCount() == 0) {
            return false;
        }
        int playbackState = p.getPlaybackState();
        return playbackState == Player.STATE_READY || playbackState == Player.STATE_BUFFERING;
    }

    @SuppressLint("UnsafeOptInUsageError")
    private void clearNotificationAndStopForeground() {
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        NotificationManagerCompat.from(this).cancel(DefaultMediaNotificationProvider.DEFAULT_NOTIFICATION_ID);
    }

    private void stopAndClearNotification() {
        if (player != null) {
            player.stop();
            player.clearMediaItems();
        }
        clearNotificationAndStopForeground();
    }

    @SuppressLint("UnsafeOptInUsageError")
    @Override
    public void onUpdateNotification(@NonNull MediaSession session, boolean startInForegroundRequired) {
        if (!isSongActive(session.getPlayer())) {
            clearNotificationAndStopForeground();
            return;
        }
        try {
            // Keep notification & status bar icon visible while song is playing OR paused.
            super.onUpdateNotification(session, true);
        } catch (Exception ignored) {
            super.onUpdateNotification(session, startInForegroundRequired);
        }
    }

    @Nullable
    @Override
    public MediaSession onGetSession(@NonNull MediaSession.ControllerInfo controllerInfo) {
        return mediaSession;
    }

    @Override
    public void onTaskRemoved(@Nullable Intent rootIntent) {
        Player p = mediaSession != null ? mediaSession.getPlayer() : null;
        if (p == null || !p.getPlayWhenReady() || p.getMediaItemCount() == 0) {
            stopAndClearNotification();
            stopSelf();
        }
    }

    @Override
    public void onDestroy() {
        clearNotificationAndStopForeground();
        if (mediaSession != null) {
            mediaSession.release();
            mediaSession = null;
        }
        if (player != null) {
            player.release();
            player = null;
        }
        super.onDestroy();
    }

    private class MusakSessionCallback implements MediaSession.Callback {
        @SuppressLint("UnsafeOptInUsageError")
        @NonNull
        @Override
        public MediaSession.ConnectionResult onConnect(
            @NonNull MediaSession session,
            @NonNull MediaSession.ControllerInfo controller
        ) {
            MediaSession.ConnectionResult base = MediaSession.Callback.super.onConnect(session, controller);
            SessionCommands sessionCommands = base.availableSessionCommands.buildUpon()
                .add(STOP_COMMAND)
                .build();
            return new MediaSession.ConnectionResult.AcceptedResultBuilder(session)
                .setAvailableSessionCommands(sessionCommands)
                .setAvailablePlayerCommands(base.availablePlayerCommands)
                .build();
        }

        @NonNull
        @Override
        public ListenableFuture<SessionResult> onCustomCommand(
            @NonNull MediaSession session,
            @NonNull MediaSession.ControllerInfo controller,
            @NonNull SessionCommand customCommand,
            @NonNull Bundle args
        ) {
            if (ACTION_STOP.equals(customCommand.customAction)) {
                stopAndClearNotification();
                return Futures.immediateFuture(new SessionResult(SessionResult.RESULT_SUCCESS));
            }
            return MediaSession.Callback.super.onCustomCommand(session, controller, customCommand, args);
        }
    }
}
