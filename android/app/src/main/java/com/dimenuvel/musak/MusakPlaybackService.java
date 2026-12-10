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
import androidx.media3.common.PlaybackParameters;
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
    public static final String ACTION_SET_EQ = "com.dimenuvel.musak.ACTION_SET_EQ";
    private static final SessionCommand STOP_COMMAND = new SessionCommand(ACTION_STOP, Bundle.EMPTY);
    private static final SessionCommand SET_EQ_COMMAND = new SessionCommand(ACTION_SET_EQ, Bundle.EMPTY);
    private static final double[] UI_BAND_FREQS_HZ = new double[]{60.0, 230.0, 910.0, 3600.0, 14000.0};

    private ExoPlayer player;
    private MediaSession mediaSession;
    private android.media.audiofx.Equalizer audioEqualizer;
    private int currentEqSessionId = C.AUDIO_SESSION_ID_UNSET;
    private boolean eqEnabled = false;
    private int tuningHz = 440;
    private final double[] eqBandsDb = new double[]{0.0, 0.0, 0.0, 0.0, 0.0};

    @SuppressLint("UnsafeOptInUsageError")
    @Override
    public void onCreate() {
        super.onCreate();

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

            @Override
            public void onAudioSessionIdChanged(int audioSessionId) {
                attachOrUpdateEqualizer(audioSessionId);
            }
        });
        attachOrUpdateEqualizer(player.getAudioSessionId());
        applyTuningParameters();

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

    private double interpolateEqDb(double freqHz) {
        if (freqHz <= UI_BAND_FREQS_HZ[0]) return eqBandsDb[0];
        if (freqHz >= UI_BAND_FREQS_HZ[UI_BAND_FREQS_HZ.length - 1]) {
            return eqBandsDb[eqBandsDb.length - 1];
        }
        double logF = Math.log10(freqHz);
        for (int i = 0; i < UI_BAND_FREQS_HZ.length - 1; i++) {
            double f0 = UI_BAND_FREQS_HZ[i];
            double f1 = UI_BAND_FREQS_HZ[i + 1];
            if (freqHz >= f0 && freqHz <= f1) {
                double log0 = Math.log10(f0);
                double log1 = Math.log10(f1);
                double t = (logF - log0) / (log1 - log0);
                return eqBandsDb[i] + t * (eqBandsDb[i + 1] - eqBandsDb[i]);
            }
        }
        return 0.0;
    }

    private void attachOrUpdateEqualizer(int sessionId) {
        if (sessionId == C.AUDIO_SESSION_ID_UNSET || sessionId <= 0) {
            return;
        }
        try {
            if (audioEqualizer == null || currentEqSessionId != sessionId) {
                if (audioEqualizer != null) {
                    try {
                        audioEqualizer.release();
                    } catch (Exception ignored) {
                    }
                    audioEqualizer = null;
                }
                audioEqualizer = new android.media.audiofx.Equalizer(0, sessionId);
                currentEqSessionId = sessionId;
            }
            short numBands = audioEqualizer.getNumberOfBands();
            short[] range = audioEqualizer.getBandLevelRange();
            short minMb = range != null && range.length >= 2 ? range[0] : (short) -1500;
            short maxMb = range != null && range.length >= 2 ? range[1] : (short) 1500;

            for (short b = 0; b < numBands; b++) {
                double centerHz = Math.max(20.0, audioEqualizer.getCenterFreq(b) / 1000.0);
                double gainDb = eqEnabled ? interpolateEqDb(centerHz) : 0.0;
                short targetMb = (short) Math.max(minMb, Math.min(maxMb, Math.round(gainDb * 100.0)));
                audioEqualizer.setBandLevel(b, targetMb);
            }
            audioEqualizer.setEnabled(eqEnabled);
        } catch (Exception ignored) {
        }
    }

    private void applyTuningParameters() {
        if (player == null) return;
        if (tuningHz == 432) {
            float ratio = 432.0f / 440.0f;
            player.setPlaybackParameters(new PlaybackParameters(ratio, ratio));
        } else {
            player.setPlaybackParameters(PlaybackParameters.DEFAULT);
        }
    }

    @Override
    public void onDestroy() {
        clearNotificationAndStopForeground();
        if (audioEqualizer != null) {
            try {
                audioEqualizer.release();
            } catch (Exception ignored) {
            }
            audioEqualizer = null;
            currentEqSessionId = C.AUDIO_SESSION_ID_UNSET;
        }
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
                .add(SET_EQ_COMMAND)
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
            if (ACTION_SET_EQ.equals(customCommand.customAction)) {
                eqEnabled = args.getBoolean("enabled", false);
                int requestedTuning = args.getInt("tuningHz", 440);
                tuningHz = requestedTuning == 432 ? 432 : 440;
                double[] bands = args.getDoubleArray("bands");
                if (bands != null) {
                    for (int i = 0; i < Math.min(eqBandsDb.length, bands.length); i++) {
                        eqBandsDb[i] = Math.max(-12.0, Math.min(12.0, bands[i]));
                    }
                }
                attachOrUpdateEqualizer(player != null ? player.getAudioSessionId() : C.AUDIO_SESSION_ID_UNSET);
                applyTuningParameters();
                return Futures.immediateFuture(new SessionResult(SessionResult.RESULT_SUCCESS));
            }
            return MediaSession.Callback.super.onCustomCommand(session, controller, customCommand, args);
        }
    }
}
