import JSZip from 'jszip';
import type { Album, SourceAudioFormat, Track } from '../types/musak';
import {
  convertAndStoreAudio,
  detectSourceFormat,
  ImportCancelledError,
} from './audioConverter';
import type { ExportedManifest } from './exporter';
import { parseId3v2Tags } from './id3';
import { MusakNative } from './nativeBridge';
import {
  deleteArtworkBinary,
  deleteAudioBinary,
  processImageFileToJpeg,
  saveAlbum,
  saveArtworkBinary,
  saveTracksBatch,
} from './storage';

export interface ZipImportProgress {
  percent: number;
  current: number;
  total: number;
  fileName: string;
}

export interface ZipImportSummary {
  albumsAdded: number;
  tracksAdded: number;
  skippedDuplicates: number;
}

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeTitleKey(value: string): string {
  return value.trim().toLowerCase();
}

function normalizeZipPath(raw: string): string {
  return raw.replace(/\\/g, '/').replace(/^\/+/, '').trim();
}

function isIgnoredZipPath(path: string): boolean {
  const lower = path.toLowerCase();
  if (!lower || lower.startsWith('__macosx/') || lower.includes('/__macosx/')) {
    return true;
  }
  const base = lower.split('/').pop() || '';
  return !base || base.startsWith('._') || base === '.ds_store' || base === 'thumbs.db';
}

function getBaseName(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx >= 0 ? path.substring(idx + 1) : path;
}

function stripAudioExtension(fileName: string): string {
  return fileName.replace(/\.(mp3|m4a|mp4|wav)$/i, '');
}

function stripKnownMusakPrefix(path: string): string {
  const lower = path.toLowerCase();
  if (lower.startsWith('musak/dimenuvel/')) {
    return path.slice('musak/dimenuvel/'.length);
  }
  if (lower.startsWith('musak/')) {
    return path.slice('musak/'.length);
  }
  return path;
}

function parseLyricsTxt(raw: string): string {
  let text = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (text.startsWith('\uFEFF')) text = text.slice(1);
  text = text.trim();
  const lines = text.split('\n');
  if (
    lines.length >= 4 &&
    lines[1].startsWith('DIMENUVEL') &&
    lines[2].trim() === ''
  ) {
    return lines.slice(3).join('\n').trim();
  }
  return text;
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new ImportCancelledError();
  }
}

async function normalizeCoverBytes(rawBytes: Uint8Array): Promise<Uint8Array | null> {
  if (rawBytes.length === 0) return null;
  try {
    const file = new File([rawBytes.slice().buffer], 'cover.jpg');
    return await processImageFileToJpeg(file, 1000);
  } catch {
    return null;
  }
}

function findEntryCaseInsensitive(
  entriesByPath: Map<string, JSZip.JSZipObject>,
  lowerToPath: Map<string, string>,
  targetPath: string
): JSZip.JSZipObject | undefined {
  const norm = normalizeZipPath(targetPath);
  const direct = entriesByPath.get(norm);
  if (direct) return direct;
  const matchedPath = lowerToPath.get(norm.toLowerCase());
  return matchedPath ? entriesByPath.get(matchedPath) : undefined;
}

async function reconcileImportedLibrary(
  importedAlbums: Album[],
  importedTracks: Track[],
  existingAlbums: Album[],
  existingTracks: Track[]
): Promise<ZipImportSummary> {
  const existingAlbumByTitle = new Map<string, Album>();
  for (const alb of existingAlbums) {
    existingAlbumByTitle.set(normalizeTitleKey(alb.title), alb);
  }

  const albumRemap = new Map<string, Album>();
  const newAlbumsToSave: Album[] = [];
  const updatedAlbumsToSave: Album[] = [];
  let albumsAdded = 0;

  for (const impAlb of importedAlbums) {
    const key = normalizeTitleKey(impAlb.title);
    const match = existingAlbumByTitle.get(key);
    if (match) {
      let modified = false;
      let nextMatch = match;
      if (!match.artworkId && impAlb.artworkId) {
        nextMatch = { ...nextMatch, artworkId: impAlb.artworkId, updatedAt: Date.now() };
        modified = true;
      } else if (impAlb.artworkId && impAlb.artworkId !== match.artworkId) {
        // Delete duplicate newly extracted artwork file on native storage
        await deleteArtworkBinary(impAlb.artworkId);
      }
      if (!nextMatch.releaseYear && impAlb.releaseYear) {
        nextMatch = { ...nextMatch, releaseYear: impAlb.releaseYear, updatedAt: Date.now() };
        modified = true;
      }
      if (!nextMatch.genre && impAlb.genre) {
        nextMatch = { ...nextMatch, genre: impAlb.genre, updatedAt: Date.now() };
        modified = true;
      }
      if (!nextMatch.description && impAlb.description) {
        nextMatch = { ...nextMatch, description: impAlb.description, updatedAt: Date.now() };
        modified = true;
      }
      if (modified) {
        updatedAlbumsToSave.push(nextMatch);
        existingAlbumByTitle.set(key, nextMatch);
      }
      albumRemap.set(impAlb.id, nextMatch);
    } else {
      existingAlbumByTitle.set(key, impAlb);
      albumRemap.set(impAlb.id, impAlb);
      newAlbumsToSave.push(impAlb);
      albumsAdded += 1;
    }
  }

  const existingTracksByAlbum = new Map<string, Track[]>();
  for (const tr of existingTracks) {
    const list = existingTracksByAlbum.get(tr.albumId) ?? [];
    list.push(tr);
    existingTracksByAlbum.set(tr.albumId, list);
  }

  const tracksToSave: Track[] = [];
  let tracksAdded = 0;
  let skippedDuplicates = 0;

  for (const impTr of importedTracks) {
    const targetAlbum = albumRemap.get(impTr.albumId);
    if (!targetAlbum) continue;

    const albTracks = existingTracksByAlbum.get(targetAlbum.id) ?? [];
    const dup = albTracks.find(
      (t) =>
        normalizeTitleKey(t.title) === normalizeTitleKey(impTr.title) &&
        t.trackNumber === impTr.trackNumber
    );

    if (dup && !dup.fileMissing) {
      skippedDuplicates += 1;
      await deleteAudioBinary(impTr.audioFileName);
      if (impTr.artworkId) {
        await deleteArtworkBinary(impTr.artworkId);
      }
      continue;
    }

    if (dup && dup.fileMissing) {
      const restored: Track = {
        ...dup,
        audioFileName: impTr.audioFileName,
        durationSec: impTr.durationSec,
        bitrateKbps: impTr.bitrateKbps,
        sampleRateHz: impTr.sampleRateHz,
        channels: impTr.channels,
        sourceFormat: impTr.sourceFormat,
        reencoded: impTr.reencoded,
        fileSizeBytes: impTr.fileSizeBytes,
        artworkId: dup.artworkId || impTr.artworkId,
        lyrics: dup.lyrics || impTr.lyrics,
        description: dup.description || impTr.description,
        fileMissing: false,
        updatedAt: Date.now(),
      };
      tracksToSave.push(restored);
      tracksAdded += 1;
      continue;
    }

    const finalTrack: Track = {
      ...impTr,
      albumId: targetAlbum.id,
      fileMissing: false,
    };
    tracksToSave.push(finalTrack);
    albTracks.push(finalTrack);
    existingTracksByAlbum.set(targetAlbum.id, albTracks);
    tracksAdded += 1;
  }

  for (const alb of [...updatedAlbumsToSave, ...newAlbumsToSave]) {
    await saveAlbum(alb);
  }
  if (tracksToSave.length > 0) {
    await saveTracksBatch(tracksToSave);
  }

  return { albumsAdded, tracksAdded, skippedDuplicates };
}

export async function importLibraryFromZipNative(
  sourceUri: string,
  existingAlbums: Album[],
  existingTracks: Track[],
  onProgress: (progress: ZipImportProgress) => void,
  abortSignal: AbortSignal
): Promise<ZipImportSummary> {
  throwIfAborted(abortSignal);
  const jobId = `zip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const listener = await MusakNative.addListener('zipImportProgress', (evt) => {
    if (evt.jobId === jobId) {
      onProgress({
        percent: evt.percent,
        current: evt.current,
        total: evt.total,
        fileName: evt.fileName,
      });
    }
  });

  const onAbort = () => {
    void MusakNative.cancelZipImport({ jobId });
  };
  abortSignal.addEventListener('abort', onAbort, { once: true });

  try {
    const result = await MusakNative.importLibraryZip({ jobId, sourceUri });
    throwIfAborted(abortSignal);
    return await reconcileImportedLibrary(
      result.albums,
      result.tracks,
      existingAlbums,
      existingTracks
    );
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

export async function importLibraryFromZipWeb(
  file: File,
  existingAlbums: Album[],
  existingTracks: Track[],
  onProgress: (progress: ZipImportProgress) => void,
  abortSignal: AbortSignal
): Promise<ZipImportSummary> {
  throwIfAborted(abortSignal);
  onProgress({ percent: 2, current: 0, total: 0, fileName: file.name });

  const zip = await JSZip.loadAsync(file);
  throwIfAborted(abortSignal);

  const entriesByPath = new Map<string, JSZip.JSZipObject>();
  const lowerToPath = new Map<string, string>();
  let manifestEntry: JSZip.JSZipObject | undefined;
  let manifestDir = '';

  zip.forEach((rawPath, entry) => {
    if (entry.dir) return;
    const norm = normalizeZipPath(rawPath);
    if (!norm || isIgnoredZipPath(norm)) return;
    entriesByPath.set(norm, entry);
    const lower = norm.toLowerCase();
    lowerToPath.set(lower, norm);
    if (lower === 'musak-library.json' || lower.endsWith('/musak-library.json')) {
      manifestEntry = entry;
      const slash = norm.lastIndexOf('/');
      manifestDir = slash >= 0 ? norm.slice(0, slash + 1) : '';
    }
  });

  const existingAlbumByTitle = new Map<string, Album>();
  for (const alb of existingAlbums) {
    existingAlbumByTitle.set(normalizeTitleKey(alb.title), alb);
  }

  const existingTracksByAlbum = new Map<string, Track[]>();
  for (const tr of existingTracks) {
    const list = existingTracksByAlbum.get(tr.albumId) ?? [];
    list.push(tr);
    existingTracksByAlbum.set(tr.albumId, list);
  }

  const createdArtworkIds: string[] = [];
  const createdAudioFiles: string[] = [];

  try {
    const newAlbums: Album[] = [];
    const updatedAlbums: Album[] = [];
    const newTracks: Track[] = [];
    let albumsAdded = 0;
    let tracksAdded = 0;
    let skippedDuplicates = 0;

    const now = Date.now();

    if (manifestEntry) {
      const rawJson = (await manifestEntry.async('string')).replace(/^\uFEFF/, '');
      const manifest = JSON.parse(rawJson) as Partial<ExportedManifest>;
      if (!Array.isArray(manifest.albums) || !Array.isArray(manifest.tracks)) {
        throw new Error('Invalid musak-library.json');
      }

      const albumTargetMap = new Map<string, Album>();

      for (let i = 0; i < manifest.albums.length; i++) {
        throwIfAborted(abortSignal);
        const srcAlb = manifest.albums[i];
        const title = (srcAlb.title || 'Album').trim() || 'Album';
        const key = normalizeTitleKey(title);
        const existingMatch = existingAlbumByTitle.get(key);

        let extractedArtworkId: string | undefined;
        if (srcAlb.coverPath && (!existingMatch || !existingMatch.artworkId)) {
          const coverObj =
            findEntryCaseInsensitive(entriesByPath, lowerToPath, manifestDir + srcAlb.coverPath) ??
            findEntryCaseInsensitive(entriesByPath, lowerToPath, srcAlb.coverPath);
          if (coverObj) {
            const rawArt = await coverObj.async('uint8array');
            const normJpeg = await normalizeCoverBytes(rawArt);
            if (normJpeg) {
              extractedArtworkId = createId('art');
              await saveArtworkBinary(extractedArtworkId, normJpeg);
              createdArtworkIds.push(extractedArtworkId);
            }
          }
        }

        if (existingMatch) {
          let next = existingMatch;
          let modified = false;
          if (!next.artworkId && extractedArtworkId) {
            next = { ...next, artworkId: extractedArtworkId, updatedAt: Date.now() };
            modified = true;
          }
          if (!next.releaseYear && srcAlb.releaseYear) {
            next = { ...next, releaseYear: srcAlb.releaseYear, updatedAt: Date.now() };
            modified = true;
          }
          if (!next.genre && srcAlb.genre) {
            next = { ...next, genre: srcAlb.genre, updatedAt: Date.now() };
            modified = true;
          }
          if (!next.description && srcAlb.description) {
            next = { ...next, description: srcAlb.description, updatedAt: Date.now() };
            modified = true;
          }
          if (modified) {
            updatedAlbums.push(next);
            existingAlbumByTitle.set(key, next);
          }
          albumTargetMap.set(srcAlb.id, next);
        } else {
          const freshAlbum: Album = {
            id: createId('alb'),
            title,
            releaseYear: srcAlb.releaseYear?.trim() || undefined,
            genre: srcAlb.genre?.trim() || undefined,
            artworkId: extractedArtworkId,
            description: srcAlb.description?.trim() || undefined,
            createdAt: now + i,
            updatedAt: now + i,
          };
          existingAlbumByTitle.set(key, freshAlbum);
          albumTargetMap.set(srcAlb.id, freshAlbum);
          newAlbums.push(freshAlbum);
          albumsAdded += 1;
        }
      }

      const validItems = manifest.tracks
        .map((tr) => {
          const entry =
            findEntryCaseInsensitive(entriesByPath, lowerToPath, manifestDir + tr.audioPath) ??
            findEntryCaseInsensitive(entriesByPath, lowerToPath, tr.audioPath);
          return entry ? { tr, entry } : null;
        })
        .filter((x): x is { tr: ExportedManifest['tracks'][number]; entry: JSZip.JSZipObject } => x !== null);

      const total = validItems.length;
      if (total === 0) {
        throw new Error('NO_IMPORTABLE_TRACKS');
      }

      for (let i = 0; i < total; i++) {
        throwIfAborted(abortSignal);
        const { tr: srcTr, entry } = validItems[i];
        const targetAlbum = albumTargetMap.get(srcTr.albumId);
        if (!targetAlbum) continue;

        const baseName = getBaseName(entry.name);
        const title = (srcTr.title || stripAudioExtension(baseName)).trim() || 'Track';
        const trackNumber = Math.max(1, srcTr.trackNumber || i + 1);

        const albTracks = existingTracksByAlbum.get(targetAlbum.id) ?? [];
        const dup = albTracks.find(
          (t) =>
            normalizeTitleKey(t.title) === normalizeTitleKey(title) &&
            t.trackNumber === trackNumber
        );
        if (dup && !dup.fileMissing) {
          skippedDuplicates += 1;
          onProgress({
            percent: 5 + Math.round(((i + 1) * 93) / total),
            current: i + 1,
            total,
            fileName: baseName,
          });
          continue;
        }

        const audioBytes = await entry.async('uint8array');
        const format = detectSourceFormat(baseName);
        if (!format) continue;

        const trackId = dup?.id || createId('trk');
        const audioFile = new File([audioBytes.slice().buffer], baseName);
        const converted = await convertAndStoreAudio({
          trackId,
          source: {
            kind: 'web',
            name: baseName,
            size: audioBytes.length,
            mimeType: format === 'mp3' ? 'audio/mpeg' : format === 'wav' ? 'audio/wav' : 'audio/mp4',
            format,
            file: audioFile,
          },
          title,
          albumTitle: targetAlbum.title,
          trackNumber,
          year: targetAlbum.releaseYear,
          genre: targetAlbum.genre,
          artworkId: targetAlbum.artworkId,
          abortSignal,
          onProgress: (p) => {
            const trackSlice = 93 / total;
            const overall = Math.round(5 + i * trackSlice + (p.percent / 100) * trackSlice);
            onProgress({
              percent: Math.min(99, overall),
              current: i + 1,
              total,
              fileName: baseName,
            });
          },
        });
        createdAudioFiles.push(converted.audioFileName);

        let lyrics = srcTr.lyrics?.trim() || undefined;
        if (!lyrics && srcTr.lyricsPath) {
          const lyrEntry =
            findEntryCaseInsensitive(entriesByPath, lowerToPath, manifestDir + srcTr.lyricsPath) ??
            findEntryCaseInsensitive(entriesByPath, lowerToPath, srcTr.lyricsPath);
          if (lyrEntry) {
            const parsed = parseLyricsTxt(await lyrEntry.async('string'));
            if (parsed) lyrics = parsed;
          }
        }

        const finalTrack: Track = dup
          ? {
              ...dup,
              audioFileName: converted.audioFileName,
              durationSec: converted.durationSec,
              bitrateKbps: converted.bitrateKbps,
              sampleRateHz: converted.sampleRateHz,
              channels: converted.channels,
              sourceFormat: converted.sourceFormat,
              reencoded: converted.reencoded,
              fileSizeBytes: converted.fileSizeBytes,
              lyrics: dup.lyrics || lyrics,
              description: dup.description || srcTr.description?.trim() || undefined,
              fileMissing: false,
              updatedAt: Date.now(),
            }
          : {
              id: trackId,
              albumId: targetAlbum.id,
              title,
              trackNumber,
              audioFileName: converted.audioFileName,
              durationSec: converted.durationSec,
              bitrateKbps: converted.bitrateKbps,
              sampleRateHz: converted.sampleRateHz,
              channels: converted.channels,
              sourceFormat: converted.sourceFormat,
              reencoded: converted.reencoded,
              fileSizeBytes: converted.fileSizeBytes,
              lyrics,
              description: srcTr.description?.trim() || undefined,
              createdAt: now + i,
              updatedAt: now + i,
              fileMissing: false,
            };

        newTracks.push(finalTrack);
        if (!dup) {
          albTracks.push(finalTrack);
          existingTracksByAlbum.set(targetAlbum.id, albTracks);
        }
        tracksAdded += 1;
      }
    } else {
      // Folder + ID3 tag scan fallback
      const audioEntries: Array<{ path: string; entry: JSZip.JSZipObject; format: SourceAudioFormat }> = [];
      entriesByPath.forEach((entry, path) => {
        const lower = path.toLowerCase();
        if (lower.includes('/lyrics/') || lower.startsWith('lyrics/')) return;
        const format = detectSourceFormat(path);
        if (format) {
          audioEntries.push({ path, entry, format });
        }
      });

      if (audioEntries.length === 0) {
        throw new Error('NO_IMPORTABLE_TRACKS');
      }

      const pendingAlbumByKey = new Map<
        string,
        {
          album: Album;
          isNew: boolean;
          nextTrackNum: number;
          coverSearched: boolean;
        }
      >();

      const total = audioEntries.length;
      for (let i = 0; i < total; i++) {
        throwIfAborted(abortSignal);
        const { path, entry, format } = audioEntries[i];
        const baseName = getBaseName(path);
        const nameNoExt = stripAudioExtension(baseName);

        const audioBytes = await entry.async('uint8array');
        const tags = format === 'mp3' ? parseId3v2Tags(audioBytes) : {};

        const lastSlash = path.lastIndexOf('/');
        const folderPath = lastSlash >= 0 ? path.slice(0, lastSlash) : '';
        const relAfterPrefix = stripKnownMusakPrefix(path);
        const relSlash = relAfterPrefix.lastIndexOf('/');
        const relFolderFull = relSlash >= 0 ? relAfterPrefix.slice(0, relSlash) : '';
        const relFolderName = relFolderFull.includes('/')
          ? relFolderFull.slice(relFolderFull.lastIndexOf('/') + 1)
          : relFolderFull;

        const albumTitle =
          tags.album && tags.album.trim().length > 0
            ? tags.album.trim()
            : relFolderName || 'DIMENUVEL';

        const folderKey = folderPath
          ? `dir:${folderPath.toLowerCase()}`
          : `title:${normalizeTitleKey(albumTitle)}`;

        let pending = pendingAlbumByKey.get(folderKey);
        if (!pending) {
          const existingMatch = existingAlbumByTitle.get(normalizeTitleKey(albumTitle));
          let coverArtworkId: string | undefined;

          if (!existingMatch || !existingMatch.artworkId) {
            const prefix = folderPath ? `${folderPath}/` : '';
            const coverCandidates = [
              'Cover.jpg',
              'Cover.jpeg',
              'Cover.png',
              'Cover.webp',
              'cover.jpg',
              'cover.jpeg',
              'cover.png',
              'folder.jpg',
              'album.jpg',
            ];
            let rawCover: Uint8Array | null = null;
            for (const c of coverCandidates) {
              const found = findEntryCaseInsensitive(entriesByPath, lowerToPath, prefix + c);
              if (found) {
                rawCover = await found.async('uint8array');
                break;
              }
            }
            if (!rawCover) {
              for (const [k, ent] of entriesByPath.entries()) {
                if (!k.startsWith(prefix)) continue;
                const rest = k.slice(prefix.length);
                if (rest.includes('/')) continue;
                if (/\.(jpe?g|png|webp)$/i.test(rest)) {
                  rawCover = await ent.async('uint8array');
                  break;
                }
              }
            }
            if (!rawCover && tags.coverArtBytes) {
              rawCover = tags.coverArtBytes;
            }
            if (rawCover) {
              const norm = await normalizeCoverBytes(rawCover);
              if (norm) {
                coverArtworkId = createId('art');
                await saveArtworkBinary(coverArtworkId, norm);
                createdArtworkIds.push(coverArtworkId);
              }
            }
          }

          if (existingMatch) {
            let next = existingMatch;
            let modified = false;
            if (!next.artworkId && coverArtworkId) {
              next = { ...next, artworkId: coverArtworkId, updatedAt: Date.now() };
              modified = true;
            }
            if (!next.releaseYear && tags.year) {
              next = { ...next, releaseYear: tags.year, updatedAt: Date.now() };
              modified = true;
            }
            if (!next.genre && tags.genre) {
              next = { ...next, genre: tags.genre, updatedAt: Date.now() };
              modified = true;
            }
            if (modified) {
              updatedAlbums.push(next);
              existingAlbumByTitle.set(normalizeTitleKey(albumTitle), next);
            }
            pending = {
              album: next,
              isNew: false,
              nextTrackNum: (existingTracksByAlbum.get(next.id)?.length || 0) + 1,
              coverSearched: true,
            };
          } else {
            const freshAlbum: Album = {
              id: createId('alb'),
              title: albumTitle,
              releaseYear: tags.year || undefined,
              genre: tags.genre || undefined,
              artworkId: coverArtworkId,
              createdAt: now + pendingAlbumByKey.size,
              updatedAt: now + pendingAlbumByKey.size,
            };
            existingAlbumByTitle.set(normalizeTitleKey(albumTitle), freshAlbum);
            newAlbums.push(freshAlbum);
            albumsAdded += 1;
            pending = {
              album: freshAlbum,
              isNew: true,
              nextTrackNum: 1,
              coverSearched: true,
            };
          }
          pendingAlbumByKey.set(folderKey, pending);
        }

        const numMatch = nameNoExt.match(/^(\d{1,3})\s*[-._]\s*(.+)$/);
        const parsedNum = numMatch ? Math.max(1, Number.parseInt(numMatch[1], 10)) : 0;
        const parsedTitle = numMatch ? numMatch[2].trim() : nameNoExt;

        const trackTitle = tags.title || parsedTitle || 'Track';
        const trackNumber =
          tags.trackNumber && tags.trackNumber > 0
            ? tags.trackNumber
            : parsedNum > 0
              ? parsedNum
              : pending.nextTrackNum;
        pending.nextTrackNum = Math.max(pending.nextTrackNum, trackNumber) + 1;

        const albTracks = existingTracksByAlbum.get(pending.album.id) ?? [];
        const dup = albTracks.find(
          (t) =>
            normalizeTitleKey(t.title) === normalizeTitleKey(trackTitle) &&
            t.trackNumber === trackNumber
        );
        if (dup && !dup.fileMissing) {
          skippedDuplicates += 1;
          onProgress({
            percent: 5 + Math.round(((i + 1) * 93) / total),
            current: i + 1,
            total,
            fileName: baseName,
          });
          continue;
        }

        let trackArtworkId: string | undefined;
        if (!pending.album.artworkId && tags.coverArtBytes) {
          const norm = await normalizeCoverBytes(tags.coverArtBytes);
          if (norm) {
            trackArtworkId = createId('art');
            await saveArtworkBinary(trackArtworkId, norm);
            createdArtworkIds.push(trackArtworkId);
          }
        }

        const trackId = dup?.id || createId('trk');
        const audioFile = new File([audioBytes.slice().buffer], baseName);
        const converted = await convertAndStoreAudio({
          trackId,
          source: {
            kind: 'web',
            name: baseName,
            size: audioBytes.length,
            mimeType: format === 'mp3' ? 'audio/mpeg' : format === 'wav' ? 'audio/wav' : 'audio/mp4',
            format,
            file: audioFile,
          },
          title: trackTitle,
          albumTitle: pending.album.title,
          trackNumber,
          year: pending.album.releaseYear,
          genre: pending.album.genre,
          artworkId: trackArtworkId || pending.album.artworkId,
          abortSignal,
          onProgress: (p) => {
            const trackSlice = 93 / total;
            const overall = Math.round(5 + i * trackSlice + (p.percent / 100) * trackSlice);
            onProgress({
              percent: Math.min(99, overall),
              current: i + 1,
              total,
              fileName: baseName,
            });
          },
        });
        createdAudioFiles.push(converted.audioFileName);

        let lyrics: string | undefined;
        const prefix = folderPath ? `${folderPath}/` : '';
        const lyrEntry =
          findEntryCaseInsensitive(entriesByPath, lowerToPath, `${prefix}Lyrics/${nameNoExt}.txt`) ??
          findEntryCaseInsensitive(entriesByPath, lowerToPath, `${prefix}${nameNoExt}.txt`);
        if (lyrEntry) {
          const parsed = parseLyricsTxt(await lyrEntry.async('string'));
          if (parsed) lyrics = parsed;
        }

        const finalTrack: Track = dup
          ? {
              ...dup,
              audioFileName: converted.audioFileName,
              durationSec: converted.durationSec,
              bitrateKbps: converted.bitrateKbps,
              sampleRateHz: converted.sampleRateHz,
              channels: converted.channels,
              sourceFormat: converted.sourceFormat,
              reencoded: converted.reencoded,
              fileSizeBytes: converted.fileSizeBytes,
              artworkId: dup.artworkId || trackArtworkId,
              lyrics: dup.lyrics || lyrics,
              fileMissing: false,
              updatedAt: Date.now(),
            }
          : {
              id: trackId,
              albumId: pending.album.id,
              title: trackTitle,
              trackNumber,
              audioFileName: converted.audioFileName,
              durationSec: converted.durationSec,
              bitrateKbps: converted.bitrateKbps,
              sampleRateHz: converted.sampleRateHz,
              channels: converted.channels,
              sourceFormat: converted.sourceFormat,
              reencoded: converted.reencoded,
              fileSizeBytes: converted.fileSizeBytes,
              artworkId: trackArtworkId,
              lyrics,
              createdAt: now + i,
              updatedAt: now + i,
              fileMissing: false,
            };

        newTracks.push(finalTrack);
        if (!dup) {
          albTracks.push(finalTrack);
          existingTracksByAlbum.set(pending.album.id, albTracks);
        }
        tracksAdded += 1;
      }
    }

    throwIfAborted(abortSignal);
    for (const alb of [...updatedAlbums, ...newAlbums]) {
      await saveAlbum(alb);
    }
    if (newTracks.length > 0) {
      await saveTracksBatch(newTracks);
    }

    onProgress({ percent: 100, current: tracksAdded, total: tracksAdded, fileName: '' });
    return { albumsAdded, tracksAdded, skippedDuplicates };
  } catch (err) {
    // Clean up any newly written blobs if aborted or failed before saving metadata
    for (const artId of createdArtworkIds) {
      await deleteArtworkBinary(artId).catch(() => undefined);
    }
    for (const audioFileName of createdAudioFiles) {
      await deleteAudioBinary(audioFileName).catch(() => undefined);
    }
    throw err;
  }
}
