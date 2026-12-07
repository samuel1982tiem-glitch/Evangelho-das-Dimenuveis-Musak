import { useRef, useState } from 'react';
import { ArrowLeft, FolderInput, Upload, X } from 'lucide-react';
import type { TranslationDictionary } from '../i18n/translations';
import type { Album, Track } from '../types/musak';
import { ImportCancelledError } from '../lib/audioConverter';
import {
  importLibraryFromZipNative,
  importLibraryFromZipWeb,
  type ZipImportProgress,
} from '../lib/importer';
import { isAndroidNative, MusakNative } from '../lib/nativeBridge';

interface ImportViewProps {
  albums: Album[];
  tracks: Track[];
  t: TranslationDictionary;
  onBack?: () => void;
  onImportCompleted: () => Promise<void>;
}

export function ImportView({
  albums,
  tracks,
  t,
  onBack,
  onImportCompleted,
}: ImportViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ZipImportProgress | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const runImportError = (err: unknown) => {
    if (err instanceof ImportCancelledError) {
      setStatusMsg({ type: 'error', text: t.importCancelled });
      return;
    }
    const msg = err instanceof Error ? err.message : '';
    const lower = msg.toLowerCase();
    if (lower.includes('cancel')) {
      setStatusMsg({ type: 'error', text: t.importCancelled });
    } else if (msg === 'NO_IMPORTABLE_TRACKS' || msg.includes('NO_IMPORTABLE_TRACKS')) {
      setStatusMsg({ type: 'error', text: t.importNoTracksFound });
    } else {
      setStatusMsg({
        type: 'error',
        text: `${t.importFailed}${msg ? ` (${msg})` : ''}`,
      });
    }
  };

  const handleNativePickAndImport = async () => {
    if (busy) return;
    setStatusMsg(null);

    try {
      const picked = await MusakNative.pickZipFile();
      const lowerName = picked.name.toLowerCase();
      const lowerMime = picked.mimeType.toLowerCase();
      const looksZip =
        lowerName.endsWith('.zip') ||
        lowerMime.includes('zip') ||
        lowerMime === 'application/octet-stream' ||
        lowerMime === '';

      if (!looksZip) {
        setStatusMsg({ type: 'error', text: t.importInvalidZipError });
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      setBusy(true);
      setProgress({ percent: 0, current: 0, total: 0, fileName: picked.name });

      const summary = await importLibraryFromZipNative(
        picked.uri,
        albums,
        tracks,
        (p) => setProgress(p),
        controller.signal
      );

      await onImportCompleted();
      setStatusMsg({
        type: 'success',
        text: t.importComplete(summary.albumsAdded, summary.tracksAdded, summary.skippedDuplicates),
      });
    } catch (err) {
      runImportError(err);
    } finally {
      abortRef.current = null;
      setBusy(false);
      setProgress(null);
    }
  };

  const handleWebFileSelected = async (file: File | undefined) => {
    if (!file || busy) return;
    setStatusMsg(null);

    const lowerName = file.name.toLowerCase();
    const lowerMime = file.type.toLowerCase();
    if (!lowerName.endsWith('.zip') && !lowerMime.includes('zip')) {
      setStatusMsg({ type: 'error', text: t.importInvalidZipError });
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setProgress({ percent: 0, current: 0, total: 0, fileName: file.name });

    try {
      const summary = await importLibraryFromZipWeb(
        file,
        albums,
        tracks,
        (p) => setProgress(p),
        controller.signal
      );

      await onImportCompleted();
      setStatusMsg({
        type: 'success',
        text: t.importComplete(summary.albumsAdded, summary.tracksAdded, summary.skippedDuplicates),
      });
    } catch (err) {
      runImportError(err);
    } finally {
      abortRef.current = null;
      setBusy(false);
      setProgress(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <div className="space-y-6">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          disabled={busy}
          className="min-h-[44px] px-3 -ml-3 rounded-xl flex items-center gap-2 text-sm font-medium hover:bg-black/5 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
        >
          <ArrowLeft size={18} />
          <span>{t.back}</span>
        </button>
      )}

      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">{t.importTitle}</h1>
        <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF]">{t.importSubtitle}</p>
      </div>

      <div className="p-5 rounded-2xl bg-white dark:bg-[#16191F] border border-black/8 dark:border-white/8 space-y-5">
        <div className="flex items-start gap-3 text-sm text-[#6B7280] dark:text-[#9CA3AF]">
          <FolderInput size={20} className="shrink-0 mt-0.5 text-[#1D4ED8] dark:text-[#60A5FA]" />
          <p className="text-xs leading-relaxed">{t.importStructureHint}</p>
        </div>

        {busy && progress && (
          <div className="p-4 rounded-xl bg-[#F6F7F9] dark:bg-[#0D0F12] border border-black/8 dark:border-white/8 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs font-medium">
              <span className="break-words min-w-0 flex-1">{t.importingProgress}</span>
              <span className="font-mono-tabular shrink-0">{progress.percent}%</span>
            </div>

            <div className="w-full h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#1D4ED8] transition-all duration-150"
                style={{ width: `${Math.max(2, Math.min(100, progress.percent))}%` }}
              />
            </div>

            <div className="flex items-start justify-between gap-2 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              <span className="break-all min-w-0 flex-1 leading-snug">{progress.fileName}</span>
              {progress.total > 0 && (
                <span className="font-mono-tabular shrink-0">
                  {t.importingTrackCounter(progress.current, progress.total)}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleCancel}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-black/12 dark:border-white/12 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            >
              <X size={14} />
              <span>{t.cancelImport}</span>
            </button>
          </div>
        )}

        {statusMsg && (
          <div
            className={`p-3 rounded-xl text-sm border ${
              statusMsg.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-300'
                : 'bg-red-500/10 border-red-500/25 text-red-700 dark:text-red-300'
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept=".zip,application/zip,application/x-zip-compressed"
          className="hidden"
          onChange={(e) => void handleWebFileSelected(e.target.files?.[0])}
        />

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (isAndroidNative()) {
                void handleNativePickAndImport();
              } else {
                fileInputRef.current?.click();
              }
            }}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium flex items-center gap-2 transition-colors disabled:opacity-50"
          >
            <Upload size={18} />
            <span>{busy ? t.importingProgress : t.chooseZipFile}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
