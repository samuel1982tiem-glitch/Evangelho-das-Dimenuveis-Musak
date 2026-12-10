package com.dimenuvel.musak;

import android.Manifest;
import android.app.Activity;
import android.app.PendingIntent;
import android.app.RecoverableSecurityException;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.media.AudioFormat;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMetadataRetriever;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.util.Size;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.Player;
import androidx.media3.session.MediaController;
import androidx.media3.session.SessionCommand;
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
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

@CapacitorPlugin(
    name = "MusakAudio",
    permissions = {
        @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications"),
        @Permission(strings = { Manifest.permission.READ_MEDIA_AUDIO }, alias = "mediaAudio"),
        @Permission(strings = { Manifest.permission.READ_EXTERNAL_STORAGE }, alias = "storageAudio")
    }
)
public class MusakAudioPlugin extends Plugin {
    private final ExecutorService workerExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService artworkExecutor = Executors.newFixedThreadPool(2);
    private final Set<String> cancelledJobs = Collections.newSetFromMap(new ConcurrentHashMap<>());
    private final Set<String> noArtworkUris = Collections.newSetFromMap(new ConcurrentHashMap<>());
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private static final class PendingId3Write {
        PluginCall call;
        Uri targetUri;
        File taggedTempFile;
        String title;
        String artist;
        String album;
        int trackNumber;
        String year;
        byte[] previewJpegBytes;
    }

    private MediaController mediaController;
    private ListenableFuture<MediaController> controllerFuture;
    private byte[] pendingExportBytes;
    private ActivityResultLauncher<IntentSenderRequest> writePermissionLauncher;
    private PendingId3Write pendingId3Write;
    private PendingId3Write pendingId3Copy;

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

    private File getDeviceArtCacheDir() {
        File dir = new File(getContext().getCacheDir(), "musak_device_art");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private static String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                sb.append(String.format(Locale.ROOT, "%02x", b));
            }
            return sb.toString();
        } catch (Exception ex) {
            return Integer.toHexString(input.hashCode());
        }
    }

    private static byte[] scaleImageToJpeg(byte[] rawBytes, int maxSizePx, int quality) {
        if (rawBytes == null || rawBytes.length == 0) return null;
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.length, bounds);
            int w = bounds.outWidth;
            int h = bounds.outHeight;
            if (w <= 0 || h <= 0) return null;

            int sampleSize = 1;
            while ((w / sampleSize) > maxSizePx * 2 || (h / sampleSize) > maxSizePx * 2) {
                sampleSize *= 2;
            }
            BitmapFactory.Options decodeOpts = new BitmapFactory.Options();
            decodeOpts.inSampleSize = sampleSize;
            Bitmap decoded = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.length, decodeOpts);
            if (decoded == null) return null;

            Bitmap scaled = decoded;
            int dw = decoded.getWidth();
            int dh = decoded.getHeight();
            if (dw > maxSizePx || dh > maxSizePx) {
                float ratio = Math.min((float) maxSizePx / dw, (float) maxSizePx / dh);
                int nw = Math.max(1, Math.round(dw * ratio));
                int nh = Math.max(1, Math.round(dh * ratio));
                scaled = Bitmap.createScaledBitmap(decoded, nw, nh, true);
                if (scaled != decoded) decoded.recycle();
            }

            ByteArrayOutputStream out = new ByteArrayOutputStream();
            scaled.compress(Bitmap.CompressFormat.JPEG, quality, out);
            scaled.recycle();
            return out.toByteArray();
        } catch (Exception ex) {
            return null;
        }
    }

    private byte[] extractScaledArtworkJpeg(Uri audioUri, int maxSizePx, boolean allowLoad) {
        if (audioUri == null) return null;
        String keyStr = audioUri.toString();
        String cacheName = sha256Hex(keyStr) + ".jpg";
        File cached = new File(getDeviceArtCacheDir(), cacheName);
        if (cached.exists() && cached.length() > 0) {
            try {
                return Mp3Tools.readFileBytes(cached);
            } catch (Exception ignored) {
            }
        }
        if (!allowLoad || noArtworkUris.contains(keyStr)) {
            return null;
        }

        byte[] rawEmbedded = null;
        MediaMetadataRetriever mmr = new MediaMetadataRetriever();
        try {
            mmr.setDataSource(getContext(), audioUri);
            rawEmbedded = mmr.getEmbeddedPicture();
        } catch (Exception ignored) {
        } finally {
            try {
                mmr.release();
            } catch (Exception ignored) {
            }
        }

        byte[] jpeg = scaleImageToJpeg(rawEmbedded, maxSizePx, 86);

        if (jpeg == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                Bitmap thumb = getContext().getContentResolver().loadThumbnail(
                    audioUri,
                    new Size(maxSizePx, maxSizePx),
                    null
                );
                if (thumb != null) {
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    thumb.compress(Bitmap.CompressFormat.JPEG, 86, out);
                    thumb.recycle();
                    byte[] arr = out.toByteArray();
                    if (arr.length > 0) jpeg = arr;
                }
            } catch (Exception ignored) {
            }
        }

        if (jpeg != null && jpeg.length > 0) {
            try (FileOutputStream fos = new FileOutputStream(cached)) {
                fos.write(jpeg);
            } catch (Exception ignored) {
            }
            return jpeg;
        }

        noArtworkUris.add(keyStr);
        return null;
    }

    private String toJpegDataUrl(byte[] jpegBytes) {
        if (jpegBytes == null || jpegBytes.length == 0) return null;
        return "data:image/jpeg;base64," + Base64.encodeToString(jpegBytes, Base64.NO_WRAP);
    }

    @Override
    public void load() {
        super.load();
        try {
            writePermissionLauncher = getBridge().registerForActivityResult(
                new ActivityResultContracts.StartIntentSenderForResult(),
                this::handleId3WritePermissionResult
            );
        } catch (Exception ignored) {
            writePermissionLauncher = null;
        }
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
        artworkExecutor.shutdownNow();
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

    private String getAudioPermissionAlias() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU ? "mediaAudio" : "storageAudio";
    }

    @PluginMethod
    public void checkDeviceAudioPermission(PluginCall call) {
        JSObject ret = new JSObject();
        boolean granted = getPermissionState(getAudioPermissionAlias()) == PermissionState.GRANTED;
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void scanDeviceAudio(PluginCall call) {
        String alias = getAudioPermissionAlias();
        if (getPermissionState(alias) != PermissionState.GRANTED) {
            requestPermissionForAlias(alias, call, "deviceAudioPermissionCallback");
            return;
        }
        runMediaStoreAudioScan(call);
    }

    @PermissionCallback
    private void deviceAudioPermissionCallback(PluginCall call) {
        if (getPermissionState(getAudioPermissionAlias()) == PermissionState.GRANTED) {
            runMediaStoreAudioScan(call);
        } else {
            JSObject ret = new JSObject();
            ret.put("granted", false);
            ret.put("tracks", new JSArray());
            call.resolve(ret);
        }
    }

    private void runMediaStoreAudioScan(PluginCall call) {
        workerExecutor.execute(() -> {
            JSArray tracksArr = new JSArray();
            String[] projection = new String[]{
                MediaStore.Audio.Media._ID,
                MediaStore.Audio.Media.TITLE,
                MediaStore.Audio.Media.ARTIST,
                MediaStore.Audio.Media.ALBUM,
                MediaStore.Audio.Media.DURATION,
                MediaStore.Audio.Media.DISPLAY_NAME,
                MediaStore.Audio.Media.SIZE,
                MediaStore.Audio.Media.DATE_ADDED,
                MediaStore.Audio.Media.DATE_MODIFIED
            };
            String selection =
                MediaStore.Audio.Media.IS_RINGTONE + " = 0 AND " +
                MediaStore.Audio.Media.IS_NOTIFICATION + " = 0 AND " +
                MediaStore.Audio.Media.IS_ALARM + " = 0 AND " +
                MediaStore.Audio.Media.DURATION + " > 0";

            try (Cursor cursor = getContext().getContentResolver().query(
                MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                projection,
                selection,
                null,
                MediaStore.Audio.Media.TITLE + " COLLATE NOCASE ASC"
            )) {
                if (cursor != null) {
                    int idIdx = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID);
                    int titleIdx = cursor.getColumnIndex(MediaStore.Audio.Media.TITLE);
                    int artistIdx = cursor.getColumnIndex(MediaStore.Audio.Media.ARTIST);
                    int albumIdx = cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM);
                    int durIdx = cursor.getColumnIndex(MediaStore.Audio.Media.DURATION);
                    int nameIdx = cursor.getColumnIndex(MediaStore.Audio.Media.DISPLAY_NAME);
                    int sizeIdx = cursor.getColumnIndex(MediaStore.Audio.Media.SIZE);
                    int addedIdx = cursor.getColumnIndex(MediaStore.Audio.Media.DATE_ADDED);
                    int modIdx = cursor.getColumnIndex(MediaStore.Audio.Media.DATE_MODIFIED);

                    while (cursor.moveToNext()) {
                        long mediaId = cursor.getLong(idIdx);
                        Uri contentUri = ContentUris.withAppendedId(
                            MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                            mediaId
                        );
                        String fileName = nameIdx >= 0 ? cursor.getString(nameIdx) : "";
                        if (fileName == null) fileName = "";
                        String title = titleIdx >= 0 ? cursor.getString(titleIdx) : "";
                        if (title == null || title.trim().isEmpty()) {
                            title = stripAudioExtension(fileName);
                        }
                        if (title.trim().isEmpty()) title = "Audio " + mediaId;

                        String artist = artistIdx >= 0 ? cursor.getString(artistIdx) : "";
                        if (artist == null || "<unknown>".equalsIgnoreCase(artist.trim())) artist = "";

                        String albumTitle = albumIdx >= 0 ? cursor.getString(albumIdx) : "";
                        if (albumTitle == null || "<unknown>".equalsIgnoreCase(albumTitle.trim())) albumTitle = "";

                        long durMs = durIdx >= 0 ? cursor.getLong(durIdx) : 0L;
                        double durSec = Math.max(0.0, durMs / 1000.0);
                        long fileSizeBytes = sizeIdx >= 0 ? Math.max(0L, cursor.getLong(sizeIdx)) : 0L;
                        long dateAddedMs = addedIdx >= 0 ? Math.max(0L, cursor.getLong(addedIdx)) * 1000L : 0L;
                        long lastModifiedMs = modIdx >= 0 ? Math.max(0L, cursor.getLong(modIdx)) * 1000L : 0L;

                        JSObject item = new JSObject();
                        item.put("id", "dev_ms_" + mediaId);
                        item.put("title", title.trim());
                        item.put("artist", artist.trim());
                        item.put("albumTitle", albumTitle.trim());
                        item.put("durationSec", durSec);
                        item.put("uri", contentUri.toString());
                        item.put("fileName", fileName);
                        item.put("fileSizeBytes", fileSizeBytes);
                        item.put("dateAddedMs", dateAddedMs);
                        item.put("lastModifiedMs", lastModifiedMs);
                        tracksArr.put(item);
                    }
                }
                JSObject ret = new JSObject();
                ret.put("granted", true);
                ret.put("tracks", tracksArr);
                call.resolve(ret);
            } catch (Exception ex) {
                call.reject(ex.getMessage() != null ? ex.getMessage() : "Device audio scan failed");
            }
        });
    }

    @PluginMethod
    public void pickMultipleAudioFiles(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("audio/*");
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
        );
        startActivityForResult(call, intent, "handleMultipleAudioPickResult");
    }

    @ActivityCallback
    private void handleMultipleAudioPickResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("Selection cancelled");
            return;
        }
        Intent data = result.getData();
        List<Uri> uris = new ArrayList<>();
        ClipData clip = data.getClipData();
        if (clip != null) {
            for (int i = 0; i < clip.getItemCount(); i++) {
                Uri u = clip.getItemAt(i).getUri();
                if (u != null) uris.add(u);
            }
        } else if (data.getData() != null) {
            uris.add(data.getData());
        }
        if (uris.isEmpty()) {
            call.reject("Selection cancelled");
            return;
        }

        workerExecutor.execute(() -> {
            JSArray tracksArr = new JSArray();
            for (Uri uri : uris) {
                try {
                    getContext().getContentResolver().takePersistableUriPermission(
                        uri,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                    );
                } catch (Exception ignored) {
                    try {
                        getContext().getContentResolver().takePersistableUriPermission(
                            uri,
                            Intent.FLAG_GRANT_READ_URI_PERMISSION
                        );
                    } catch (Exception ignored2) {
                    }
                }

                String fileName = "audio";
                long fileSizeBytes = 0L;
                long lastModifiedMs = 0L;
                try (Cursor cursor = getContext().getContentResolver().query(uri, null, null, null, null)) {
                    if (cursor != null && cursor.moveToFirst()) {
                        int nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                        if (nameIdx >= 0 && cursor.getString(nameIdx) != null) {
                            fileName = cursor.getString(nameIdx);
                        }
                        int sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE);
                        if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
                            fileSizeBytes = Math.max(0L, cursor.getLong(sizeIdx));
                        }
                        int modIdx = cursor.getColumnIndex("last_modified");
                        if (modIdx >= 0 && !cursor.isNull(modIdx)) {
                            lastModifiedMs = Math.max(0L, cursor.getLong(modIdx));
                        }
                    }
                } catch (Exception ignored) {
                }

                String title = "";
                String artist = "";
                String albumTitle = "";
                double durationSec = 0.0;
                String artDataUrl = null;
                MediaMetadataRetriever mmr = new MediaMetadataRetriever();
                try {
                    mmr.setDataSource(getContext(), uri);
                    String t = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE);
                    String a = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST);
                    String al = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM);
                    String d = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
                    if (t != null) title = t.trim();
                    if (a != null) artist = a.trim();
                    if (al != null) albumTitle = al.trim();
                    if (d != null) {
                        durationSec = Math.max(0.0, Long.parseLong(d) / 1000.0);
                    }
                    byte[] embedded = mmr.getEmbeddedPicture();
                    byte[] scaled = scaleImageToJpeg(embedded, 512, 86);
                    if (scaled != null) {
                        File cached = new File(getDeviceArtCacheDir(), sha256Hex(uri.toString()) + ".jpg");
                        try (FileOutputStream fos = new FileOutputStream(cached)) {
                            fos.write(scaled);
                        } catch (Exception ignored) {
                        }
                        artDataUrl = toJpegDataUrl(scaled);
                    }
                } catch (Exception ignored) {
                } finally {
                    try {
                        mmr.release();
                    } catch (Exception ignored) {
                    }
                }

                if (title.isEmpty()) {
                    title = stripAudioExtension(fileName);
                }
                if (title.isEmpty()) {
                    title = "Audio";
                }

                JSObject obj = new JSObject();
                obj.put("id", "dev_doc_" + Math.abs(uri.toString().hashCode()) + "_" + UUID.randomUUID().toString().substring(0, 6));
                obj.put("title", title);
                obj.put("artist", artist);
                obj.put("albumTitle", albumTitle);
                obj.put("durationSec", durationSec);
                obj.put("uri", uri.toString());
                obj.put("fileName", fileName);
                obj.put("fileSizeBytes", fileSizeBytes);
                obj.put("dateAddedMs", lastModifiedMs);
                obj.put("lastModifiedMs", lastModifiedMs);
                if (artDataUrl != null) {
                    obj.put("artworkDataUrl", artDataUrl);
                }
                tracksArr.put(obj);
            }

            JSObject ret = new JSObject();
            ret.put("tracks", tracksArr);
            call.resolve(ret);
        });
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
    public void getDeviceAudioArtwork(PluginCall call) {
        String uriStr = call.getString("uri", "");
        String audioFileName = call.getString("audioFileName", "");
        int maxSize = call.getInt("maxSize", 512);
        int clampedSize = Math.max(128, Math.min(1024, maxSize));

        artworkExecutor.execute(() -> {
            byte[] jpegBytes = null;
            if (!uriStr.isEmpty()) {
                jpegBytes = extractScaledArtworkJpeg(Uri.parse(uriStr), clampedSize, true);
            } else if (!audioFileName.isEmpty()) {
                File audioFile = new File(getAudioDir(), audioFileName);
                if (audioFile.exists()) {
                    jpegBytes = extractScaledArtworkJpeg(Uri.fromFile(audioFile), clampedSize, true);
                }
            }
            JSObject ret = new JSObject();
            if (jpegBytes != null && jpegBytes.length > 0) {
                ret.put("artworkDataUrl", toJpegDataUrl(jpegBytes));
            } else {
                ret.put("artworkDataUrl", org.json.JSONObject.NULL);
            }
            call.resolve(ret);
        });
    }

    private void copyUriToFile(Uri sourceUri, File destFile) throws IOException {
        try (InputStream is = getContext().getContentResolver().openInputStream(sourceUri);
             FileOutputStream fos = new FileOutputStream(destFile)) {
            if (is == null) {
                throw new IOException("Cannot open source audio file");
            }
            byte[] buf = new byte[32768];
            int n;
            while ((n = is.read(buf)) != -1) {
                fos.write(buf, 0, n);
            }
            fos.flush();
        }
    }

    private void writeFileToContentUri(File srcFile, Uri destUri) throws IOException, SecurityException {
        OutputStream out = null;
        try {
            try {
                out = getContext().getContentResolver().openOutputStream(destUri, "wt");
            } catch (SecurityException se) {
                throw se;
            } catch (Exception ignored) {
                out = null;
            }
            if (out == null) {
                out = getContext().getContentResolver().openOutputStream(destUri, "w");
            }
            if (out == null) {
                throw new IOException("Cannot open destination URI for writing");
            }
            try (FileInputStream fis = new FileInputStream(srcFile)) {
                byte[] buf = new byte[32768];
                int n;
                while ((n = fis.read(buf)) != -1) {
                    out.write(buf, 0, n);
                }
                out.flush();
            }
        } finally {
            if (out != null) {
                try {
                    out.close();
                } catch (Exception ignored) {
                }
            }
        }
    }

    private void updateDeviceArtCacheAfterEdit(Uri uri, byte[] previewJpegBytes) {
        if (uri == null) return;
        String keyStr = uri.toString();
        File cached = new File(getDeviceArtCacheDir(), sha256Hex(keyStr) + ".jpg");
        if (previewJpegBytes != null && previewJpegBytes.length > 0) {
            noArtworkUris.remove(keyStr);
            try (FileOutputStream fos = new FileOutputStream(cached)) {
                fos.write(previewJpegBytes);
            } catch (Exception ignored) {
            }
        } else {
            noArtworkUris.add(keyStr);
            if (cached.exists()) {
                cached.delete();
            }
        }
    }

    private void notifyMediaStoreUpdated(Uri targetUri, PendingId3Write pending) {
        if (targetUri == null) return;
        try {
            if ("media".equals(targetUri.getAuthority())) {
                ContentValues cv = new ContentValues();
                if (pending.title != null && !pending.title.isEmpty()) {
                    cv.put(MediaStore.Audio.Media.TITLE, pending.title);
                }
                if (pending.artist != null) {
                    cv.put(MediaStore.Audio.Media.ARTIST, pending.artist);
                }
                if (pending.album != null) {
                    cv.put(MediaStore.Audio.Media.ALBUM, pending.album);
                }
                if (cv.size() > 0) {
                    try {
                        getContext().getContentResolver().update(targetUri, cv, null, null);
                    } catch (Exception ignored) {
                    }
                }
                try (Cursor cursor = getContext().getContentResolver().query(
                    targetUri,
                    new String[]{ MediaStore.MediaColumns.DATA },
                    null,
                    null,
                    null
                )) {
                    if (cursor != null && cursor.moveToFirst()) {
                        int dataIdx = cursor.getColumnIndex(MediaStore.MediaColumns.DATA);
                        String fsPath = dataIdx >= 0 ? cursor.getString(dataIdx) : null;
                        if (fsPath != null && !fsPath.isEmpty()) {
                            MediaScannerConnection.scanFile(
                                getContext(),
                                new String[]{ fsPath },
                                new String[]{ "audio/mpeg" },
                                null
                            );
                        }
                    }
                } catch (Exception ignored) {
                }
            }
            getContext().getContentResolver().notifyChange(targetUri, null);
        } catch (Exception ignored) {
        }
    }

    private JSObject buildId3WriteResponse(Uri savedUri, boolean savedAsCopy, PendingId3Write pending) {
        JSObject ret = new JSObject();
        ret.put("savedUri", savedUri.toString());
        ret.put("savedAsCopy", savedAsCopy);
        ret.put("title", pending.title != null ? pending.title : "");
        ret.put("artist", pending.artist != null ? pending.artist : "");
        ret.put("album", pending.album != null ? pending.album : "");
        ret.put("trackNumber", pending.trackNumber);
        ret.put("year", pending.year != null ? pending.year : "");
        if (pending.previewJpegBytes != null && pending.previewJpegBytes.length > 0) {
            ret.put("artworkDataUrl", toJpegDataUrl(pending.previewJpegBytes));
        } else {
            ret.put("artworkDataUrl", org.json.JSONObject.NULL);
        }
        return ret;
    }

    private static String describeAudioEncoding(String mime, boolean isMp3, int bitrateKbps, boolean isCbr320) {
        String lower = mime != null ? mime.toLowerCase(Locale.ROOT) : "";
        if (isMp3 || lower.contains("mpeg") || lower.contains("mp3")) {
            if (isCbr320) return "MP3 (MPEG-1 Layer III · 320 kbps CBR)";
            if (bitrateKbps > 0) return "MP3 (MPEG Audio · " + bitrateKbps + " kbps)";
            return "MP3 (MPEG Audio)";
        }
        if (lower.contains("mp4a") || lower.contains("aac") || lower.contains("mp4") || lower.contains("m4a")) {
            return bitrateKbps > 0 ? "AAC / M4A (" + bitrateKbps + " kbps)" : "AAC / M4A";
        }
        if (lower.contains("flac")) return "FLAC (Lossless)";
        if (lower.contains("wav") || lower.contains("raw") || lower.contains("pcm")) return "WAV / Linear PCM";
        if (lower.contains("ogg") || lower.contains("vorbis")) return "Ogg Vorbis";
        if (lower.contains("opus")) return "Opus Audio";
        return !lower.isEmpty() ? lower.toUpperCase(Locale.ROOT) : "Audio";
    }

    @PluginMethod
    public void getTrackFileInfo(PluginCall call) {
        String uriStr = call.getString("uri", "");
        String audioFileName = call.getString("audioFileName", "");
        if (uriStr.isEmpty() && audioFileName.isEmpty()) {
            call.reject("uri or audioFileName is required");
            return;
        }

        workerExecutor.execute(() -> {
            File tempCopy = null;
            try {
                String fileName = audioFileName;
                long fileSizeBytes = 0L;
                long createdAtMs = 0L;
                long modifiedAtMs = 0L;
                String mimeType = "";
                String locationLabel = "";
                int bitrateKbps = 0;
                int sampleRateHz = 0;
                int channels = 0;
                double durationSec = 0.0;
                boolean isCbr320 = false;
                String tagVersion = "";

                File targetLocalFile = null;
                Uri targetUri = null;

                if (!audioFileName.isEmpty()) {
                    targetLocalFile = new File(getAudioDir(), audioFileName);
                    if (!targetLocalFile.exists()) {
                        call.reject("Audio file not found");
                        return;
                    }
                    fileName = targetLocalFile.getName();
                    fileSizeBytes = targetLocalFile.length();
                    modifiedAtMs = targetLocalFile.lastModified();
                    createdAtMs = modifiedAtMs;
                    mimeType = "audio/mpeg";
                    locationLabel = "Private Library Storage";
                } else {
                    targetUri = Uri.parse(uriStr);
                    try (Cursor cursor = getContext().getContentResolver().query(targetUri, null, null, null, null)) {
                        if (cursor != null && cursor.moveToFirst()) {
                            int nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                            if (nameIdx >= 0 && cursor.getString(nameIdx) != null) {
                                fileName = cursor.getString(nameIdx);
                            }
                            int sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE);
                            if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
                                fileSizeBytes = Math.max(0L, cursor.getLong(sizeIdx));
                            }
                            int addedIdx = cursor.getColumnIndex(MediaStore.Audio.Media.DATE_ADDED);
                            if (addedIdx >= 0 && !cursor.isNull(addedIdx)) {
                                createdAtMs = Math.max(0L, cursor.getLong(addedIdx)) * 1000L;
                            }
                            int modIdx = cursor.getColumnIndex(MediaStore.Audio.Media.DATE_MODIFIED);
                            if (modIdx >= 0 && !cursor.isNull(modIdx)) {
                                modifiedAtMs = Math.max(0L, cursor.getLong(modIdx)) * 1000L;
                            }
                            int docModIdx = cursor.getColumnIndex("last_modified");
                            if (modifiedAtMs == 0L && docModIdx >= 0 && !cursor.isNull(docModIdx)) {
                                modifiedAtMs = Math.max(0L, cursor.getLong(docModIdx));
                            }
                            int mimeIdx = cursor.getColumnIndex(MediaStore.MediaColumns.MIME_TYPE);
                            if (mimeIdx >= 0 && cursor.getString(mimeIdx) != null) {
                                mimeType = cursor.getString(mimeIdx);
                            }
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                                int relIdx = cursor.getColumnIndex(MediaStore.MediaColumns.RELATIVE_PATH);
                                if (relIdx >= 0 && cursor.getString(relIdx) != null) {
                                    locationLabel = cursor.getString(relIdx);
                                }
                            }
                            if (locationLabel.isEmpty()) {
                                int dataIdx = cursor.getColumnIndex(MediaStore.MediaColumns.DATA);
                                if (dataIdx >= 0 && cursor.getString(dataIdx) != null) {
                                    File parent = new File(cursor.getString(dataIdx)).getParentFile();
                                    if (parent != null) locationLabel = parent.getName();
                                }
                            }
                        }
                    } catch (Exception ignored) {
                    }
                    if (mimeType.isEmpty()) {
                        String probed = getContext().getContentResolver().getType(targetUri);
                        if (probed != null) mimeType = probed;
                    }
                    if (locationLabel.isEmpty()) {
                        String path = targetUri.getLastPathSegment();
                        if (path != null && path.contains("/")) {
                            int idx = path.lastIndexOf('/');
                            if (idx > 0) locationLabel = path.substring(0, idx);
                        }
                    }
                }

                // Extract audio codec metrics via MediaExtractor
                MediaExtractor extractor = new MediaExtractor();
                try {
                    if (targetLocalFile != null) {
                        extractor.setDataSource(targetLocalFile.getAbsolutePath());
                    } else {
                        extractor.setDataSource(getContext(), targetUri, null);
                    }
                    for (int i = 0; i < extractor.getTrackCount(); i++) {
                        MediaFormat fmt = extractor.getTrackFormat(i);
                        String fmtMime = fmt.getString(MediaFormat.KEY_MIME);
                        if (fmtMime != null && fmtMime.startsWith("audio/")) {
                            if (mimeType.isEmpty()) mimeType = fmtMime;
                            if (fmt.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
                                sampleRateHz = fmt.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                            }
                            if (fmt.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
                                channels = fmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                            }
                            if (fmt.containsKey(MediaFormat.KEY_BIT_RATE)) {
                                int br = fmt.getInteger(MediaFormat.KEY_BIT_RATE);
                                if (br > 0) bitrateKbps = Math.round(br / 1000f);
                            }
                            if (fmt.containsKey(MediaFormat.KEY_DURATION)) {
                                long durUs = fmt.getLong(MediaFormat.KEY_DURATION);
                                if (durUs > 0) durationSec = durUs / 1_000_000.0;
                            }
                            break;
                        }
                    }
                } catch (Exception ignored) {
                } finally {
                    try {
                        extractor.release();
                    } catch (Exception ignored) {
                    }
                }

                // Fallback bitrate/duration via MediaMetadataRetriever
                if (bitrateKbps == 0 || durationSec <= 0.0 || mimeType.isEmpty()) {
                    MediaMetadataRetriever mmr = new MediaMetadataRetriever();
                    try {
                        if (targetLocalFile != null) {
                            mmr.setDataSource(targetLocalFile.getAbsolutePath());
                        } else {
                            mmr.setDataSource(getContext(), targetUri);
                        }
                        if (bitrateKbps == 0) {
                            String brStr = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITRATE);
                            if (brStr != null) bitrateKbps = Math.round(Long.parseLong(brStr) / 1000f);
                        }
                        if (durationSec <= 0.0) {
                            String dStr = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
                            if (dStr != null) durationSec = Math.max(0.0, Long.parseLong(dStr) / 1000.0);
                        }
                        if (mimeType.isEmpty()) {
                            String mStr = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_MIMETYPE);
                            if (mStr != null) mimeType = mStr;
                        }
                    } catch (Exception ignored) {
                    } finally {
                        try {
                            mmr.release();
                        } catch (Exception ignored) {
                        }
                    }
                }

                boolean looksMp3 = (fileName != null && fileName.toLowerCase(Locale.ROOT).endsWith(".mp3"))
                    || (mimeType != null && (mimeType.toLowerCase(Locale.ROOT).contains("mpeg") || mimeType.toLowerCase(Locale.ROOT).contains("mp3")));

                if (looksMp3) {
                    File inspectFile = targetLocalFile;
                    if (inspectFile == null && targetUri != null) {
                        tempCopy = new File(getTempDir(), "info_" + UUID.randomUUID().toString() + ".mp3");
                        copyUriToFile(targetUri, tempCopy);
                        inspectFile = tempCopy;
                        if (fileSizeBytes == 0L) fileSizeBytes = tempCopy.length();
                    }
                    if (inspectFile != null && inspectFile.exists()) {
                        Mp3Tools.ParsedId3Metadata parsed = Mp3Tools.parseAllId3Tags(inspectFile);
                        if (parsed.tagVersion != null) tagVersion = parsed.tagVersion;
                        Mp3Tools.Inspection info = Mp3Tools.inspectMp3File(inspectFile);
                        if (info.isValidMp3) {
                            isCbr320 = info.isCbr320;
                            if (info.bitrateKbps > 0) bitrateKbps = info.bitrateKbps;
                            if (info.sampleRateHz > 0) sampleRateHz = info.sampleRateHz;
                            if (info.channels > 0) channels = info.channels;
                            if (info.durationSec > 0) durationSec = info.durationSec;
                        }
                    }
                }

                if (createdAtMs == 0L && modifiedAtMs > 0L) createdAtMs = modifiedAtMs;

                JSObject ret = new JSObject();
                ret.put("fileName", fileName != null ? fileName : "");
                ret.put("fileSizeBytes", fileSizeBytes);
                ret.put("mimeType", mimeType != null ? mimeType : "");
                ret.put("encoding", describeAudioEncoding(mimeType, looksMp3, bitrateKbps, isCbr320));
                ret.put("bitrateKbps", bitrateKbps);
                ret.put("isCbr320", isCbr320);
                ret.put("sampleRateHz", sampleRateHz);
                ret.put("channels", channels);
                ret.put("durationSec", durationSec);
                ret.put("tagVersion", tagVersion);
                ret.put("createdAtMs", createdAtMs);
                ret.put("modifiedAtMs", modifiedAtMs);
                ret.put("locationLabel", locationLabel);
                call.resolve(ret);
            } catch (Exception ex) {
                call.reject(ex.getMessage() != null ? ex.getMessage() : "Failed to inspect audio file");
            } finally {
                if (tempCopy != null && tempCopy.exists()) tempCopy.delete();
            }
        });
    }

    @PluginMethod
    public void readDeviceMp3Id3Tag(PluginCall call) {
        String uriStr = call.getString("uri", "");
        String audioFileName = call.getString("audioFileName", "");
        if (uriStr.isEmpty() && audioFileName.isEmpty()) {
            call.reject("uri or audioFileName is required");
            return;
        }
        workerExecutor.execute(() -> {
            File tempFile = null;
            try {
                File inspectTarget;
                if (!audioFileName.isEmpty()) {
                    inspectTarget = new File(getAudioDir(), audioFileName);
                    if (!inspectTarget.exists()) {
                        call.reject("Audio file not found");
                        return;
                    }
                } else {
                    tempFile = new File(getTempDir(), "id3_read_" + UUID.randomUUID().toString() + ".mp3");
                    Uri uri = Uri.parse(uriStr);
                    copyUriToFile(uri, tempFile);
                    inspectTarget = tempFile;
                }

                Mp3Tools.ParsedId3Metadata parsed = Mp3Tools.parseAllId3Tags(inspectTarget);
                boolean hasTag = parsed.hasId3v2 || parsed.hasId3v1;

                byte[] coverBytes = parsed.coverArtBytes;
                if ((coverBytes == null || coverBytes.length == 0) && hasTag) {
                    MediaMetadataRetriever mmr = new MediaMetadataRetriever();
                    try {
                        mmr.setDataSource(inspectTarget.getAbsolutePath());
                        coverBytes = mmr.getEmbeddedPicture();
                    } catch (Exception ignored) {
                    } finally {
                        try {
                            mmr.release();
                        } catch (Exception ignored) {
                        }
                    }
                }
                byte[] previewJpeg = scaleImageToJpeg(coverBytes, 512, 88);

                JSObject ret = new JSObject();
                ret.put("hasId3Tag", hasTag);
                ret.put("tagVersion", parsed.tagVersion != null ? parsed.tagVersion : "");
                ret.put("title", parsed.title != null ? parsed.title : "");
                ret.put("artist", parsed.artist != null ? parsed.artist : "");
                ret.put("album", parsed.album != null ? parsed.album : "");
                ret.put("trackNumber", parsed.trackNumber > 0 ? parsed.trackNumber : org.json.JSONObject.NULL);
                ret.put("year", parsed.year != null ? parsed.year : "");
                ret.put("genre", parsed.genre != null ? parsed.genre : "");
                if (previewJpeg != null && previewJpeg.length > 0) {
                    ret.put("artworkDataUrl", toJpegDataUrl(previewJpeg));
                } else {
                    ret.put("artworkDataUrl", org.json.JSONObject.NULL);
                }
                call.resolve(ret);
            } catch (Exception ex) {
                call.reject(ex.getMessage() != null ? ex.getMessage() : "Failed to read MP3 ID3 tag");
            } finally {
                if (tempFile != null && tempFile.exists()) tempFile.delete();
            }
        });
    }

    @PluginMethod
    public void writeDeviceMp3Id3Tag(PluginCall call) {
        String uriStr = call.getString("uri", "");
        String audioFileName = call.getString("audioFileName", "");
        if (uriStr.isEmpty() && audioFileName.isEmpty()) {
            call.reject("uri or audioFileName is required");
            return;
        }
        String title = call.getString("title", "");
        String artist = call.getString("artist", "");
        String album = call.getString("album", "");
        int trackNumber = call.getInt("trackNumber", 0);
        String year = call.getString("year", "");
        String genre = call.getString("genre", "");
        String coverBase64 = call.getString("coverBase64", "");
        boolean removeCover = Boolean.TRUE.equals(call.getBoolean("removeCover", false));
        boolean keepExistingCover = Boolean.TRUE.equals(call.getBoolean("keepExistingCover", true));
        boolean saveAsCopy = Boolean.TRUE.equals(call.getBoolean("saveAsCopy", false));
        String suggestedFileName = call.getString("suggestedFileName", "track.mp3");

        workerExecutor.execute(() -> {
            File srcTemp = null;
            File outTemp = new File(getTempDir(), "id3_out_" + UUID.randomUUID().toString() + ".mp3");
            try {
                File localLibraryFile = !audioFileName.isEmpty() ? new File(getAudioDir(), audioFileName) : null;
                File sourceForWrite;
                Uri targetUri = !uriStr.isEmpty() ? Uri.parse(uriStr) : null;

                if (localLibraryFile != null) {
                    if (!localLibraryFile.exists()) {
                        call.reject("Audio file not found");
                        return;
                    }
                    sourceForWrite = localLibraryFile;
                    targetUri = Uri.fromFile(localLibraryFile);
                } else {
                    srcTemp = new File(getTempDir(), "id3_src_" + UUID.randomUUID().toString() + ".mp3");
                    copyUriToFile(targetUri, srcTemp);
                    sourceForWrite = srcTemp;
                }

                byte[] coverForTag = null;
                if (!removeCover) {
                    if (coverBase64 != null && !coverBase64.isEmpty()) {
                        String rawB64 = coverBase64.contains(",")
                            ? coverBase64.substring(coverBase64.indexOf(',') + 1)
                            : coverBase64;
                        byte[] decoded = Base64.decode(rawB64, Base64.DEFAULT);
                        coverForTag = scaleImageToJpeg(decoded, 1000, 90);
                    } else if (keepExistingCover) {
                        Mp3Tools.ParsedId3Metadata existing = Mp3Tools.parseAllId3Tags(sourceForWrite);
                        if (existing.coverArtBytes != null && existing.coverArtBytes.length > 0) {
                            coverForTag = scaleImageToJpeg(existing.coverArtBytes, 1000, 90);
                            if (coverForTag == null) {
                                coverForTag = existing.coverArtBytes;
                            }
                        } else {
                            MediaMetadataRetriever mmr = new MediaMetadataRetriever();
                            try {
                                mmr.setDataSource(sourceForWrite.getAbsolutePath());
                                byte[] embedded = mmr.getEmbeddedPicture();
                                coverForTag = scaleImageToJpeg(embedded, 1000, 90);
                            } catch (Exception ignored) {
                            } finally {
                                try {
                                    mmr.release();
                                } catch (Exception ignored) {
                                }
                            }
                        }
                    }
                }

                byte[] previewJpeg = coverForTag != null ? scaleImageToJpeg(coverForTag, 512, 86) : null;

                Mp3Tools.writeDeviceId3v23ToFile(
                    sourceForWrite,
                    outTemp,
                    title != null ? title.trim() : "",
                    artist != null ? artist.trim() : "",
                    album != null ? album.trim() : "",
                    Math.max(0, trackNumber),
                    year != null ? year.trim() : "",
                    genre != null ? genre.trim() : "",
                    coverForTag
                );

                if (srcTemp != null && srcTemp.exists()) srcTemp.delete();

                PendingId3Write pending = new PendingId3Write();
                pending.call = call;
                pending.targetUri = targetUri;
                pending.taggedTempFile = outTemp;
                pending.title = title != null ? title.trim() : "";
                pending.artist = artist != null ? artist.trim() : "";
                pending.album = album != null ? album.trim() : "";
                pending.trackNumber = Math.max(0, trackNumber);
                pending.year = year != null ? year.trim() : "";
                pending.previewJpegBytes = previewJpeg;

                if (localLibraryFile != null && !saveAsCopy) {
                    try (FileInputStream fis = new FileInputStream(outTemp);
                         FileOutputStream fos = new FileOutputStream(localLibraryFile, false)) {
                        byte[] buf = new byte[32768];
                        int n;
                        while ((n = fis.read(buf)) != -1) {
                            fos.write(buf, 0, n);
                        }
                        fos.flush();
                    }
                    if (outTemp.exists()) outTemp.delete();
                    updateDeviceArtCacheAfterEdit(targetUri, previewJpeg);
                    call.resolve(buildId3WriteResponse(targetUri, false, pending));
                    return;
                }

                if (saveAsCopy) {
                    if (pendingId3Copy != null && pendingId3Copy.taggedTempFile != null && pendingId3Copy.taggedTempFile.exists()) {
                        pendingId3Copy.taggedTempFile.delete();
                    }
                    pendingId3Copy = pending;
                    String safeName = (suggestedFileName != null && !suggestedFileName.trim().isEmpty())
                        ? suggestedFileName.trim()
                        : "track.mp3";
                    if (!safeName.toLowerCase(Locale.ROOT).endsWith(".mp3")) {
                        safeName = safeName + ".mp3";
                    }
                    Intent createIntent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    createIntent.addCategory(Intent.CATEGORY_OPENABLE);
                    createIntent.setType("audio/mpeg");
                    createIntent.putExtra(Intent.EXTRA_TITLE, safeName);
                    mainHandler.post(() -> startActivityForResult(call, createIntent, "handleSaveTaggedMp3CopyResult"));
                    return;
                }

                try {
                    writeFileToContentUri(outTemp, targetUri);
                    if (outTemp.exists()) outTemp.delete();
                    updateDeviceArtCacheAfterEdit(targetUri, previewJpeg);
                    notifyMediaStoreUpdated(targetUri, pending);
                    call.resolve(buildId3WriteResponse(targetUri, false, pending));
                    return;
                } catch (SecurityException secEx) {
                    PendingIntent writePi = null;
                    try {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && "media".equals(targetUri.getAuthority())) {
                            writePi = MediaStore.createWriteRequest(
                                getContext().getContentResolver(),
                                Collections.singletonList(targetUri)
                            );
                        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && secEx instanceof RecoverableSecurityException) {
                            writePi = ((RecoverableSecurityException) secEx).getUserAction().getActionIntent();
                        }
                    } catch (Exception ignored) {
                        writePi = null;
                    }

                    if (writePi != null && writePermissionLauncher != null) {
                        if (pendingId3Write != null && pendingId3Write.taggedTempFile != null && pendingId3Write.taggedTempFile.exists()) {
                            pendingId3Write.taggedTempFile.delete();
                        }
                        pendingId3Write = pending;
                        final IntentSenderRequest req = new IntentSenderRequest.Builder(writePi.getIntentSender()).build();
                        mainHandler.post(() -> {
                            try {
                                writePermissionLauncher.launch(req);
                            } catch (Exception launchEx) {
                                PendingId3Write p = pendingId3Write;
                                pendingId3Write = null;
                                if (p != null && p.taggedTempFile != null && p.taggedTempFile.exists()) {
                                    p.taggedTempFile.delete();
                                }
                                call.reject("PERMISSION_DENIED_READONLY");
                            }
                        });
                        return;
                    }

                    if (outTemp.exists()) outTemp.delete();
                    call.reject("PERMISSION_DENIED_READONLY");
                    return;
                }
            } catch (Exception ex) {
                if (srcTemp != null && srcTemp.exists()) srcTemp.delete();
                if (outTemp.exists()) outTemp.delete();
                call.reject(ex.getMessage() != null ? ex.getMessage() : "Failed to write MP3 ID3 tag");
            }
        });
    }

    private void handleId3WritePermissionResult(ActivityResult result) {
        PendingId3Write pending = pendingId3Write;
        pendingId3Write = null;
        if (pending == null || pending.call == null) return;

        if (result == null || result.getResultCode() != Activity.RESULT_OK) {
            if (pending.taggedTempFile != null && pending.taggedTempFile.exists()) {
                pending.taggedTempFile.delete();
            }
            pending.call.reject("PERMISSION_DENIED_READONLY");
            return;
        }

        workerExecutor.execute(() -> {
            try {
                writeFileToContentUri(pending.taggedTempFile, pending.targetUri);
                updateDeviceArtCacheAfterEdit(pending.targetUri, pending.previewJpegBytes);
                notifyMediaStoreUpdated(pending.targetUri, pending);
                pending.call.resolve(buildId3WriteResponse(pending.targetUri, false, pending));
            } catch (Exception ex) {
                pending.call.reject("PERMISSION_DENIED_READONLY");
            } finally {
                if (pending.taggedTempFile != null && pending.taggedTempFile.exists()) {
                    pending.taggedTempFile.delete();
                }
            }
        });
    }

    @ActivityCallback
    private void handleSaveTaggedMp3CopyResult(PluginCall call, ActivityResult result) {
        PendingId3Write pending = pendingId3Copy;
        pendingId3Copy = null;
        if (pending == null) {
            if (call != null) call.reject("Write state lost");
            return;
        }
        PluginCall activeCall = pending.call != null ? pending.call : call;
        if (result == null || result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            if (pending.taggedTempFile != null && pending.taggedTempFile.exists()) {
                pending.taggedTempFile.delete();
            }
            if (activeCall != null) activeCall.reject("Save cancelled");
            return;
        }

        Uri destUri = result.getData().getData();
        workerExecutor.execute(() -> {
            try {
                writeFileToContentUri(pending.taggedTempFile, destUri);
                updateDeviceArtCacheAfterEdit(destUri, pending.previewJpegBytes);
                if (activeCall != null) {
                    activeCall.resolve(buildId3WriteResponse(destUri, true, pending));
                }
            } catch (Exception ex) {
                if (activeCall != null) {
                    activeCall.reject(ex.getMessage() != null ? ex.getMessage() : "Failed to save MP3 copy");
                }
            } finally {
                if (pending.taggedTempFile != null && pending.taggedTempFile.exists()) {
                    pending.taggedTempFile.delete();
                }
            }
        });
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

                byte[] coverBytes = null;
                String extractedArtworkId = null;
                if (artworkId != null && !artworkId.isEmpty()) {
                    File artFile = new File(getArtworkDir(), artworkId + ".jpg");
                    if (artFile.exists()) {
                        coverBytes = Mp3Tools.readFileBytes(artFile);
                    }
                }
                if (coverBytes == null) {
                    MediaMetadataRetriever artMmr = new MediaMetadataRetriever();
                    try {
                        artMmr.setDataSource(srcCopy.getAbsolutePath());
                        byte[] embedded = artMmr.getEmbeddedPicture();
                        byte[] scaled = scaleImageToJpeg(embedded, 1000, 88);
                        if (scaled != null && scaled.length > 0) {
                            extractedArtworkId = "art_" + UUID.randomUUID().toString();
                            File artOut = new File(getArtworkDir(), extractedArtworkId + ".jpg");
                            try (FileOutputStream fos = new FileOutputStream(artOut)) {
                                fos.write(scaled);
                            }
                            coverBytes = scaled;
                        }
                    } catch (Exception ignored) {
                    } finally {
                        try {
                            artMmr.release();
                        } catch (Exception ignored) {
                        }
                    }
                }

                checkCancelled(jobId);
                emitProgress(jobId, "inspecting", 16);
                Mp3Tools.Inspection srcCheck = Mp3Tools.inspectMp3File(srcCopy);
                boolean reencoded;

                if (srcCheck.isValidMp3 && srcCheck.isCbr320) {
                    reencoded = false;
                    checkCancelled(jobId);
                    emitProgress(jobId, "tagging", 75);
                    Mp3Tools.writeId3v23SliceToFile(
                        srcCopy,
                        taggedMp3,
                        srcCheck.audioStartOffset,
                        srcCheck.audioEndOffset,
                        title,
                        "DIMENUVEL",
                        albumTitle,
                        trackNumber,
                        year,
                        genre,
                        coverBytes
                    );
                } else {
                    reencoded = true;
                    decodeAndEncode320(jobId, srcCopy, rawMp3);
                    checkCancelled(jobId);
                    emitProgress(jobId, "tagging", 88);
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
                }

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
                if (extractedArtworkId != null) {
                    res.put("extractedArtworkId", extractedArtworkId);
                }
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
        String chooserTitle = call.getString("chooserTitle", getContext().getString(R.string.app_name) + " Export");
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
    public void pickZipFile(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{
            "application/zip", "application/x-zip-compressed", "application/octet-stream"
        });
        startActivityForResult(call, intent, "handleZipPickResult");
    }

    @ActivityCallback
    private void handleZipPickResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("Selection cancelled");
            return;
        }
        Uri uri = result.getData().getData();
        String name = "archive.zip";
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
        ret.put("name", name != null ? name : "archive.zip");
        ret.put("size", size);
        ret.put("mimeType", mime != null ? mime : "");
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelZipImport(PluginCall call) {
        String jobId = call.getString("jobId", "");
        if (!jobId.isEmpty()) {
            cancelledJobs.add(jobId);
        }
        call.resolve();
    }

    @PluginMethod
    public void importLibraryZip(PluginCall call) {
        String jobId = call.getString("jobId", "");
        String sourceUriStr = call.getString("sourceUri", "");
        if (jobId.isEmpty() || sourceUriStr.isEmpty()) {
            call.reject("Invalid ZIP import arguments");
            return;
        }

        workerExecutor.execute(() -> {
            File zipTmp = new File(getTempDir(), "import_" + jobId + ".zip");
            List<File> createdFiles = new ArrayList<>();
            ZipFile zipFile = null;

            try {
                emitZipProgress(jobId, 2, 0, 0, "");
                Uri sourceUri = Uri.parse(sourceUriStr);
                try (InputStream is = getContext().getContentResolver().openInputStream(sourceUri);
                     FileOutputStream fos = new FileOutputStream(zipTmp)) {
                    if (is == null) throw new IOException("Cannot read selected ZIP file");
                    byte[] buf = new byte[32768];
                    int n;
                    while ((n = is.read(buf)) != -1) {
                        checkCancelled(jobId);
                        fos.write(buf, 0, n);
                    }
                }

                zipFile = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
                    ? new ZipFile(zipTmp, StandardCharsets.UTF_8)
                    : new ZipFile(zipTmp);

                Map<String, ZipEntry> exactEntries = new LinkedHashMap<>();
                Map<String, ZipEntry> lowerEntries = new HashMap<>();
                ZipEntry manifestEntry = null;
                String manifestDir = "";

                Enumeration<? extends ZipEntry> entries = zipFile.entries();
                while (entries.hasMoreElements()) {
                    checkCancelled(jobId);
                    ZipEntry entry = entries.nextElement();
                    if (entry.isDirectory()) continue;
                    String norm = normalizeZipPath(entry.getName());
                    if (norm.isEmpty() || isIgnoredZipPath(norm)) continue;

                    exactEntries.put(norm, entry);
                    String lower = norm.toLowerCase(Locale.ROOT);
                    lowerEntries.put(lower, entry);

                    if ("musak-library.json".equals(lower) || lower.endsWith("/musak-library.json")) {
                        manifestEntry = entry;
                        int slash = norm.lastIndexOf('/');
                        manifestDir = slash >= 0 ? norm.substring(0, slash + 1) : "";
                    }
                }

                List<JSObject> importedAlbums = new ArrayList<>();
                List<JSObject> importedTracks = new ArrayList<>();

                if (manifestEntry != null) {
                    importUsingManifest(
                        jobId,
                        zipFile,
                        manifestEntry,
                        manifestDir,
                        exactEntries,
                        lowerEntries,
                        createdFiles,
                        importedAlbums,
                        importedTracks
                    );
                } else {
                    importUsingFolderScan(
                        jobId,
                        zipFile,
                        exactEntries,
                        lowerEntries,
                        createdFiles,
                        importedAlbums,
                        importedTracks
                    );
                }

                if (importedTracks.isEmpty()) {
                    throw new IOException("NO_IMPORTABLE_TRACKS");
                }

                emitZipProgress(jobId, 100, importedTracks.size(), importedTracks.size(), "");

                JSArray albumsArr = new JSArray();
                for (JSObject a : importedAlbums) albumsArr.put(a);
                JSArray tracksArr = new JSArray();
                for (JSObject tr : importedTracks) tracksArr.put(tr);

                JSObject res = new JSObject();
                res.put("albums", albumsArr);
                res.put("tracks", tracksArr);
                call.resolve(res);
            } catch (Exception ex) {
                for (File f : createdFiles) {
                    if (f.exists()) f.delete();
                }
                call.reject(ex.getMessage() != null ? ex.getMessage() : "ZIP import failed");
            } finally {
                cancelledJobs.remove(jobId);
                if (zipFile != null) {
                    try { zipFile.close(); } catch (Exception ignored) {}
                }
                if (zipTmp.exists()) zipTmp.delete();
            }
        });
    }

    private void importUsingManifest(
        String jobId,
        ZipFile zipFile,
        ZipEntry manifestEntry,
        String manifestDir,
        Map<String, ZipEntry> exactEntries,
        Map<String, ZipEntry> lowerEntries,
        List<File> createdFiles,
        List<JSObject> outAlbums,
        List<JSObject> outTracks
    ) throws Exception {
        String jsonStr = new String(readZipEntryBytes(zipFile, manifestEntry), StandardCharsets.UTF_8);
        if (jsonStr.startsWith("\uFEFF")) jsonStr = jsonStr.substring(1);
        org.json.JSONObject manifest = new org.json.JSONObject(jsonStr);
        org.json.JSONArray rawAlbums = manifest.optJSONArray("albums");
        org.json.JSONArray rawTracks = manifest.optJSONArray("tracks");
        if (rawAlbums == null || rawTracks == null) {
            throw new IOException("Invalid musak-library.json");
        }

        Map<String, String> albumIdMap = new HashMap<>();
        Map<String, String> albumTitleMap = new HashMap<>();
        Map<String, String> albumYearMap = new HashMap<>();
        Map<String, String> albumGenreMap = new HashMap<>();
        Map<String, String> albumArtworkIdMap = new HashMap<>();
        Map<String, byte[]> albumCoverBytesMap = new HashMap<>();
        long now = System.currentTimeMillis();

        for (int i = 0; i < rawAlbums.length(); i++) {
            checkCancelled(jobId);
            org.json.JSONObject srcAlb = rawAlbums.getJSONObject(i);
            String oldId = srcAlb.optString("id", "alb_" + i);
            String newId = "alb_" + UUID.randomUUID().toString();
            String title = srcAlb.optString("title", "Album").trim();
            if (title.isEmpty()) title = "Album";
            String releaseYear = srcAlb.optString("releaseYear", "").trim();
            String genre = srcAlb.optString("genre", "").trim();
            String description = srcAlb.optString("description", "").trim();
            String coverPath = srcAlb.optString("coverPath", "").trim();

            String artworkId = "";
            if (!coverPath.isEmpty()) {
                ZipEntry coverEntry = findZipEntry(manifestDir + coverPath, exactEntries, lowerEntries);
                if (coverEntry == null) coverEntry = findZipEntry(coverPath, exactEntries, lowerEntries);
                if (coverEntry != null) {
                    byte[] rawArt = readZipEntryBytes(zipFile, coverEntry);
                    byte[] normJpeg = normalizeImageToJpeg(rawArt);
                    if (normJpeg != null && normJpeg.length > 0) {
                        artworkId = "art_" + UUID.randomUUID().toString();
                        File artFile = new File(getArtworkDir(), artworkId + ".jpg");
                        try (FileOutputStream fos = new FileOutputStream(artFile)) {
                            fos.write(normJpeg);
                        }
                        createdFiles.add(artFile);
                        albumCoverBytesMap.put(newId, normJpeg);
                    }
                }
            }

            albumIdMap.put(oldId, newId);
            albumTitleMap.put(newId, title);
            albumYearMap.put(newId, releaseYear);
            albumGenreMap.put(newId, genre);
            if (!artworkId.isEmpty()) albumArtworkIdMap.put(newId, artworkId);

            JSObject albObj = new JSObject();
            albObj.put("id", newId);
            albObj.put("title", title);
            if (!releaseYear.isEmpty()) albObj.put("releaseYear", releaseYear);
            if (!genre.isEmpty()) albObj.put("genre", genre);
            if (!artworkId.isEmpty()) albObj.put("artworkId", artworkId);
            if (!description.isEmpty()) albObj.put("description", description);
            albObj.put("createdAt", now + i);
            albObj.put("updatedAt", now + i);
            outAlbums.add(albObj);
        }

        // Collect valid track entries
        List<org.json.JSONObject> validManifestTracks = new ArrayList<>();
        List<ZipEntry> trackZipEntries = new ArrayList<>();
        for (int i = 0; i < rawTracks.length(); i++) {
            org.json.JSONObject tr = rawTracks.getJSONObject(i);
            String audioPath = tr.optString("audioPath", "").trim();
            if (audioPath.isEmpty()) continue;
            ZipEntry audioEntry = findZipEntry(manifestDir + audioPath, exactEntries, lowerEntries);
            if (audioEntry == null) audioEntry = findZipEntry(audioPath, exactEntries, lowerEntries);
            if (audioEntry != null) {
                validManifestTracks.add(tr);
                trackZipEntries.add(audioEntry);
            }
        }

        int total = validManifestTracks.size();
        for (int i = 0; i < total; i++) {
            checkCancelled(jobId);
            org.json.JSONObject srcTr = validManifestTracks.get(i);
            ZipEntry audioEntry = trackZipEntries.get(i);

            String newTrackId = "trk_" + UUID.randomUUID().toString();
            String oldAlbId = srcTr.optString("albumId", "");
            String newAlbId = albumIdMap.get(oldAlbId);
            if (newAlbId == null) continue;

            String albTitle = albumTitleMap.get(newAlbId);
            String title = srcTr.optString("title", "").trim();
            if (title.isEmpty()) title = stripAudioExtension(getBaseName(audioEntry.getName()));
            int trackNumber = Math.max(1, srcTr.optInt("trackNumber", i + 1));
            String description = srcTr.optString("description", "").trim();
            String lyrics = srcTr.optString("lyrics", "").trim();
            if (lyrics.isEmpty()) {
                String lyricsPath = srcTr.optString("lyricsPath", "").trim();
                if (!lyricsPath.isEmpty()) {
                    ZipEntry lyrEntry = findZipEntry(manifestDir + lyricsPath, exactEntries, lowerEntries);
                    if (lyrEntry == null) lyrEntry = findZipEntry(lyricsPath, exactEntries, lowerEntries);
                    if (lyrEntry != null) {
                        lyrics = parseLyricsTxt(new String(readZipEntryBytes(zipFile, lyrEntry), StandardCharsets.UTF_8), title, albTitle);
                    }
                }
            }

            int pct = 5 + (int) Math.round((i * 93.0) / Math.max(1, total));
            emitZipProgress(jobId, pct, i + 1, total, getBaseName(audioEntry.getName()));

            JSObject trObj = processZipAudioEntry(
                jobId,
                zipFile,
                audioEntry,
                newTrackId,
                newAlbId,
                title,
                albTitle != null ? albTitle : "Album",
                trackNumber,
                albumYearMap.get(newAlbId),
                albumGenreMap.get(newAlbId),
                albumArtworkIdMap.get(newAlbId),
                albumCoverBytesMap.get(newAlbId),
                lyrics,
                description,
                now + i,
                createdFiles
            );
            outTracks.add(trObj);
        }
    }

    private void importUsingFolderScan(
        String jobId,
        ZipFile zipFile,
        Map<String, ZipEntry> exactEntries,
        Map<String, ZipEntry> lowerEntries,
        List<File> createdFiles,
        List<JSObject> outAlbums,
        List<JSObject> outTracks
    ) throws Exception {
        List<ZipEntry> audioEntries = new ArrayList<>();
        for (Map.Entry<String, ZipEntry> e : exactEntries.entrySet()) {
            String path = e.getKey();
            String lower = path.toLowerCase(Locale.ROOT);
            if (lower.contains("/lyrics/") || lower.startsWith("lyrics/")) continue;
            if (isSupportedAudioPath(lower)) {
                audioEntries.add(e.getValue());
            }
        }
        if (audioEntries.isEmpty()) {
            throw new IOException("NO_IMPORTABLE_TRACKS");
        }

        final class PendingAlbum {
            final String id = "alb_" + UUID.randomUUID().toString();
            String folderPrefix;
            String title;
            String releaseYear;
            String genre;
            String artworkId;
            byte[] coverBytes;
            int nextTrackCounter = 1;
        }

        Map<String, PendingAlbum> albumByKey = new LinkedHashMap<>();
        long now = System.currentTimeMillis();
        int total = audioEntries.size();

        for (int i = 0; i < total; i++) {
            checkCancelled(jobId);
            ZipEntry audioEntry = audioEntries.get(i);
            String fullPath = normalizeZipPath(audioEntry.getName());
            String baseFileName = getBaseName(fullPath);

            int pct = 5 + (int) Math.round((i * 93.0) / Math.max(1, total));
            emitZipProgress(jobId, pct, i + 1, total, baseFileName);

            File srcTmp = new File(getTempDir(), "zipscan_" + jobId + "_" + i + ".tmp");
            Mp3Tools.ParsedId3Metadata tags = new Mp3Tools.ParsedId3Metadata();
            try {
                writeZipEntryToFile(jobId, zipFile, audioEntry, srcTmp);
                if (fullPath.toLowerCase(Locale.ROOT).endsWith(".mp3")) {
                    tags = Mp3Tools.parseId3v2Tags(srcTmp);
                }

                int lastSlash = fullPath.lastIndexOf('/');
                String folderPath = lastSlash >= 0 ? fullPath.substring(0, lastSlash) : "";
                String relAfterPrefix = stripKnownMusakPrefix(fullPath);
                int relSlash = relAfterPrefix.lastIndexOf('/');
                String relFolderName = relSlash >= 0 ? relAfterPrefix.substring(0, relSlash) : "";
                if (relFolderName.contains("/")) {
                    relFolderName = relFolderName.substring(relFolderName.lastIndexOf('/') + 1);
                }

                String albumTitleCandidate = !relFolderName.isEmpty()
                    ? relFolderName
                    : (tags.album != null && !tags.album.isEmpty() ? tags.album : "DIMENUVEL");
                if (tags.album != null && !tags.album.isEmpty() && !relFolderName.isEmpty()) {
                    albumTitleCandidate = tags.album;
                }

                String albumKey = !folderPath.isEmpty()
                    ? ("dir:" + folderPath.toLowerCase(Locale.ROOT))
                    : ("title:" + albumTitleCandidate.toLowerCase(Locale.ROOT));

                PendingAlbum alb = albumByKey.get(albumKey);
                if (alb == null) {
                    alb = new PendingAlbum();
                    alb.folderPrefix = folderPath;
                    alb.title = albumTitleCandidate;
                    alb.releaseYear = tags.year != null ? tags.year : "";
                    alb.genre = tags.genre != null ? tags.genre : "";

                    // Look for folder Cover image first, else fallback to embedded APIC cover
                    byte[] rawCover = findFolderCoverBytes(zipFile, folderPath, exactEntries, lowerEntries);
                    if (rawCover == null && tags.coverArtBytes != null) {
                        rawCover = tags.coverArtBytes;
                    }
                    if (rawCover != null) {
                        byte[] normJpeg = normalizeImageToJpeg(rawCover);
                        if (normJpeg != null && normJpeg.length > 0) {
                            alb.artworkId = "art_" + UUID.randomUUID().toString();
                            File artFile = new File(getArtworkDir(), alb.artworkId + ".jpg");
                            try (FileOutputStream fos = new FileOutputStream(artFile)) {
                                fos.write(normJpeg);
                            }
                            createdFiles.add(artFile);
                            alb.coverBytes = normJpeg;
                        }
                    }
                    albumByKey.put(albumKey, alb);
                } else {
                    if ((alb.releaseYear == null || alb.releaseYear.isEmpty()) && tags.year != null) {
                        alb.releaseYear = tags.year;
                    }
                    if ((alb.genre == null || alb.genre.isEmpty()) && tags.genre != null) {
                        alb.genre = tags.genre;
                    }
                    if (alb.artworkId == null && tags.coverArtBytes != null) {
                        byte[] normJpeg = normalizeImageToJpeg(tags.coverArtBytes);
                        if (normJpeg != null && normJpeg.length > 0) {
                            alb.artworkId = "art_" + UUID.randomUUID().toString();
                            File artFile = new File(getArtworkDir(), alb.artworkId + ".jpg");
                            try (FileOutputStream fos = new FileOutputStream(artFile)) {
                                fos.write(normJpeg);
                            }
                            createdFiles.add(artFile);
                            alb.coverBytes = normJpeg;
                        }
                    }
                }

                String nameNoExt = stripAudioExtension(baseFileName);
                int parsedNum = 0;
                String parsedTitle = nameNoExt;
                Matcher m = Pattern.compile("^(\\d{1,3})\\s*[-._]\\s*(.+)$").matcher(nameNoExt);
                if (m.matches()) {
                    try {
                        parsedNum = Math.max(1, Integer.parseInt(m.group(1)));
                        parsedTitle = m.group(2).trim();
                    } catch (NumberFormatException ignored) {
                    }
                }

                String trackTitle = (tags.title != null && !tags.title.isEmpty()) ? tags.title : parsedTitle;
                if (trackTitle.isEmpty()) trackTitle = "Track";
                int trackNumber = tags.trackNumber > 0
                    ? tags.trackNumber
                    : (parsedNum > 0 ? parsedNum : alb.nextTrackCounter);
                alb.nextTrackCounter = Math.max(alb.nextTrackCounter, trackNumber) + 1;

                String lyrics = "";
                ZipEntry lyrEntry = findTrackLyricsEntry(folderPath, nameNoExt, exactEntries, lowerEntries);
                if (lyrEntry != null) {
                    lyrics = parseLyricsTxt(
                        new String(readZipEntryBytes(zipFile, lyrEntry), StandardCharsets.UTF_8),
                        trackTitle,
                        alb.title
                    );
                }

                byte[] effectiveCoverBytes = alb.coverBytes;
                String trackArtworkId = null;
                if (tags.coverArtBytes != null && tags.coverArtBytes.length > 0 && alb.coverBytes == null) {
                    byte[] normTrackArt = normalizeImageToJpeg(tags.coverArtBytes);
                    if (normTrackArt != null && normTrackArt.length > 0) {
                        trackArtworkId = "art_" + UUID.randomUUID().toString();
                        File artFile = new File(getArtworkDir(), trackArtworkId + ".jpg");
                        try (FileOutputStream fos = new FileOutputStream(artFile)) {
                            fos.write(normTrackArt);
                        }
                        createdFiles.add(artFile);
                        effectiveCoverBytes = normTrackArt;
                    }
                }

                String trackId = "trk_" + UUID.randomUUID().toString();
                JSObject trObj = processExtractedAudioFile(
                    jobId,
                    srcTmp,
                    fullPath,
                    trackId,
                    alb.id,
                    trackTitle,
                    alb.title,
                    trackNumber,
                    alb.releaseYear,
                    alb.genre,
                    trackArtworkId,
                    effectiveCoverBytes,
                    lyrics,
                    "",
                    now + i,
                    createdFiles
                );
                outTracks.add(trObj);
            } finally {
                if (srcTmp.exists()) srcTmp.delete();
            }
        }

        int idx = 0;
        for (PendingAlbum alb : albumByKey.values()) {
            JSObject albObj = new JSObject();
            albObj.put("id", alb.id);
            albObj.put("title", alb.title);
            if (alb.releaseYear != null && !alb.releaseYear.isEmpty()) albObj.put("releaseYear", alb.releaseYear);
            if (alb.genre != null && !alb.genre.isEmpty()) albObj.put("genre", alb.genre);
            if (alb.artworkId != null && !alb.artworkId.isEmpty()) albObj.put("artworkId", alb.artworkId);
            albObj.put("createdAt", now + idx);
            albObj.put("updatedAt", now + idx);
            outAlbums.add(albObj);
            idx += 1;
        }
    }

    private JSObject processZipAudioEntry(
        String jobId,
        ZipFile zipFile,
        ZipEntry audioEntry,
        String trackId,
        String albumId,
        String title,
        String albumTitle,
        int trackNumber,
        String year,
        String genre,
        String trackArtworkId,
        byte[] coverBytes,
        String lyrics,
        String description,
        long timestamp,
        List<File> createdFiles
    ) throws Exception {
        File srcTmp = new File(getTempDir(), trackId + "_zipsrc.tmp");
        try {
            writeZipEntryToFile(jobId, zipFile, audioEntry, srcTmp);
            return processExtractedAudioFile(
                jobId,
                srcTmp,
                audioEntry.getName(),
                trackId,
                albumId,
                title,
                albumTitle,
                trackNumber,
                year,
                genre,
                trackArtworkId,
                coverBytes,
                lyrics,
                description,
                timestamp,
                createdFiles
            );
        } finally {
            if (srcTmp.exists()) srcTmp.delete();
        }
    }

    private JSObject processExtractedAudioFile(
        String jobId,
        File srcTmp,
        String entryName,
        String trackId,
        String albumId,
        String title,
        String albumTitle,
        int trackNumber,
        String year,
        String genre,
        String trackArtworkId,
        byte[] coverBytes,
        String lyrics,
        String description,
        long timestamp,
        List<File> createdFiles
    ) throws Exception {
        File rawMp3 = new File(getTempDir(), trackId + "_zipraw.mp3");
        File taggedMp3 = new File(getTempDir(), trackId + "_ziptagged.mp3");
        File finalFile = new File(getAudioDir(), trackId + ".mp3");

        try {
            Mp3Tools.Inspection srcCheck = Mp3Tools.inspectMp3File(srcTmp);
            boolean reencoded;
            if (srcCheck.isValidMp3 && srcCheck.isCbr320) {
                reencoded = false;
                Mp3Tools.writeId3v23SliceToFile(
                    srcTmp,
                    taggedMp3,
                    srcCheck.audioStartOffset,
                    srcCheck.audioEndOffset,
                    title,
                    "DIMENUVEL",
                    albumTitle,
                    trackNumber,
                    year,
                    genre,
                    coverBytes
                );
            } else {
                reencoded = true;
                decodeAndEncode320(jobId, srcTmp, rawMp3);
                checkCancelled(jobId);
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
            }

            checkCancelled(jobId);
            Mp3Tools.Inspection verified = Mp3Tools.inspectMp3File(taggedMp3);
            if (!verified.isValidMp3 || !verified.isCbr320 || taggedMp3.length() < 1024) {
                throw new IOException("Imported track failed 320 kbps CBR verification: " + entryName);
            }

            if (finalFile.exists()) finalFile.delete();
            if (!taggedMp3.renameTo(finalFile)) {
                copyFile(taggedMp3, finalFile);
            }
            createdFiles.add(finalFile);

            String lower = entryName.toLowerCase(Locale.ROOT);
            String sourceFormat = (lower.endsWith(".m4a") || lower.endsWith(".mp4"))
                ? "m4a"
                : (lower.endsWith(".wav") ? "wav" : "mp3");

            JSObject tr = new JSObject();
            tr.put("id", trackId);
            tr.put("albumId", albumId);
            tr.put("title", title);
            tr.put("trackNumber", Math.max(1, trackNumber));
            tr.put("audioFileName", finalFile.getName());
            tr.put("durationSec", verified.durationSec);
            tr.put("bitrateKbps", 320);
            tr.put("sampleRateHz", verified.sampleRateHz);
            tr.put("channels", verified.channels);
            tr.put("sourceFormat", sourceFormat);
            tr.put("reencoded", reencoded);
            tr.put("fileSizeBytes", finalFile.length());
            if (trackArtworkId != null && !trackArtworkId.isEmpty()) {
                tr.put("artworkId", trackArtworkId);
            }
            if (lyrics != null && !lyrics.isEmpty()) {
                tr.put("lyrics", lyrics);
            }
            if (description != null && !description.isEmpty()) {
                tr.put("description", description);
            }
            tr.put("createdAt", timestamp);
            tr.put("updatedAt", timestamp);
            return tr;
        } finally {
            if (rawMp3.exists()) rawMp3.delete();
            if (taggedMp3.exists()) taggedMp3.delete();
        }
    }

    private void emitZipProgress(String jobId, int percent, int current, int total, String fileName) {
        JSObject data = new JSObject();
        data.put("jobId", jobId);
        data.put("percent", Math.max(0, Math.min(100, percent)));
        data.put("current", current);
        data.put("total", total);
        data.put("fileName", fileName != null ? fileName : "");
        notifyListeners("zipImportProgress", data);
    }

    private static String normalizeZipPath(String raw) {
        if (raw == null) return "";
        String clean = raw.replace('\\', '/').trim();
        while (clean.startsWith("/")) clean = clean.substring(1);
        return clean;
    }

    private static boolean isIgnoredZipPath(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.startsWith("__macosx/") || lower.contains("/__macosx/")) return true;
        String base = getBaseName(lower);
        return base.isEmpty() || base.startsWith("._") || ".ds_store".equals(base) || "thumbs.db".equals(base);
    }

    private static String getBaseName(String path) {
        int idx = path.lastIndexOf('/');
        return idx >= 0 ? path.substring(idx + 1) : path;
    }

    private static String stripAudioExtension(String name) {
        return name.replaceAll("(?i)\\.(mp3|m4a|mp4|wav)$", "");
    }

    private static boolean isSupportedAudioPath(String lowerPath) {
        return lowerPath.endsWith(".mp3")
            || lowerPath.endsWith(".m4a")
            || lowerPath.endsWith(".mp4")
            || lowerPath.endsWith(".wav");
    }

    private static String stripKnownMusakPrefix(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.startsWith("musak/dimenuvel/")) {
            return path.substring("musak/dimenuvel/".length());
        }
        if (lower.startsWith("musak/")) {
            return path.substring("musak/".length());
        }
        return path;
    }

    private static ZipEntry findZipEntry(
        String path,
        Map<String, ZipEntry> exactEntries,
        Map<String, ZipEntry> lowerEntries
    ) {
        String norm = normalizeZipPath(path);
        ZipEntry exact = exactEntries.get(norm);
        if (exact != null) return exact;
        return lowerEntries.get(norm.toLowerCase(Locale.ROOT));
    }

    private static byte[] readZipEntryBytes(ZipFile zf, ZipEntry entry) throws IOException {
        try (InputStream is = zf.getInputStream(entry);
             ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = is.read(buf)) != -1) {
                bos.write(buf, 0, n);
            }
            return bos.toByteArray();
        }
    }

    private void writeZipEntryToFile(String jobId, ZipFile zf, ZipEntry entry, File dst) throws Exception {
        try (InputStream is = zf.getInputStream(entry);
             FileOutputStream fos = new FileOutputStream(dst)) {
            byte[] buf = new byte[32768];
            int n;
            while ((n = is.read(buf)) != -1) {
                checkCancelled(jobId);
                fos.write(buf, 0, n);
            }
        }
    }

    private static byte[] findFolderCoverBytes(
        ZipFile zf,
        String folderPath,
        Map<String, ZipEntry> exactEntries,
        Map<String, ZipEntry> lowerEntries
    ) throws IOException {
        String prefix = folderPath.isEmpty() ? "" : (folderPath + "/");
        String[] candidates = {
            "Cover.jpg", "Cover.jpeg", "Cover.png", "Cover.webp",
            "cover.jpg", "cover.jpeg", "cover.png", "folder.jpg", "album.jpg"
        };
        for (String c : candidates) {
            ZipEntry e = findZipEntry(prefix + c, exactEntries, lowerEntries);
            if (e != null) {
                return readZipEntryBytes(zf, e);
            }
        }
        for (Map.Entry<String, ZipEntry> entry : exactEntries.entrySet()) {
            String key = entry.getKey();
            if (!key.startsWith(prefix)) continue;
            String rest = key.substring(prefix.length());
            if (rest.contains("/")) continue;
            String lower = rest.toLowerCase(Locale.ROOT);
            if (lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".png") || lower.endsWith(".webp")) {
                return readZipEntryBytes(zf, entry.getValue());
            }
        }
        return null;
    }

    private static ZipEntry findTrackLyricsEntry(
        String folderPath,
        String audioBaseNameNoExt,
        Map<String, ZipEntry> exactEntries,
        Map<String, ZipEntry> lowerEntries
    ) {
        String prefix = folderPath.isEmpty() ? "" : (folderPath + "/");
        ZipEntry e = findZipEntry(prefix + "Lyrics/" + audioBaseNameNoExt + ".txt", exactEntries, lowerEntries);
        if (e != null) return e;
        return findZipEntry(prefix + audioBaseNameNoExt + ".txt", exactEntries, lowerEntries);
    }

    private static String parseLyricsTxt(String raw, String trackTitle, String albumTitle) {
        if (raw == null) return "";
        String text = raw.replace("\r\n", "\n").replace('\r', '\n');
        if (text.startsWith("\uFEFF")) text = text.substring(1);
        text = text.trim();
        // Strip exported MUSAK header: "<Title>\nDIMENUVEL — <Album>\n\n..."
        String[] lines = text.split("\n", 4);
        if (lines.length >= 4 && lines[1].startsWith("DIMENUVEL") && lines[2].trim().isEmpty()) {
            return lines[3].trim();
        }
        return text;
    }

    private static byte[] normalizeImageToJpeg(byte[] rawBytes) {
        if (rawBytes == null || rawBytes.length == 0) return null;
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.length, bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;

            int maxDim = 1000;
            int sampleSize = 1;
            while ((bounds.outWidth / sampleSize) > maxDim * 2
                || (bounds.outHeight / sampleSize) > maxDim * 2) {
                sampleSize *= 2;
            }

            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = sampleSize;
            Bitmap decoded = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.length, opts);
            if (decoded == null) return null;

            int w = decoded.getWidth();
            int h = decoded.getHeight();
            double scale = Math.min(1.0, (double) maxDim / Math.max(w, h));
            int tw = Math.max(1, (int) Math.round(w * scale));
            int th = Math.max(1, (int) Math.round(h * scale));

            Bitmap target = Bitmap.createBitmap(tw, th, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(target);
            canvas.drawColor(Color.BLACK);
            Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG);
            canvas.drawBitmap(decoded, null, new Rect(0, 0, tw, th), paint);
            if (target != decoded) decoded.recycle();

            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            target.compress(Bitmap.CompressFormat.JPEG, 90, bos);
            target.recycle();
            return bos.toByteArray();
        } catch (Exception ignored) {
            return null;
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

        workerExecutor.execute(() -> {
            List<MediaItem> mediaItems = new ArrayList<>();
            int clampedTarget = Math.max(0, Math.min(startIndex, Math.max(0, items.length() - 1)));
            for (int i = 0; i < items.length(); i++) {
                try {
                    org.json.JSONObject obj = items.getJSONObject(i);
                    String trackId = obj.getString("trackId");
                    String title = obj.getString("title");
                    String albumTitle = obj.optString("albumTitle", getContext().getString(R.string.app_name));
                    String artist = obj.optString("artist", "DIMENUVEL");
                    String audioFileName = obj.optString("audioFileName", "");
                    String sourceUri = obj.optString("sourceUri", "");
                    String artworkId = obj.optString("artworkId", "");

                    MediaMetadata.Builder metaBuilder = new MediaMetadata.Builder()
                        .setTitle(title)
                        .setArtist(artist)
                        .setAlbumTitle(albumTitle);

                    Uri playbackUri;
                    if (!sourceUri.isEmpty()) {
                        playbackUri = Uri.parse(sourceUri);
                        if (artworkId.isEmpty()) {
                            boolean shouldExtract = (i == clampedTarget) || (Math.abs(i - clampedTarget) <= 2);
                            byte[] embedded = extractScaledArtworkJpeg(playbackUri, 512, shouldExtract);
                            if (embedded != null && embedded.length > 0) {
                                metaBuilder.setArtworkData(embedded, MediaMetadata.PICTURE_TYPE_FRONT_COVER);
                            }
                        }
                    } else {
                        File audioFile = new File(getAudioDir(), audioFileName);
                        playbackUri = Uri.fromFile(audioFile);
                        if (artworkId.isEmpty() && audioFile.exists() && i == clampedTarget) {
                            byte[] embedded = extractScaledArtworkJpeg(playbackUri, 512, true);
                            if (embedded != null && embedded.length > 0) {
                                metaBuilder.setArtworkData(embedded, MediaMetadata.PICTURE_TYPE_FRONT_COVER);
                            }
                        }
                    }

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
                        .setUri(playbackUri)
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
    public void stop(PluginCall call) {
        ensureMediaController(() -> {
            if (mediaController != null) {
                mediaController.stop();
                mediaController.clearMediaItems();
            }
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

    @PluginMethod
    public void setEqualizer(PluginCall call) {
        boolean enabled = call.getBoolean("enabled", false);
        int rawTuning = call.getInt("tuningHz", 440);
        int tuningHz = rawTuning == 432 ? 432 : 440;
        JSArray bandsArr = call.getArray("bands");
        double[] bands = new double[]{0.0, 0.0, 0.0, 0.0, 0.0};
        if (bandsArr != null) {
            for (int i = 0; i < Math.min(5, bandsArr.length()); i++) {
                try {
                    double v = bandsArr.getDouble(i);
                    bands[i] = Math.max(-12.0, Math.min(12.0, v));
                } catch (Exception ignored) {
                }
            }
        }
        ensureMediaController(() -> {
            if (mediaController != null) {
                Bundle args = new Bundle();
                args.putBoolean("enabled", enabled);
                args.putInt("tuningHz", tuningHz);
                args.putDoubleArray("bands", bands);
                SessionCommand cmd = new SessionCommand(MusakPlaybackService.ACTION_SET_EQ, Bundle.EMPTY);
                mediaController.sendCustomCommand(cmd, args);
            }
            call.resolve();
        });
    }
}
