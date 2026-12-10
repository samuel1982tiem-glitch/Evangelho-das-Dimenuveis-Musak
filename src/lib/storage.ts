import { Preferences } from '@capacitor/preferences';
import type {
  Album,
  EqualizerPresetId,
  EqualizerSettings,
  Language,
  ThemeMode,
  Track,
} from '../types/musak';
import { detectDefaultLanguage } from '../i18n/translations';
import {
  clampBandGain,
  DEFAULT_EQUALIZER_SETTINGS,
  EQUALIZER_PRESETS,
  normalizeTuningHz,
} from './equalizer';
import { isAndroidNative, MusakNative } from './nativeBridge';

const DB_NAME = 'musak_offline_v1';
const DB_VERSION = 1;
const STORE_ALBUMS = 'albums';
const STORE_TRACKS = 'tracks';
const STORE_BLOBS = 'media_blobs';

const KEY_LANGUAGE = 'musak_language';
const KEY_THEME = 'musak_theme';
const KEY_EQUALIZER = 'musak_equalizer';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ALBUMS)) {
        db.createObjectStore(STORE_ALBUMS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_TRACKS)) {
        const trackStore = db.createObjectStore(STORE_TRACKS, { keyPath: 'id' });
        trackStore.createIndex('albumId', 'albumId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open local database'));
  });
}

function idbRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB request failed'));
  });
}

function idbTransactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

export async function loadLanguagePreference(): Promise<Language> {
  try {
    const { value } = await Preferences.get({ key: KEY_LANGUAGE });
    if (value === 'en' || value === 'pt-BR') {
      return value;
    }
  } catch {
    // Fallback to browser/device language
  }
  return detectDefaultLanguage();
}

export async function saveLanguagePreference(language: Language): Promise<void> {
  await Preferences.set({ key: KEY_LANGUAGE, value: language });
}

export async function loadThemePreference(): Promise<ThemeMode> {
  try {
    const { value } = await Preferences.get({ key: KEY_THEME });
    if (value === 'light' || value === 'dark') {
      return value;
    }
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export async function saveThemePreference(theme: ThemeMode): Promise<void> {
  try {
    localStorage.setItem(KEY_THEME, theme);
  } catch {
    // ignore
  }
  await Preferences.set({ key: KEY_THEME, value: theme });
}

const VALID_PRESETS = new Set<EqualizerPresetId>([
  ...EQUALIZER_PRESETS.map((p) => p.id),
  'custom',
]);

export async function loadEqualizerPreference(): Promise<EqualizerSettings> {
  try {
    const { value } = await Preferences.get({ key: KEY_EQUALIZER });
    if (value) {
      const parsed = JSON.parse(value) as Partial<EqualizerSettings>;
      if (
        typeof parsed.enabled === 'boolean' &&
        Array.isArray(parsed.bands) &&
        parsed.bands.length === 5
      ) {
        const bands: [number, number, number, number, number] = [
          clampBandGain(Number(parsed.bands[0])),
          clampBandGain(Number(parsed.bands[1])),
          clampBandGain(Number(parsed.bands[2])),
          clampBandGain(Number(parsed.bands[3])),
          clampBandGain(Number(parsed.bands[4])),
        ];
        const preset: EqualizerPresetId =
          parsed.preset && VALID_PRESETS.has(parsed.preset) ? parsed.preset : 'custom';
        return {
          enabled: parsed.enabled,
          preset,
          bands,
          tuningHz: normalizeTuningHz(parsed.tuningHz),
        };
      }
    }
  } catch {
    // ignore malformed preference
  }
  return {
    ...DEFAULT_EQUALIZER_SETTINGS,
    bands: [...DEFAULT_EQUALIZER_SETTINGS.bands],
  };
}

export async function saveEqualizerPreference(settings: EqualizerSettings): Promise<void> {
  await Preferences.set({
    key: KEY_EQUALIZER,
    value: JSON.stringify(settings),
  });
}

export async function getAllAlbums(): Promise<Album[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_ALBUMS, 'readonly');
  const albums = await idbRequest<Album[]>(tx.objectStore(STORE_ALBUMS).getAll());
  db.close();
  return albums.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveAlbum(album: Album): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_ALBUMS, 'readwrite');
  tx.objectStore(STORE_ALBUMS).put(album);
  await idbTransactionDone(tx);
  db.close();
}

export async function getAllTracks(): Promise<Track[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_TRACKS, 'readonly');
  const tracks = await idbRequest<Track[]>(tx.objectStore(STORE_TRACKS).getAll());
  db.close();
  return tracks.sort((a, b) => a.trackNumber - b.trackNumber || a.createdAt - b.createdAt);
}

export async function saveTrack(track: Track): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_TRACKS, 'readwrite');
  tx.objectStore(STORE_TRACKS).put(track);
  await idbTransactionDone(tx);
  db.close();
}

export async function saveTracksBatch(tracks: Track[]): Promise<void> {
  if (tracks.length === 0) return;
  const db = await openDb();
  const tx = db.transaction(STORE_TRACKS, 'readwrite');
  const store = tx.objectStore(STORE_TRACKS);
  for (const track of tracks) {
    store.put(track);
  }
  await idbTransactionDone(tx);
  db.close();
}

export async function deleteTrackRecordAndFiles(track: Track): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_TRACKS, 'readwrite');
  tx.objectStore(STORE_TRACKS).delete(track.id);
  await idbTransactionDone(tx);
  db.close();

  await deleteAudioBinary(track.audioFileName);
  if (track.artworkId) {
    await deleteArtworkBinary(track.artworkId);
  }
}

export async function deleteAlbumAndTracks(album: Album, albumTracks: Track[]): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_ALBUMS, STORE_TRACKS], 'readwrite');
  tx.objectStore(STORE_ALBUMS).delete(album.id);
  const trackStore = tx.objectStore(STORE_TRACKS);
  for (const t of albumTracks) {
    trackStore.delete(t.id);
  }
  await idbTransactionDone(tx);
  db.close();

  if (album.artworkId) {
    await deleteArtworkBinary(album.artworkId);
  }
  for (const t of albumTracks) {
    await deleteAudioBinary(t.audioFileName);
    if (t.artworkId) {
      await deleteArtworkBinary(t.artworkId);
    }
  }
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode.apply(null, Array.from(chunk));
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function saveAudioBinary(audioFileName: string, mp3Bytes: Uint8Array): Promise<void> {
  if (isAndroidNative()) {
    // Native conversion saves directly in Android private storage, but if called directly on native we persist via Filesystem/Plugin
    return;
  }
  const db = await openDb();
  const tx = db.transaction(STORE_BLOBS, 'readwrite');
  const blob = new Blob([mp3Bytes.slice().buffer], { type: 'audio/mpeg' });
  tx.objectStore(STORE_BLOBS).put(blob, `audio:${audioFileName}`);
  await idbTransactionDone(tx);
  db.close();
}

export async function readAudioBinaryBytes(audioFileName: string): Promise<Uint8Array | null> {
  if (isAndroidNative()) {
    try {
      const res = await MusakNative.readAudioFileBase64({ audioFileName });
      if (!res.base64Data) return null;
      return base64ToUint8Array(res.base64Data);
    } catch {
      return null;
    }
  }
  const db = await openDb();
  const tx = db.transaction(STORE_BLOBS, 'readonly');
  const blob = await idbRequest<Blob | undefined>(tx.objectStore(STORE_BLOBS).get(`audio:${audioFileName}`));
  db.close();
  if (!blob) return null;
  const buf = await blob.arrayBuffer();
  return new Uint8Array(buf);
}

export async function readAudioPlaybackUrl(audioFileName: string): Promise<string | null> {
  if (isAndroidNative()) {
    return null;
  }
  const db = await openDb();
  const tx = db.transaction(STORE_BLOBS, 'readonly');
  const blob = await idbRequest<Blob | undefined>(tx.objectStore(STORE_BLOBS).get(`audio:${audioFileName}`));
  db.close();
  if (!blob || blob.size === 0) return null;
  return URL.createObjectURL(blob);
}

export async function deleteAudioBinary(audioFileName: string): Promise<void> {
  if (!audioFileName) return;
  if (isAndroidNative()) {
    try {
      await MusakNative.deleteAudioFile({ audioFileName });
    } catch {
      // ignore missing file
    }
    return;
  }
  const db = await openDb();
  const tx = db.transaction(STORE_BLOBS, 'readwrite');
  tx.objectStore(STORE_BLOBS).delete(`audio:${audioFileName}`);
  await idbTransactionDone(tx);
  db.close();
}

export async function saveArtworkBinary(artworkId: string, jpegBytes: Uint8Array): Promise<void> {
  if (isAndroidNative()) {
    await MusakNative.saveArtworkFile({
      artworkId,
      base64Data: uint8ArrayToBase64(jpegBytes),
    });
    return;
  }
  const db = await openDb();
  const tx = db.transaction(STORE_BLOBS, 'readwrite');
  const blob = new Blob([jpegBytes.slice().buffer], { type: 'image/jpeg' });
  tx.objectStore(STORE_BLOBS).put(blob, `artwork:${artworkId}`);
  await idbTransactionDone(tx);
  db.close();
}

export async function readArtworkBytes(artworkId: string): Promise<Uint8Array | null> {
  if (!artworkId) return null;
  if (isAndroidNative()) {
    try {
      const res = await MusakNative.readArtworkFile({ artworkId });
      if (!res.base64Data) return null;
      return base64ToUint8Array(res.base64Data);
    } catch {
      return null;
    }
  }
  const db = await openDb();
  const tx = db.transaction(STORE_BLOBS, 'readonly');
  const blob = await idbRequest<Blob | undefined>(tx.objectStore(STORE_BLOBS).get(`artwork:${artworkId}`));
  db.close();
  if (!blob) return null;
  const buf = await blob.arrayBuffer();
  return new Uint8Array(buf);
}

export async function readArtworkDataUrl(artworkId: string): Promise<string | null> {
  const bytes = await readArtworkBytes(artworkId);
  if (!bytes || bytes.length === 0) return null;
  return `data:image/jpeg;base64,${uint8ArrayToBase64(bytes)}`;
}

export async function deleteArtworkBinary(artworkId: string): Promise<void> {
  if (!artworkId) return;
  if (isAndroidNative()) {
    try {
      await MusakNative.deleteArtworkFile({ artworkId });
    } catch {
      // ignore
    }
    return;
  }
  const db = await openDb();
  const tx = db.transaction(STORE_BLOBS, 'readwrite');
  tx.objectStore(STORE_BLOBS).delete(`artwork:${artworkId}`);
  await idbTransactionDone(tx);
  db.close();
}

export async function processImageFileToJpeg(file: File, maxDimension = 1000): Promise<Uint8Array> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image file'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas unavailable');
    }
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error('Failed to encode artwork'));
        },
        'image/jpeg',
        0.9
      );
    });

    const buf = await blob.arrayBuffer();
    return new Uint8Array(buf);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function verifyTracksIntegrity(tracks: Track[]): Promise<Track[]> {
  const verified: Track[] = [];
  for (const track of tracks) {
    let exists = false;
    if (isAndroidNative()) {
      try {
        const res = await MusakNative.checkAudioFileExists({ audioFileName: track.audioFileName });
        exists = Boolean(res.exists && res.sizeBytes > 0);
      } catch {
        exists = false;
      }
    } else {
      try {
        const db = await openDb();
        const tx = db.transaction(STORE_BLOBS, 'readonly');
        const blob = await idbRequest<Blob | undefined>(
          tx.objectStore(STORE_BLOBS).get(`audio:${track.audioFileName}`)
        );
        db.close();
        exists = Boolean(blob && blob.size > 0);
      } catch {
        exists = false;
      }
    }
    verified.push({ ...track, fileMissing: !exists });
  }
  return verified;
}
