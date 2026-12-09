import {
  ChevronDown,
  FileText,
  Info,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Square,
  Tag,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { TranslationDictionary } from '../i18n/translations';
import type { PlaybackState, PlayerDisplayTrack, Track } from '../types/musak';
import { ArtworkBox } from './ArtworkBox';

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function isPlayerTrackMp3(track: PlayerDisplayTrack): boolean {
  if (track.sourceTrack) return true;
  const dev = track.sourceDeviceTrack;
  if (!dev) return false;
  const fileName = (dev.fileName || '').toLowerCase();
  const uri = (dev.uri || '').toLowerCase();
  const mime = (dev.file?.type || '').toLowerCase();
  return (
    fileName.endsWith('.mp3') ||
    uri.endsWith('.mp3') ||
    mime === 'audio/mpeg' ||
    mime === 'audio/mp3'
  );
}

interface MiniPlayerBarProps {
  track: PlayerDisplayTrack | null;
  state: PlaybackState;
  t: TranslationDictionary;
  onTogglePlay: () => void;
  onStop: () => void;
  onNext: () => void;
  onOpenExpanded: () => void;
}

export function MiniPlayerBar({
  track,
  state,
  t,
  onTogglePlay,
  onStop,
  onNext,
  onOpenExpanded,
}: MiniPlayerBarProps) {
  if (!track) return null;

  const progressPct =
    state.durationSec > 0
      ? Math.min(100, Math.max(0, (state.currentTimeSec / state.durationSec) * 100))
      : 0;
  const subline = [track.artist || t.deviceUnknownArtist, track.albumTitle]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="bg-white/95 dark:bg-[#16191F]/95 backdrop-blur-md border-t border-black/10 dark:border-white/10">
      <div className="w-full h-0.5 bg-black/8 dark:bg-white/10">
        <div
          className="h-full bg-[#1D4ED8] transition-[width] duration-200"
          style={{ width: `${progressPct}%` }}
        />
      </div>
      <div className="max-w-5xl mx-auto px-3 sm:px-4 min-h-[56px] py-1.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenExpanded}
          className="flex items-center gap-3 min-w-0 flex-1 text-left min-h-[44px]"
        >
          <ArtworkBox
            artworkId={track.artworkId}
            directSrc={track.artworkDataUrl}
            alt={track.title}
            className="w-10 h-10 rounded-lg"
            iconSize={18}
          />
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="text-sm font-medium break-words leading-snug">{track.title}</div>
            <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF] break-words leading-snug">
              {subline}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={state.isPlaying ? t.pause : t.play}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            {state.isPlaying ? <Pause size={20} /> : <Play size={20} />}
          </button>
          <button
            type="button"
            onClick={onStop}
            aria-label={t.stop}
            title={t.stop}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            <Square size={17} />
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label={t.next}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            <SkipForward size={20} />
          </button>
        </div>
      </div>
    </div>
  );
}

interface FullPlayerModalProps {
  isOpen: boolean;
  track: PlayerDisplayTrack | null;
  state: PlaybackState;
  positionIndex: number;
  queueLength: number;
  t: TranslationDictionary;
  onClose: () => void;
  onTogglePlay: () => void;
  onStop: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onOpenLyrics: (track: Track) => void;
  equalizerEnabled: boolean;
  onOpenEqualizer: () => void;
  onOpenFileInfo: () => void;
  onOpenModifyId3: () => void;
}

export function FullPlayerModal({
  isOpen,
  track,
  state,
  positionIndex,
  queueLength,
  t,
  onClose,
  onTogglePlay,
  onStop,
  onPrevious,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleShuffle,
  onCycleRepeat,
  onOpenLyrics,
  equalizerEnabled,
  onOpenEqualizer,
  onOpenFileInfo,
  onOpenModifyId3,
}: FullPlayerModalProps) {
  if (!isOpen || !track) return null;

  const canModifyId3 = isPlayerTrackMp3(track);
  const maxDuration = state.durationSec > 0 ? state.durationSec : track.durationSec || 1;
  const currentTime = Math.min(state.currentTimeSec, maxDuration);
  const metaLine = [
    track.artist || t.deviceUnknownArtist,
    track.albumTitle || (track.isDeviceTrack ? '' : t.appName),
    track.bitrateLabel || (track.isDeviceTrack ? t.deviceAudioSourceBadge : undefined),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#F6F7F9] dark:bg-[#0D0F12] text-[#111318] dark:text-[#F2F4F7]"
      role="dialog"
      aria-modal="true"
      aria-label={t.nowPlaying}
    >
      <header className="pt-safe shrink-0">
        <div className="max-w-2xl mx-auto px-4 h-14 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            <ChevronDown size={24} />
          </button>

          <div className="text-center min-w-0 px-2">
            <div className="text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF]">
              {t.nowPlaying}
            </div>
            {queueLength > 0 && positionIndex >= 0 && (
              <div className="text-xs font-mono-tabular text-[#6B7280] dark:text-[#9CA3AF]">
                {t.trackPosition(positionIndex + 1, queueLength)}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 -mr-2">
            <button
              type="button"
              onClick={onOpenEqualizer}
              aria-label={t.equalizerTitle}
              title={t.equalizerTitle}
              className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl transition-colors ${
                equalizerEnabled
                  ? 'text-[#1D4ED8] dark:text-[#60A5FA] bg-[#1D4ED8]/10'
                  : 'hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              <SlidersHorizontal size={19} />
            </button>
            {track.sourceTrack && (
              <button
                type="button"
                onClick={() => onOpenLyrics(track.sourceTrack!)}
                aria-label={t.viewLyrics}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
              >
                <FileText size={20} />
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto px-6 pb-8 pb-safe flex flex-col justify-between max-w-xl w-full mx-auto">
        <div className="my-auto py-4 flex flex-col items-center">
          <ArtworkBox
            artworkId={track.artworkId}
            directSrc={track.artworkDataUrl}
            alt={track.title}
            className="w-full max-w-[320px] aspect-square rounded-2xl shadow-md"
            iconSize={56}
          />
        </div>

        <div className="space-y-6">
          <div className="space-y-1.5">
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight break-words leading-snug">
              {track.title}
            </h2>
            <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF] break-words leading-snug">
              {metaLine}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              {canModifyId3 && (
                <button
                  type="button"
                  onClick={onOpenModifyId3}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-black/12 dark:border-white/12 bg-white/75 dark:bg-white/4 text-xs font-medium text-[#374151] dark:text-[#D1D5DB] hover:bg-black/5 dark:hover:bg-white/10 transition-colors inline-flex items-center gap-1.5"
                >
                  <Tag size={14} className="shrink-0 text-[#1D4ED8] dark:text-[#60A5FA]" />
                  <span>{t.playerModifyId3}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenFileInfo}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-black/12 dark:border-white/12 bg-white/75 dark:bg-white/4 text-xs font-medium text-[#374151] dark:text-[#D1D5DB] hover:bg-black/5 dark:hover:bg-white/10 transition-colors inline-flex items-center gap-1.5"
              >
                <Info size={14} className="shrink-0 text-[#1D4ED8] dark:text-[#60A5FA]" />
                <span>{t.playerFileInfo}</span>
              </button>
            </div>
          </div>

          {/* Seek Bar */}
          <div className="space-y-1.5">
            <input
              type="range"
              min={0}
              max={maxDuration}
              step={0.5}
              value={currentTime}
              onChange={(e) => onSeek(Number(e.target.value))}
              aria-label={t.nowPlaying}
              className="w-full h-2 accent-[#1D4ED8] cursor-pointer"
            />
            <div className="flex items-center justify-between text-xs font-mono-tabular text-[#6B7280] dark:text-[#9CA3AF]">
              <span>{formatDuration(currentTime)}</span>
              <span>{formatDuration(maxDuration)}</span>
            </div>
          </div>

          {/* Primary Transport */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-label={t.shuffle}
              aria-pressed={state.shuffle}
              className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl transition-colors ${
                state.shuffle
                  ? 'text-[#1D4ED8] dark:text-[#60A5FA] bg-[#1D4ED8]/10'
                  : 'text-[#6B7280] dark:text-[#9CA3AF] hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              <Shuffle size={20} />
            </button>

            <button
              type="button"
              onClick={onPrevious}
              aria-label={t.previous}
              className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            >
              <SkipBack size={26} />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={state.isPlaying ? t.pause : t.play}
              className="w-16 h-16 rounded-full bg-[#1D4ED8] hover:bg-[#1E40AF] text-white flex items-center justify-center shadow-sm active:scale-95 transition-transform"
            >
              {state.isPlaying ? <Pause size={28} /> : <Play size={28} className="ml-0.5" />}
            </button>

            <button
              type="button"
              onClick={() => {
                onStop();
                onClose();
              }}
              aria-label={t.stop}
              title={t.stop}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-[#6B7280] dark:text-[#9CA3AF]"
            >
              <Square size={18} />
            </button>

            <button
              type="button"
              onClick={onNext}
              aria-label={t.next}
              className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            >
              <SkipForward size={26} />
            </button>

            <button
              type="button"
              onClick={onCycleRepeat}
              aria-label={
                state.repeatMode === 'one'
                  ? t.repeatOne
                  : state.repeatMode === 'all'
                    ? t.repeatAll
                    : t.repeatOff
              }
              className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl transition-colors ${
                state.repeatMode !== 'off'
                  ? 'text-[#1D4ED8] dark:text-[#60A5FA] bg-[#1D4ED8]/10'
                  : 'text-[#6B7280] dark:text-[#9CA3AF] hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              {state.repeatMode === 'one' ? <Repeat1 size={20} /> : <Repeat size={20} />}
            </button>
          </div>

          {/* Volume Control */}
          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onVolumeChange(state.volume > 0 ? 0 : 1)}
              aria-label={t.volume}
              className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl text-[#6B7280] dark:text-[#9CA3AF] hover:bg-black/5 dark:hover:bg-white/5"
            >
              {state.volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={state.volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              aria-label={t.volume}
              className="flex-1 h-1.5 accent-[#1D4ED8] cursor-pointer"
            />
            <span className="w-10 text-right text-xs font-mono-tabular text-[#6B7280] dark:text-[#9CA3AF]">
              {Math.round(state.volume * 100)}%
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}
