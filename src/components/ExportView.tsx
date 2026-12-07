import { useMemo, useState } from 'react';
import { ArrowLeft, Check, Download, FolderArchive, Share2 } from 'lucide-react';
import type { TranslationDictionary } from '../i18n/translations';
import type { Album, Track } from '../types/musak';
import { buildExportZip, deliverExportZip } from '../lib/exporter';
import { isAndroidNative } from '../lib/nativeBridge';

interface ExportViewProps {
  albums: Album[];
  tracks: Track[];
  t: TranslationDictionary;
  onBack?: () => void;
}

type ExportTab = 'album' | 'tracks' | 'discography';

export function ExportView({ albums, tracks, t, onBack }: ExportViewProps) {
  const [mode, setMode] = useState<ExportTab>('album');
  const [selectedAlbumId, setSelectedAlbumId] = useState<string>(albums[0]?.id || '');
  const [selectedTrackIds, setSelectedTrackIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const validTracks = useMemo(() => tracks.filter((tr) => !tr.fileMissing), [tracks]);
  const hasExportableContent = albums.length > 0 && validTracks.length > 0;

  const activeAlbumId = useMemo(() => {
    if (selectedAlbumId && albums.some((a) => a.id === selectedAlbumId)) {
      return selectedAlbumId;
    }
    return albums[0]?.id || '';
  }, [albums, selectedAlbumId]);

  const toggleTrack = (id: string) => {
    setSelectedTrackIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const runExport = async (delivery: 'save' | 'share') => {
    setStatusMsg(null);
    if (!hasExportableContent) {
      setStatusMsg({ type: 'error', text: t.exportNothingAvailable });
      return;
    }
    if (mode === 'tracks' && selectedTrackIds.size === 0) {
      setStatusMsg({ type: 'error', text: t.exportNoSelection });
      return;
    }

    setBusy(true);
    try {
      const result = await buildExportZip(albums, tracks, {
        onlyAlbumId: mode === 'album' ? activeAlbumId : undefined,
        onlyTrackIds: mode === 'tracks' ? selectedTrackIds : undefined,
      });
      await deliverExportZip(result.zipBytes, result.fileName, delivery, t.exportTitle);
      setStatusMsg({ type: 'success', text: `${t.exportComplete} (${result.fileName})` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'NO_EXPORTABLE_TRACKS') {
        setStatusMsg({ type: 'error', text: t.exportNothingAvailable });
      } else if (!msg.toLowerCase().includes('cancel')) {
        setStatusMsg({ type: 'error', text: `${t.exportFailed}${msg ? ` (${msg})` : ''}` });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-3 -ml-3 rounded-xl flex items-center gap-2 text-sm font-medium hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
        >
          <ArrowLeft size={18} />
          <span>{t.back}</span>
        </button>
      )}

      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">{t.exportTitle}</h1>
        <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF]">{t.exportSubtitle}</p>
      </div>

      {/* Mode Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1 rounded-xl bg-black/5 dark:bg-white/5">
        <button
          type="button"
          onClick={() => {
            setMode('album');
            setStatusMsg(null);
          }}
          className={`min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
            mode === 'album'
              ? 'bg-white dark:bg-[#16191F] text-[#111318] dark:text-[#F2F4F7] shadow-xs'
              : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111318] dark:hover:text-[#F2F4F7]'
          }`}
        >
          {t.exportSingleAlbum}
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('tracks');
            setStatusMsg(null);
          }}
          className={`min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
            mode === 'tracks'
              ? 'bg-white dark:bg-[#16191F] text-[#111318] dark:text-[#F2F4F7] shadow-xs'
              : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111318] dark:hover:text-[#F2F4F7]'
          }`}
        >
          {t.exportSelectedTracks}
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('discography');
            setStatusMsg(null);
          }}
          className={`min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
            mode === 'discography'
              ? 'bg-white dark:bg-[#16191F] text-[#111318] dark:text-[#F2F4F7] shadow-xs'
              : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111318] dark:hover:text-[#F2F4F7]'
          }`}
        >
          {t.exportFullDiscography}
        </button>
      </div>

      {!hasExportableContent ? (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#16191F] border border-black/8 dark:border-white/8 text-sm text-[#6B7280] dark:text-[#9CA3AF]">
          {t.exportNothingAvailable}
        </div>
      ) : (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#16191F] border border-black/8 dark:border-white/8 space-y-5">
          {mode === 'album' && (
            <div className="space-y-2">
              <label htmlFor="export-album-select" className="block text-sm font-medium">
                {t.selectAlbumToExport}
              </label>
              <select
                id="export-album-select"
                value={activeAlbumId}
                onChange={(e) => setSelectedAlbumId(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F6F7F9] dark:bg-[#0D0F12] border border-black/12 dark:border-white/12 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              >
                {albums.map((alb) => {
                  const cnt = validTracks.filter((tr) => tr.albumId === alb.id).length;
                  return (
                    <option key={alb.id} value={alb.id}>
                      {alb.title} ({t.tracksCount(cnt)})
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {mode === 'tracks' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{t.selectTracksToExport}</span>
                <span className="text-xs font-mono-tabular text-[#6B7280] dark:text-[#9CA3AF]">
                  {t.selectedCount(selectedTrackIds.size)}
                </span>
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-black/6 dark:divide-white/6 border border-black/8 dark:border-white/8 rounded-xl">
                {albums.map((alb) => {
                  const albTracks = validTracks
                    .filter((tr) => tr.albumId === alb.id)
                    .sort((a, b) => a.trackNumber - b.trackNumber);
                  if (albTracks.length === 0) return null;
                  return (
                    <div key={alb.id} className="p-2">
                      <div className="px-2 py-1 text-xs font-semibold text-[#6B7280] dark:text-[#9CA3AF]">
                        {alb.title}
                      </div>
                      {albTracks.map((tr) => {
                        const checked = selectedTrackIds.has(tr.id);
                        return (
                          <button
                            key={tr.id}
                            type="button"
                            onClick={() => toggleTrack(tr.id)}
                            className="w-full min-h-[44px] px-2 py-1.5 rounded-lg flex items-center gap-3 text-left hover:bg-black/4 dark:hover:bg-white/4"
                          >
                            <span
                              className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                                checked
                                  ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                                  : 'border-black/25 dark:border-white/25'
                              }`}
                            >
                              {checked && <Check size={14} />}
                            </span>
                            <span className="font-mono-tabular text-xs text-[#6B7280] dark:text-[#9CA3AF] w-6 shrink-0">
                              {String(tr.trackNumber).padStart(2, '0')}
                            </span>
                            <span className="text-sm break-words leading-snug flex-1">{tr.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {mode === 'discography' && (
            <div className="flex items-start gap-3 text-sm text-[#6B7280] dark:text-[#9CA3AF]">
              <FolderArchive size={20} className="shrink-0 mt-0.5 text-[#1D4ED8] dark:text-[#60A5FA]" />
              <div>
                <p className="text-[#111318] dark:text-[#F2F4F7] font-medium">
                  {t.albumsCount(albums.length)} · {t.tracksCount(validTracks.length)}
                </p>
                <p className="text-xs mt-1">{t.exportStructurePreview}</p>
              </div>
            </div>
          )}

          {mode !== 'discography' && (
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              {t.exportStructurePreview}
            </p>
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

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void runExport('save')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              <Download size={18} />
              <span>
                {busy
                  ? t.exportingProgress
                  : mode === 'tracks'
                    ? t.exportButtonFiles
                    : t.exportButtonZip}
              </span>
            </button>

            {isAndroidNative() && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runExport('share')}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-black/12 dark:border-white/12 text-sm font-medium flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
              >
                <Share2 size={18} />
                <span>Share</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
