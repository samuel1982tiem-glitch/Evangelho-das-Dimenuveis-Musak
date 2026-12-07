import JSZip from 'jszip';
import type { Album, Track } from '../types/musak';
import { attachId3v23ToMp3 } from './id3';
import { isAndroidNative, MusakNative } from './nativeBridge';
import { readArtworkBytes, readAudioBinaryBytes, uint8ArrayToBase64 } from './storage';

function sanitizeFileName(name: string, fallback: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

function formatTrackPrefix(trackNumber: number): string {
  return String(Math.max(1, trackNumber)).padStart(2, '0');
}

export interface ExportedManifestTrack {
  id: string;
  albumId: string;
  title: string;
  trackNumber: number;
  audioPath: string;
  lyricsPath?: string;
  lyrics?: string;
  description?: string;
  durationSec?: number;
}

export interface ExportedManifestAlbum {
  id: string;
  title: string;
  releaseYear?: string;
  genre?: string;
  description?: string;
  coverPath?: string;
}

export interface ExportedManifest {
  format: 'musak-library-v1';
  artist: 'DIMENUVEL';
  exportedAt: number;
  albums: ExportedManifestAlbum[];
  tracks: ExportedManifestTrack[];
}

export async function buildExportZip(
  albums: Album[],
  tracks: Track[],
  options?: {
    onlyAlbumId?: string;
    onlyTrackIds?: Set<string>;
  }
): Promise<{ zipBytes: Uint8Array; fileName: string; exportedTracksCount: number }> {
  const zip = new JSZip();
  const root = zip.folder('MUSAK')?.folder('DIMENUVEL');
  if (!root) {
    throw new Error('Failed to initialize ZIP archive.');
  }

  const targetAlbums = options?.onlyAlbumId
    ? albums.filter((a) => a.id === options.onlyAlbumId)
    : albums;

  let exportedTracksCount = 0;
  const manifestAlbums: ExportedManifestAlbum[] = [];
  const manifestTracks: ExportedManifestTrack[] = [];

  for (const album of targetAlbums) {
    const albumTracks = tracks
      .filter((t) => {
        if (t.albumId !== album.id || t.fileMissing) return false;
        if (options?.onlyTrackIds && !options.onlyTrackIds.has(t.id)) return false;
        return true;
      })
      .sort((a, b) => a.trackNumber - b.trackNumber || a.createdAt - b.createdAt);

    if (albumTracks.length === 0) continue;

    const albumFolderName = sanitizeFileName(album.title, 'Album');
    const albumFolder = root.folder(albumFolderName);
    if (!albumFolder) continue;

    const albumArtBytes = album.artworkId ? await readArtworkBytes(album.artworkId) : null;
    let coverPath: string | undefined;
    if (albumArtBytes && albumArtBytes.length > 0) {
      albumFolder.file('Cover.jpg', albumArtBytes);
      coverPath = `${albumFolderName}/Cover.jpg`;
    }

    manifestAlbums.push({
      id: album.id,
      title: album.title,
      releaseYear: album.releaseYear,
      genre: album.genre,
      description: album.description,
      coverPath,
    });

    let lyricsFolder: JSZip | null = null;

    for (const track of albumTracks) {
      const mp3Raw = await readAudioBinaryBytes(track.audioFileName);
      if (!mp3Raw || mp3Raw.length === 0) continue;

      const trackArtBytes = track.artworkId
        ? await readArtworkBytes(track.artworkId)
        : albumArtBytes;

      const taggedMp3 = attachId3v23ToMp3(mp3Raw, {
        title: track.title,
        artist: 'DIMENUVEL',
        album: album.title,
        trackNumber: track.trackNumber,
        year: album.releaseYear,
        genre: album.genre,
        coverArtBytes: trackArtBytes ?? undefined,
        coverMime: trackArtBytes ? 'image/jpeg' : undefined,
      });

      const baseName = `${formatTrackPrefix(track.trackNumber)} - ${sanitizeFileName(track.title, 'Track')}`;
      const audioRelPath = `${albumFolderName}/${baseName}.mp3`;
      albumFolder.file(`${baseName}.mp3`, taggedMp3);
      exportedTracksCount += 1;

      let lyricsRelPath: string | undefined;
      if (track.lyrics && track.lyrics.trim().length > 0) {
        if (!lyricsFolder) {
          lyricsFolder = albumFolder.folder('Lyrics');
        }
        // Include UTF-8 BOM + normalized LF for universal Android/Windows/macOS readability
        const utf8Text = `\uFEFF${track.title}\nDIMENUVEL — ${album.title}\n\n${track.lyrics.trim()}\n`;
        lyricsFolder?.file(`${baseName}.txt`, utf8Text);
        lyricsRelPath = `${albumFolderName}/Lyrics/${baseName}.txt`;
      }

      manifestTracks.push({
        id: track.id,
        albumId: album.id,
        title: track.title,
        trackNumber: track.trackNumber,
        audioPath: audioRelPath,
        lyricsPath: lyricsRelPath,
        lyrics: track.lyrics,
        description: track.description,
        durationSec: track.durationSec,
      });
    }
  }

  if (exportedTracksCount === 0) {
    throw new Error('NO_EXPORTABLE_TRACKS');
  }

  const manifest: ExportedManifest = {
    format: 'musak-library-v1',
    artist: 'DIMENUVEL',
    exportedAt: Date.now(),
    albums: manifestAlbums,
    tracks: manifestTracks,
  };
  root.file('musak-library.json', JSON.stringify(manifest, null, 2));

  const zipBytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  let fileName = 'DIMENUVEL - Discography.zip';
  if (options?.onlyAlbumId && targetAlbums[0]) {
    fileName = `DIMENUVEL - ${sanitizeFileName(targetAlbums[0].title, 'Album')}.zip`;
  } else if (options?.onlyTrackIds) {
    fileName = 'DIMENUVEL - Selected Tracks.zip';
  }

  return { zipBytes, fileName, exportedTracksCount };
}

export async function deliverExportZip(
  zipBytes: Uint8Array,
  fileName: string,
  mode: 'save' | 'share',
  chooserTitle: string
): Promise<void> {
  if (isAndroidNative()) {
    const base64Data = uint8ArrayToBase64(zipBytes);
    if (mode === 'share') {
      await MusakNative.shareExportFile({
        fileName,
        mimeType: 'application/zip',
        base64Data,
        chooserTitle,
      });
    } else {
      await MusakNative.saveExportFile({
        fileName,
        mimeType: 'application/zip',
        base64Data,
      });
    }
    return;
  }

  // Web download
  const blob = new Blob([zipBytes.slice().buffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
