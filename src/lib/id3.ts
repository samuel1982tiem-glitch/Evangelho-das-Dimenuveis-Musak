export interface Mp3InspectionResult {
  isValidMp3: boolean;
  isCbr320: boolean;
  bitrateKbps: number;
  sampleRateHz: number;
  channels: number;
  durationSec: number;
  frameCount: number;
  audioStartOffset: number;
}

export interface Id3Metadata {
  title: string;
  artist: string;
  album: string;
  trackNumber: number;
  year?: string;
  genre?: string;
  coverArtBytes?: Uint8Array;
  coverMime?: string;
}

const MPEG1_BITRATES = [
  0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0,
];
const MPEG2_BITRATES = [
  0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0,
];
const SAMPLE_RATES_V1 = [44100, 48000, 32000, 0];
const SAMPLE_RATES_V2 = [22050, 24000, 16000, 0];
const SAMPLE_RATES_V25 = [11025, 12000, 8000, 0];

export function getId3v2Size(bytes: Uint8Array): number {
  if (
    bytes.length >= 10 &&
    bytes[0] === 0x49 &&
    bytes[1] === 0x44 &&
    bytes[2] === 0x33
  ) {
    const flags = bytes[5];
    const hasFooter = (flags & 0x10) !== 0;
    const tagSize =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);
    return Math.min(bytes.length, 10 + tagSize + (hasFooter ? 10 : 0));
  }
  return 0;
}

export function stripId3Tags(bytes: Uint8Array): Uint8Array {
  const start = getId3v2Size(bytes);
  let end = bytes.length;
  if (
    end - start >= 128 &&
    bytes[end - 128] === 0x54 &&
    bytes[end - 127] === 0x41 &&
    bytes[end - 126] === 0x47
  ) {
    end -= 128;
  }
  return bytes.slice(start, end);
}

export function inspectMp3Stream(bytes: Uint8Array): Mp3InspectionResult {
  const startOffset = getId3v2Size(bytes);
  let endOffset = bytes.length;
  if (
    endOffset - startOffset >= 128 &&
    bytes[endOffset - 128] === 0x54 &&
    bytes[endOffset - 127] === 0x41 &&
    bytes[endOffset - 126] === 0x47
  ) {
    endOffset -= 128;
  }

  let offset = startOffset;
  let frameCount = 0;
  let totalDurationSec = 0;
  let allCbr320 = true;
  let firstSampleRate = 44100;
  let firstChannels = 2;
  let totalBitrate = 0;
  let audioStartOffset = startOffset;
  let hasXingOrVbri = false;

  while (offset + 4 <= endOffset) {
    if (bytes[offset] !== 0xff || (bytes[offset + 1] & 0xe0) !== 0xe0) {
      offset += 1;
      continue;
    }

    const b1 = bytes[offset + 1];
    const b2 = bytes[offset + 2];
    const b3 = bytes[offset + 3];

    const versionId = (b1 >> 3) & 0x03; // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
    const layer = (b1 >> 1) & 0x03; // 1 = Layer III
    const bitrateIndex = (b2 >> 4) & 0x0f;
    const sampleRateIndex = (b2 >> 2) & 0x03;
    const padding = (b2 >> 1) & 0x01;
    const channelMode = (b3 >> 6) & 0x03;

    if (
      versionId === 1 ||
      layer !== 1 ||
      bitrateIndex === 0 ||
      bitrateIndex === 15 ||
      sampleRateIndex === 3
    ) {
      offset += 1;
      continue;
    }

    const bitrateKbps =
      versionId === 3 ? MPEG1_BITRATES[bitrateIndex] : MPEG2_BITRATES[bitrateIndex];
    const sampleRate =
      versionId === 3
        ? SAMPLE_RATES_V1[sampleRateIndex]
        : versionId === 2
          ? SAMPLE_RATES_V2[sampleRateIndex]
          : SAMPLE_RATES_V25[sampleRateIndex];

    if (bitrateKbps === 0 || sampleRate === 0) {
      offset += 1;
      continue;
    }

    const samplesPerFrame = versionId === 3 ? 1152 : 576;
    const frameLength =
      versionId === 3
        ? Math.floor((144000 * bitrateKbps) / sampleRate) + padding
        : Math.floor((72000 * bitrateKbps) / sampleRate) + padding;

    if (frameLength < 4 || offset + frameLength > endOffset) {
      break;
    }

    // Check first frame for Xing/Info/VBRI header
    if (frameCount === 0) {
      audioStartOffset = offset;
      firstSampleRate = sampleRate;
      firstChannels = channelMode === 3 ? 1 : 2;
      const sideInfoLen = versionId === 3 ? (channelMode === 3 ? 17 : 32) : channelMode === 3 ? 9 : 17;
      const xingOffset = offset + 4 + sideInfoLen;
      if (xingOffset + 4 <= offset + frameLength) {
        const tag = String.fromCharCode(
          bytes[xingOffset],
          bytes[xingOffset + 1],
          bytes[xingOffset + 2],
          bytes[xingOffset + 3]
        );
        if (tag === 'Xing') {
          hasXingOrVbri = true;
        }
      }
    }

    if (versionId !== 3 || bitrateKbps !== 320) {
      allCbr320 = false;
    }

    frameCount += 1;
    totalBitrate += bitrateKbps;
    totalDurationSec += samplesPerFrame / sampleRate;
    offset += frameLength;
  }

  const isValidMp3 = frameCount >= 3 && totalDurationSec > 0.05;
  const avgBitrate = frameCount > 0 ? Math.round(totalBitrate / frameCount) : 0;

  return {
    isValidMp3,
    isCbr320: isValidMp3 && allCbr320 && !hasXingOrVbri,
    bitrateKbps: avgBitrate,
    sampleRateHz: firstSampleRate,
    channels: firstChannels,
    durationSec: totalDurationSec,
    frameCount,
    audioStartOffset,
  };
}

function encodeSynchsafe(value: number): Uint8Array {
  return new Uint8Array([
    (value >> 21) & 0x7f,
    (value >> 14) & 0x7f,
    (value >> 7) & 0x7f,
    value & 0x7f,
  ]);
}

function encodeUint32BE(value: number): Uint8Array {
  return new Uint8Array([
    (value >>> 24) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 8) & 0xff,
    value & 0xff,
  ]);
}

function encodeUtf16LEWithBom(text: string): Uint8Array {
  const buf = new Uint8Array(2 + text.length * 2);
  buf[0] = 0xff;
  buf[1] = 0xfe;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    buf[2 + i * 2] = code & 0xff;
    buf[2 + i * 2 + 1] = (code >> 8) & 0xff;
  }
  return buf;
}

function buildTextFrame(frameId: string, text: string): Uint8Array {
  const idBytes = new TextEncoder().encode(frameId);
  const textBytes = encodeUtf16LEWithBom(text);
  const payloadLen = 1 + textBytes.length; // encoding byte 0x01 + UTF-16 BOM
  const frame = new Uint8Array(10 + payloadLen);
  frame.set(idBytes.slice(0, 4), 0);
  frame.set(encodeUint32BE(payloadLen), 4);
  frame[8] = 0;
  frame[9] = 0;
  frame[10] = 0x01; // UTF-16 with BOM
  frame.set(textBytes, 11);
  return frame;
}

function buildApicFrame(imageBytes: Uint8Array, mimeType: string): Uint8Array {
  const idBytes = new TextEncoder().encode('APIC');
  const mimeBytes = new TextEncoder().encode(mimeType || 'image/jpeg');
  const payloadLen = 1 + mimeBytes.length + 1 + 1 + 2 + imageBytes.length;
  const frame = new Uint8Array(10 + payloadLen);
  let pos = 0;
  frame.set(idBytes, pos);
  pos += 4;
  frame.set(encodeUint32BE(payloadLen), pos);
  pos += 4;
  frame[pos++] = 0; // flags
  frame[pos++] = 0;
  frame[pos++] = 0x01; // UTF-16 encoding for description
  frame.set(mimeBytes, pos);
  pos += mimeBytes.length;
  frame[pos++] = 0x00; // null terminator for MIME
  frame[pos++] = 0x03; // Cover (front)
  frame[pos++] = 0x00; // UTF-16 empty description null terminator
  frame[pos++] = 0x00;
  frame.set(imageBytes, pos);
  return frame;
}

export function buildId3v23Tag(meta: Id3Metadata): Uint8Array {
  const frames: Uint8Array[] = [
    buildTextFrame('TIT2', meta.title),
    buildTextFrame('TPE1', meta.artist || 'DIMENUVEL'),
    buildTextFrame('TALB', meta.album),
    buildTextFrame('TRCK', String(meta.trackNumber)),
  ];

  if (meta.year && meta.year.trim().length > 0) {
    frames.push(buildTextFrame('TYER', meta.year.trim()));
  }
  if (meta.genre && meta.genre.trim().length > 0) {
    frames.push(buildTextFrame('TCON', meta.genre.trim()));
  }
  if (meta.coverArtBytes && meta.coverArtBytes.length > 0) {
    frames.push(buildApicFrame(meta.coverArtBytes, meta.coverMime || 'image/jpeg'));
  }

  const totalFramesSize = frames.reduce((acc, f) => acc + f.length, 0);
  const tag = new Uint8Array(10 + totalFramesSize);
  tag[0] = 0x49; // 'I'
  tag[1] = 0x44; // 'D'
  tag[2] = 0x33; // '3'
  tag[3] = 0x03; // v2.3
  tag[4] = 0x00;
  tag[5] = 0x00;
  tag.set(encodeSynchsafe(totalFramesSize), 6);

  let offset = 10;
  for (const frame of frames) {
    tag.set(frame, offset);
    offset += frame.length;
  }
  return tag;
}

export function attachId3v23ToMp3(mp3Bytes: Uint8Array, meta: Id3Metadata): Uint8Array {
  const cleanAudio = stripId3Tags(mp3Bytes);
  const id3Header = buildId3v23Tag(meta);
  const combined = new Uint8Array(id3Header.length + cleanAudio.length);
  combined.set(id3Header, 0);
  combined.set(cleanAudio, id3Header.length);
  return combined;
}
