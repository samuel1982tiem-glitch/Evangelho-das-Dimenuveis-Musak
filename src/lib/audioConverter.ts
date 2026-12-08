import { Mp3Encoder } from '@breezystack/lamejs';
import type {
  ConversionProgress,
  PickedAudioSource,
  SourceAudioFormat,
} from '../types/musak';
import { attachId3v23ToMp3, inspectMp3Stream } from './id3';
import { isAndroidNative, MusakNative } from './nativeBridge';
import { readArtworkBytes, saveAudioBinary } from './storage';

export class ImportCancelledError extends Error {
  constructor() {
    super('IMPORT_CANCELLED');
    this.name = 'ImportCancelledError';
  }
}

export function detectSourceFormat(
  fileName: string,
  mimeType = ''
): SourceAudioFormat | null {
  const lower = fileName.toLowerCase().trim();
  const mime = mimeType.toLowerCase().trim();
  if (lower.endsWith('.mp3') || mime === 'audio/mpeg' || mime === 'audio/mp3') {
    return 'mp3';
  }
  if (
    lower.endsWith('.m4a') ||
    lower.endsWith('.mp4') ||
    mime === 'audio/mp4' ||
    mime === 'audio/x-m4a' ||
    mime === 'audio/aac' ||
    mime === 'audio/m4a'
  ) {
    return 'm4a';
  }
  if (
    lower.endsWith('.wav') ||
    mime === 'audio/wav' ||
    mime === 'audio/x-wav' ||
    mime === 'audio/wave'
  ) {
    return 'wav';
  }
  return null;
}

export interface ConvertAndStoreParams {
  trackId: string;
  source: PickedAudioSource;
  title: string;
  albumTitle: string;
  trackNumber: number;
  year?: string;
  genre?: string;
  artworkId?: string;
  onProgress: (progress: ConversionProgress) => void;
  abortSignal: AbortSignal;
}

export interface ConvertAndStoreResult {
  audioFileName: string;
  durationSec: number;
  bitrateKbps: number;
  sampleRateHz: number;
  channels: number;
  sourceFormat: SourceAudioFormat;
  reencoded: boolean;
  fileSizeBytes: number;
  extractedArtworkId?: string;
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new ImportCancelledError();
  }
}

async function normalizeToMpegSampleRate(buffer: AudioBuffer): Promise<AudioBuffer> {
  const supported = [44100, 48000, 32000];
  if (supported.includes(buffer.sampleRate)) {
    return buffer;
  }
  const targetRate = 44100;
  const targetLength = Math.max(1, Math.ceil(buffer.duration * targetRate));
  const channels = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const offline = new OfflineAudioContext(channels, targetLength, targetRate);
  const src = offline.createBufferSource();
  src.buffer = buffer;
  src.connect(offline.destination);
  src.start(0);
  return offline.startRendering();
}

function floatToInt16Pcm(float32: Float32Array): Int16Array {
  const out = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    out[i] = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
  }
  return out;
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export async function convertAndStoreAudio(
  params: ConvertAndStoreParams
): Promise<ConvertAndStoreResult> {
  const {
    trackId,
    source,
    title,
    albumTitle,
    trackNumber,
    year,
    genre,
    artworkId,
    onProgress,
    abortSignal,
  } = params;

  throwIfAborted(abortSignal);

  if (isAndroidNative()) {
    if (!source.uri) {
      throw new Error('Missing Android SAF document URI.');
    }
    const jobId = `job_${trackId}_${Date.now()}`;
    const listener = await MusakNative.addListener('conversionProgress', (evt) => {
      if (evt.jobId === jobId) {
        onProgress({ stage: evt.stage, percent: evt.percent });
      }
    });

    const onAbort = () => {
      void MusakNative.cancelConversion({ jobId });
    };
    abortSignal.addEventListener('abort', onAbort, { once: true });

    try {
      const nativeRes = await MusakNative.importAndConvertTrack({
        jobId,
        sourceUri: source.uri,
        trackId,
        title,
        albumTitle,
        trackNumber,
        year,
        genre,
        artworkId,
      });
      throwIfAborted(abortSignal);
      return {
        ...nativeRes,
        sourceFormat: source.format,
      };
    } catch (err) {
      if (abortSignal.aborted) {
        throw new ImportCancelledError();
      }
      throw err;
    } finally {
      abortSignal.removeEventListener('abort', onAbort);
      await listener.remove();
    }
  }

  // Web / Browser Offline Pipeline
  if (!source.file) {
    throw new Error('Missing source audio file.');
  }

  onProgress({ stage: 'reading', percent: 5 });
  const rawBuffer = await source.file.arrayBuffer();
  throwIfAborted(abortSignal);
  const rawBytes = new Uint8Array(rawBuffer);

  onProgress({ stage: 'inspecting', percent: 12 });
  let mp3Bytes: Uint8Array;
  let reencoded = true;
  let alreadyCleanAudio = false;

  if (source.format === 'mp3') {
    const inspection = inspectMp3Stream(rawBytes);
    if (inspection.isValidMp3 && inspection.isCbr320) {
      // Already valid CBR 320 kbps MP3 — preserve exact audio frames without re-encoding
      mp3Bytes = rawBytes.subarray(inspection.audioStartOffset, inspection.audioEndOffset);
      reencoded = false;
      alreadyCleanAudio = true;
      onProgress({ stage: 'tagging', percent: 75 });
    } else {
      mp3Bytes = await decodeAndEncode320(rawBuffer, onProgress, abortSignal);
    }
  } else {
    mp3Bytes = await decodeAndEncode320(rawBuffer, onProgress, abortSignal);
  }

  throwIfAborted(abortSignal);
  onProgress({ stage: 'tagging', percent: 86 });
  const coverBytes = artworkId ? await readArtworkBytes(artworkId) : null;
  const taggedMp3 = attachId3v23ToMp3(
    mp3Bytes,
    {
      title,
      artist: 'DIMENUVEL',
      album: albumTitle,
      trackNumber,
      year,
      genre,
      coverArtBytes: coverBytes ?? undefined,
      coverMime: coverBytes ? 'image/jpeg' : undefined,
    },
    alreadyCleanAudio
  );

  throwIfAborted(abortSignal);
  onProgress({ stage: 'verifying', percent: 93 });
  const verified = inspectMp3Stream(taggedMp3);
  if (!verified.isValidMp3 || !verified.isCbr320 || taggedMp3.length < 1024) {
    throw new Error('Converted MP3 failed 320 kbps CBR verification.');
  }

  throwIfAborted(abortSignal);
  onProgress({ stage: 'saving', percent: 97 });
  const audioFileName = `${trackId}.mp3`;
  await saveAudioBinary(audioFileName, taggedMp3);

  onProgress({ stage: 'saving', percent: 100 });
  return {
    audioFileName,
    durationSec: verified.durationSec,
    bitrateKbps: 320,
    sampleRateHz: verified.sampleRateHz,
    channels: verified.channels,
    sourceFormat: source.format,
    reencoded,
    fileSizeBytes: taggedMp3.length,
  };
}

async function decodeAndEncode320(
  rawBuffer: ArrayBuffer,
  onProgress: (progress: ConversionProgress) => void,
  abortSignal: AbortSignal
): Promise<Uint8Array> {
  onProgress({ stage: 'decoding', percent: 20 });
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(rawBuffer.slice(0));
  } finally {
    await ctx.close().catch(() => undefined);
  }
  throwIfAborted(abortSignal);

  const normalized = await normalizeToMpegSampleRate(decoded);
  throwIfAborted(abortSignal);

  const channels = Math.min(2, Math.max(1, normalized.numberOfChannels));
  const sampleRate = normalized.sampleRate;
  const leftPcm = floatToInt16Pcm(normalized.getChannelData(0));
  const rightPcm =
    channels === 2 ? floatToInt16Pcm(normalized.getChannelData(1)) : undefined;

  const encoder = new Mp3Encoder(channels, sampleRate, 320);
  const blockSize = 1152 * 8;
  const chunks: Uint8Array[] = [];
  const totalSamples = leftPcm.length;

  onProgress({ stage: 'encoding', percent: 30 });
  for (let i = 0; i < totalSamples; i += blockSize) {
    throwIfAborted(abortSignal);
    const end = Math.min(i + blockSize, totalSamples);
    const leftSlice = leftPcm.subarray(i, end);
    const encoded = rightPcm
      ? encoder.encodeBuffer(leftSlice, rightPcm.subarray(i, end))
      : encoder.encodeBuffer(leftSlice);
    if (encoded.length > 0) {
      chunks.push(new Uint8Array(encoded));
    }
    const pct = 30 + Math.round(((end / totalSamples) * 52));
    onProgress({ stage: 'encoding', percent: Math.min(82, pct) });
    // Yield to UI thread so progress updates and Cancel stays instantaneous
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  throwIfAborted(abortSignal);
  const flushed = encoder.flush();
  if (flushed.length > 0) {
    chunks.push(new Uint8Array(flushed));
  }

  return concatUint8Arrays(chunks);
}
