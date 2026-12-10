import { Bell, CheckCircle2, AlertTriangle, FolderArchive, RefreshCw, SlidersHorizontal, Upload } from 'lucide-react';
import type { TranslationDictionary } from '../i18n/translations';
import { isAndroidNative } from '../lib/nativeBridge';
import type { EqualizerSettings, Language, ThemeMode } from '../types/musak';

interface SettingsViewProps {
  language: Language;
  theme: ThemeMode;
  missingFilesCount: number;
  verifyingIntegrity: boolean;
  notificationsGranted: boolean;
  equalizer: EqualizerSettings;
  t: TranslationDictionary;
  onChangeLanguage: (lang: Language) => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onVerifyIntegrity: () => void;
  onOpenEqualizer: () => void;
  onOpenImport: () => void;
  onOpenExport: () => void;
  onRequestNotifications: () => void;
}

export function SettingsView({
  language,
  theme,
  missingFilesCount,
  verifyingIntegrity,
  notificationsGranted,
  equalizer,
  t,
  onChangeLanguage,
  onChangeTheme,
  onVerifyIntegrity,
  onOpenEqualizer,
  onOpenImport,
  onOpenExport,
  onRequestNotifications,
}: SettingsViewProps) {
  return (
    <div className="space-y-6">
      <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">{t.settingsTitle}</h1>

      <div className="p-5 rounded-2xl bg-white dark:bg-[#16191F] border border-black/8 dark:border-white/8 space-y-5">
        {/* Language */}
        <div className="space-y-2">
          <span className="block text-sm font-medium">{t.languageLabel}</span>
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-black/5 dark:bg-white/5 max-w-md">
            <button
              type="button"
              onClick={() => onChangeLanguage('pt-BR')}
              className={`min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                language === 'pt-BR'
                  ? 'bg-white dark:bg-[#1F242D] text-[#111318] dark:text-[#F2F4F7] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              {t.languagePortuguese}
            </button>
            <button
              type="button"
              onClick={() => onChangeLanguage('en')}
              className={`min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                language === 'en'
                  ? 'bg-white dark:bg-[#1F242D] text-[#111318] dark:text-[#F2F4F7] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              {t.languageEnglish}
            </button>
          </div>
        </div>

        {/* Theme */}
        <div className="space-y-2 pt-4 border-t border-black/8 dark:border-white/8">
          <span className="block text-sm font-medium">{t.themeLabel}</span>
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-black/5 dark:bg-white/5 max-w-md">
            <button
              type="button"
              onClick={() => onChangeTheme('light')}
              className={`min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                theme === 'light'
                  ? 'bg-white dark:bg-[#1F242D] text-[#111318] dark:text-[#F2F4F7] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              {t.themeLight}
            </button>
            <button
              type="button"
              onClick={() => onChangeTheme('dark')}
              className={`min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                theme === 'dark'
                  ? 'bg-white dark:bg-[#1F242D] text-[#111318] dark:text-[#F2F4F7] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              {t.themeDark}
            </button>
          </div>
        </div>

        {isAndroidNative() && (
          <div className="space-y-3 pt-4 border-t border-black/8 dark:border-white/8">
            <span className="block text-sm font-medium">{t.notificationsLabel}</span>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm">
                <Bell
                  size={18}
                  className={
                    notificationsGranted
                      ? 'text-emerald-600 dark:text-emerald-400 shrink-0'
                      : 'text-amber-600 dark:text-amber-400 shrink-0'
                  }
                />
                <span>
                  {notificationsGranted ? t.notificationsGranted : t.notificationsDisabled}
                </span>
              </div>
              {!notificationsGranted && (
                <button
                  type="button"
                  onClick={onRequestNotifications}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-black/12 dark:border-white/12 text-sm font-medium hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-center"
                >
                  {t.notificationsEnableButton}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Equalizer */}
        <div className="space-y-3 pt-4 border-t border-black/8 dark:border-white/8">
          <span className="block text-sm font-medium">{t.equalizerTitle}</span>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] max-w-md">
              {equalizer.enabled
                ? t.equalizerPresets[equalizer.preset]
                : t.equalizerOffLabel}
              {equalizer.tuningHz === 432 ? ' · 432 Hz' : ''}
            </p>
            <button
              type="button"
              onClick={onOpenEqualizer}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium flex items-center gap-2 transition-colors"
            >
              <SlidersHorizontal size={16} className="shrink-0" />
              <span>{t.equalizerTitle}</span>
            </button>
          </div>
        </div>

        {/* Import */}
        <div className="space-y-3 pt-4 border-t border-black/8 dark:border-white/8">
          <span className="block text-sm font-medium">{t.importTitle}</span>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] max-w-md">
              {t.importSubtitle}
            </p>
            <button
              type="button"
              onClick={onOpenImport}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium flex items-center gap-2 transition-colors"
            >
              <Upload size={16} className="shrink-0" />
              <span>{t.navImport}</span>
            </button>
          </div>
        </div>

        {/* Export */}
        <div className="space-y-3 pt-4 border-t border-black/8 dark:border-white/8">
          <span className="block text-sm font-medium">{t.exportTitle}</span>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] max-w-md">
              {t.exportSubtitle}
            </p>
            <button
              type="button"
              onClick={onOpenExport}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium flex items-center gap-2 transition-colors"
            >
              <FolderArchive size={16} className="shrink-0" />
              <span>{t.navExport}</span>
            </button>
          </div>
        </div>

        {/* Storage integrity */}
        <div className="space-y-3 pt-4 border-t border-black/8 dark:border-white/8">
          <span className="block text-sm font-medium">{t.libraryIntegrityLabel}</span>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm">
              {missingFilesCount === 0 ? (
                <>
                  <CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{t.libraryHealthy}</span>
                </>
              ) : (
                <>
                  <AlertTriangle size={18} className="text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>{t.libraryMissingFiles(missingFilesCount)}</span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={onVerifyIntegrity}
              disabled={verifyingIntegrity}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-black/12 dark:border-white/12 text-sm font-medium flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={16} className={verifyingIntegrity ? 'animate-spin' : ''} />
              <span>{t.verifyLibraryButton}</span>
            </button>
          </div>
        </div>

        <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] pt-4 border-t border-black/8 dark:border-white/8 leading-relaxed">
          {t.storageNotice}
        </p>
      </div>
    </div>
  );
}
