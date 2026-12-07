package com.dimenuvel.musak;

import android.Manifest;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.database.Cursor;
import android.media.AudioFormat;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.Player;
import androidx.media3.session.MediaController;
import androidx.media3.session.SessionToken;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.common.util.concurrent.ListenableFuture;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(
    name = "MusakAudio",
    permissions = {
        @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications")
    }
)
public class MusakAudioPlugin extends Plugin {
    private final ExecutorService workerExecutor = Executors.newSingleThreadExecutor();
    private final Set<String> cancelledJobs = Collections.newSetFromMap(new ConcurrentHashMap<>());
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private MediaController mediaController;
    private ListenableFuture<MediaController> controllerFuture;
    private byte[] pendingExportBytes;

    private File getAudioDir() {
        File dir = new File(getContext().getFilesDir(), "musak/audio");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private File getArtworkDir() {
        File dir = new File(getContext().getFilesDir(), "musak/artwork");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private File getTempDir() {
        File dir = new File(getContext().getCacheDir(), "musak_tmp");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    @Override
    public void load() {
        super.load();
        ensureMediaController(null);
    }

    @Override
    protected void handleOnDestroy() {
        if (controllerFuture != null) {
            MediaController.releaseFuture(controllerFuture);
            controllerFuture = null;
        }
        mediaController = null;
        workerExecutor.shutdownNow();
        super.handleOnDestroy();
    }

    private void ensureMediaController(Runnable onReady) {
        mainHandler.post(() -> {
            if (mediaController != null) {
                if (onReady != null) onReady.run();
                return;
            }
            if (controllerFuture == null) {
                SessionToken token = new SessionToken(
                    getContext(),
                    new ComponentName(getContext(), MusakPlaybackService.class)
                );
                controllerFuture = new MediaController.Builder(getContext(), token).buildAsync();
                controllerFuture.addListener(() -> {
                    try {
                        mediaController = controllerFuture.get();
                        mediaController.addListener(new Player.Listener() {
                            @Override
                            public void onEvents(Player player, Player.Events events) {
                                notifyPlaybackChanged();
                            }
                        });
                        if (onReady != null) onReady.run();
                    } catch (Exception ignored) {
                    }
                }, ContextCompat.getMainExecutor(getContext()));
            } else if (onReady != null) {
                controllerFuture.addListener(onReady, ContextCompat.getMainExecutor(getContext()));
            }
        });
    }

    private void notifyPlaybackChanged() {
        if (mediaController == null) return;
        notifyListeners("playbackStateChanged", buildPlaybackSnapshot(mediaController));
    }

    private JSObject buildPlaybackSnapshot(MediaController controller) {
        JSObject obj = new JSObject();
        MediaItem current = controller.getCurrentMediaItem();
        obj.put("currentTrackId", current != null ? current.mediaId : org.json.JSONObject.NULL);
        obj.put("isPlaying", controller.isPlaying());
        long posMs = Math.max(0L, controller.getCurrentPosition());
        long durMs = Math.max(0L, controller.getDuration());
        obj.put("currentTimeSec", posMs / 1000.0);
        obj.put("durationSec", durMs > 0 && durMs < 86400000L ? durMs / 1000.0 : 0.0);
        obj.put("volume", controller.getVolume());
        obj.put("shuffle", controller.getShuffleModeEnabled());
        int rep = controller.getRepeatMode();
        obj.put("repeatMode", rep == Player.REPEAT_MODE_ONE ? "one" : (rep == Player.REPEAT_MODE_ALL ? "all" : "off"));
        return obj;
    }

    @PluginMethod
    public void checkNotificationPermission(PluginCall call) {
        JSObject ret = new JSObject();
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        boolean granted = getPermissionState("notifications") == PermissionState.GRANTED;
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void ensureNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        if (getPermissionState("notifications") == PermissionState.GRANTED) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationsPermissionCallback");
    }

    @PermissionCallback
    private void notificationsPermissionCallback(PluginCall call) {
        JSObject ret = new JSObject();
        boolean granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
            || getPermissionState("notifications") == PermissionState.GRANTED;
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void pickAudioFile(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("audio/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{
            "audio/mpeg", "audio/mp3", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/wav", "audio/x-wav"
        });
        startActivityForResult(call, intent, "handleAudioPickResult");
    }

    @ActivityCallback
    private void handleAudioPickResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("Selection cancelled");
            return;
        }
        Uri uri = result.getData().getData();
        String name = "audio";
        long size = 0;
        try (Cursor cursor = getContext().getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (nameIdx >= 0) name = cursor.getString(nameIdx);
                int sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE);
                if (sizeIdx >= 0) size = cursor.getLong(sizeIdx);
            }
        } catch (Exception ignored) {
        }
        String mime = getContext().getContentResolver().getType(uri);
        JSObject ret = new JSObject();
        ret.put("uri", uri.toString());
        ret.put("name", name != null ? name : "audio");
        ret.put("size", size);
        ret.put("mimeType", mime != null ? mime : "");
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelConversion(PluginCall call) {
        String jobId = call.getString("jobId", "");
        if (!jobId.isEmpty()) {
            cancelledJobs.add(jobId);
        }
        call.resolve();
    }

    @PluginMethod
    public void importAndConvertTrack(PluginCall call) {
        String jobId = call.getString("jobId", "");
        String sourceUriStr = call.getString("sourceUri", "");
        String trackId = call.getString("trackId", "");
        String title = call.getString("title", "");
        String albumTitle = call.getString("albumTitle", "");
        int trackNumber = call.getInt("trackNumber", 1);
        String year = call.getString("year", null);
        String genre = call.getString("genre", null);
        String artworkId = call.getString("artworkId", null);

        if (sourceUriStr.isEmpty() || trackId.isEmpty()) {
            call.reject("Invalid conversion arguments");
            return;
        }

        workerExecutor.execute(() -> {
            File srcCopy = new File(getTempDir(), trackId + "_src.tmp");
            File rawMp3 = new File(getTempDir(), trackId + "_raw.mp3");
            File taggedMp3 = new File(getTempDir(), trackId + "_tagged.mp3");
            File finalFile = new File(getAudioDir(), trackId + ".mp3");

            try {
                Uri sourceUri = Uri.parse(sourceUriStr);
                emitProgress(jobId, "reading", 8);
                try (InputStream is = getContext().getContentResolver().openInputStream(sourceUri);
                     FileOutputStream fos = new FileOutputStream(srcCopy)) {
                    if (is == null) throw new IOException("Cannot read selected audio URI");
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = is.read(buf)) != -1) {
                        checkCancelled(jobId);
                        fos.write(buf, 0, n);
                    }
                }

                checkCancelled(jobId);
                emitProgress(jobId, "inspecting", 16);
                Mp3Tools.Inspection srcCheck = Mp3Tools.inspectMp3File(srcCopy);
                boolean reencoded;

                if (srcCheck.isValidMp3 && srcCheck.isCbr320) {
                    reencoded = false;
                    copyFile(srcCopy, rawMp3);
                } else {
                    reencoded = true;
                    decodeAndEncode320(jobId, srcCopy, rawMp3);
                }

                checkCancelled(jobId);
                emitProgress(jobId, "tagging", 88);
                byte[] coverBytes = null;
                if (artworkId != null && !artworkId.isEmpty()) {
                    File artFile = new File(getArtworkDir(), artworkId + ".jpg");
                    if (artFile.exists()) {
                        coverBytes = Mp3Tools.readFileBytes(artFile);
                    }
                }

                Mp3Tools.writeId3v23ToFile(
                    rawMp3,
                    taggedMp3,
                    title,
                    "DIMENUVEL",
                    albumTitle,
                    trackNumber,
                    year,
                    genre,
                    coverBytes
                );

                checkCancelled(jobId);
                emitProgress(jobId, "verifying", 94);
                Mp3Tools.Inspection verified = Mp3Tools.inspectMp3File(taggedMp3);
                if (!verified.isValidMp3 || !verified.isCbr320 || taggedMp3.length() < 1024) {
                    throw new IOException("Output MP3 failed 320 kbps CBR verification");
                }

                checkCancelled(jobId);
                emitProgress(jobId, "saving", 98);
                if (finalFile.exists()) finalFile.delete();
                if (!taggedMp3.renameTo(finalFile)) {
                    copyFile(taggedMp3, finalFile);
                }

                emitProgress(jobId, "saving", 100);
                JSObject res = new JSObject();
                res.put("audioFileName", finalFile.getName());
                res.put("durationSec", verified.durationSec);
                res.put("bitrateKbps", 320);
                res.put("sampleRateHz", verified.sampleRateHz);
                res.put("channels", verified.channels);
                res.put("reencoded", reencoded);
                res.put("fileSizeBytes", finalFile.length());
                call.resolve(res);
            } catch (Exception ex) {
                if (finalFile.exists() && cancelledJobs.contains(jobId)) {
                    finalFile.delete();
                }
                call.reject(ex.getMessage() != null ? ex.getMessage() : "Conversion failed");
            } finally {
                cancelledJobs.remove(jobId);
                if (srcCopy.exists()) srcCopy.delete();
                if (rawMp3.exists()) rawMp3.delete();
                if (taggedMp3.exists()) taggedMp3.delete();
            }
        });
    }

    private void checkCancelled(String jobId) throws InterruptedException {
        if (cancelledJobs.contains(jobId) || Thread.currentThread().isInterrupted()) {
            throw new InterruptedException("Conversion cancelled");
        }
    }

    private void emitProgress(String jobId, String stage, int percent) {
        JSObject data = new JSObject();
        data.put("jobId", jobId);
        data.put("stage", stage);
        data.put("percent", percent);
        notifyListeners("conversionProgress", data);
    }

    private void decodeAndEncode320(String jobId, File srcFile, File outMp3) throws Exception {
        emitProgress(jobId, "decoding", 24);
        MediaExtractor extractor = new MediaExtractor();
        MediaCodec codec = null;
        Jump3rMp3Encoder encoder = null;
        try (FileOutputStream fos = new FileOutputStream(outMp3)) {
            extractor.setDataSource(srcFile.getAbsolutePath());
            int audioTrackIndex = -1;
            MediaFormat audioFormat = null;
            for (int i = 0; i < extractor.getTrackCount(); i++) {
                MediaFormat fmt = extractor.getTrackFormat(i);
                String mime = fmt.getString(MediaFormat.KEY_MIME);
                if (mime != null && mime.startsWith("audio/")) {
                    audioTrackIndex = i;
                    audioFormat = fmt;
                    break;
                }
            }
            if (audioTrackIndex < 0 || audioFormat == null) {
                throw new IOException("No audio stream found in selected file");
            }

            extractor.selectTrack(audioTrackIndex);
            String mime = audioFormat.getString(MediaFormat.KEY_MIME);
            long durationUs = audioFormat.containsKey(MediaFormat.KEY_DURATION)
                ? audioFormat.getLong(MediaFormat.KEY_DURATION)
                : 0L;
            int sampleRate = audioFormat.containsKey(MediaFormat.KEY_SAMPLE_RATE)
                ? audioFormat.getInteger(MediaFormat.KEY_SAMPLE_RATE)
                : 44100;
            int channels = audioFormat.containsKey(MediaFormat.KEY_CHANNEL_COUNT)
                ? audioFormat.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
                : 2;

            codec = MediaCodec.createDecoderByType(mime);
            codec.configure(audioFormat, null, null, 0);
            codec.start();

            encoder = new Jump3rMp3Encoder(sampleRate, channels);
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            boolean inputDone = false;
            boolean outputDone = false;
            int pcmEncoding = AudioFormat.ENCODING_PCM_16BIT;

            while (!outputDone) {
                checkCancelled(jobId);
                if (!inputDone) {
                    int inIndex = codec.dequeueInputBuffer(10000);
                    if (inIndex >= 0) {
                        ByteBuffer inputBuffer = codec.getInputBuffer(inIndex);
                        int sampleSize = inputBuffer != null ? extractor.readSampleData(inputBuffer, 0) : -1;
                        if (sampleSize < 0) {
                            codec.queueInputBuffer(inIndex, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                            inputDone = true;
                        } else {
                            long pts = extractor.getSampleTime();
                            codec.queueInputBuffer(inIndex, 0, sampleSize, pts, 0);
                            extractor.advance();
                        }
                    }
                }

                int outIndex = codec.dequeueOutputBuffer(info, 10000);
                if (outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    MediaFormat outFmt = codec.getOutputFormat();
                    int newRate = outFmt.containsKey(MediaFormat.KEY_SAMPLE_RATE)
                        ? outFmt.getInteger(MediaFormat.KEY_SAMPLE_RATE)
                        : sampleRate;
                    int newChannels = outFmt.containsKey(MediaFormat.KEY_CHANNEL_COUNT)
                        ? outFmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
                        : channels;
                    if (outFmt.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
                        pcmEncoding = outFmt.getInteger(MediaFormat.KEY_PCM_ENCODING);
                    }
                    if (newRate != sampleRate || newChannels != channels) {
                        sampleRate = newRate;
                        channels = newChannels;
                        encoder.close();
                        encoder = new Jump3rMp3Encoder(sampleRate, channels);
                    }
                } else if (outIndex >= 0) {
                    ByteBuffer outBuf = codec.getOutputBuffer(outIndex);
                    if (outBuf != null && info.size > 0) {
                        outBuf.position(info.offset);
                        outBuf.limit(info.offset + info.size);
                        byte[] chunk = new byte[info.size];
                        outBuf.get(chunk);
                        if (pcmEncoding == AudioFormat.ENCODING_PCM_FLOAT) {
                            chunk = floatPcmTo16BitLE(chunk);
                        }
                        encoder.encodePcm16LE(chunk, chunk.length, channels, fos);
                    }
                    codec.releaseOutputBuffer(outIndex, false);
                    if (durationUs > 0 && info.presentationTimeUs > 0) {
                        int pct = 28 + (int) Math.min(56, (info.presentationTimeUs * 56L) / durationUs);
                        emitProgress(jobId, "encoding", pct);
                    }
                    if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                        outputDone = true;
                    }
                }
            }

            encoder.finish(fos);
            fos.flush();
        } finally {
            if (encoder != null) encoder.close();
            if (codec != null) {
                try { codec.stop(); } catch (Exception ignored) {}
                try { codec.release(); } catch (Exception ignored) {}
            }
            extractor.release();
        }
    }

    private byte[] floatPcmTo16BitLE(byte[] floatBytes) {
        int samples = floatBytes.length / 4;
        byte[] out = new byte[samples * 2];
        for (int i = 0; i < samples; i++) {
            int bits = (floatBytes[i * 4] & 0xFF)
                | ((floatBytes[i * 4 + 1] & 0xFF) << 8)
                | ((floatBytes[i * 4 + 2] & 0xFF) << 16)
                | ((floatBytes[i * 4 + 3] & 0xFF) << 24);
            float f = Math.max(-1f, Math.min(1f, Float.intBitsToFloat(bits)));
            short s = (short) Math.round(f * 32767f);
            out[i * 2] = (byte) (s & 0xFF);
            out[i * 2 + 1] = (byte) ((s >> 8) & 0xFF);
        }
        return out;
    }

    private void copyFile(File src, File dst) throws IOException {
        try (FileInputStream fis = new FileInputStream(src);
             FileOutputStream fos = new FileOutputStream(dst)) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = fis.read(buf)) != -1) {
                fos.write(buf, 0, n);
            }
        }
    }

    @PluginMethod
    public void saveArtworkFile(PluginCall call) {
        String artworkId = call.getString("artworkId", "");
        String base64 = call.getString("base64Data", "");
        if (artworkId.isEmpty() || base64.isEmpty()) {
            call.reject("Invalid artwork arguments");
            return;
        }
        try {
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            File out = new File(getArtworkDir(), artworkId + ".jpg");
            try (FileOutputStream fos = new FileOutputStream(out)) {
                fos.write(bytes);
            }
            call.resolve();
        } catch (Exception ex) {
            call.reject(ex.getMessage());
        }
    }

    @PluginMethod
    public void readArtworkFile(PluginCall call) {
        String artworkId = call.getString("artworkId", "");
        File file = new File(getArtworkDir(), artworkId + ".jpg");
        if (!file.exists()) {
            JSObject ret = new JSObject();
            ret.put("base64Data", "");
            call.resolve(ret);
            return;
        }
        try {
            byte[] bytes = Mp3Tools.readFileBytes(file);
            JSObject ret = new JSObject();
            ret.put("base64Data", Base64.encodeToString(bytes, Base64.NO_WRAP));
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject(ex.getMessage());
        }
    }

    @PluginMethod
    public void deleteArtworkFile(PluginCall call) {
        String artworkId = call.getString("artworkId", "");
        File file = new File(getArtworkDir(), artworkId + ".jpg");
        if (file.exists()) file.delete();
        call.resolve();
    }

    @PluginMethod
    public void checkAudioFileExists(PluginCall call) {
        String audioFileName = call.getString("audioFileName", "");
        File file = new File(getAudioDir(), audioFileName);
        JSObject ret = new JSObject();
        ret.put("exists", file.exists() && file.length() > 0);
        ret.put("sizeBytes", file.exists() ? file.length() : 0L);
        call.resolve(ret);
    }

    @PluginMethod
    public void readAudioFileBase64(PluginCall call) {
        String audioFileName = call.getString("audioFileName", "");
        File file = new File(getAudioDir(), audioFileName);
        if (!file.exists()) {
            call.reject("Audio file not found");
            return;
        }
        workerExecutor.execute(() -> {
            try {
                byte[] bytes = Mp3Tools.readFileBytes(file);
                JSObject ret = new JSObject();
                ret.put("base64Data", Base64.encodeToString(bytes, Base64.NO_WRAP));
                call.resolve(ret);
            } catch (Exception ex) {
                call.reject(ex.getMessage());
            }
        });
    }

    @PluginMethod
    public void deleteAudioFile(PluginCall call) {
        String audioFileName = call.getString("audioFileName", "");
        File file = new File(getAudioDir(), audioFileName);
        if (file.exists()) file.delete();
        call.resolve();
    }

    @PluginMethod
    public void saveExportFile(PluginCall call) {
        String fileName = call.getString("fileName", "DIMENUVEL.zip");
        String mimeType = call.getString("mimeType", "application/zip");
        String base64 = call.getString("base64Data", "");
        if (base64.isEmpty()) {
            call.reject("Empty export payload");
            return;
        }
        pendingExportBytes = Base64.decode(base64, Base64.DEFAULT);
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeType);
        intent.putExtra(Intent.EXTRA_TITLE, fileName);
        startActivityForResult(call, intent, "handleExportSaveResult");
    }

    @ActivityCallback
    private void handleExportSaveResult(PluginCall call, ActivityResult result) {
        byte[] data = pendingExportBytes;
        pendingExportBytes = null;
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("Export cancelled");
            return;
        }
        Uri uri = result.getData().getData();
        if (data == null) {
            call.reject("Missing export bytes");
            return;
        }
        try (OutputStream os = getContext().getContentResolver().openOutputStream(uri)) {
            if (os == null) throw new IOException("Cannot write destination URI");
            os.write(data);
            os.flush();
            JSObject ret = new JSObject();
            ret.put("savedUri", uri.toString());
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject(ex.getMessage());
        }
    }

    @PluginMethod
    public void shareExportFile(PluginCall call) {
        String fileName = call.getString("fileName", "DIMENUVEL.zip");
        String mimeType = call.getString("mimeType", "application/zip");
        String base64 = call.getString("base64Data", "");
        String chooserTitle = call.getString("chooserTitle", "MUSAK Export");
        if (base64.isEmpty()) {
            call.reject("Empty export payload");
            return;
        }
        try {
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            File shareDir = new File(getContext().getCacheDir(), "musak_exports");
            if (!shareDir.exists()) shareDir.mkdirs();
            File shareFile = new File(shareDir, fileName);
            try (FileOutputStream fos = new FileOutputStream(shareFile)) {
                fos.write(bytes);
            }
            Uri contentUri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                shareFile
            );
            Intent shareIntent = new Intent(Intent.ACTION_SEND);
            shareIntent.setType(mimeType);
            shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(shareIntent, chooserTitle));
            call.resolve();
        } catch (Exception ex) {
            call.reject(ex.getMessage());
        }
    }

    @PluginMethod
    public void setPlaybackQueue(PluginCall call) {
        JSArray items = call.getArray("items");
        int startIndex = call.getInt("startIndex", 0);
        boolean autoPlay = call.getBoolean("autoPlay", true);
        if (items == null) {
            call.reject("Missing items");
            return;
        }

        List<MediaItem> mediaItems = new ArrayList<>();
        for (int i = 0; i < items.length(); i++) {
            try {
                org.json.JSONObject obj = items.getJSONObject(i);
                String trackId = obj.getString("trackId");
                String title = obj.getString("title");
                String albumTitle = obj.optString("albumTitle", "MUSAK");
                String artist = obj.optString("artist", "DIMENUVEL");
                String audioFileName = obj.getString("audioFileName");
                String artworkId = obj.optString("artworkId", "");

                File audioFile = new File(getAudioDir(), audioFileName);
                MediaMetadata.Builder metaBuilder = new MediaMetadata.Builder()
                    .setTitle(title)
                    .setArtist(artist)
                    .setAlbumTitle(albumTitle);

                if (!artworkId.isEmpty()) {
                    File artFile = new File(getArtworkDir(), artworkId + ".jpg");
                    if (artFile.exists()) {
                        metaBuilder.setArtworkUri(Uri.fromFile(artFile));
                        try {
                            byte[] artBytes = Mp3Tools.readFileBytes(artFile);
                            metaBuilder.setArtworkData(artBytes, MediaMetadata.PICTURE_TYPE_FRONT_COVER);
                        } catch (Exception ignored) {
                        }
                    }
                }

                MediaItem item = new MediaItem.Builder()
                    .setMediaId(trackId)
                    .setUri(Uri.fromFile(audioFile))
                    .setMediaMetadata(metaBuilder.build())
                    .build();
                mediaItems.add(item);
            } catch (Exception ignored) {
            }
        }

        ensureMediaController(() -> {
            if (mediaController == null) {
                call.reject("MediaController unavailable");
                return;
            }
            int clampedIndex = Math.max(0, Math.min(startIndex, Math.max(0, mediaItems.size() - 1)));
            mediaController.setMediaItems(mediaItems, clampedIndex, 0L);
            mediaController.prepare();
            if (autoPlay) {
                mediaController.play();
            }
            notifyPlaybackChanged();
            call.resolve();
        });
    }

    @PluginMethod
    public void play(PluginCall call) {
        ensureMediaController(() -> {
            if (mediaController != null) mediaController.play();
            notifyPlaybackChanged();
            call.resolve();
        });
    }

    @PluginMethod
    public void pause(PluginCall call) {
        ensureMediaController(() -> {
            if (mediaController != null) mediaController.pause();
            notifyPlaybackChanged();
            call.resolve();
        });
    }

    @PluginMethod
    public void seekTo(PluginCall call) {
        double sec = call.getDouble("positionSec", 0.0);
        ensureMediaController(() -> {
            if (mediaController != null) mediaController.seekTo((long) (sec * 1000.0));
            notifyPlaybackChanged();
            call.resolve();
        });
    }

    @PluginMethod
    public void next(PluginCall call) {
        ensureMediaController(() -> {
            if (mediaController != null && mediaController.hasNextMediaItem()) {
                mediaController.seekToNextMediaItem();
            }
            notifyPlaybackChanged();
            call.resolve();
        });
    }

    @PluginMethod
    public void previous(PluginCall call) {
        ensureMediaController(() -> {
            if (mediaController != null) {
                mediaController.seekToPrevious();
            }
            notifyPlaybackChanged();
            call.resolve();
        });
    }

    @PluginMethod
    public void setVolume(PluginCall call) {
        double vol = call.getDouble("volume", 1.0);
        ensureMediaController(() -> {
            if (mediaController != null) {
                mediaController.setVolume((float) Math.max(0.0, Math.min(1.0, vol)));
            }
            notifyPlaybackChanged();
            call.resolve();
        });
    }

    @PluginMethod
    public void setShuffle(PluginCall call) {
        boolean shuffle = call.getBoolean("shuffle", false);
        ensureMediaController(() -> {
            if (mediaController != null) {
                mediaController.setShuffleModeEnabled(shuffle);
            }
            notifyPlaybackChanged();
            call.resolve();
        });
    }

    @PluginMethod
    public void setRepeatMode(PluginCall call) {
        String mode = call.getString("repeatMode", "off");
        int mediaRepeat = "one".equals(mode)
            ? Player.REPEAT_MODE_ONE
            : ("all".equals(mode) ? Player.REPEAT_MODE_ALL : Player.REPEAT_MODE_OFF);
        ensureMediaController(() -> {
            if (mediaController != null) {
                mediaController.setRepeatMode(mediaRepeat);
            }
            notifyPlaybackChanged();
            call.resolve();
        });
    }

    @PluginMethod
    public void getPlaybackState(PluginCall call) {
        ensureMediaController(() -> {
            if (mediaController == null) {
                JSObject empty = new JSObject();
                empty.put("currentTrackId", org.json.JSONObject.NULL);
                empty.put("isPlaying", false);
                empty.put("currentTimeSec", 0.0);
                empty.put("durationSec", 0.0);
                empty.put("volume", 1.0);
                empty.put("shuffle", false);
                empty.put("repeatMode", "off");
                call.resolve(empty);
                return;
            }
            call.resolve(buildPlaybackSnapshot(mediaController));
        });
    }
}
