import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpDown,
  ArrowUpNarrowWide,
  Check,
  FolderOpen,
  Music,
  Play,
  RefreshCw,
  Search,
  Shuffle,
  Tag,
  Volume2,
  X,
} from 'lucide-react';
import type { TranslationDictionary } from '../i18n/translations';
import type { DeviceTrack } from '../types/musak';
import { fetchNativeArtwork, getCachedNativeArtwork } from '../lib/deviceArtworkLoader';
import { isAndroidNative } from '../lib/nativeBridge';
import { ArtworkBox } from './ArtworkBox';
import { formatDuration } from './NowPlayingView';

function DeviceTrackThumbnail({ track }: { track: DeviceTrack }) {
  const cacheKey = track.uri ? `uri:${track.uri}` : '';
  const initialCached = cacheKey ? getCachedNativeArtwork(cacheKey) : undefined;
  const [lazySrc, setLazySrc] = useState<string | undefined>(
    track.artworkDataUrl || (initialCached ?? undefined)
  );
  const holderRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (track.artworkDataUrl) {
      setLazySrc(track.artworkDataUrl);
      return;
    }
    if (!isAndroidNative() || !track.uri) return;

    const cached = getCachedNativeArtwork(`uri:${track.uri}`);
    if (cached !== undefined) {
      setLazySrc(cached ?? undefined);
      return;
    }

    const el = holderRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      let active = true;
      void fetchNativeArtwork({ uri: track.uri, maxSize: 256 }, false).then((url) => {
        if (active && url) setLazySrc(url);
      });
      return () => {
        active = false;
      };
    }

    let cancelled = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          void fetchNativeArtwork({ uri: track.uri, maxSize: 256 }, false).then((url) => {
            if (!cancelled && url) setLazySrc(url);
          });
        }
      },
      { rootMargin: '180px' }
    );
    observer.observe(el);

    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [track.artworkDataUrl, track.uri]);

  return (
    <div ref={holderRef} className="shrink-0">
      <ArtworkBox
        directSrc={track.artworkDataUrl || lazySrc}
        alt={track.title}
        className="w-11 h-11 rounded-lg"
        iconSize={18}
      />
    </div>
  );
}

interface DeviceMusicViewProps {
  deviceTracks: DeviceTrack[];
  scanning: boolean;
  permissionGranted: boolean | null;
  activeTrackId: string | null;
  isPlaying: boolean;
  errorMsg: string | null;
  t: TranslationDictionary;
  onScanDevice: () => void;
  onPickDeviceFiles: () => void;
  onWebFilesSelected: (files: FileList | null) => void;
  onPlayTrack: (track: DeviceTrack, queueTracks: DeviceTrack[]) => void;
  onPlayAll: (queueTracks: DeviceTrack[], shuffle: boolean) => void;
  onEditId3: (track: DeviceTrack) => void;
}

function isMp3Track(track: DeviceTrack): boolean {
  const fileName = (track.fileName || '').toLowerCase();
  const uri = (track.uri || '').toLowerCase();
  const mime = (track.file?.type || '').toLowerCase();
  return (
    fileName.endsWith('.mp3') ||
    uri.endsWith('.mp3') ||
    mime === 'audio/mpeg' ||
    mime === 'audio/mp3'
  );
}

function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

type DeviceSortField = 'title' | 'fileName' | 'date' | 'size' | 'artist' | 'duration';
type DeviceSortDirection = 'asc' | 'desc';

function formatFileSizeShort(bytes?: number): string | null {
  if (!bytes || bytes <= 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatShortDate(ms?: number): string | null {
  if (!ms || ms <= 0) return null;
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(ms));
  } catch {
    return null;
  }
}

function getTrackTimestamp(tr: DeviceTrack): number {
  return tr.lastModifiedMs || tr.dateAddedMs || tr.file?.lastModified || 0;
}

function getTrackSize(tr: DeviceTrack): number {
  return tr.fileSizeBytes ?? tr.file?.size ?? 0;
}

export function DeviceMusicView({
  deviceTracks,
  scanning,
  permissionGranted,
  activeTrackId,
  isPlaying,
  errorMsg,
  t,
  onScanDevice,
  onPickDeviceFiles,
  onWebFilesSelected,
  onPlayTrack,
  onPlayAll,
  onEditId3,
}: DeviceMusicViewProps) {
  const [query, setQuery] = useState('');
  const [sortField, setSortField] = useState<DeviceSortField>('title');
  const [sortDir, setSortDir] = useState<DeviceSortDirection>('asc');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const sortContainerRef = useRef<HTMLDivElement | null>(null);
  const webFilesInputRef = useRef<HTMLInputElement | null>(null);
  const webFolderInputRef = useRef<HTMLInputElement | null>(null);

  const isNative = isAndroidNative();

  useEffect(() => {
    if (!sortMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (sortContainerRef.current && !sortContainerRef.current.contains(e.target as Node)) {
        setSortMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [sortMenuOpen]);

  const sortedAndFilteredTracks = useMemo(() => {
    const q = normalizeSearch(query);
    const matching = q
      ? deviceTracks.filter((tr) => {
          const haystack = normalizeSearch(
            `${tr.title} ${tr.artist} ${tr.albumTitle} ${tr.fileName || ''}`
          );
          return haystack.includes(q);
        })
      : deviceTracks.slice();

    const dirMultiplier = sortDir === 'asc' ? 1 : -1;
    return matching.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'title') {
        cmp = a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true });
      } else if (sortField === 'fileName') {
        const fa = a.fileName || a.title;
        const fb = b.fileName || b.title;
        cmp = fa.localeCompare(fb, undefined, { sensitivity: 'base', numeric: true });
      } else if (sortField === 'artist') {
        const aa = a.artist || '';
        const ab = b.artist || '';
        cmp = aa.localeCompare(ab, undefined, { sensitivity: 'base', numeric: true });
      } else if (sortField === 'date') {
        cmp = getTrackTimestamp(a) - getTrackTimestamp(b);
      } else if (sortField === 'size') {
        cmp = getTrackSize(a) - getTrackSize(b);
      } else if (sortField === 'duration') {
        cmp = (a.durationSec || 0) - (b.durationSec || 0);
      }
      if (cmp === 0) {
        cmp = a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true });
      }
      return cmp * dirMultiplier;
    });
  }, [deviceTracks, query, sortField, sortDir]);

  const handleSelectSortField = (field: DeviceSortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'date' || field === 'size' ? 'desc' : 'asc');
    }
    setSortMenuOpen(false);
  };

  const countLabel = query.trim()
    ? t.deviceFilteredCount(sortedAndFilteredTracks.length, deviceTracks.length)
    : t.deviceSongsCount(deviceTracks.length);

  return (
    <div className="space-y-5">
      {/* Hidden Web Audio Pickers */}
      {!isNative && (
        <>
          <input
            ref={webFilesInputRef}
            type="file"
            multiple
            accept="audio/*,.mp3,.m4a,.wav,.aac,.flac,.ogg"
            className="hidden"
            onChange={(e) => {
              onWebFilesSelected(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={webFolderInputRef}
            type="file"
            multiple
            {...({ webkitdirectory: '' } as Record<string, string>)}
            className="hidden"
            onChange={(e) => {
              onWebFilesSelected(e.target.files);
              e.target.value = '';
            }}
          />
        </>
      )}

      {/* Header & Top Action Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div className="w-full lg:flex-1 space-y-1">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">
            {t.deviceSongsTitle}
          </h1>
          <p className="text-xs sm:text-sm text-[#6B7280] dark:text-[#9CA3AF] leading-relaxed max-w-2xl">
            {t.deviceSongsSubtitle}
          </p>
        </div>

        {(deviceTracks.length > 0 || (isNative && permissionGranted === true)) && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isNative ? (
              <>
                <button
                  type="button"
                  disabled={scanning}
                  onClick={onScanDevice}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium flex items-center gap-2 transition-colors disabled:opacity-50"
                >
                  <RefreshCw size={16} className={scanning ? 'animate-spin shrink-0' : 'shrink-0'} />
                  <span>
                    {deviceTracks.length > 0 ? t.deviceRescanButton : t.deviceScanButton}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={scanning}
                  onClick={onPickDeviceFiles}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-black/12 dark:border-white/12 text-sm font-medium flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
                >
                  <FolderOpen size={16} className="shrink-0" />
                  <span>{t.deviceSelectFilesButton}</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => webFilesInputRef.current?.click()}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium flex items-center gap-2 transition-colors disabled:opacity-50"
                >
                  <Music size={16} className="shrink-0" />
                  <span>{t.deviceSelectFilesButton}</span>
                </button>
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => webFolderInputRef.current?.click()}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-black/12 dark:border-white/12 text-sm font-medium flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
                >
                  <FolderOpen size={16} className="shrink-0" />
                  <span>{t.deviceSelectFolderButton}</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-red-700 dark:text-red-300 text-sm break-words">
          {errorMsg}
        </div>
      )}

      {/* Search Bar & Playback Toolbar */}
      {(deviceTracks.length > 0 || (isNative && permissionGranted === true)) && (
        <div className="space-y-3">
          <div className="relative flex items-center">
            <Search
              size={18}
              className="absolute left-3.5 text-[#6B7280] dark:text-[#9CA3AF] pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.deviceSearchPlaceholder}
              aria-label={t.deviceSearchPlaceholder}
              className="w-full min-h-[46px] pl-10 pr-11 py-2.5 rounded-xl bg-white dark:bg-[#16191F] border border-black/10 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            />
            {query.length > 0 && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={t.clearSearch}
                className="absolute right-1 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[#6B7280] dark:text-[#9CA3AF] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
              >
                <X size={16} />
              </button>
            )}
          </div>

          {sortedAndFilteredTracks.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <span className="text-xs text-[#6B7280] dark:text-[#9CA3AF] font-mono-tabular">
                {countLabel}
              </span>

              <div className="flex flex-wrap items-center gap-2">
                {/* Sort Control Dropdown + Direction Toggle */}
                <div ref={sortContainerRef} className="relative flex items-center">
                  <button
                    type="button"
                    onClick={() => setSortMenuOpen((o) => !o)}
                    aria-expanded={sortMenuOpen}
                    aria-haspopup="menu"
                    className="min-h-[44px] px-3.5 py-2 rounded-l-xl border border-black/12 dark:border-white/12 text-sm font-medium flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/5 transition-colors bg-white dark:bg-[#16191F]"
                  >
                    <ArrowUpDown size={15} className="shrink-0 text-[#1D4ED8] dark:text-[#60A5FA]" />
                    <span>{t.deviceSortFields[sortField]}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                    aria-label={sortDir === 'asc' ? t.deviceSortAsc : t.deviceSortDesc}
                    title={sortDir === 'asc' ? t.deviceSortAsc : t.deviceSortDesc}
                    className="min-h-[44px] min-w-[42px] px-2.5 py-2 rounded-r-xl border border-l-0 border-black/12 dark:border-white/12 text-sm font-medium flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/5 transition-colors bg-white dark:bg-[#16191F]"
                  >
                    {sortDir === 'asc' ? (
                      <ArrowUpNarrowWide size={16} className="shrink-0" />
                    ) : (
                      <ArrowDownWideNarrow size={16} className="shrink-0" />
                    )}
                  </button>

                  {sortMenuOpen && (
                    <div
                      role="menu"
                      aria-label={t.deviceSortLabel}
                      className="absolute right-0 top-full mt-1.5 z-30 min-w-[200px] rounded-xl bg-white dark:bg-[#1C2028] border border-black/10 dark:border-white/12 shadow-lg py-1.5"
                    >
                      <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] dark:text-[#9CA3AF]">
                        {t.deviceSortLabel}
                      </div>
                      {(
                        ['title', 'fileName', 'date', 'size', 'artist', 'duration'] as DeviceSortField[]
                      ).map((field) => {
                        const selected = sortField === field;
                        return (
                          <button
                            key={field}
                            type="button"
                            role="menuitemradio"
                            aria-checked={selected}
                            onClick={() => handleSelectSortField(field)}
                            className={`w-full min-h-[40px] px-3 py-2 text-left text-sm flex items-center justify-between gap-3 transition-colors ${
                              selected
                                ? 'bg-[#1D4ED8]/10 text-[#1D4ED8] dark:text-[#60A5FA] font-medium'
                                : 'hover:bg-black/5 dark:hover:bg-white/5'
                            }`}
                          >
                            <span>{t.deviceSortFields[field]}</span>
                            {selected && <Check size={15} className="shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onPlayAll(sortedAndFilteredTracks, false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium flex items-center gap-2 transition-colors"
                >
                  <Play size={16} className="shrink-0" />
                  <span>{t.devicePlayAll}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onPlayAll(sortedAndFilteredTracks, true)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-black/12 dark:border-white/12 text-sm font-medium flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  <Shuffle size={16} className="shrink-0" />
                  <span>{t.shuffleAlbum}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* States: Scanning / Permission / Empty / Track List */}
      {scanning && deviceTracks.length === 0 ? (
        <div className="py-12 px-6 rounded-2xl bg-white dark:bg-[#16191F] border border-black/8 dark:border-white/8 text-center space-y-2">
          <RefreshCw
            size={28}
            className="mx-auto text-[#1D4ED8] dark:text-[#60A5FA] animate-spin"
          />
          <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF]">
            {t.deviceScanningLabel}
          </p>
        </div>
      ) : deviceTracks.length === 0 ? (
        <div className="py-12 px-6 rounded-2xl bg-white dark:bg-[#16191F] border border-black/8 dark:border-white/8 text-center space-y-4">
          <Music
            size={32}
            strokeWidth={1.6}
            className="mx-auto text-[#6B7280] dark:text-[#9CA3AF]"
            aria-hidden="true"
          />
          {isNative ? (
            permissionGranted === true ? (
              <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF] max-w-md mx-auto">
                {t.deviceNoSongsFound}
              </p>
            ) : (
              <>
                <div className="space-y-1.5 max-w-md mx-auto">
                  <h2 className="text-base font-semibold">{t.devicePermissionTitle}</h2>
                  <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF] leading-relaxed">
                    {t.devicePermissionBody}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={onScanDevice}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors"
                  >
                    <Search size={16} />
                    <span>{t.deviceScanButton}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onPickDeviceFiles}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl border border-black/12 dark:border-white/12 text-sm font-medium inline-flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                  >
                    <FolderOpen size={16} />
                    <span>{t.deviceSelectFilesButton}</span>
                  </button>
                </div>
              </>
            )
          ) : (
            <>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="text-base font-semibold">{t.deviceWebEmptyTitle}</h2>
                <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF] leading-relaxed">
                  {t.deviceWebEmptyBody}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => webFilesInputRef.current?.click()}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors"
                >
                  <Music size={16} />
                  <span>{t.deviceSelectFilesButton}</span>
                </button>
                <button
                  type="button"
                  onClick={() => webFolderInputRef.current?.click()}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-black/12 dark:border-white/12 text-sm font-medium inline-flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  <FolderOpen size={16} />
                  <span>{t.deviceSelectFolderButton}</span>
                </button>
              </div>
            </>
          )}
        </div>
      ) : sortedAndFilteredTracks.length === 0 ? (
        <div className="py-10 px-6 rounded-2xl bg-white dark:bg-[#16191F] border border-black/8 dark:border-white/8 text-center text-sm text-[#6B7280] dark:text-[#9CA3AF]">
          {t.deviceNoSearchResults}
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#16191F] border border-black/8 dark:border-white/8 divide-y divide-black/6 dark:divide-white/6 overflow-hidden">
          {sortedAndFilteredTracks.map((tr) => {
            const isCurrent = tr.id === activeTrackId;
            const isMp3 = isMp3Track(tr);
            const sizeBadge = sortField === 'size' ? formatFileSizeShort(getTrackSize(tr)) : null;
            const dateBadge = sortField === 'date' ? formatShortDate(getTrackTimestamp(tr)) : null;
            const fileNameHint =
              sortField === 'fileName' && tr.fileName && tr.fileName !== tr.title
                ? tr.fileName
                : null;
            const metaParts = [
              tr.artist || t.deviceUnknownArtist,
              tr.albumTitle,
              fileNameHint,
              sizeBadge,
              dateBadge,
              tr.durationSec > 0 ? formatDuration(tr.durationSec) : null,
              isCurrent && isPlaying ? t.nowPlaying : null,
            ].filter(Boolean);

            return (
              <div
                key={tr.id}
                className={`min-h-[58px] px-3 sm:px-4 py-2 flex items-center gap-2 transition-colors hover:bg-black/3 dark:hover:bg-white/3 ${
                  isCurrent ? 'bg-[#1D4ED8]/6 dark:bg-[#3B82F6]/10' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => onPlayTrack(tr, sortedAndFilteredTracks)}
                  className="min-w-0 flex-1 py-1 flex items-center gap-3 text-left"
                >
                  <DeviceTrackThumbnail track={tr} />

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div
                      className={`text-sm font-medium break-words leading-snug ${
                        isCurrent ? 'text-[#1D4ED8] dark:text-[#60A5FA]' : ''
                      }`}
                    >
                      {tr.title}
                    </div>
                    <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF] break-words leading-snug">
                      {metaParts.join(' · ')}
                    </div>
                  </div>
                </button>

                {isMp3 && (
                  <button
                    type="button"
                    onClick={() => onEditId3(tr)}
                    aria-label={`${t.id3EditButton} — ${tr.title}`}
                    className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-black/12 dark:border-white/12 text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] hover:bg-black/5 dark:hover:bg-white/5 hover:border-[#1D4ED8]/40 dark:hover:border-[#60A5FA]/40 flex items-center gap-1.5 shrink-0 transition-colors"
                  >
                    <Tag size={13} className="shrink-0" />
                    <span>{t.id3EditButton}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onPlayTrack(tr, sortedAndFilteredTracks)}
                  aria-label={`${t.play} ${tr.title}`}
                  className={`w-10 h-10 flex items-center justify-center rounded-lg shrink-0 ${
                    isCurrent
                      ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                      : 'text-[#9CA3AF] dark:text-[#6B7280]'
                  }`}
                >
                  {isCurrent && isPlaying ? <Volume2 size={18} /> : <Play size={16} />}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
