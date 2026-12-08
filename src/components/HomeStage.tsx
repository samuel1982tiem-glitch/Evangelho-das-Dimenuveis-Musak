import { ArrowRight, Disc3, Headphones, Music, Plus } from 'lucide-react';
import type { TranslationDictionary } from '../i18n/translations';

type LibraryMode = 'albums' | 'device';

interface HomeStageProps {
  libraryMode: LibraryMode;
  albumsCount: number;
  tracksCount: number;
  deviceTracksCount: number;
  t: TranslationDictionary;
  onCreateAlbum: () => void;
  onSelectMode: (mode: LibraryMode) => void;
}

export function HomeStage({
  libraryMode,
  albumsCount,
  tracksCount,
  deviceTracksCount,
  t,
  onCreateAlbum,
  onSelectMode,
}: HomeStageProps) {
  return (
    <section className="space-y-6">
      {/* Open Editorial Hero Header (No Nested Card Border) */}
      <div className="relative overflow-hidden pt-2 pb-1">
        {/* Subtle Vinyl Grooves Acoustic Motif (Pure SVG, 100% Offline) */}
        <svg
          viewBox="0 0 260 260"
          aria-hidden="true"
          className="pointer-events-none select-none absolute -right-10 -top-10 w-52 h-52 sm:w-68 sm:h-68 text-[#1D4ED8]/8 dark:text-[#60A5FA]/10"
        >
          <circle cx="130" cy="130" r="118" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="130" cy="130" r="98" fill="none" stroke="currentColor" strokeWidth="1" />
          <circle cx="130" cy="130" r="78" fill="none" stroke="currentColor" strokeWidth="1" />
          <circle cx="130" cy="130" r="58" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="130" cy="130" r="36" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="130" cy="130" r="10" fill="currentColor" />
        </svg>

        <div className="relative space-y-2.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
            <span>{t.homeHeroKicker}</span>
            <span aria-hidden="true" className="text-[#9CA3AF] dark:text-[#6B7280]">·</span>
            <span className="font-mono-tabular text-[#4B5563] dark:text-[#9CA3AF]">
              {t.albumsCount(albumsCount)} · {t.tracksCount(tracksCount)}
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight leading-tight text-[#111318] dark:text-[#F8FAFC] text-balance">
            {t.homeHeroTitle}
          </h1>

          <p className="text-sm text-[#4B5563] dark:text-[#9CA3AF] leading-relaxed max-w-xl">
            {t.homeHeroSubtitle}
          </p>
        </div>
      </div>

      {/* Two Primary Stylish Action Buttons (Single Elevation Level) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {/* Button 1: Album Creation */}
        <button
          type="button"
          onClick={onCreateAlbum}
          className="group relative overflow-hidden text-left rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-[#0F172A] via-[#172554] to-[#1D4ED8] dark:from-[#162038] dark:via-[#1E3A8A] dark:to-[#2563EB] text-white shadow-sm hover:shadow-md ring-1 ring-inset ring-white/15 active:scale-[0.985] hover:-translate-y-0.5 transition-all duration-200 flex items-center gap-4 min-h-[86px]"
        >
          <div className="relative w-12 h-12 rounded-2xl bg-white/14 border border-white/20 flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
            <Disc3 size={24} className="text-white" />
            <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-white text-[#1D4ED8] flex items-center justify-center shadow-xs">
              <Plus size={13} strokeWidth={2.75} />
            </span>
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-base font-semibold tracking-tight leading-snug break-words">
              {t.createAlbumButtonTitle}
            </div>
            <p className="text-xs text-blue-100/90 leading-snug break-words">
              {t.createAlbumButtonDesc}
            </p>
          </div>

          <span
            aria-hidden="true"
            className="w-9 h-9 rounded-full bg-white/14 group-hover:bg-white/24 flex items-center justify-center shrink-0 transition-all duration-200 group-hover:translate-x-0.5"
          >
            <ArrowRight size={17} />
          </span>
        </button>

        {/* Button 2: Device Songs */}
        <button
          type="button"
          onClick={() => onSelectMode('device')}
          aria-pressed={libraryMode === 'device'}
          className={`group relative overflow-hidden text-left rounded-2xl p-4 sm:p-5 border transition-all duration-200 active:scale-[0.985] hover:-translate-y-0.5 flex items-center gap-4 min-h-[86px] ${
            libraryMode === 'device'
              ? 'bg-[#1D4ED8]/8 dark:bg-[#3B82F6]/15 border-[#1D4ED8] dark:border-[#60A5FA] shadow-sm'
              : 'bg-white dark:bg-[#16191F] border-black/8 dark:border-white/10 hover:border-[#1D4ED8]/45 dark:hover:border-[#60A5FA]/45 shadow-xs hover:shadow-md'
          }`}
        >
          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${
              libraryMode === 'device'
                ? 'bg-[#1D4ED8] text-white dark:bg-[#3B82F6]'
                : 'bg-[#1D4ED8]/10 dark:bg-[#60A5FA]/15 text-[#1D4ED8] dark:text-[#60A5FA]'
            }`}
          >
            <Headphones size={23} />
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-base font-semibold tracking-tight leading-snug text-[#111318] dark:text-[#F8FAFC] break-words">
              {t.libraryModeDevice}
            </div>
            <p className="text-xs text-[#4B5563] dark:text-[#9CA3AF] leading-snug break-words">
              {deviceTracksCount > 0
                ? `${t.deviceSongsCount(deviceTracksCount)} · ${t.deviceSongsButtonDesc}`
                : t.deviceSongsButtonDesc}
            </p>
          </div>

          <span
            aria-hidden="true"
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all duration-200 group-hover:translate-x-0.5 ${
              libraryMode === 'device'
                ? 'bg-[#1D4ED8] text-white dark:bg-[#3B82F6]'
                : 'bg-black/5 dark:bg-white/8 text-[#111318] dark:text-[#F8FAFC] group-hover:bg-[#1D4ED8]/12 dark:group-hover:bg-[#60A5FA]/20'
            }`}
          >
            <ArrowRight size={17} />
          </span>
        </button>
      </div>

      {/* Clean Editorial Hairline Section Switcher */}
      <div
        className="flex items-center gap-6 border-b border-black/8 dark:border-white/8"
        role="tablist"
        aria-label={t.navLibrary}
      >
        <button
          type="button"
          role="tab"
          aria-selected={libraryMode === 'albums'}
          onClick={() => onSelectMode('albums')}
          className={`min-h-[44px] pb-2.5 pt-1 border-b-2 text-sm font-medium flex items-center gap-2 transition-colors ${
            libraryMode === 'albums'
              ? 'border-[#1D4ED8] dark:border-[#60A5FA] text-[#111318] dark:text-[#F8FAFC]'
              : 'border-transparent text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111318] dark:hover:text-[#F8FAFC]'
          }`}
        >
          <Disc3 size={16} className="shrink-0" />
          <span>{t.libraryModeAlbums}</span>
          <span className="font-mono-tabular text-xs text-[#6B7280] dark:text-[#9CA3AF]">
            {albumsCount}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={libraryMode === 'device'}
          onClick={() => onSelectMode('device')}
          className={`min-h-[44px] pb-2.5 pt-1 border-b-2 text-sm font-medium flex items-center gap-2 transition-colors ${
            libraryMode === 'device'
              ? 'border-[#1D4ED8] dark:border-[#60A5FA] text-[#111318] dark:text-[#F8FAFC]'
              : 'border-transparent text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111318] dark:hover:text-[#F8FAFC]'
          }`}
        >
          <Music size={16} className="shrink-0" />
          <span>{t.libraryModeDevice}</span>
          {deviceTracksCount > 0 && (
            <span className="font-mono-tabular text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              {deviceTracksCount}
            </span>
          )}
        </button>
      </div>
    </section>
  );
}
