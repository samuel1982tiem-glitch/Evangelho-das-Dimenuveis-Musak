import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Trash2, X } from 'lucide-react';
import type { TranslationDictionary } from '../i18n/translations';
import type { Album } from '../types/musak';
import {
  deleteArtworkBinary,
  processImageFileToJpeg,
  readArtworkDataUrl,
  saveArtworkBinary,
} from '../lib/storage';

interface AlbumFormModalProps {
  isOpen: boolean;
  album: Album | null;
  t: TranslationDictionary;
  onClose: () => void;
  onSaved: (album: Album) => Promise<void>;
}

export function AlbumFormModal({
  isOpen,
  album,
  t,
  onClose,
  onSaved,
}: AlbumFormModalProps) {
  const [title, setTitle] = useState('');
  const [releaseYear, setReleaseYear] = useState('');
  const [genre, setGenre] = useState('');
  const [description, setDescription] = useState('');
  const [artworkId, setArtworkId] = useState<string | undefined>(undefined);
  const [pendingArtworkBytes, setPendingArtworkBytes] = useState<Uint8Array | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removeExistingArt, setRemoveExistingArt] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setSaving(false);
    setPendingArtworkBytes(null);
    setRemoveExistingArt(false);
    if (album) {
      setTitle(album.title);
      setReleaseYear(album.releaseYear || '');
      setGenre(album.genre || '');
      setDescription(album.description || '');
      setArtworkId(album.artworkId);
      if (album.artworkId) {
        void readArtworkDataUrl(album.artworkId).then((url) => setPreviewUrl(url));
      } else {
        setPreviewUrl(null);
      }
    } else {
      setTitle('');
      setReleaseYear('');
      setGenre('');
      setDescription('');
      setArtworkId(undefined);
      setPreviewUrl(null);
    }
  }, [isOpen, album]);

  if (!isOpen) return null;

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError(t.albumTitleRequired);
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const now = Date.now();
      const id = album?.id || `alb_${crypto.randomUUID()}`;
      let nextArtworkId = removeExistingArt ? undefined : artworkId;

      if (pendingArtworkBytes) {
        const newArtId = `art_${crypto.randomUUID()}`;
        await saveArtworkBinary(newArtId, pendingArtworkBytes);
        if (album?.artworkId) {
          await deleteArtworkBinary(album.artworkId);
        }
        nextArtworkId = newArtId;
      } else if (removeExistingArt && album?.artworkId) {
        await deleteArtworkBinary(album.artworkId);
        nextArtworkId = undefined;
      }

      const savedAlbum: Album = {
        id,
        title: trimmedTitle,
        releaseYear: releaseYear.trim() || undefined,
        genre: genre.trim() || undefined,
        artworkId: nextArtworkId,
        description: description.trim() || undefined,
        createdAt: album?.createdAt ?? now,
        updatedAt: now,
      };

      await onSaved(savedAlbum);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="album-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] flex flex-col bg-white dark:bg-[#16191F] text-[#111318] dark:text-[#F2F4F7] rounded-t-3xl sm:rounded-2xl border border-black/10 dark:border-white/10 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-black/8 dark:border-white/8">
          <h2 id="album-modal-title" className="text-base font-semibold tracking-tight">
            {album ? t.editAlbum : t.createAlbum}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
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

          <div>
            <label
              htmlFor="album-title-input"
              className="block text-sm font-medium mb-1.5"
            >
              {t.albumTitleLabel} *
            </label>
            <input
              id="album-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.albumTitlePlaceholder}
              required
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F6F7F9] dark:bg-[#0D0F12] border border-black/12 dark:border-white/12 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="album-year-input"
                className="block text-sm font-medium mb-1.5"
              >
                {t.releaseYearLabel}
              </label>
              <input
                id="album-year-input"
                type="text"
                inputMode="numeric"
                value={releaseYear}
                onChange={(e) => setReleaseYear(e.target.value)}
                placeholder={t.releaseYearPlaceholder}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F6F7F9] dark:bg-[#0D0F12] border border-black/12 dark:border-white/12 text-sm font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </div>

            <div>
              <label
                htmlFor="album-genre-input"
                className="block text-sm font-medium mb-1.5"
              >
                {t.genreLabel}
              </label>
              <input
                id="album-genre-input"
                type="text"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                placeholder={t.genrePlaceholder}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F6F7F9] dark:bg-[#0D0F12] border border-black/12 dark:border-white/12 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </div>
          </div>

          <div>
            <span className="block text-sm font-medium mb-1.5">{t.artworkLabel}</span>
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 rounded-xl overflow-hidden bg-[#EAEDF2] dark:bg-[#1A1D24] border border-black/10 dark:border-white/10 flex items-center justify-center shrink-0">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt={title || t.artworkLabel}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ImagePlus size={24} className="text-[#6B7280] dark:text-[#9CA3AF]" />
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImagePick}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-black/12 dark:border-white/12 text-sm font-medium hover:bg-black/5 dark:hover:bg-white/5 transition-colors whitespace-nowrap"
                >
                  {t.chooseArtwork}
                </button>
                {previewUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveArtwork}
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
            <label
              htmlFor="album-desc-input"
              className="block text-sm font-medium mb-1.5"
            >
              {t.descriptionLabel}
            </label>
            <textarea
              id="album-desc-input"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t.descriptionPlaceholder}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F7F9] dark:bg-[#0D0F12] border border-black/12 dark:border-white/12 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB] resize-y"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-black/8 dark:border-white/8">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-black/12 dark:border-white/12 text-sm font-medium hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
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
