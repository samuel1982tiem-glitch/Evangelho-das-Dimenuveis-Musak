import { X, FileText, Pencil } from 'lucide-react';
import type { TranslationDictionary } from '../i18n/translations';
import type { Album, Track } from '../types/musak';
import { ArtworkBox } from './ArtworkBox';

interface LyricsModalProps {
  track: Track | null;
  album: Album | null;
  t: TranslationDictionary;
  onClose: () => void;
  onEditTrack: (track: Track) => void;
}

export function LyricsModal({
  track,
  album,
  t,
  onClose,
  onEditTrack,
}: LyricsModalProps) {
  if (!track) return null;

  const hasLyrics = Boolean(track.lyrics && track.lyrics.trim().length > 0);
  const artworkId = track.artworkId || album?.artworkId;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#F6F7F9] dark:bg-[#0D0F12] text-[#111318] dark:text-[#F2F4F7]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lyrics-track-title"
    >
      <header className="pt-safe shrink-0 border-b border-black/8 dark:border-white/8 bg-white/90 dark:bg-[#14171C]/90 backdrop-blur-md">
        <div className="max-w-3xl mx-auto px-4 min-h-[56px] py-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <ArtworkBox artworkId={artworkId} alt={track.title} className="w-9 h-9 rounded-lg" iconSize={16} />
            <div className="min-w-0 flex-1 space-y-0.5">
              <h2 id="lyrics-track-title" className="text-sm font-semibold break-words leading-snug">
                {track.title}
              </h2>
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] break-words leading-snug">
                {t.artistLabel} · {album?.title}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onEditTrack(track);
              }}
              aria-label={t.editLyrics}
              className="min-w-[44px] min-h-[44px] px-3 flex items-center justify-center gap-1.5 rounded-xl text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            >
              <Pencil size={15} />
              <span className="hidden sm:inline">{t.edit}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#6B7280] dark:text-[#9CA3AF] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            >
              <X size={20} />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto px-5 py-8 pb-safe">
        <div className="max-w-2xl mx-auto">
          {hasLyrics ? (
            <div className="text-base sm:text-lg leading-relaxed whitespace-pre-wrap break-words font-normal tracking-normal text-[#111318] dark:text-[#E5E7EB]">
              {track.lyrics}
            </div>
          ) : (
            <div className="py-16 text-center space-y-3">
              <FileText size={32} className="mx-auto text-[#6B7280] dark:text-[#9CA3AF]" strokeWidth={1.5} />
              <h3 className="text-base font-semibold">{t.noLyricsTitle}</h3>
              <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF] max-w-sm mx-auto">
                {t.noLyricsBody}
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEditTrack(track);
                  }}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium transition-colors"
                >
                  {t.editLyrics}
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
