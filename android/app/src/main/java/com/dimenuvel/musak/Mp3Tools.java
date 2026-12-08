package com.dimenuvel.musak;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class Mp3Tools {
    private static final int[] MPEG1_BITRATES = {
        0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0
    };
    private static final int[] MPEG2_BITRATES = {
        0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0
    };
    private static final int[] SAMPLE_RATES_V1 = {44100, 48000, 32000, 0};
    private static final int[] SAMPLE_RATES_V2 = {22050, 24000, 16000, 0};
    private static final int[] SAMPLE_RATES_V25 = {11025, 12000, 8000, 0};

    public static final class Inspection {
        public final boolean isValidMp3;
        public final boolean isCbr320;
        public final int bitrateKbps;
        public final int sampleRateHz;
        public final int channels;
        public final double durationSec;
        public final int audioStartOffset;
        public final int audioEndOffset;

        public Inspection(
            boolean isValidMp3,
            boolean isCbr320,
            int bitrateKbps,
            int sampleRateHz,
            int channels,
            double durationSec,
            int audioStartOffset,
            int audioEndOffset
        ) {
            this.isValidMp3 = isValidMp3;
            this.isCbr320 = isCbr320;
            this.bitrateKbps = bitrateKbps;
            this.sampleRateHz = sampleRateHz;
            this.channels = channels;
            this.durationSec = durationSec;
            this.audioStartOffset = audioStartOffset;
            this.audioEndOffset = audioEndOffset;
        }
    }

    public static final class ParsedId3Metadata {
        public boolean hasId3v2;
        public boolean hasId3v1;
        public String tagVersion = "";
        public String title;
        public String artist;
        public String album;
        public int trackNumber;
        public String year;
        public String genre;
        public byte[] coverArtBytes;
        public String coverMime;
    }

    private static final String[] ID3V1_GENRES = {
        "Blues", "Classic Rock", "Country", "Dance", "Disco", "Funk", "Grunge", "Hip-Hop",
        "Jazz", "Metal", "New Age", "Oldies", "Other", "Pop", "R&B", "Rap", "Reggae", "Rock",
        "Techno", "Industrial", "Alternative", "Ska", "Death Metal", "Pranks", "Soundtrack",
        "Euro-Techno", "Ambient", "Trip-Hop", "Vocal", "Jazz+Funk", "Fusion", "Trance",
        "Classical", "Instrumental", "Acid", "House", "Game", "Sound Clip", "Gospel", "Noise",
        "AlternRock", "Bass", "Soul", "Punk", "Space", "Meditative", "Instrumental Pop",
        "Instrumental Rock", "Ethnic", "Gothic", "Darkwave", "Techno-Industrial", "Electronic",
        "Pop-Folk", "Eurodance", "Dream", "Southern Rock", "Comedy", "Cult", "Gangsta",
        "Top 40", "Christian Rap", "Pop/Funk", "Jungle", "Native American", "Cabaret",
        "New Wave", "Psychadelic", "Rave", "Showtunes", "Trailer", "Lo-Fi", "Tribal",
        "Acid Punk", "Acid Jazz", "Polka", "Retro", "Musical", "Rock & Roll", "Hard Rock"
    };

    private Mp3Tools() {}

    public static byte[] readFileBytes(File file) throws IOException {
        try (FileInputStream fis = new FileInputStream(file);
             ByteArrayOutputStream bos = new ByteArrayOutputStream((int) Math.max(4096, Math.min(file.length(), 16 * 1024 * 1024)))) {
            byte[] buf = new byte[32768];
            int n;
            while ((n = fis.read(buf)) != -1) {
                bos.write(buf, 0, n);
            }
            return bos.toByteArray();
        }
    }

    public static int getId3v2Size(byte[] bytes) {
        if (bytes.length >= 10 && bytes[0] == 'I' && bytes[1] == 'D' && bytes[2] == '3') {
            int flags = bytes[5] & 0xFF;
            boolean hasFooter = (flags & 0x10) != 0;
            int tagSize = ((bytes[6] & 0x7F) << 21)
                | ((bytes[7] & 0x7F) << 14)
                | ((bytes[8] & 0x7F) << 7)
                | (bytes[9] & 0x7F);
            return Math.min(bytes.length, 10 + tagSize + (hasFooter ? 10 : 0));
        }
        return 0;
    }

    private static int findAudioEndOffset(byte[] bytes, int startOffset) {
        int end = bytes.length;
        // Strip trailing ID3v1 tag (128 bytes)
        if (end - startOffset >= 128
            && bytes[end - 128] == 'T'
            && bytes[end - 127] == 'A'
            && bytes[end - 126] == 'G') {
            end -= 128;
        }
        // Strip trailing APEv2 tag ("APETAGEX" 32-byte footer)
        if (end - startOffset >= 32
            && bytes[end - 32] == 'A' && bytes[end - 31] == 'P'
            && bytes[end - 30] == 'E' && bytes[end - 29] == 'T'
            && bytes[end - 28] == 'A' && bytes[end - 27] == 'G'
            && bytes[end - 26] == 'E' && bytes[end - 25] == 'X') {
            int footer = end - 32;
            long apeSize = ((long) (bytes[footer + 12] & 0xFF))
                | (((long) (bytes[footer + 13] & 0xFF)) << 8)
                | (((long) (bytes[footer + 14] & 0xFF)) << 16)
                | (((long) (bytes[footer + 15] & 0xFF)) << 24);
            int apeFlags = (bytes[footer + 23] & 0xFF);
            boolean hasHeader = (apeFlags & 0x80) != 0;
            long totalApeBytes = apeSize + (hasHeader ? 32L : 0L);
            if (totalApeBytes >= 32L && end - totalApeBytes >= startOffset) {
                end -= (int) totalApeBytes;
            }
        }
        return end;
    }

    private static final class FrameHeader {
        final int versionId;
        final int bitrateKbps;
        final int sampleRate;
        final int channels;
        final int channelMode;
        final int samplesPerFrame;
        final int frameLength;

        FrameHeader(
            int versionId,
            int bitrateKbps,
            int sampleRate,
            int channels,
            int channelMode,
            int samplesPerFrame,
            int frameLength
        ) {
            this.versionId = versionId;
            this.bitrateKbps = bitrateKbps;
            this.sampleRate = sampleRate;
            this.channels = channels;
            this.channelMode = channelMode;
            this.samplesPerFrame = samplesPerFrame;
            this.frameLength = frameLength;
        }
    }

    private static FrameHeader parseFrameHeader(byte[] bytes, int offset, int endOffset) {
        if (offset < 0 || offset + 4 > endOffset) return null;
        if ((bytes[offset] & 0xFF) != 0xFF || (bytes[offset + 1] & 0xE0) != 0xE0) return null;

        int b1 = bytes[offset + 1] & 0xFF;
        int b2 = bytes[offset + 2] & 0xFF;
        int b3 = bytes[offset + 3] & 0xFF;

        int versionId = (b1 >> 3) & 0x03;
        int layer = (b1 >> 1) & 0x03;
        int bitrateIndex = (b2 >> 4) & 0x0F;
        int sampleRateIndex = (b2 >> 2) & 0x03;
        int padding = (b2 >> 1) & 0x01;
        int channelMode = (b3 >> 6) & 0x03;

        if (versionId == 1 || layer != 1 || bitrateIndex == 0 || bitrateIndex == 15 || sampleRateIndex == 3) {
            return null;
        }

        int bitrateKbps = versionId == 3 ? MPEG1_BITRATES[bitrateIndex] : MPEG2_BITRATES[bitrateIndex];
        int sampleRate = versionId == 3
            ? SAMPLE_RATES_V1[sampleRateIndex]
            : (versionId == 2 ? SAMPLE_RATES_V2[sampleRateIndex] : SAMPLE_RATES_V25[sampleRateIndex]);

        if (bitrateKbps == 0 || sampleRate == 0) return null;

        int samplesPerFrame = versionId == 3 ? 1152 : 576;
        int frameLength = versionId == 3
            ? ((144000 * bitrateKbps) / sampleRate) + padding
            : ((72000 * bitrateKbps) / sampleRate) + padding;

        if (frameLength < 4 || offset + frameLength > endOffset) return null;

        return new FrameHeader(
            versionId,
            bitrateKbps,
            sampleRate,
            channelMode == 3 ? 1 : 2,
            channelMode,
            samplesPerFrame,
            frameLength
        );
    }

    private static boolean isMetadataHeaderFrame(byte[] bytes, int offset, FrameHeader hdr) {
        int frameEnd = offset + hdr.frameLength;
        int sideInfoLen = hdr.versionId == 3
            ? (hdr.channelMode == 3 ? 17 : 32)
            : (hdr.channelMode == 3 ? 9 : 17);
        int xingOffset = offset + 4 + sideInfoLen;
        if (xingOffset + 4 <= frameEnd) {
            if ((bytes[xingOffset] == 'X' && bytes[xingOffset + 1] == 'i'
                    && bytes[xingOffset + 2] == 'n' && bytes[xingOffset + 3] == 'g')
                || (bytes[xingOffset] == 'I' && bytes[xingOffset + 1] == 'n'
                    && bytes[xingOffset + 2] == 'f' && bytes[xingOffset + 3] == 'o')) {
                return true;
            }
        }
        int vbriOffset = offset + 36;
        if (vbriOffset + 4 <= frameEnd
            && bytes[vbriOffset] == 'V' && bytes[vbriOffset + 1] == 'B'
            && bytes[vbriOffset + 2] == 'R' && bytes[vbriOffset + 3] == 'I') {
            return true;
        }
        return false;
    }

    public static Inspection inspectMp3File(File file) throws IOException {
        byte[] bytes = readFileBytes(file);
        return inspectMp3Bytes(bytes);
    }

    public static Inspection inspectMp3Bytes(byte[] bytes) {
        int startOffset = getId3v2Size(bytes);
        int endOffset = findAudioEndOffset(bytes, startOffset);

        int offset = startOffset;
        boolean synced = false;
        while (offset + 4 <= endOffset) {
            FrameHeader first = parseFrameHeader(bytes, offset, endOffset);
            if (first != null) {
                FrameHeader second = parseFrameHeader(bytes, offset + first.frameLength, endOffset);
                if (second != null && second.versionId == first.versionId) {
                    synced = true;
                    break;
                }
            }
            offset += 1;
        }

        if (!synced) {
            return new Inspection(false, false, 0, 44100, 2, 0.0, startOffset, endOffset);
        }

        int audioStartOffset = offset;
        int audioEndOffset = offset;
        int frameCount = 0;
        double totalDurationSec = 0.0;
        boolean allAudioCbr320 = true;
        int firstSampleRate = 44100;
        int firstChannels = 2;
        long totalBitrate = 0;
        boolean skippedHeaderFrame = false;

        while (offset + 4 <= endOffset) {
            FrameHeader hdr = parseFrameHeader(bytes, offset, endOffset);
            if (hdr == null) {
                // Stop cleanly once contiguous MP3 stream ends (avoids misreading trailing metadata/padding)
                if (frameCount >= 10) {
                    break;
                }
                offset += 1;
                continue;
            }

            if (frameCount == 0 && !skippedHeaderFrame && isMetadataHeaderFrame(bytes, offset, hdr)) {
                skippedHeaderFrame = true;
                offset += hdr.frameLength;
                audioStartOffset = offset;
                continue;
            }

            if (frameCount == 0) {
                firstSampleRate = hdr.sampleRate;
                firstChannels = hdr.channels;
            }

            if (hdr.versionId != 3 || hdr.bitrateKbps != 320) {
                allAudioCbr320 = false;
            }

            frameCount += 1;
            totalBitrate += hdr.bitrateKbps;
            totalDurationSec += (double) hdr.samplesPerFrame / (double) hdr.sampleRate;
            offset += hdr.frameLength;
            audioEndOffset = offset;
        }

        boolean valid = frameCount >= 3 && totalDurationSec > 0.05;
        int avgBitrate = frameCount > 0 ? (int) Math.round((double) totalBitrate / frameCount) : 0;
        return new Inspection(
            valid,
            valid && allAudioCbr320,
            avgBitrate,
            firstSampleRate,
            firstChannels,
            totalDurationSec,
            audioStartOffset,
            audioEndOffset
        );
    }

    public static void writeId3v23ToFile(
        File rawMp3,
        File outFile,
        String title,
        String artist,
        String album,
        int trackNumber,
        String year,
        String genre,
        byte[] coverJpegBytes
    ) throws IOException {
        Inspection info = inspectMp3File(rawMp3);
        int start = info.isValidMp3 ? info.audioStartOffset : 0;
        int end = info.isValidMp3 ? info.audioEndOffset : (int) rawMp3.length();
        writeId3v23SliceToFile(rawMp3, outFile, start, end, title, artist, album, trackNumber, year, genre, coverJpegBytes, true);
    }

    public static void writeDeviceId3v23ToFile(
        File sourceMp3,
        File outFile,
        String title,
        String artist,
        String album,
        int trackNumber,
        String year,
        String genre,
        byte[] coverJpegBytes
    ) throws IOException {
        byte[] fileBytes = readFileBytes(sourceMp3);
        Inspection info = inspectMp3Bytes(fileBytes);
        int start = info.isValidMp3 ? info.audioStartOffset : getId3v2Size(fileBytes);
        int end = info.isValidMp3 ? info.audioEndOffset : findAudioEndOffset(fileBytes, start);
        writeId3v23SliceToFile(sourceMp3, outFile, start, end, title, artist, album, trackNumber, year, genre, coverJpegBytes, false);
    }

    public static void writeId3v23SliceToFile(
        File sourceMp3,
        File outFile,
        int audioStartOffset,
        int audioEndOffset,
        String title,
        String artist,
        String album,
        int trackNumber,
        String year,
        String genre,
        byte[] coverJpegBytes
    ) throws IOException {
        writeId3v23SliceToFile(sourceMp3, outFile, audioStartOffset, audioEndOffset, title, artist, album, trackNumber, year, genre, coverJpegBytes, true);
    }

    public static void writeId3v23SliceToFile(
        File sourceMp3,
        File outFile,
        int audioStartOffset,
        int audioEndOffset,
        String title,
        String artist,
        String album,
        int trackNumber,
        String year,
        String genre,
        byte[] coverJpegBytes,
        boolean defaultArtistToDimenuvel
    ) throws IOException {
        byte[] id3Tag = buildId3v23Tag(title, artist, album, trackNumber, year, genre, coverJpegBytes, defaultArtistToDimenuvel);
        long fileLen = sourceMp3.length();
        long start = Math.max(0L, Math.min(audioStartOffset, fileLen));
        long end = Math.max(start, Math.min(audioEndOffset, fileLen));
        long remaining = end - start;

        try (BufferedInputStream bis = new BufferedInputStream(new FileInputStream(sourceMp3), 32768);
             BufferedOutputStream bos = new BufferedOutputStream(new FileOutputStream(outFile), 32768)) {
            bos.write(id3Tag);
            long toSkip = start;
            while (toSkip > 0) {
                long skipped = bis.skip(toSkip);
                if (skipped <= 0) {
                    if (bis.read() == -1) break;
                    toSkip -= 1;
                } else {
                    toSkip -= skipped;
                }
            }
            byte[] buf = new byte[32768];
            while (remaining > 0) {
                int toRead = (int) Math.min(buf.length, remaining);
                int n = bis.read(buf, 0, toRead);
                if (n <= 0) break;
                bos.write(buf, 0, n);
                remaining -= n;
            }
            bos.flush();
        }
    }

    private static byte[] buildId3v23Tag(
        String title,
        String artist,
        String album,
        int trackNumber,
        String year,
        String genre,
        byte[] coverJpegBytes,
        boolean defaultArtistToDimenuvel
    ) throws IOException {
        List<byte[]> frames = new ArrayList<>();
        if (title != null && !title.trim().isEmpty()) {
            frames.add(buildTextFrame("TIT2", title.trim()));
        }
        String cleanArtist = artist != null ? artist.trim() : "";
        if (!cleanArtist.isEmpty()) {
            frames.add(buildTextFrame("TPE1", cleanArtist));
        } else if (defaultArtistToDimenuvel) {
            frames.add(buildTextFrame("TPE1", "DIMENUVEL"));
        }
        if (album != null && !album.trim().isEmpty()) {
            frames.add(buildTextFrame("TALB", album.trim()));
        }
        if (trackNumber > 0) {
            frames.add(buildTextFrame("TRCK", String.valueOf(trackNumber)));
        }
        if (year != null && !year.trim().isEmpty()) {
            frames.add(buildTextFrame("TYER", year.trim()));
        }
        if (genre != null && !genre.trim().isEmpty()) {
            frames.add(buildTextFrame("TCON", genre.trim()));
        }
        if (coverJpegBytes != null && coverJpegBytes.length > 0) {
            frames.add(buildApicFrame(coverJpegBytes));
        }

        int totalSize = 0;
        for (byte[] f : frames) totalSize += f.length;

        ByteArrayOutputStream out = new ByteArrayOutputStream(10 + totalSize);
        out.write('I');
        out.write('D');
        out.write('3');
        out.write(0x03);
        out.write(0x00);
        out.write(0x00);
        out.write((totalSize >> 21) & 0x7F);
        out.write((totalSize >> 14) & 0x7F);
        out.write((totalSize >> 7) & 0x7F);
        out.write(totalSize & 0x7F);
        for (byte[] f : frames) {
            out.write(f);
        }
        return out.toByteArray();
    }

    private static byte[] buildTextFrame(String id, String text) throws IOException {
        byte[] utf16 = text.getBytes(StandardCharsets.UTF_16LE);
        int payloadLen = 1 + 2 + utf16.length;
        ByteArrayOutputStream out = new ByteArrayOutputStream(10 + payloadLen);
        out.write(id.getBytes(StandardCharsets.US_ASCII), 0, 4);
        writeUint32BE(out, payloadLen);
        out.write(0);
        out.write(0);
        out.write(0x01); // UTF-16 with BOM
        out.write(0xFF);
        out.write(0xFE);
        out.write(utf16);
        return out.toByteArray();
    }

    private static byte[] buildApicFrame(byte[] imageBytes) throws IOException {
        byte[] mime = "image/jpeg".getBytes(StandardCharsets.US_ASCII);
        int payloadLen = 1 + mime.length + 1 + 1 + 2 + imageBytes.length;
        ByteArrayOutputStream out = new ByteArrayOutputStream(10 + payloadLen);
        out.write("APIC".getBytes(StandardCharsets.US_ASCII), 0, 4);
        writeUint32BE(out, payloadLen);
        out.write(0);
        out.write(0);
        out.write(0x01);
        out.write(mime);
        out.write(0x00);
        out.write(0x03); // Cover (front)
        out.write(0x00);
        out.write(0x00);
        out.write(imageBytes);
        return out.toByteArray();
    }

    private static void writeUint32BE(ByteArrayOutputStream out, int v) {
        out.write((v >>> 24) & 0xFF);
        out.write((v >>> 16) & 0xFF);
        out.write((v >>> 8) & 0xFF);
        out.write(v & 0xFF);
    }

    private static String decodeLatin1Field(byte[] bytes, int offset, int length) {
        String raw = new String(bytes, offset, length, StandardCharsets.ISO_8859_1);
        int nullIdx = raw.indexOf('\0');
        if (nullIdx >= 0) raw = raw.substring(0, nullIdx);
        return raw.trim();
    }

    public static ParsedId3Metadata parseAllId3Tags(File file) throws IOException {
        ParsedId3Metadata meta = parseId3v2Tags(file);
        long fileLen = file.length();
        if (fileLen >= 128L) {
            byte[] tail = new byte[128];
            try (FileInputStream fis = new FileInputStream(file)) {
                long toSkip = fileLen - 128L;
                while (toSkip > 0) {
                    long s = fis.skip(toSkip);
                    if (s <= 0) {
                        if (fis.read() == -1) break;
                        toSkip -= 1;
                    } else {
                        toSkip -= s;
                    }
                }
                int pos = 0;
                while (pos < 128) {
                    int n = fis.read(tail, pos, 128 - pos);
                    if (n < 0) break;
                    pos += n;
                }
                if (pos == 128 && tail[0] == 'T' && tail[1] == 'A' && tail[2] == 'G') {
                    meta.hasId3v1 = true;
                    if (!meta.hasId3v2) {
                        meta.tagVersion = "ID3v1";
                    }
                    String v1Title = decodeLatin1Field(tail, 3, 30);
                    String v1Artist = decodeLatin1Field(tail, 33, 30);
                    String v1Album = decodeLatin1Field(tail, 63, 30);
                    String v1Year = decodeLatin1Field(tail, 93, 4);
                    if ((meta.title == null || meta.title.isEmpty()) && !v1Title.isEmpty()) {
                        meta.title = v1Title;
                    }
                    if ((meta.artist == null || meta.artist.isEmpty()) && !v1Artist.isEmpty()) {
                        meta.artist = v1Artist;
                    }
                    if ((meta.album == null || meta.album.isEmpty()) && !v1Album.isEmpty()) {
                        meta.album = v1Album;
                    }
                    if ((meta.year == null || meta.year.isEmpty()) && !v1Year.isEmpty()) {
                        meta.year = v1Year;
                    }
                    if (meta.trackNumber <= 0 && tail[125] == 0 && (tail[126] & 0xFF) > 0) {
                        meta.trackNumber = tail[126] & 0xFF;
                    }
                    int genreIdx = tail[127] & 0xFF;
                    if ((meta.genre == null || meta.genre.isEmpty()) && genreIdx < ID3V1_GENRES.length) {
                        meta.genre = ID3V1_GENRES[genreIdx];
                    }
                }
            }
        }
        return meta;
    }

    public static ParsedId3Metadata parseId3v2Tags(File file) throws IOException {
        try (FileInputStream fis = new FileInputStream(file)) {
            byte[] header = new byte[10];
            int read = 0;
            while (read < 10) {
                int n = fis.read(header, read, 10 - read);
                if (n < 0) break;
                read += n;
            }
            if (read < 10 || header[0] != 'I' || header[1] != 'D' || header[2] != '3') {
                return new ParsedId3Metadata();
            }
            int payloadSize = ((header[6] & 0x7F) << 21)
                | ((header[7] & 0x7F) << 14)
                | ((header[8] & 0x7F) << 7)
                | (header[9] & 0x7F);
            int maxRead = Math.min(payloadSize, 16 * 1024 * 1024);
            byte[] tagBytes = new byte[10 + maxRead];
            System.arraycopy(header, 0, tagBytes, 0, 10);
            int pos = 10;
            while (pos < tagBytes.length) {
                int n = fis.read(tagBytes, pos, tagBytes.length - pos);
                if (n < 0) break;
                pos += n;
            }
            if (pos < tagBytes.length) {
                tagBytes = Arrays.copyOf(tagBytes, pos);
            }
            return parseId3v2Tags(tagBytes);
        }
    }

    public static ParsedId3Metadata parseId3v2Tags(byte[] bytes) {
        ParsedId3Metadata meta = new ParsedId3Metadata();
        if (bytes == null || bytes.length < 10 || bytes[0] != 'I' || bytes[1] != 'D' || bytes[2] != '3') {
            return meta;
        }
        int majorVersion = bytes[3] & 0xFF;
        if (majorVersion < 2 || majorVersion > 4) {
            return meta;
        }
        meta.hasId3v2 = true;
        meta.tagVersion = "ID3v2." + majorVersion;
        int flags = bytes[5] & 0xFF;
        int tagPayloadSize = ((bytes[6] & 0x7F) << 21)
            | ((bytes[7] & 0x7F) << 14)
            | ((bytes[8] & 0x7F) << 7)
            | (bytes[9] & 0x7F);
        int tagEnd = Math.min(bytes.length, 10 + tagPayloadSize);
        int pos = 10;

        if ((flags & 0x40) != 0 && pos + 4 <= tagEnd) {
            if (majorVersion == 3) {
                long extSize = ((long) (bytes[pos] & 0xFF) << 24)
                    | ((long) (bytes[pos + 1] & 0xFF) << 16)
                    | ((long) (bytes[pos + 2] & 0xFF) << 8)
                    | ((long) (bytes[pos + 3] & 0xFF));
                pos += (int) Math.min(tagEnd - pos, 4L + extSize);
            } else if (majorVersion == 4) {
                int extSize = ((bytes[pos] & 0x7F) << 21)
                    | ((bytes[pos + 1] & 0x7F) << 14)
                    | ((bytes[pos + 2] & 0x7F) << 7)
                    | (bytes[pos + 3] & 0x7F);
                pos += Math.max(4, extSize);
            }
        }

        boolean isV22 = majorVersion == 2;
        int headerSize = isV22 ? 6 : 10;

        while (pos + headerSize <= tagEnd) {
            if (bytes[pos] == 0) break;

            String frameId;
            int frameSize;
            if (isV22) {
                frameId = new String(bytes, pos, 3, StandardCharsets.US_ASCII);
                frameSize = ((bytes[pos + 3] & 0xFF) << 16)
                    | ((bytes[pos + 4] & 0xFF) << 8)
                    | (bytes[pos + 5] & 0xFF);
            } else {
                frameId = new String(bytes, pos, 4, StandardCharsets.US_ASCII);
                if (majorVersion == 4) {
                    frameSize = ((bytes[pos + 4] & 0x7F) << 21)
                        | ((bytes[pos + 5] & 0x7F) << 14)
                        | ((bytes[pos + 6] & 0x7F) << 7)
                        | (bytes[pos + 7] & 0x7F);
                } else {
                    frameSize = ((bytes[pos + 4] & 0xFF) << 24)
                        | ((bytes[pos + 5] & 0xFF) << 16)
                        | ((bytes[pos + 6] & 0xFF) << 8)
                        | (bytes[pos + 7] & 0xFF);
                }
            }

            if (frameSize <= 0 || pos + headerSize + frameSize > tagEnd) {
                break;
            }

            int payloadStart = pos + headerSize;
            if ("TIT2".equals(frameId) || "TT2".equals(frameId)) {
                String val = decodeId3Text(bytes, payloadStart, frameSize);
                if (!val.isEmpty()) meta.title = val;
            } else if ("TPE1".equals(frameId) || "TP1".equals(frameId)) {
                String val = decodeId3Text(bytes, payloadStart, frameSize);
                if (!val.isEmpty()) meta.artist = val;
            } else if ("TALB".equals(frameId) || "TAL".equals(frameId)) {
                String val = decodeId3Text(bytes, payloadStart, frameSize);
                if (!val.isEmpty()) meta.album = val;
            } else if ("TRCK".equals(frameId) || "TRK".equals(frameId)) {
                int num = parseTrackNum(decodeId3Text(bytes, payloadStart, frameSize));
                if (num > 0) meta.trackNumber = num;
            } else if ("TYER".equals(frameId) || "TYE".equals(frameId) || "TDRC".equals(frameId)) {
                String val = decodeId3Text(bytes, payloadStart, frameSize);
                if (!val.isEmpty()) {
                    Matcher m = Pattern.compile("\\d{4}").matcher(val);
                    meta.year = m.find() ? m.group() : val;
                }
            } else if ("TCON".equals(frameId) || "TCO".equals(frameId)) {
                String val = decodeId3Text(bytes, payloadStart, frameSize);
                if (!val.isEmpty()) meta.genre = val;
            } else if (("APIC".equals(frameId) || "PIC".equals(frameId)) && meta.coverArtBytes == null) {
                parseApicFrame(bytes, payloadStart, frameSize, isV22, meta);
            }

            pos += headerSize + frameSize;
        }
        return meta;
    }

    private static String decodeId3Text(byte[] bytes, int start, int length) {
        if (length <= 1) return "";
        int enc = bytes[start] & 0xFF;
        int offset = start + 1;
        int len = length - 1;
        Charset charset;
        if (enc == 0) {
            charset = StandardCharsets.ISO_8859_1;
        } else if (enc == 1) {
            if (len >= 2 && (bytes[offset] & 0xFF) == 0xFE && (bytes[offset + 1] & 0xFF) == 0xFF) {
                charset = StandardCharsets.UTF_16BE;
                offset += 2;
                len -= 2;
            } else if (len >= 2 && (bytes[offset] & 0xFF) == 0xFF && (bytes[offset + 1] & 0xFF) == 0xFE) {
                charset = StandardCharsets.UTF_16LE;
                offset += 2;
                len -= 2;
            } else {
                charset = StandardCharsets.UTF_16LE;
            }
        } else if (enc == 2) {
            charset = StandardCharsets.UTF_16BE;
        } else {
            charset = StandardCharsets.UTF_8;
        }
        if (len <= 0) return "";
        String text = new String(bytes, offset, len, charset);
        return text.replace("\u0000", "").replace("\uFEFF", "").trim();
    }

    private static int parseTrackNum(String raw) {
        if (raw == null || raw.isEmpty()) return 0;
        Matcher m = Pattern.compile("^(\\d+)").matcher(raw.trim());
        if (!m.find()) return 0;
        try {
            int n = Integer.parseInt(m.group(1));
            return Math.max(0, n);
        } catch (NumberFormatException ignored) {
            return 0;
        }
    }

    private static void parseApicFrame(
        byte[] bytes,
        int start,
        int length,
        boolean isV22,
        ParsedId3Metadata meta
    ) {
        int end = start + length;
        if (length < 4) return;
        int enc = bytes[start] & 0xFF;
        int pos = start + 1;
        String mime = "image/jpeg";

        if (isV22) {
            if (pos + 3 > end) return;
            String fmt = new String(bytes, pos, 3, StandardCharsets.US_ASCII).toUpperCase(Locale.ROOT);
            pos += 3;
            mime = "PNG".equals(fmt) ? "image/png" : "image/jpeg";
        } else {
            int mimeStart = pos;
            while (pos < end && bytes[pos] != 0) {
                pos += 1;
            }
            if (pos >= end) return;
            String parsedMime = new String(bytes, mimeStart, pos - mimeStart, StandardCharsets.US_ASCII).trim();
            if (!parsedMime.isEmpty()) mime = parsedMime;
            pos += 1;
        }

        if (pos >= end) return;
        pos += 1; // picture type

        if (enc == 1 || enc == 2) {
            while (pos + 1 < end) {
                if (bytes[pos] == 0 && bytes[pos + 1] == 0) {
                    pos += 2;
                    break;
                }
                pos += 2;
            }
        } else {
            while (pos < end && bytes[pos] != 0) {
                pos += 1;
            }
            if (pos < end) pos += 1;
        }

        if (pos >= end) return;
        meta.coverMime = mime;
        meta.coverArtBytes = Arrays.copyOfRange(bytes, pos, end);
    }
}
