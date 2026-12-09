import { useEffect, useRef, useState } from 'react';
import { Copy, ImagePlus, RefreshCw, Tag, Trash2, X } from 'lucide-react';
import type { TranslationDictionary } from '../i18n/translations';
import type { Album, DeviceTrack, Track } from '../types/musak';
import { parseId3TagsFromFile, parseId3v2Tags, writeDeviceId3v23ToMp3 } from '../lib/id3';
import { clearNativeArtworkCache, seedNativeArtworkCache } from '../lib/deviceArtworkLoader';
import { isAndroidNative, MusakNative } from '../lib/nativeBridge';
import {
  deleteArtworkBinary,
  processImageFileToJpeg,
  readArtworkDataUrl,
  readAudioBinaryBytes,
  saveArtworkBinary,
  saveAudioBinary,
  saveTrack,
  uint8ArrayToBase64,
} from '../lib/storage';

interface Id3TagEditorModalProps {
  isOpen: boolean;
  track: DeviceTrack | null;
  libraryTrack?: Track | null;
  libraryAlbum?: Album | null;
  t: TranslationDictionary;
  onClose: () => void;
  onUpdated: (updatedTrack: DeviceTrack, oldUri?: string) => void;
  onLibraryTrackUpdated?: (updatedTrack: Track) => void;
}

export function Id3TagEditorModal({
  isOpen,
  track,
  libraryTrack = null,
  libraryAlbum = null,
  t,
  onClose,
  onUpdated,
  onLibraryTrackUpdated,
}: Id3TagEditorModalProps) {
  const [loadingTag, setLoadingTag] = useState(false);
  const [hasExistingTag, setHasExistingTag] = useState(false);
  const [tagVersion, setTagVersion] = useState('');

  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [trackNumber, setTrackNumber] = useState('');
  const [year, setYear] = useState('');
  const [genre, setGenre] = useState('');

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [newCoverBytes, setNewCoverBytes] = useState<Uint8Array | null>(null);
  const [existingWebCoverBytes, setExistingWebCoverBytes] = useState<Uint8Array | null>(null);
  const [existingWebCoverMime, setExistingWebCoverMime] = useState<string>('image/jpeg');
  const [removeCover, setRemoveCover] = useState(false);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [canOfferCopyFallback, setCanOfferCopyFallback] = useState(false);

  const artInputRef = useRef<HTMLInputElement | null>(null);
  const previewObjectUrlRef = useRef<string | null>(null);

  const isLibraryTarget = Boolean(libraryTrack && !track);

  const clearPreviewObjUrl = () => {
    if (previewObjectUrlRef.current) {
      URL.revokeObjectURL(previewObjectUrlRef.current);
      previewObjectUrlRef.current = null;
    }
  };

  useEffect(() => {
    if (!isOpen || (!track && !libraryTrack)) return;
    let cancelled = false;

    clearPreviewObjUrl();
    setErrorMsg(null);
    setCanOfferCopyFallback(false);
    setSaving(false);
    setNewCoverBytes(null);
    setExistingWebCoverBytes(null);
    setExistingWebCoverMime('image/jpeg');
    setRemoveCover(false);

    const fallbackTitle = libraryTrack
      ? libraryTrack.title
      : track?.title || track?.fileName?.replace(/\.[^/.]+$/, '') || '';
    setTitle(fallbackTitle);
    setArtist(libraryTrack ? 'DIMENUVEL' : track?.artist || '');
    setAlbum(libraryTrack ? libraryAlbum?.title || '' : track?.albumTitle || '');
    setTrackNumber(libraryTrack ? String(libraryTrack.trackNumber || '') : '');
    setYear(libraryAlbum?.releaseYear || '');
    setGenre(libraryAlbum?.genre || '');
    setPreviewUrl(track?.artworkDataUrl || null);
    setHasExistingTag(false);
    setTagVersion('');
    setLoadingTag(true);

    const loadTag = async () => {
      try {
        if (libraryTrack) {
          if (isAndroidNative()) {
            const info = await MusakNative.readDeviceMp3Id3Tag({
              audioFileName: libraryTrack.audioFileName,
            });
            if (cancelled) return;
            setHasExistingTag(info.hasId3Tag);
            setTagVersion(info.tagVersion || '');
            setTitle(info.title || fallbackTitle);
            setArtist(info.artist || 'DIMENUVEL');
            setAlbum(info.album || libraryAlbum?.title || '');
            setTrackNumber(
              info.trackNumber && info.trackNumber > 0
                ? String(info.trackNumber)
                : String(libraryTrack.trackNumber || '')
            );
            setYear(info.year || libraryAlbum?.releaseYear || '');
            setGenre(info.genre || libraryAlbum?.genre || '');
            if (info.artworkDataUrl) {
              setPreviewUrl(info.artworkDataUrl);
            } else if (libraryTrack.artworkId || libraryAlbum?.artworkId) {
              const fallbackArt = await readArtworkDataUrl(
                libraryTrack.artworkId || libraryAlbum?.artworkId || ''
              );
              if (!cancelled) setPreviewUrl(fallbackArt);
            }
          } else {
            const bytes = await readAudioBinaryBytes(libraryTrack.audioFileName);
            if (cancelled) return;
            if (bytes) {
              const parsed = parseId3v2Tags(bytes);
              const hasTag = Boolean(parsed.hasId3v2 || parsed.hasId3v1);
              setHasExistingTag(hasTag);
              setTagVersion(parsed.tagVersion || '');
              setTitle(parsed.title || fallbackTitle);
              setArtist(parsed.artist || 'DIMENUVEL');
              setAlbum(parsed.album || libraryAlbum?.title || '');
              setTrackNumber(
                parsed.trackNumber && parsed.trackNumber > 0
                  ? String(parsed.trackNumber)
                  : String(libraryTrack.trackNumber || '')
              );
              setYear(parsed.year || libraryAlbum?.releaseYear || '');
              setGenre(parsed.genre || libraryAlbum?.genre || '');
              if (parsed.coverArtBytes && parsed.coverArtBytes.length > 0) {
                setExistingWebCoverBytes(parsed.coverArtBytes);
                setExistingWebCoverMime(parsed.coverMime || 'image/jpeg');
                const blob = new Blob([parsed.coverArtBytes.slice().buffer], {
                  type: parsed.coverMime || 'image/jpeg',
                });
                const url = URL.createObjectURL(blob);
                previewObjectUrlRef.current = url;
                setPreviewUrl(url);
              }
            }
          }
          return;
        }

        if (track && isAndroidNative() && track.uri) {
          const info = await MusakNative.readDeviceMp3Id3Tag({ uri: track.uri });
          if (cancelled) return;
          setHasExistingTag(info.hasId3Tag);
          setTagVersion(info.tagVersion || '');
          setTitle(info.title || fallbackTitle);
          setArtist(info.artist || track.artist || '');
          setAlbum(info.album || track.albumTitle || '');
          setTrackNumber(info.trackNumber && info.trackNumber > 0 ? String(info.trackNumber) : '');
          setYear(info.year || '');
          setGenre(info.genre || '');
          setPreviewUrl(info.artworkDataUrl || null);
        } else if (track?.file) {
          const parsed = await parseId3TagsFromFile(track.file);
          if (cancelled) return;
          const hasTag = Boolean(parsed.hasId3v2 || parsed.hasId3v1);
          setHasExistingTag(hasTag);
          setTagVersion(parsed.tagVersion || '');
          setTitle(parsed.title || fallbackTitle);
          setArtist(parsed.artist || track.artist || '');
          setAlbum(parsed.album || track.albumTitle || '');
          setTrackNumber(
            parsed.trackNumber && parsed.trackNumber > 0 ? String(parsed.trackNumber) : ''
          );
          setYear(parsed.year || '');
          setGenre(parsed.genre || '');

          if (parsed.coverArtBytes && parsed.coverArtBytes.length > 0) {
            setExistingWebCoverBytes(parsed.coverArtBytes);
            setExistingWebCoverMime(parsed.coverMime || 'image/jpeg');
            const blob = new Blob([parsed.coverArtBytes.slice().buffer], {
              type: parsed.coverMime || 'image/jpeg',
            });
            const url = URL.createObjectURL(blob);
            previewObjectUrlRef.current = url;
            setPreviewUrl(url);
          } else {
            setPreviewUrl(null);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to inspect MP3 ID3 tag.');
        }
      } finally {
        if (!cancelled) setLoadingTag(false);
      }
    };

    void loadTag();

    return () => {
      cancelled = true;
      clearPreviewObjUrl();
    };
  }, [isOpen, track, libraryTrack, libraryAlbum]);

  if (!isOpen || (!track && !libraryTrack)) return null;

  const displayFileName = libraryTrack ? libraryTrack.audioFileName : track?.fileName || '';
  const displayAlt = title || libraryTrack?.title || track?.title || '';

  const handleArtPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const jpegBytes = await processImageFileToJpeg(file, 1000);
      setNewCoverBytes(jpegBytes);
      setRemoveCover(false);
      clearPreviewObjUrl();
      const blob = new Blob([jpegBytes.slice().buffer], { type: 'image/jpeg' });
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') setPreviewUrl(reader.result);
      };
      reader.readAsDataURL(blob);
    } catch {
      setErrorMsg('Invalid image file.');
    }
  };

  const handleRemoveArt = () => {
    clearPreviewObjUrl();
    setNewCoverBytes(null);
    setExistingWebCoverBytes(null);
    setPreviewUrl(null);
    setRemoveCover(true);
  };

  const performSave = async (saveAsCopy: boolean) => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg(t.trackTitleRequired);
      return;
    }

    const parsedTrackNum = Number.parseInt(trackNumber.trim(), 10);
    const validTrackNum =
      Number.isFinite(parsedTrackNum) && parsedTrackNum > 0 ? parsedTrackNum : 0;

    setErrorMsg(null);
    setCanOfferCopyFallback(false);
    setSaving(true);

    try {
      // Case 1: Library Album Track
      if (libraryTrack) {
        const coverBase64 =
          !removeCover && newCoverBytes ? uint8ArrayToBase64(newCoverBytes) : undefined;

        let nextArtworkId = libraryTrack.artworkId;
        if (removeCover && libraryTrack.artworkId) {
          await deleteArtworkBinary(libraryTrack.artworkId).catch(() => undefined);
          nextArtworkId = undefined;
        } else if (newCoverBytes) {
          const newArtId = `art_${crypto.randomUUID()}`;
          await saveArtworkBinary(newArtId, newCoverBytes);
          if (libraryTrack.artworkId) {
            await deleteArtworkBinary(libraryTrack.artworkId).catch(() => undefined);
          }
          nextArtworkId = newArtId;
        }

        if (isAndroidNative()) {
          await MusakNative.writeDeviceMp3Id3Tag({
            audioFileName: libraryTrack.audioFileName,
            title: cleanTitle,
            artist: artist.trim(),
            album: album.trim(),
            trackNumber: validTrackNum,
            year: year.trim(),
            genre: genre.trim(),
            coverBase64,
            removeCover,
            keepExistingCover: !removeCover && !newCoverBytes,
            saveAsCopy: false,
            suggestedFileName: libraryTrack.audioFileName,
          });
          clearNativeArtworkCache(`file:${libraryTrack.audioFileName}`);
        } else {
          const rawBytes = await readAudioBinaryBytes(libraryTrack.audioFileName);
          if (rawBytes) {
            const coverForTag = removeCover
              ? undefined
              : newCoverBytes || existingWebCoverBytes || undefined;
            const coverMime = removeCover
              ? undefined
              : newCoverBytes
                ? 'image/jpeg'
                : existingWebCoverMime;
            const taggedBytes = writeDeviceId3v23ToMp3(rawBytes, {
              title: cleanTitle,
              artist: artist.trim(),
              album: album.trim(),
              trackNumber: validTrackNum,
              year: year.trim(),
              genre: genre.trim(),
              coverArtBytes: coverForTag,
              coverMime,
            });
            await saveAudioBinary(libraryTrack.audioFileName, taggedBytes);
          }
        }

        const updatedLibraryTrack: Track = {
          ...libraryTrack,
          title: cleanTitle,
          trackNumber: validTrackNum > 0 ? validTrackNum : libraryTrack.trackNumber,
          artworkId: nextArtworkId,
          updatedAt: Date.now(),
        };
        await saveTrack(updatedLibraryTrack);
        onLibraryTrackUpdated?.(updatedLibraryTrack);
        onClose();
        return;
      }

      // Case 2: Device MP3 Track (Android)
      if (track && isAndroidNative() && track.uri) {
        const coverBase64 =
          !removeCover && newCoverBytes ? uint8ArrayToBase64(newCoverBytes) : undefined;

        const suggestedName =
          track.fileName ||
          `${cleanTitle.replace(/[\\/:*?"<>|]/g, '_')}.mp3`;

        const res = await MusakNative.writeDeviceMp3Id3Tag({
          uri: track.uri,
          title: cleanTitle,
          artist: artist.trim(),
          album: album.trim(),
          trackNumber: validTrackNum,
          year: year.trim(),
          genre: genre.trim(),
          coverBase64,
          removeCover,
          keepExistingCover: !removeCover && !newCoverBytes,
          saveAsCopy,
          suggestedFileName: suggestedName,
        });

        const nextUri = res.savedUri || track.uri;
        if (track.uri) {
          clearNativeArtworkCache(`uri:${track.uri}`);
        }
        seedNativeArtworkCache(`uri:${nextUri}`, res.artworkDataUrl || null);

        const updated: DeviceTrack = {
          ...track,
          uri: nextUri,
          title: res.title || cleanTitle,
          artist: res.artist,
          albumTitle: res.album,
          artworkDataUrl: res.artworkDataUrl || undefined,
          lastModifiedMs: Date.now(),
        };
        onUpdated(updated, track.uri);
        onClose();
        return;
      }

      // Case 3: Device MP3 Track (Web)
      if (track?.file) {
        const rawBytes = new Uint8Array(await track.file.arrayBuffer());
        const coverForTag = removeCover
          ? undefined
          : newCoverBytes || existingWebCoverBytes || undefined;
        const coverMime = removeCover
          ? undefined
          : newCoverBytes
            ? 'image/jpeg'
            : existingWebCoverMime;

        const taggedBytes = writeDeviceId3v23ToMp3(rawBytes, {
          title: cleanTitle,
          artist: artist.trim(),
          album: album.trim(),
          trackNumber: validTrackNum,
          year: year.trim(),
          genre: genre.trim(),
          coverArtBytes: coverForTag,
          coverMime,
        });

        const outFileName = track.fileName || `${cleanTitle}.mp3`;
        const taggedBlob = new Blob([taggedBytes.slice().buffer], { type: 'audio/mpeg' });
        const newFile = new File([taggedBlob], outFileName, {
          type: 'audio/mpeg',
          lastModified: Date.now(),
        });

        let nextArtworkUrl: string | undefined;
        if (coverForTag && coverForTag.length > 0) {
          const artBlob = new Blob([coverForTag.slice().buffer], {
            type: coverMime || 'image/jpeg',
          });
          nextArtworkUrl = await new Promise<string>((resolve) => {
            const r = new FileReader();
            r.onload = () => resolve(typeof r.result === 'string' ? r.result : '');
            r.readAsDataURL(artBlob);
          });
        }

        const downloadUrl = URL.createObjectURL(taggedBlob);
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = outFileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(downloadUrl), 4000);

        const updated: DeviceTrack = {
          ...track,
          file: newFile,
          fileName: outFileName,
          fileSizeBytes: newFile.size,
          lastModifiedMs: newFile.lastModified,
          title: cleanTitle,
          artist: artist.trim(),
          albumTitle: album.trim(),
          artworkDataUrl: nextArtworkUrl || undefined,
        };
        onUpdated(updated);
        onClose();
        return;
      }

      setErrorMsg('MP3 file data unavailable.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('PERMISSION_DENIED_READONLY')) {
        setErrorMsg(t.id3PermissionReadOnlyError);
        setCanOfferCopyFallback(true);
      } else if (!msg.toLowerCase().includes('cancel')) {
        setErrorMsg(msg || 'Failed to save ID3 tag.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/55 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="id3-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#16191F] text-[#111318] dark:text-[#F2F4F7] border border-black/10 dark:border-white/10 shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-black/8 dark:border-white/8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Tag size={18} className="shrink-0 text-[#1D4ED8] dark:text-[#60A5FA]" />
            <h2 id="id3-modal-title" className="text-lg font-semibold break-words">
              {hasExistingTag ? t.id3ModalEditTitle : t.id3ModalCreateTitle}
            </h2>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label={t.close}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-colors disabled:opacity-40"
          >
            <X size={20} />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void performSave(false);
          }}
          className="flex-1 overflow-y-auto px-5 py-4 space-y-4"
        >
          {/* File name & Detected Tag Banner */}
          <div className="p-3 rounded-xl bg-black/4 dark:bg-white/4 border border-black/8 dark:border-white/8 space-y-1.5">
            {displayFileName && (
              <div className="text-xs font-mono-tabular text-[#6B7280] dark:text-[#9CA3AF] break-all">
                {displayFileName}
              </div>
            )}
            {loadingTag ? (
              <div className="flex items-center gap-2 text-xs text-[#1D4ED8] dark:text-[#60A5FA]">
                <RefreshCw size={13} className="animate-spin shrink-0" />
                <span>{t.id3ReadingTag}</span>
              </div>
            ) : (
              <div
                className={`text-xs font-medium break-words ${
                  hasExistingTag
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {hasExistingTag ? t.id3ExistingTagBadge(tagVersion) : t.id3NoTagBadge}
              </div>
            )}
          </div>

          {/* Song Title */}
          <div>
            <label htmlFor="id3-title-input" className="block text-sm font-medium mb-1.5">
              {t.trackTitleLabel} *
            </label>
            <input
              id="id3-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.trackTitlePlaceholder}
              disabled={saving}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-transparent border border-black/15 dark:border-white/15 focus:outline-none focus:ring-2 focus:ring-[#2563EB] text-sm"
            />
          </div>

          {/* Artist & Album */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="id3-artist-input" className="block text-sm font-medium mb-1.5">
                {t.id3ArtistLabel}
              </label>
              <input
                id="id3-artist-input"
                type="text"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                placeholder={t.id3ArtistPlaceholder}
                disabled={saving}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-transparent border border-black/15 dark:border-white/15 focus:outline-none focus:ring-2 focus:ring-[#2563EB] text-sm"
              />
            </div>

            <div>
              <label htmlFor="id3-album-input" className="block text-sm font-medium mb-1.5">
                {t.albumTitleLabel}
              </label>
              <input
                id="id3-album-input"
                type="text"
                value={album}
                onChange={(e) => setAlbum(e.target.value)}
                placeholder={t.id3AlbumPlaceholder}
                disabled={saving}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-transparent border border-black/15 dark:border-white/15 focus:outline-none focus:ring-2 focus:ring-[#2563EB] text-sm"
              />
            </div>
          </div>

          {/* Track Number, Year, Genre */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
            <div>
              <label htmlFor="id3-track-input" className="block text-sm font-medium mb-1.5">
                {t.id3TrackNumberOptionalLabel}
              </label>
              <input
                id="id3-track-input"
                type="number"
                min={1}
                value={trackNumber}
                onChange={(e) => setTrackNumber(e.target.value)}
                placeholder="1"
                disabled={saving}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-transparent border border-black/15 dark:border-white/15 focus:outline-none focus:ring-2 focus:ring-[#2563EB] text-sm font-mono-tabular"
              />
            </div>

            <div>
              <label htmlFor="id3-year-input" className="block text-sm font-medium mb-1.5">
                {t.releaseYearLabel}
              </label>
              <input
                id="id3-year-input"
                type="text"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                placeholder={t.releaseYearPlaceholder}
                disabled={saving}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-transparent border border-black/15 dark:border-white/15 focus:outline-none focus:ring-2 focus:ring-[#2563EB] text-sm"
              />
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label htmlFor="id3-genre-input" className="block text-sm font-medium mb-1.5">
                {t.genreLabel}
              </label>
              <input
                id="id3-genre-input"
                type="text"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                placeholder={t.genrePlaceholder}
                disabled={saving}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-transparent border border-black/15 dark:border-white/15 focus:outline-none focus:ring-2 focus:ring-[#2563EB] text-sm"
              />
            </div>
          </div>

          {/* Embedded Cover Art */}
          <div>
            <span className="block text-sm font-medium mb-1.5">{t.artworkLabel}</span>
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 rounded-xl bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10 overflow-hidden flex items-center justify-center shrink-0">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt={displayAlt}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ImagePlus size={22} className="text-[#6B7280]" />
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <input
                  ref={artInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleArtPick}
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => artInputRef.current?.click()}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-black/15 dark:border-white/15 text-sm font-medium hover:bg-black/5 dark:hover:bg-white/5 transition-colors disabled:opacity-40"
                >
                  {t.chooseArtwork}
                </button>
                {previewUrl && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleRemoveArt}
                    aria-label={t.removeArtwork}
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-red-500/30 text-red-600 dark:text-red-400 text-sm font-medium flex items-center gap-1.5 hover:bg-red-500/10 transition-colors disabled:opacity-40"
                  >
                    <Trash2 size={15} />
                    <span>{t.removeArtwork}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {!isAndroidNative() && !isLibraryTarget && (
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] leading-relaxed">
              {t.id3WebSaveNote}
            </p>
          )}

          {saving && (
            <div className="p-3 rounded-xl bg-[#1D4ED8]/8 dark:bg-[#3B82F6]/12 flex items-center gap-2 text-sm text-[#1D4ED8] dark:text-[#60A5FA]">
              <RefreshCw size={15} className="animate-spin shrink-0" />
              <span>{t.id3Saving}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 text-sm space-y-2.5 break-words">
              <p>{errorMsg}</p>
              {canOfferCopyFallback && isAndroidNative() && !isLibraryTarget && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void performSave(true)}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Copy size={14} className="shrink-0" />
                  <span>{t.id3SaveAsCopyButton}</span>
                </button>
              )}
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[44px] px-5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 text-sm font-medium hover:bg-black/5 dark:hover:bg-white/5 transition-colors disabled:opacity-40"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={saving || loadingTag}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium transition-colors disabled:opacity-50"
            >
              {hasExistingTag ? t.id3SaveTag : t.id3CreateTag}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
