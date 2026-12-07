package com.dimenuvel.musak;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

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

        public Inspection(
            boolean isValidMp3,
            boolean isCbr320,
            int bitrateKbps,
            int sampleRateHz,
            int channels,
            double durationSec
        ) {
            this.isValidMp3 = isValidMp3;
            this.isCbr320 = isCbr320;
            this.bitrateKbps = bitrateKbps;
            this.sampleRateHz = sampleRateHz;
            this.channels = channels;
            this.durationSec = durationSec;
        }
    }

    private Mp3Tools() {}

    public static byte[] readFileBytes(File file) throws IOException {
        try (FileInputStream fis = new FileInputStream(file);
             ByteArrayOutputStream bos = new ByteArrayOutputStream((int) Math.max(4096, file.length()))) {
            byte[] buf = new byte[16384];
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

    public static Inspection inspectMp3File(File file) throws IOException {
        byte[] bytes = readFileBytes(file);
        return inspectMp3Bytes(bytes);
    }

    public static Inspection inspectMp3Bytes(byte[] bytes) {
        int startOffset = getId3v2Size(bytes);
        int endOffset = bytes.length;
        if (endOffset - startOffset >= 128
            && bytes[endOffset - 128] == 'T'
            && bytes[endOffset - 127] == 'A'
            && bytes[endOffset - 126] == 'G') {
            endOffset -= 128;
        }

        int offset = startOffset;
        int frameCount = 0;
        double totalDurationSec = 0.0;
        boolean allCbr320 = true;
        int firstSampleRate = 44100;
        int firstChannels = 2;
        long totalBitrate = 0;
        boolean hasXing = false;

        while (offset + 4 <= endOffset) {
            if ((bytes[offset] & 0xFF) != 0xFF || (bytes[offset + 1] & 0xE0) != 0xE0) {
                offset += 1;
                continue;
            }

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
                offset += 1;
                continue;
            }

            int bitrateKbps = versionId == 3 ? MPEG1_BITRATES[bitrateIndex] : MPEG2_BITRATES[bitrateIndex];
            int sampleRate = versionId == 3
                ? SAMPLE_RATES_V1[sampleRateIndex]
                : (versionId == 2 ? SAMPLE_RATES_V2[sampleRateIndex] : SAMPLE_RATES_V25[sampleRateIndex]);

            if (bitrateKbps == 0 || sampleRate == 0) {
                offset += 1;
                continue;
            }

            int samplesPerFrame = versionId == 3 ? 1152 : 576;
            int frameLength = versionId == 3
                ? ((144000 * bitrateKbps) / sampleRate) + padding
                : ((72000 * bitrateKbps) / sampleRate) + padding;

            if (frameLength < 4 || offset + frameLength > endOffset) {
                break;
            }

            if (frameCount == 0) {
                firstSampleRate = sampleRate;
                firstChannels = channelMode == 3 ? 1 : 2;
                int sideInfoLen = versionId == 3 ? (channelMode == 3 ? 17 : 32) : (channelMode == 3 ? 9 : 17);
                int xingOffset = offset + 4 + sideInfoLen;
                if (xingOffset + 4 <= offset + frameLength) {
                    if (bytes[xingOffset] == 'X' && bytes[xingOffset + 1] == 'i'
                        && bytes[xingOffset + 2] == 'n' && bytes[xingOffset + 3] == 'g') {
                        hasXing = true;
                    }
                }
            }

            if (versionId != 3 || bitrateKbps != 320) {
                allCbr320 = false;
            }

            frameCount += 1;
            totalBitrate += bitrateKbps;
            totalDurationSec += (double) samplesPerFrame / (double) sampleRate;
            offset += frameLength;
        }

        boolean valid = frameCount >= 3 && totalDurationSec > 0.05;
        int avgBitrate = frameCount > 0 ? (int) Math.round((double) totalBitrate / frameCount) : 0;
        return new Inspection(valid, valid && allCbr320 && !hasXing, avgBitrate, firstSampleRate, firstChannels, totalDurationSec);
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
        byte[] raw = readFileBytes(rawMp3);
        int start = getId3v2Size(raw);
        int end = raw.length;
        if (end - start >= 128 && raw[end - 128] == 'T' && raw[end - 127] == 'A' && raw[end - 126] == 'G') {
            end -= 128;
        }

        byte[] id3Tag = buildId3v23Tag(title, artist, album, trackNumber, year, genre, coverJpegBytes);
        try (FileOutputStream fos = new FileOutputStream(outFile)) {
            fos.write(id3Tag);
            fos.write(raw, start, end - start);
            fos.flush();
        }
    }

    private static byte[] buildId3v23Tag(
        String title,
        String artist,
        String album,
        int trackNumber,
        String year,
        String genre,
        byte[] coverJpegBytes
    ) throws IOException {
        List<byte[]> frames = new ArrayList<>();
        frames.add(buildTextFrame("TIT2", title));
        frames.add(buildTextFrame("TPE1", artist != null && !artist.isEmpty() ? artist : "DIMENUVEL"));
        frames.add(buildTextFrame("TALB", album));
        frames.add(buildTextFrame("TRCK", String.valueOf(trackNumber)));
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
}
