export interface Mp3InspectionResult {
  isValidMp3: boolean;
  isCbr320: boolean;
  bitrateKbps: number;
  sampleRateHz: number;
  channels: number;
  durationSec: number;
  frameCount: number;
  audioStartOffset: number;
  audioEndOffset: number;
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

export interface ParsedId3Metadata {
  hasId3v2?: boolean;
  hasId3v1?: boolean;
  tagVersion?: string;
  title?: string;
  artist?: string;
  album?: string;
  trackNumber?: number;
  year?: string;
  genre?: string;
  coverArtBytes?: Uint8Array;
  coverMime?: string;
}

const ID3V1_GENRES = [
  'Blues', 'Classic Rock', 'Country', 'Dance', 'Disco', 'Funk', 'Grunge', 'Hip-Hop',
  'Jazz', 'Metal', 'New Age', 'Oldies', 'Other', 'Pop', 'R&B', 'Rap', 'Reggae', 'Rock',
  'Techno', 'Industrial', 'Alternative', 'Ska', 'Death Metal', 'Pranks', 'Soundtrack',
  'Euro-Techno', 'Ambient', 'Trip-Hop', 'Vocal', 'Jazz+Funk', 'Fusion', 'Trance',
  'Classical', 'Instrumental', 'Acid', 'House', 'Game', 'Sound Clip', 'Gospel', 'Noise',
  'AlternRock', 'Bass', 'Soul', 'Punk', 'Space', 'Meditative', 'Instrumental Pop',
  'Instrumental Rock', 'Ethnic', 'Gothic', 'Darkwave', 'Techno-Industrial', 'Electronic',
  'Pop-Folk', 'Eurodance', 'Dream', 'Southern Rock', 'Comedy', 'Cult', 'Gangsta',
  'Top 40', 'Christian Rap', 'Pop/Funk', 'Jungle', 'Native American', 'Cabaret',
  'New Wave', 'Psychadelic', 'Rave', 'Showtunes', 'Trailer', 'Lo-Fi', 'Tribal',
  'Acid Punk', 'Acid Jazz', 'Polka', 'Retro', 'Musical', 'Rock & Roll', 'Hard Rock',
];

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

interface FrameHeader {
  versionId: number;
  bitrateKbps: number;
  sampleRate: number;
  channels: number;
  channelMode: number;
  samplesPerFrame: number;
  frameLength: number;
}

function findAudioEndOffset(bytes: Uint8Array, startOffset: number): number {
  let end = bytes.length;
  if (
    end - startOffset >= 128 &&
    bytes[end - 128] === 0x54 &&
    bytes[end - 127] === 0x41 &&
    bytes[end - 126] === 0x47
  ) {
    end -= 128;
  }
  if (
    end - startOffset >= 32 &&
    bytes[end - 32] === 0x41 && // 'A'
    bytes[end - 31] === 0x50 && // 'P'
    bytes[end - 30] === 0x45 && // 'E'
    bytes[end - 29] === 0x54 && // 'T'
    bytes[end - 28] === 0x41 && // 'A'
    bytes[end - 27] === 0x47 && // 'G'
    bytes[end - 26] === 0x45 && // 'E'
    bytes[end - 25] === 0x58 // 'X'
  ) {
    const footer = end - 32;
    const apeSize =
      ((bytes[footer + 12] |
        (bytes[footer + 13] << 8) |
        (bytes[footer + 14] << 16)) >>>
        0) +
      bytes[footer + 15] * 0x1000000;
    const hasHeader = (bytes[footer + 23] & 0x80) !== 0;
    const totalApeBytes = apeSize + (hasHeader ? 32 : 0);
    if (totalApeBytes >= 32 && end - totalApeBytes >= startOffset) {
      end -= totalApeBytes;
    }
  }
  return end;
}

function parseFrameHeader(
  bytes: Uint8Array,
  offset: number,
  endOffset: number
): FrameHeader | null {
  if (offset < 0 || offset + 4 > endOffset) return null;
  if (bytes[offset] !== 0xff || (bytes[offset + 1] & 0xe0) !== 0xe0) return null;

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
    return null;
  }

  const bitrateKbps =
    versionId === 3 ? MPEG1_BITRATES[bitrateIndex] : MPEG2_BITRATES[bitrateIndex];
  const sampleRate =
    versionId === 3
      ? SAMPLE_RATES_V1[sampleRateIndex]
      : versionId === 2
        ? SAMPLE_RATES_V2[sampleRateIndex]
        : SAMPLE_RATES_V25[sampleRateIndex];

  if (bitrateKbps === 0 || sampleRate === 0) return null;

  const samplesPerFrame = versionId === 3 ? 1152 : 576;
  const frameLength =
    versionId === 3
      ? Math.floor((144000 * bitrateKbps) / sampleRate) + padding
      : Math.floor((72000 * bitrateKbps) / sampleRate) + padding;

  if (frameLength < 4 || offset + frameLength > endOffset) return null;

  return {
    versionId,
    bitrateKbps,
    sampleRate,
    channels: channelMode === 3 ? 1 : 2,
    channelMode,
    samplesPerFrame,
    frameLength,
  };
}

function isMetadataHeaderFrame(
  bytes: Uint8Array,
  offset: number,
  hdr: FrameHeader
): boolean {
  const frameEnd = offset + hdr.frameLength;
  const sideInfoLen =
    hdr.versionId === 3
      ? hdr.channelMode === 3
        ? 17
        : 32
      : hdr.channelMode === 3
        ? 9
        : 17;
  const xingOffset = offset + 4 + sideInfoLen;
  if (xingOffset + 4 <= frameEnd) {
    const tag = String.fromCharCode(
      bytes[xingOffset],
      bytes[xingOffset + 1],
      bytes[xingOffset + 2],
      bytes[xingOffset + 3]
    );
    if (tag === 'Xing' || tag === 'Info') {
      return true;
    }
  }
  const vbriOffset = offset + 36;
  if (vbriOffset + 4 <= frameEnd) {
    const vbri = String.fromCharCode(
      bytes[vbriOffset],
      bytes[vbriOffset + 1],
      bytes[vbriOffset + 2],
      bytes[vbriOffset + 3]
    );
    if (vbri === 'VBRI') {
      return true;
    }
  }
  return false;
}

export function inspectMp3Stream(bytes: Uint8Array): Mp3InspectionResult {
  const startOffset = getId3v2Size(bytes);
  const endOffset = findAudioEndOffset(bytes, startOffset);

  let offset = startOffset;
  let synced = false;
  while (offset + 4 <= endOffset) {
    const first = parseFrameHeader(bytes, offset, endOffset);
    if (first) {
      const second = parseFrameHeader(bytes, offset + first.frameLength, endOffset);
      if (second && second.versionId === first.versionId) {
        synced = true;
        break;
      }
    }
    offset += 1;
  }

  if (!synced) {
    return {
      isValidMp3: false,
      isCbr320: false,
      bitrateKbps: 0,
      sampleRateHz: 44100,
      channels: 2,
      durationSec: 0,
      frameCount: 0,
      audioStartOffset: startOffset,
      audioEndOffset: endOffset,
    };
  }

  let audioStartOffset = offset;
  let audioEndOffset = offset;
  let frameCount = 0;
  let totalDurationSec = 0;
  let allAudioCbr320 = true;
  let firstSampleRate = 44100;
  let firstChannels = 2;
  let totalBitrate = 0;
  let skippedHeaderFrame = false;

  while (offset + 4 <= endOffset) {
    const hdr = parseFrameHeader(bytes, offset, endOffset);
    if (!hdr) {
      if (frameCount >= 10) {
        break;
      }
      offset += 1;
      continue;
    }

    if (frameCount === 0 && !skippedHeaderFrame && isMetadataHeaderFrame(bytes, offset, hdr)) {
      skippedHeaderFrame = true;
      offset += hdr.frameLength;
      audioStartOffset = offset;
      continue;
    }

    if (frameCount === 0) {
      firstSampleRate = hdr.sampleRate;
      firstChannels = hdr.channels;
    }

    if (hdr.versionId !== 3 || hdr.bitrateKbps !== 320) {
      allAudioCbr320 = false;
    }

    frameCount += 1;
    totalBitrate += hdr.bitrateKbps;
    totalDurationSec += hdr.samplesPerFrame / hdr.sampleRate;
    offset += hdr.frameLength;
    audioEndOffset = offset;
  }

  const isValidMp3 = frameCount >= 3 && totalDurationSec > 0.05;
  const avgBitrate = frameCount > 0 ? Math.round(totalBitrate / frameCount) : 0;

  return {
    isValidMp3,
    isCbr320: isValidMp3 && allAudioCbr320,
    bitrateKbps: avgBitrate,
    sampleRateHz: firstSampleRate,
    channels: firstChannels,
    durationSec: totalDurationSec,
    frameCount,
    audioStartOffset,
    audioEndOffset,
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

export interface BuildId3Options {
  defaultArtistToDimenuvel?: boolean;
}

export function buildId3v23Tag(
  meta: Id3Metadata,
  options: BuildId3Options = { defaultArtistToDimenuvel: true }
): Uint8Array {
  const defaultDimenuvel = options.defaultArtistToDimenuvel !== false;
  const frames: Uint8Array[] = [];

  if (meta.title.trim().length > 0) {
    frames.push(buildTextFrame('TIT2', meta.title.trim()));
  }
  const cleanArtist = meta.artist.trim();
  if (cleanArtist.length > 0) {
    frames.push(buildTextFrame('TPE1', cleanArtist));
  } else if (defaultDimenuvel) {
    frames.push(buildTextFrame('TPE1', 'DIMENUVEL'));
  }
  if (meta.album.trim().length > 0) {
    frames.push(buildTextFrame('TALB', meta.album.trim()));
  }
  if (meta.trackNumber > 0) {
    frames.push(buildTextFrame('TRCK', String(meta.trackNumber)));
  }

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

export function attachId3v23ToMp3(
  mp3Bytes: Uint8Array,
  meta: Id3Metadata,
  alreadyCleanAudio = false
): Uint8Array {
  const cleanAudio = alreadyCleanAudio ? mp3Bytes : stripId3Tags(mp3Bytes);
  const id3Header = buildId3v23Tag(meta, { defaultArtistToDimenuvel: true });
  const combined = new Uint8Array(id3Header.length + cleanAudio.length);
  combined.set(id3Header, 0);
  combined.set(cleanAudio, id3Header.length);
  return combined;
}

export function writeDeviceId3v23ToMp3(
  mp3Bytes: Uint8Array,
  meta: Omit<Id3Metadata, 'trackNumber'> & { trackNumber?: number }
): Uint8Array {
  const start = getId3v2Size(mp3Bytes);
  const end = findAudioEndOffset(mp3Bytes, start);
  const cleanAudio = mp3Bytes.subarray(start, end);
  const id3Header = buildId3v23Tag(
    {
      title: meta.title,
      artist: meta.artist,
      album: meta.album,
      trackNumber: meta.trackNumber ?? 0,
      year: meta.year,
      genre: meta.genre,
      coverArtBytes: meta.coverArtBytes,
      coverMime: meta.coverMime,
    },
    { defaultArtistToDimenuvel: false }
  );
  const combined = new Uint8Array(id3Header.length + cleanAudio.length);
  combined.set(id3Header, 0);
  combined.set(cleanAudio, id3Header.length);
  return combined;
}

function decodeId3Text(payload: Uint8Array): string {
  if (payload.length === 0) return '';
  const encoding = payload[0];
  const data = payload.subarray(1);
  let text = '';
  try {
    if (encoding === 0) {
      text = new TextDecoder('iso-8859-1').decode(data);
    } else if (encoding === 1) {
      if (data.length >= 2 && data[0] === 0xfe && data[1] === 0xff) {
        text = new TextDecoder('utf-16be').decode(data.subarray(2));
      } else if (data.length >= 2 && data[0] === 0xff && data[1] === 0xfe) {
        text = new TextDecoder('utf-16le').decode(data.subarray(2));
      } else {
        text = new TextDecoder('utf-16le').decode(data);
      }
    } else if (encoding === 2) {
      text = new TextDecoder('utf-16be').decode(data);
    } else {
      text = new TextDecoder('utf-8').decode(data);
    }
  } catch {
    text = new TextDecoder('utf-8', { fatal: false }).decode(data);
  }
  return text.replace(/\u0000+$/g, '').replace(/^\uFEFF/, '').trim();
}

function parseTrackNumberFromId3(raw: string): number | undefined {
  const match = raw.trim().match(/^(\d+)/);
  if (!match) return undefined;
  const num = Number.parseInt(match[1], 10);
  return Number.isFinite(num) && num >= 1 ? num : undefined;
}

function parseApicPayload(
  payload: Uint8Array,
  isV22: boolean
): { mime: string; bytes: Uint8Array } | null {
  if (payload.length < 4) return null;
  const encoding = payload[0];
  let pos = 1;
  let mime = 'image/jpeg';

  if (isV22) {
    if (pos + 3 > payload.length) return null;
    const fmt = String.fromCharCode(payload[pos], payload[pos + 1], payload[pos + 2]).toUpperCase();
    pos += 3;
    mime = fmt === 'PNG' ? 'image/png' : 'image/jpeg';
  } else {
    const mimeStart = pos;
    while (pos < payload.length && payload[pos] !== 0) {
      pos += 1;
    }
    if (pos >= payload.length) return null;
    mime = new TextDecoder('ascii').decode(payload.subarray(mimeStart, pos)).trim() || 'image/jpeg';
    pos += 1; // null byte
  }

  if (pos >= payload.length) return null;
  pos += 1; // picture type

  // Skip description string terminated by null (1 byte for Latin1/UTF-8, 2 bytes aligned for UTF-16)
  if (encoding === 1 || encoding === 2) {
    while (pos + 1 < payload.length) {
      if (payload[pos] === 0 && payload[pos + 1] === 0) {
        pos += 2;
        break;
      }
      pos += 2;
    }
  } else {
    while (pos < payload.length && payload[pos] !== 0) {
      pos += 1;
    }
    if (pos < payload.length) pos += 1;
  }

  if (pos >= payload.length) return null;
  const bytes = payload.subarray(pos);
  if (bytes.length === 0) return null;
  return { mime, bytes };
}

export function parseId3v2Tags(bytes: Uint8Array): ParsedId3Metadata {
  const result: ParsedId3Metadata = {};
  if (
    bytes.length < 10 ||
    bytes[0] !== 0x49 ||
    bytes[1] !== 0x44 ||
    bytes[2] !== 0x33
  ) {
    return result;
  }

  const majorVersion = bytes[3];
  if (majorVersion < 2 || majorVersion > 4) {
    return result;
  }

  result.hasId3v2 = true;
  result.tagVersion = `ID3v2.${majorVersion}`;

  const flags = bytes[5];
  const tagPayloadSize =
    ((bytes[6] & 0x7f) << 21) |
    ((bytes[7] & 0x7f) << 14) |
    ((bytes[8] & 0x7f) << 7) |
    (bytes[9] & 0x7f);
  const tagEnd = Math.min(bytes.length, 10 + tagPayloadSize);
  let pos = 10;

  // Extended header handling (v2.3 & v2.4)
  if ((flags & 0x40) !== 0 && pos + 4 <= tagEnd) {
    if (majorVersion === 3) {
      const extSize =
        ((bytes[pos] << 24) | (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3]) >>>
        0;
      pos += 4 + extSize;
    } else if (majorVersion === 4) {
      const extSize =
        ((bytes[pos] & 0x7f) << 21) |
        ((bytes[pos + 1] & 0x7f) << 14) |
        ((bytes[pos + 2] & 0x7f) << 7) |
        (bytes[pos + 3] & 0x7f);
      pos += Math.max(4, extSize);
    }
  }

  const isV22 = majorVersion === 2;
  const headerSize = isV22 ? 6 : 10;

  while (pos + headerSize <= tagEnd) {
    if (bytes[pos] === 0) break;

    let frameId = '';
    let frameSize = 0;

    if (isV22) {
      frameId = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2]);
      frameSize = (bytes[pos + 3] << 16) | (bytes[pos + 4] << 8) | bytes[pos + 5];
    } else {
      frameId = String.fromCharCode(
        bytes[pos],
        bytes[pos + 1],
        bytes[pos + 2],
        bytes[pos + 3]
      );
      if (majorVersion === 4) {
        frameSize =
          ((bytes[pos + 4] & 0x7f) << 21) |
          ((bytes[pos + 5] & 0x7f) << 14) |
          ((bytes[pos + 6] & 0x7f) << 7) |
          (bytes[pos + 7] & 0x7f);
      } else {
        frameSize =
          ((bytes[pos + 4] << 24) |
            (bytes[pos + 5] << 16) |
            (bytes[pos + 6] << 8) |
            bytes[pos + 7]) >>>
          0;
      }
    }

    if (frameSize <= 0 || pos + headerSize + frameSize > tagEnd) {
      break;
    }

    const payload = bytes.subarray(pos + headerSize, pos + headerSize + frameSize);
    if (frameId === 'TIT2' || frameId === 'TT2') {
      const val = decodeId3Text(payload);
      if (val) result.title = val;
    } else if (frameId === 'TPE1' || frameId === 'TP1') {
      const val = decodeId3Text(payload);
      if (val) result.artist = val;
    } else if (frameId === 'TALB' || frameId === 'TAL') {
      const val = decodeId3Text(payload);
      if (val) result.album = val;
    } else if (frameId === 'TRCK' || frameId === 'TRK') {
      const num = parseTrackNumberFromId3(decodeId3Text(payload));
      if (num !== undefined) result.trackNumber = num;
    } else if (frameId === 'TYER' || frameId === 'TYE' || frameId === 'TDRC') {
      const val = decodeId3Text(payload);
      const yearMatch = val.match(/\d{4}/);
      if (yearMatch) result.year = yearMatch[0];
      else if (val) result.year = val;
    } else if (frameId === 'TCON' || frameId === 'TCO') {
      const val = decodeId3Text(payload);
      if (val) result.genre = val;
    } else if ((frameId === 'APIC' || frameId === 'PIC') && !result.coverArtBytes) {
      const apic = parseApicPayload(payload, isV22);
      if (apic) {
        result.coverMime = apic.mime;
        result.coverArtBytes = apic.bytes;
      }
    }

    pos += headerSize + frameSize;
  }

  return result;
}

function decodeLatin1Slice(bytes: Uint8Array, start: number, len: number): string {
  const text = new TextDecoder('iso-8859-1').decode(bytes.subarray(start, start + len));
  const nul = text.indexOf('\0');
  return (nul >= 0 ? text.slice(0, nul) : text).trim();
}

export async function parseId3TagsFromFile(file: File): Promise<ParsedId3Metadata> {
  const headerSlice = new Uint8Array(await file.slice(0, Math.min(file.size, 10)).arrayBuffer());
  let headReadLen = Math.min(file.size, 512 * 1024);
  if (
    headerSlice.length >= 10 &&
    headerSlice[0] === 0x49 &&
    headerSlice[1] === 0x44 &&
    headerSlice[2] === 0x33
  ) {
    const tagSize =
      ((headerSlice[6] & 0x7f) << 21) |
      ((headerSlice[7] & 0x7f) << 14) |
      ((headerSlice[8] & 0x7f) << 7) |
      (headerSlice[9] & 0x7f);
    headReadLen = Math.min(file.size, Math.min(16 * 1024 * 1024, 10 + tagSize + 10));
  }

  const headBytes = new Uint8Array(await file.slice(0, headReadLen).arrayBuffer());
  const meta = parseId3v2Tags(headBytes);

  if (file.size >= 128) {
    const tail = new Uint8Array(await file.slice(file.size - 128, file.size).arrayBuffer());
    if (tail.length === 128 && tail[0] === 0x54 && tail[1] === 0x41 && tail[2] === 0x47) {
      meta.hasId3v1 = true;
      if (!meta.hasId3v2) {
        meta.tagVersion = 'ID3v1';
      }
      const v1Title = decodeLatin1Slice(tail, 3, 30);
      const v1Artist = decodeLatin1Slice(tail, 33, 30);
      const v1Album = decodeLatin1Slice(tail, 63, 30);
      const v1Year = decodeLatin1Slice(tail, 93, 4);
      if (!meta.title && v1Title) meta.title = v1Title;
      if (!meta.artist && v1Artist) meta.artist = v1Artist;
      if (!meta.album && v1Album) meta.album = v1Album;
      if (!meta.year && v1Year) meta.year = v1Year;
      if (!meta.trackNumber && tail[125] === 0 && tail[126] > 0) {
        meta.trackNumber = tail[126];
      }
      const genreIdx = tail[127];
      if (!meta.genre && genreIdx < ID3V1_GENRES.length) {
        meta.genre = ID3V1_GENRES[genreIdx];
      }
    }
  }

  return meta;
}


