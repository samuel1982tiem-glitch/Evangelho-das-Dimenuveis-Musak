package com.dimenuvel.musak;

import de.sciss.jump3r.mp3.BitStream;
import de.sciss.jump3r.mp3.GainAnalysis;
import de.sciss.jump3r.mp3.ID3Tag;
import de.sciss.jump3r.mp3.Lame;
import de.sciss.jump3r.mp3.LameGlobalFlags;
import de.sciss.jump3r.mp3.MPEGMode;
import de.sciss.jump3r.mp3.Presets;
import de.sciss.jump3r.mp3.Quantize;
import de.sciss.jump3r.mp3.QuantizePVT;
import de.sciss.jump3r.mp3.Reservoir;
import de.sciss.jump3r.mp3.Takehiro;
import de.sciss.jump3r.mp3.VBRTag;
import de.sciss.jump3r.mp3.VbrMode;
import de.sciss.jump3r.mp3.Version;
import de.sciss.jump3r.mpg.Common;
import de.sciss.jump3r.mpg.Interface;
import de.sciss.jump3r.mpg.MPGLib;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Arrays;

public final class Jump3rMp3Encoder {
    private final Lame lame;
    private final LameGlobalFlags gfp;
    private final int channels;
    private final int sourceSampleRate;
    private final int targetSampleRate;
    private final boolean needsResample;

    public Jump3rMp3Encoder(int sourceSampleRate, int sourceChannels) {
        this.channels = sourceChannels <= 1 ? 1 : 2;
        this.sourceSampleRate = sourceSampleRate;
        this.needsResample = sourceSampleRate != 44100 && sourceSampleRate != 48000 && sourceSampleRate != 32000;
        this.targetSampleRate = this.needsResample ? 44100 : sourceSampleRate;

        this.lame = new Lame();
        GainAnalysis ga = new GainAnalysis();
        BitStream bs = new BitStream();
        Presets p = new Presets();
        QuantizePVT qupvt = new QuantizePVT();
        Quantize qu = new Quantize();
        VBRTag vbr = new VBRTag();
        Version ver = new Version();
        ID3Tag id3 = new ID3Tag();
        Reservoir rv = new Reservoir();
        Takehiro tak = new Takehiro();
        MPGLib mpg = new MPGLib();
        Interface intf = new Interface();
        Common common = new Common();

        lame.setModules(ga, bs, p, qupvt, qu, vbr, ver, id3, mpg);
        bs.setModules(ga, mpg, ver, vbr);
        id3.setModules(bs, ver);
        p.setModules(lame);
        qu.setModules(bs, rv, qupvt, tak);
        qupvt.setModules(tak, rv, lame.enc.psy);
        rv.setModules(bs);
        tak.setModules(qupvt);
        vbr.setModules(lame, bs, ver);
        mpg.setModules(intf, common);
        intf.setModules(vbr, common);

        this.gfp = lame.lame_init();
        gfp.num_channels = this.channels;
        gfp.in_samplerate = this.targetSampleRate;
        gfp.out_samplerate = this.targetSampleRate;
        gfp.mode = this.channels == 1 ? MPEGMode.MONO : MPEGMode.JOINT_STEREO;
        gfp.VBR = VbrMode.vbr_off;
        gfp.brate = 320;
        gfp.quality = 2;
        id3.id3tag_init(gfp);
        gfp.write_id3tag_automatic = false;
        gfp.findReplayGain = false;

        int rc = lame.lame_init_params(gfp);
        if (rc < 0) {
            throw new IllegalStateException("LAME initialization failed with code " + rc);
        }
    }

    public void encodePcm16LE(byte[] pcmBytes, int length, int rawChannels, OutputStream out) throws IOException {
        if (length <= 0) return;
        int bytesPerFrame = Math.max(1, rawChannels) * 2;
        int frameCount = length / bytesPerFrame;
        if (frameCount <= 0) return;

        int[] left = new int[frameCount];
        int[] right = new int[frameCount];

        for (int i = 0; i < frameCount; i++) {
            int base = i * bytesPerFrame;
            short sLeft = (short) ((pcmBytes[base] & 0xFF) | ((pcmBytes[base + 1] & 0xFF) << 8));
            int scaledLeft = ((int) sLeft) << 16;
            left[i] = scaledLeft;
            if (rawChannels >= 2) {
                short sRight = (short) ((pcmBytes[base + 2] & 0xFF) | ((pcmBytes[base + 3] & 0xFF) << 8));
                right[i] = ((int) sRight) << 16;
            } else {
                right[i] = scaledLeft;
            }
        }

        if (needsResample) {
            double ratio = (double) targetSampleRate / (double) sourceSampleRate;
            int outFrames = Math.max(1, (int) Math.round(frameCount * ratio));
            int[] resampledL = new int[outFrames];
            int[] resampledR = new int[outFrames];
            for (int i = 0; i < outFrames; i++) {
                double srcPos = i / ratio;
                int idx0 = Math.min(frameCount - 1, (int) Math.floor(srcPos));
                int idx1 = Math.min(frameCount - 1, idx0 + 1);
                double frac = srcPos - idx0;
                resampledL[i] = (int) Math.round(left[idx0] * (1.0 - frac) + left[idx1] * frac);
                resampledR[i] = (int) Math.round(right[idx0] * (1.0 - frac) + right[idx1] * frac);
            }
            left = resampledL;
            right = resampledR;
            frameCount = outFrames;
        }

        if (channels == 1) {
            Arrays.fill(right, 0);
        }

        int mp3BufSize = Math.max(16384, (int) (1.25 * frameCount) + 7200);
        byte[] mp3Buf = new byte[mp3BufSize];
        int encoded = lame.lame_encode_buffer_int(gfp, left, right, frameCount, mp3Buf, 0, mp3BufSize);
        if (encoded < 0) {
            throw new IOException("MP3 encoding failed with code " + encoded);
        }
        if (encoded > 0) {
            out.write(mp3Buf, 0, encoded);
        }
    }

    public void finish(OutputStream out) throws IOException {
        byte[] mp3Buf = new byte[16384];
        int flushed = lame.lame_encode_flush(gfp, mp3Buf, 0, mp3Buf.length);
        if (flushed > 0) {
            out.write(mp3Buf, 0, flushed);
        }
    }

    public void close() {
        lame.lame_close(gfp);
    }
}
