import { useEffect, useRef, useState } from 'react';
import { FileAudio, ImagePlus, Trash2, X } from 'lucide-react';
import type { TranslationDictionary } from '../i18n/translations';
import type { Album, ConversionProgress, PickedAudioSource, Track } from '../types/musak';
import {
  convertAndStoreAudio,
  detectSourceFormat,
  ImportCancelledError,
} from '../lib/audioConverter';
import { isAndroidNative, MusakNative } from '../lib/nativeBridge';
import {
  deleteArtworkBinary,
  deleteAudioBinary,
  processImageFileToJpeg,
  readArtworkDataUrl,
  saveArtworkBinary,
} from '../lib/storage';

interface TrackFormModalProps {
  isOpen: boolean;
  album: Album;
  track: Track | null;
  defaultTrackNumber: number;
  t: TranslationDictionary;
  onClose: () => void;
  onSaved: (track: Track) => Promise<void>;
}

export function TrackFormModal({
  isOpen,
  album,
  track,
  defaultTrackNumber,
  t,
  onClose,
  onSaved,
}: TrackFormModalProps) {
  const [title, setTitle] = useState('');
  const [trackNumber, setTrackNumber] = useState('1');
  const [lyrics, setLyrics] = useState('');
  const [description, setDescription] = useState('');
  const [pickedAudio, setPickedAudio] = useState<PickedAudioSource | null>(null);
  const [artworkId, setArtworkId] = useState<string | undefined>(undefined);
  const [pendingArtworkBytes, setPendingArtworkBytes] = useState<Uint8Array | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removeExistingArt, setRemoveExistingArt] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [converting, setConverting] = useState(false);
  const [progress, setProgress] = useState<ConversionProgress | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const artInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setConverting(false);
    setProgress(null);
    setPickedAudio(null);
    setPendingArtworkBytes(null);
    setRemoveExistingArt(false);

    if (track) {
      setTitle(track.title);
      setTrackNumber(String(track.trackNumber));
      setLyrics(track.lyrics || '');
      setDescription(track.description || '');
      setArtworkId(track.artworkId);
      if (track.artworkId) {
        void readArtworkDataUrl(track.artworkId).then((url) => setPreviewUrl(url));
      } else {
        setPreviewUrl(null);
      }
    } else {
      setTitle('');
      setTrackNumber(String(defaultTrackNumber));
      setLyrics('');
      setDescription('');
      setArtworkId(undefined);
      setPreviewUrl(null);
    }
  }, [isOpen, track, defaultTrackNumber]);

  if (!isOpen) return null;

  const handlePickAudio = async () => {
    setError(null);
    if (isAndroidNative()) {
      try {
        const picked = await MusakNative.pickAudioFile();
        const format = detectSourceFormat(picked.name, picked.mimeType);
        if (!format) {
          setError(t.unsupportedFormatError);
          return;
        }
        setPickedAudio({
          kind: 'android',
          name: picked.name,
          size: picked.size,
          mimeType: picked.mimeType,
          format,
          uri: picked.uri,
        });
        if (!title.trim()) {
          setTitle(picked.name.replace(/\.[^/.]+$/, ''));
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (!msg.toLowerCase().includes('cancel')) {
          setError(msg || t.conversionFailed);
        }
      }
      return;
    }
    audioInputRef.current?.click();
  };

  const handleWebAudioSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const format = detectSourceFormat(file.name, file.type);
    if (!format) {
      setError(t.unsupportedFormatError);
      return;
    }
    setError(null);
    setPickedAudio({
      kind: 'web',
      name: file.name,
      size: file.size,
      mimeType: file.type,
      format,
      file,
    });
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^/.]+$/, ''));
    }
  };

  const handleArtPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const jpegBytes = await processImageFileToJpeg(file, 1000);
      setPendingArtworkBytes(jpegBytes);
      setRemoveExistingArt(false);
      const blob = new Blob([jpegBytes.slice().buffer], { type: 'image/jpeg' });
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') setPreviewUrl(reader.result);
      };
      reader.readAsDataURL(blob);
    } catch {
      setError('Invalid image file.');
    }
  };

  const handleRemoveArtwork = () => {
    setPendingArtworkBytes(null);
    setPreviewUrl(null);
    setRemoveExistingArt(true);
  };

  const handleCancelConversion = () => {
    abortControllerRef.current?.abort();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError(t.trackTitleRequired);
      return;
    }
    const parsedNum = Number.parseInt(trackNumber, 10);
    if (!Number.isFinite(parsedNum) || parsedNum < 1) {
      setError(t.trackNumberInvalid);
      return;
    }
    if (!track && !pickedAudio) {
      setError(t.audioFileRequired);
      return;
    }

    setError(null);
    setConverting(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    let newlySavedArtworkId: string | undefined;

    try {
      const now = Date.now();
      const id = track?.id || `trk_${crypto.randomUUID()}`;
      let nextArtworkId = removeExistingArt ? undefined : artworkId;

      if (pendingArtworkBytes) {
        const newArtId = `art_${crypto.randomUUID()}`;
        await saveArtworkBinary(newArtId, pendingArtworkBytes);
        newlySavedArtworkId = newArtId;
        nextArtworkId = newArtId;
      }

      if (pickedAudio) {
        const conversion = await convertAndStoreAudio({
          trackId: id,
          source: pickedAudio,
          title: trimmedTitle,
          albumTitle: album.title,
          trackNumber: parsedNum,
          year: album.releaseYear,
          genre: album.genre,
          artworkId: nextArtworkId || album.artworkId,
          onProgress: (p) => setProgress(p),
          abortSignal: controller.signal,
        });

        // Clean up old audio / old artwork only after new MP3 succeeded
        if (track && track.audioFileName && track.audioFileName !== conversion.audioFileName) {
          await deleteAudioBinary(track.audioFileName);
        }
        if (track?.artworkId && (pendingArtworkBytes || removeExistingArt)) {
          await deleteArtworkBinary(track.artworkId);
        }

        const savedTrack: Track = {
          id,
          albumId: album.id,
          title: trimmedTitle,
          trackNumber: parsedNum,
          audioFileName: conversion.audioFileName,
          durationSec: conversion.durationSec,
          bitrateKbps: conversion.bitrateKbps,
          sampleRateHz: conversion.sampleRateHz,
          channels: conversion.channels,
          sourceFormat: conversion.sourceFormat,
          reencoded: conversion.reencoded,
          fileSizeBytes: conversion.fileSizeBytes,
          artworkId: nextArtworkId || conversion.extractedArtworkId,
          lyrics: lyrics.trim() ? lyrics : undefined,
          description: description.trim() || undefined,
          createdAt: track?.createdAt ?? now,
          updatedAt: now,
          fileMissing: false,
        };

        await onSaved(savedTrack);
        onClose();
        return;
      }

      // Metadata-only edit (no new audio selected)
      if (!track) {
        throw new Error(t.audioFileRequired);
      }
      if (track.artworkId && (pendingArtworkBytes || removeExistingArt)) {
        await deleteArtworkBinary(track.artworkId);
      }

      const updatedTrack: Track = {
        ...track,
        title: trimmedTitle,
        trackNumber: parsedNum,
        artworkId: nextArtworkId,
        lyrics: lyrics.trim() ? lyrics : undefined,
        description: description.trim() || undefined,
        updatedAt: now,
      };
      await onSaved(updatedTrack);
      onClose();
    } catch (err) {
      // Roll back newly saved artwork if audio conversion failed or was cancelled
      if (newlySavedArtworkId) {
        await deleteArtworkBinary(newlySavedArtworkId).catch(() => undefined);
      }
      if (err instanceof ImportCancelledError || controller.signal.aborted) {
        setError(t.importCancelled);
      } else {
        setError(
          err instanceof Error && err.message
            ? `${t.conversionFailed} (${err.message})`
            : t.conversionFailed
        );
      }
    } finally {
      abortControllerRef.current = null;
      setConverting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="track-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] flex flex-col bg-white dark:bg-[#16191F] text-[#111318] dark:text-[#F2F4F7] rounded-t-3xl sm:rounded-2xl border border-black/10 dark:border-white/10 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-black/8 dark:border-white/8">
          <h2 id="track-modal-title" className="text-base font-semibold tracking-tight">
            {track ? t.editTrack : t.addTrack}
          </h2>
          <button
            type="button"
            onClick={converting ? handleCancelConversion : onClose}
            aria-label={t.close}
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-lg text-[#6B7280] dark:text-[#9CA3AF] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-red-700 dark:text-red-300 text-sm">
              {error}
            </div>
          )}

          {converting && progress && (
            <div className="p-4 rounded-xl bg-[#F6F7F9] dark:bg-[#0D0F12] border border-black/10 dark:border-white/10 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-medium">
                <span>{t.conversionStages[progress.stage]}</span>
                <span className="font-mono-tabular">{progress.percent}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#1D4ED8] transition-all duration-150"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                  {t.conversionInProgress}
                </span>
                <button
                  type="button"
                  onClick={handleCancelConversion}
                  className="min-h-[36px] px-3 py-1 rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 text-xs font-medium hover:bg-red-500/10"
                >
                  {t.cancelImport}
                </button>
              </div>
            </div>
          )}

          <div>
            <span className="block text-sm font-medium mb-1.5">
              {t.audioFileLabel} {!track && '*'}
            </span>
            <input
              ref={audioInputRef}
              type="file"
              accept=".mp3,.m4a,.wav,audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/wav,audio/x-wav"
              onChange={handleWebAudioSelected}
              className="hidden"
            />
            <button
              type="button"
              onClick={handlePickAudio}
              disabled={converting}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-dashed border-black/20 dark:border-white/20 hover:border-[#1D4ED8] dark:hover:border-[#3B82F6] flex items-center gap-3 text-left transition-colors disabled:opacity-50"
            >
              <FileAudio size={20} className="text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-sm font-medium break-all leading-snug">
                  {pickedAudio
                    ? pickedAudio.name
                    : track
                      ? `${track.audioFileName} (${t.bitrateBadge})`
                      : t.chooseAudioFile}
                </div>
                <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF] break-words leading-snug">
                  {t.supportedFormatsHint}
                </div>
              </div>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="track-title-input" className="block text-sm font-medium mb-1.5">
                {t.trackTitleLabel} *
              </label>
              <input
                id="track-title-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t.trackTitlePlaceholder}
                disabled={converting}
                required
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F6F7F9] dark:bg-[#0D0F12] border border-black/12 dark:border-white/12 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </div>

            <div>
              <label htmlFor="track-number-input" className="block text-sm font-medium mb-1.5">
                {t.trackNumberLabel} *
              </label>
              <input
                id="track-number-input"
                type="number"
                min={1}
                step={1}
                value={trackNumber}
                onChange={(e) => setTrackNumber(e.target.value)}
                disabled={converting}
                required
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F6F7F9] dark:bg-[#0D0F12] border border-black/12 dark:border-white/12 text-sm font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </div>
          </div>

          <div>
            <span className="block text-sm font-medium mb-1">{t.trackArtworkLabel}</span>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mb-2">
              {t.useAlbumArtwork}
            </p>
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-xl overflow-hidden bg-[#EAEDF2] dark:bg-[#1A1D24] border border-black/10 dark:border-white/10 flex items-center justify-center shrink-0">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt={title || t.trackArtworkLabel}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ImagePlus size={20} className="text-[#6B7280] dark:text-[#9CA3AF]" />
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={artInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleArtPick}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => artInputRef.current?.click()}
                  disabled={converting}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-black/12 dark:border-white/12 text-sm font-medium hover:bg-black/5 dark:hover:bg-white/5 transition-colors whitespace-nowrap"
                >
                  {t.chooseArtwork}
                </button>
                {previewUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveArtwork}
                    disabled={converting}
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-red-500/25 text-red-600 dark:text-red-400 text-sm font-medium hover:bg-red-500/10 transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Trash2 size={16} />
                    <span>{t.removeArtwork}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="track-lyrics-input" className="block text-sm font-medium mb-1.5">
              {t.lyricsLabel}
            </label>
            <textarea
              id="track-lyrics-input"
              rows={5}
              value={lyrics}
              onChange={(e) => setLyrics(e.target.value)}
              placeholder={t.lyricsPlaceholder}
              disabled={converting}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F7F9] dark:bg-[#0D0F12] border border-black/12 dark:border-white/12 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#2563EB] resize-y"
            />
          </div>

          <div>
            <label htmlFor="track-desc-input" className="block text-sm font-medium mb-1.5">
              {t.trackDescriptionLabel}
            </label>
            <textarea
              id="track-desc-input"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t.trackDescriptionPlaceholder}
              disabled={converting}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F7F9] dark:bg-[#0D0F12] border border-black/12 dark:border-white/12 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB] resize-y"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-black/8 dark:border-white/8">
            <button
              type="button"
              onClick={converting ? handleCancelConversion : onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-black/12 dark:border-white/12 text-sm font-medium hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            >
              {converting ? t.cancelImport : t.cancel}
            </button>
            <button
              type="submit"
              disabled={converting}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium transition-colors disabled:opacity-50"
            >
              {t.save}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
