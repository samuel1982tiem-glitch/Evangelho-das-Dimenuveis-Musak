import { useEffect, useState } from 'react';
import { Info, RefreshCw, X } from 'lucide-react';
import type { TranslationDictionary } from '../i18n/translations';
import type { PlayerDisplayTrack } from '../types/musak';
import { inspectMp3Stream, parseId3TagsFromFile, parseId3v2Tags } from '../lib/id3';
import { isAndroidNative, MusakNative } from '../lib/nativeBridge';
import { readAudioBinaryBytes } from '../lib/storage';
import { formatDuration } from './NowPlayingView';

interface FileInfoModalProps {
  isOpen: boolean;
  track: PlayerDisplayTrack | null;
  t: TranslationDictionary;
  onClose: () => void;
}

interface ResolvedFileInfo {
  fileName: string;
  fileSizeBytes: number;
  encoding: string;
  mimeType: string;
  bitrateKbps: number;
  sampleRateHz: number;
  channels: number;
  durationSec: number;
  tagVersion: string;
  createdAtMs: number;
  modifiedAtMs: number;
  locationLabel: string;
}

function formatBytesDetailed(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  const formattedBytes = bytes.toLocaleString();
  if (bytes < 1024) return `${formattedBytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB (${formattedBytes} bytes)`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB (${formattedBytes} bytes)`;
}

function formatDateTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

export function FileInfoModal({ isOpen, track, t, onClose }: FileInfoModalProps) {
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState<ResolvedFileInfo | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !track) return;
    let cancelled = false;

    setLoading(true);
    setErrorMsg(null);
    setInfo(null);

    const loadInfo = async () => {
      try {
        if (isAndroidNative()) {
          const uri = track.sourceDeviceTrack?.uri;
          const audioFileName = track.sourceTrack?.audioFileName;
          if (uri || audioFileName) {
            const nativeInfo = await MusakNative.getTrackFileInfo({
              uri,
              audioFileName,
            });
            if (cancelled) return;
            setInfo({
              fileName:
                nativeInfo.fileName ||
                track.sourceDeviceTrack?.fileName ||
                track.sourceTrack?.audioFileName ||
                track.title,
              fileSizeBytes:
                nativeInfo.fileSizeBytes ||
                track.sourceDeviceTrack?.fileSizeBytes ||
                track.sourceTrack?.fileSizeBytes ||
                0,
              encoding: nativeInfo.encoding,
              mimeType: nativeInfo.mimeType,
              bitrateKbps: nativeInfo.bitrateKbps || track.sourceTrack?.bitrateKbps || 0,
              sampleRateHz: nativeInfo.sampleRateHz || track.sourceTrack?.sampleRateHz || 0,
              channels: nativeInfo.channels || track.sourceTrack?.channels || 0,
              durationSec: nativeInfo.durationSec || track.durationSec,
              tagVersion: nativeInfo.tagVersion,
              createdAtMs:
                nativeInfo.createdAtMs ||
                track.sourceTrack?.createdAt ||
                track.sourceDeviceTrack?.dateAddedMs ||
                0,
              modifiedAtMs:
                nativeInfo.modifiedAtMs ||
                track.sourceTrack?.updatedAt ||
                track.sourceDeviceTrack?.lastModifiedMs ||
                0,
              locationLabel: nativeInfo.locationLabel,
            });
            return;
          }
        }

        // Web inspection
        if (track.sourceTrack) {
          const st = track.sourceTrack;
          let tagVersion = '';
          let bytesSize = st.fileSizeBytes;
          try {
            const bytes = await readAudioBinaryBytes(st.audioFileName);
            if (bytes) {
              bytesSize = bytes.length;
              const parsed = parseId3v2Tags(bytes);
              if (parsed.tagVersion) tagVersion = parsed.tagVersion;
            }
          } catch {
            // Ignore read failure
          }
          if (cancelled) return;
          setInfo({
            fileName: st.audioFileName,
            fileSizeBytes: bytesSize,
            encoding: `MP3 (MPEG-1 Layer III · ${st.bitrateKbps} kbps CBR)`,
            mimeType: 'audio/mpeg',
            bitrateKbps: st.bitrateKbps,
            sampleRateHz: st.sampleRateHz,
            channels: st.channels,
            durationSec: st.durationSec || track.durationSec,
            tagVersion,
            createdAtMs: st.createdAt,
            modifiedAtMs: st.updatedAt,
            locationLabel: 'Browser Offline Storage',
          });
          return;
        }

        if (track.sourceDeviceTrack?.file) {
          const file = track.sourceDeviceTrack.file;
          const lower = file.name.toLowerCase();
          const isMp3 = lower.endsWith('.mp3') || file.type === 'audio/mpeg';
          let bitrateKbps = 0;
          let sampleRateHz = 0;
          let channels = 0;
          let tagVersion = '';
          let encoding = file.type || 'Audio';

          if (isMp3) {
            const bytes = new Uint8Array(await file.arrayBuffer());
            const inspected = inspectMp3Stream(bytes);
            const parsed = await parseId3TagsFromFile(file);
            if (parsed.tagVersion) tagVersion = parsed.tagVersion;
            if (inspected.isValidMp3) {
              bitrateKbps = inspected.bitrateKbps;
              sampleRateHz = inspected.sampleRateHz;
              channels = inspected.channels;
              encoding = inspected.isCbr320
                ? 'MP3 (MPEG-1 Layer III · 320 kbps CBR)'
                : `MP3 (MPEG Audio · ${inspected.bitrateKbps} kbps)`;
            } else {
              encoding = 'MP3 (MPEG Audio)';
            }
          }

          if (cancelled) return;
          setInfo({
            fileName: file.name,
            fileSizeBytes: file.size,
            encoding,
            mimeType: file.type || (isMp3 ? 'audio/mpeg' : ''),
            bitrateKbps,
            sampleRateHz,
            channels,
            durationSec: track.durationSec,
            tagVersion,
            createdAtMs: file.lastModified,
            modifiedAtMs: file.lastModified,
            locationLabel: 'Selected Local File',
          });
          return;
        }

        if (!cancelled) {
          setInfo({
            fileName: track.sourceDeviceTrack?.fileName || track.title,
            fileSizeBytes: track.sourceDeviceTrack?.fileSizeBytes || 0,
            encoding: track.bitrateLabel || t.fileInfoUnknown,
            mimeType: '',
            bitrateKbps: 0,
            sampleRateHz: 0,
            channels: 0,
            durationSec: track.durationSec,
            tagVersion: '',
            createdAtMs: track.sourceDeviceTrack?.dateAddedMs || 0,
            modifiedAtMs: track.sourceDeviceTrack?.lastModifiedMs || 0,
            locationLabel: '',
          });
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to inspect file.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadInfo();

    return () => {
      cancelled = true;
    };
  }, [isOpen, track, t.fileInfoUnknown]);

  if (!isOpen || !track) return null;

  const rows: Array<{ label: string; value: string; mono?: boolean }> = info
    ? [
        { label: t.fileInfoFileName, value: info.fileName || t.fileInfoUnknown, mono: true },
        {
          label: t.fileInfoSize,
          value: formatBytesDetailed(info.fileSizeBytes) || t.fileInfoUnknown,
          mono: true,
        },
        {
          label: t.fileInfoEncoding,
          value: info.encoding || info.mimeType || t.fileInfoUnknown,
        },
        {
          label: t.fileInfoBitrate,
          value: info.bitrateKbps > 0 ? `${info.bitrateKbps} kbps` : t.fileInfoUnknown,
          mono: true,
        },
        {
          label: t.fileInfoSampleRate,
          value:
            info.sampleRateHz > 0
              ? `${info.sampleRateHz.toLocaleString()} Hz`
              : t.fileInfoUnknown,
          mono: true,
        },
        {
          label: t.fileInfoChannels,
          value:
            info.channels === 1
              ? t.fileInfoMono
              : info.channels === 2
                ? t.fileInfoStereo
                : info.channels > 2
                  ? `${info.channels} ch`
                  : t.fileInfoUnknown,
        },
        {
          label: t.fileInfoDuration,
          value: info.durationSec > 0 ? formatDuration(info.durationSec) : t.fileInfoUnknown,
          mono: true,
        },
        {
          label: t.fileInfoId3Tag,
          value: info.tagVersion || t.fileInfoId3None,
        },
        {
          label: t.fileInfoCreatedAt,
          value: formatDateTime(info.createdAtMs) || t.fileInfoUnknown,
        },
        {
          label: t.fileInfoModifiedAt,
          value: formatDateTime(info.modifiedAtMs) || t.fileInfoUnknown,
        },
        ...(info.locationLabel
          ? [{ label: t.fileInfoLocation, value: info.locationLabel, mono: true }]
          : []),
      ]
    : [];

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/55 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="file-info-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[88vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#16191F] text-[#111318] dark:text-[#F2F4F7] border border-black/10 dark:border-white/10 shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-black/8 dark:border-white/8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Info size={18} className="shrink-0 text-[#1D4ED8] dark:text-[#60A5FA]" />
            <h2 id="file-info-modal-title" className="text-lg font-semibold break-words">
              {t.fileInfoModalTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {loading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2.5 text-sm text-[#6B7280] dark:text-[#9CA3AF]">
              <RefreshCw size={22} className="animate-spin text-[#1D4ED8] dark:text-[#60A5FA]" />
              <span>{t.fileInfoLoading}</span>
            </div>
          ) : errorMsg ? (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 text-sm break-words">
              {errorMsg}
            </div>
          ) : (
            <dl className="divide-y divide-black/6 dark:divide-white/6 rounded-xl border border-black/8 dark:border-white/8 bg-black/2 dark:bg-white/2">
              {rows.map((row) => (
                <div
                  key={row.label}
                  className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 sm:gap-4"
                >
                  <dt className="text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF] shrink-0">
                    {row.label}
                  </dt>
                  <dd
                    className={`text-sm sm:text-right break-all ${
                      row.mono ? 'font-mono-tabular' : ''
                    }`}
                  >
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-black/8 dark:border-white/8 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 py-2 rounded-xl border border-black/15 dark:border-white/15 text-sm font-medium hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
}
