import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  FileText,
  Pencil,
  Play,
  Plus,
  Shuffle,
  Trash2,
} from 'lucide-react';
import type { TranslationDictionary } from '../i18n/translations';
import type { Album, Track } from '../types/musak';
import { ArtworkBox } from './ArtworkBox';
import { formatDuration } from './NowPlayingView';

interface AlbumDetailViewProps {
  album: Album;
  tracks: Track[];
  activeTrackId: string | null;
  isPlaying: boolean;
  t: TranslationDictionary;
  onBack: () => void;
  onEditAlbum: (album: Album) => void;
  onDeleteAlbum: (album: Album) => void;
  onAddTrack: () => void;
  onEditTrack: (track: Track) => void;
  onDeleteTrack: (track: Track) => void;
  onMoveTrack: (trackId: string, direction: 'up' | 'down') => void;
  onPlayTrack: (track: Track) => void;
  onPlayAlbum: (shuffle: boolean) => void;
  onOpenLyrics: (track: Track) => void;
}

export function AlbumDetailView({
  album,
  tracks,
  activeTrackId,
  isPlaying,
  t,
  onBack,
  onEditAlbum,
  onDeleteAlbum,
  onAddTrack,
  onEditTrack,
  onDeleteTrack,
  onMoveTrack,
  onPlayTrack,
  onPlayAlbum,
  onOpenLyrics,
}: AlbumDetailViewProps) {
  // Ordered strictly by manual trackNumber (never alphabetically)
  const orderedTracks = [...tracks].sort(
    (a, b) => a.trackNumber - b.trackNumber || a.createdAt - b.createdAt
  );
  const playableCount = orderedTracks.filter((tr) => !tr.fileMissing).length;

  const metaParts = [
    t.artistLabel,
    album.releaseYear,
    album.genre,
    t.tracksCount(orderedTracks.length),
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      {/* Top Action Row */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-3 -ml-3 rounded-xl flex items-center gap-2 text-sm font-medium hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
        >
          <ArrowLeft size={18} />
          <span>{t.back}</span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onEditAlbum(album)}
            aria-label={t.editAlbum}
            className="min-w-[44px] min-h-[44px] px-3 rounded-xl flex items-center justify-center gap-1.5 text-sm font-medium hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            <Pencil size={16} />
            <span className="hidden sm:inline">{t.edit}</span>
          </button>
          <button
            type="button"
            onClick={() => onDeleteAlbum(album)}
            aria-label={t.deleteAlbum}
            className="min-w-[44px] min-h-[44px] px-3 rounded-xl flex items-center justify-center gap-1.5 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors"
          >
            <Trash2 size={16} />
            <span className="hidden sm:inline">{t.delete}</span>
          </button>
        </div>
      </div>

      {/* Album Header */}
      <div className="flex flex-col sm:flex-row gap-5 items-start sm:items-end pb-6 border-b border-black/8 dark:border-white/8">
        <ArtworkBox
          artworkId={album.artworkId}
          alt={album.title}
          className="w-36 h-36 sm:w-44 sm:h-44 rounded-2xl"
          iconSize={40}
        />

        <div className="flex-1 min-w-0 space-y-3 w-full">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight break-words">
              {album.title}
            </h1>
            <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF]">
              {metaParts.join(' · ')}
            </p>
          </div>

          {album.description && (
            <p className="text-sm text-[#4B5563] dark:text-[#D1D5DB] leading-relaxed max-w-2xl break-words">
              {album.description}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onAddTrack}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium flex items-center gap-2 transition-colors text-center"
            >
              <Plus size={18} className="shrink-0" />
              <span>{t.addTrack}</span>
            </button>

            {playableCount > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => onPlayAlbum(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-black/12 dark:border-white/12 text-sm font-medium flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-center"
                >
                  <Play size={16} className="shrink-0" />
                  <span>{t.playAlbum}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onPlayAlbum(true)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-black/12 dark:border-white/12 text-sm font-medium flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-center"
                >
                  <Shuffle size={16} className="shrink-0" />
                  <span>{t.shuffleAlbum}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Track List */}
      {orderedTracks.length === 0 ? (
        <div className="py-12 px-6 rounded-2xl bg-white dark:bg-[#16191F] border border-black/8 dark:border-white/8 text-center space-y-3">
          <h2 className="text-base font-semibold">{t.emptyAlbumTitle}</h2>
          <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF] max-w-md mx-auto">
            {t.emptyAlbumBody}
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={onAddTrack}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors"
            >
              <Plus size={18} />
              <span>{t.addTrack}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#16191F] border border-black/8 dark:border-white/8 divide-y divide-black/6 dark:divide-white/6 overflow-hidden">
          {orderedTracks.map((track, idx) => {
            const isCurrent = track.id === activeTrackId;
            return (
              <div
                key={track.id}
                className={`px-3 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 transition-colors ${
                  isCurrent ? 'bg-[#1D4ED8]/6 dark:bg-[#3B82F6]/10' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => (!track.fileMissing ? onPlayTrack(track) : onEditTrack(track))}
                  className="w-full sm:flex-1 min-w-0 min-h-[48px] flex items-center gap-3 text-left"
                >
                  <span
                    className={`w-7 text-center font-mono-tabular text-xs shrink-0 ${
                      isCurrent
                        ? 'text-[#1D4ED8] dark:text-[#60A5FA] font-semibold'
                        : 'text-[#6B7280] dark:text-[#9CA3AF]'
                    }`}
                  >
                    {String(track.trackNumber).padStart(2, '0')}
                  </span>

                  <ArtworkBox
                    artworkId={track.artworkId || album.artworkId}
                    alt={track.title}
                    className="w-10 h-10 rounded-lg"
                    iconSize={16}
                  />

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div
                      className={`text-sm font-medium break-words leading-snug ${
                        isCurrent ? 'text-[#1D4ED8] dark:text-[#60A5FA]' : ''
                      }`}
                    >
                      {track.title}
                    </div>
                    {track.fileMissing ? (
                      <div className="text-xs text-amber-700 dark:text-amber-400 flex items-center gap-1 break-words leading-snug">
                        <AlertTriangle size={12} className="shrink-0" />
                        <span>{t.fileMissingLabel}</span>
                      </div>
                    ) : (
                      <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF] font-mono-tabular break-words leading-snug">
                        {formatDuration(track.durationSec)} · {track.bitrateKbps} kbps
                        {isCurrent && isPlaying ? ` · ${t.nowPlaying}` : ''}
                      </div>
                    )}
                  </div>
                </button>

                {/* Manual Track Ordering & Actions */}
                <div className="flex flex-wrap items-center justify-end sm:justify-normal shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenLyrics(track)}
                    aria-label={t.viewLyrics}
                    title={t.viewLyrics}
                    className={`min-w-[40px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-colors ${
                      track.lyrics?.trim()
                        ? 'text-[#111318] dark:text-[#F2F4F7]'
                        : 'text-[#9CA3AF] dark:text-[#6B7280]'
                    }`}
                  >
                    <FileText size={16} />
                  </button>

                  <button
                    type="button"
                    onClick={() => onMoveTrack(track.id, 'up')}
                    disabled={idx === 0}
                    aria-label={t.moveUp}
                    title={t.moveUp}
                    className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-lg text-[#6B7280] dark:text-[#9CA3AF] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-25 transition-colors"
                  >
                    <ArrowUp size={16} />
                  </button>

                  <button
                    type="button"
                    onClick={() => onMoveTrack(track.id, 'down')}
                    disabled={idx === orderedTracks.length - 1}
                    aria-label={t.moveDown}
                    title={t.moveDown}
                    className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-lg text-[#6B7280] dark:text-[#9CA3AF] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-25 transition-colors"
                  >
                    <ArrowDown size={16} />
                  </button>

                  <button
                    type="button"
                    onClick={() => onEditTrack(track)}
                    aria-label={t.editTrack}
                    title={t.editTrack}
                    className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-lg text-[#6B7280] dark:text-[#9CA3AF] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                  >
                    <Pencil size={16} />
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteTrack(track)}
                    aria-label={t.deleteTrack}
                    title={t.deleteTrack}
                    className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-lg text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
