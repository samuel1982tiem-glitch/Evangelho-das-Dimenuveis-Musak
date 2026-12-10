import { ArrowLeft, RotateCcw, X } from 'lucide-react';
import type { TranslationDictionary } from '../i18n/translations';
import {
  clampBandGain,
  detectMatchingPreset,
  EQUALIZER_BANDS,
  EQUALIZER_MAX_DB,
  EQUALIZER_MIN_DB,
  EQUALIZER_PRESETS,
  getPresetBands,
} from '../lib/equalizer';
import type { EqualizerPresetId, EqualizerSettings, TuningReferenceHz } from '../types/musak';

interface EqualizerPanelProps {
  equalizer: EqualizerSettings;
  t: TranslationDictionary;
  onChange: (next: EqualizerSettings) => void;
}

function formatDb(value: number): string {
  const fixed = value.toFixed(1);
  if (value > 0) return `+${fixed} dB`;
  return `${fixed} dB`;
}

function buildCurvePath(bands: [number, number, number, number, number]): string {
  const width = 320;
  const height = 84;
  const padX = 16;
  const padY = 12;
  const usableW = width - padX * 2;
  const usableH = height - padY * 2;

  const pts = bands.map((db, idx) => {
    const x = padX + (idx / (bands.length - 1)) * usableW;
    const norm = (db - EQUALIZER_MIN_DB) / (EQUALIZER_MAX_DB - EQUALIZER_MIN_DB);
    const y = padY + (1 - norm) * usableH;
    return { x, y };
  });

  if (pts.length === 0) return '';
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx.toFixed(1)} ${p0.y.toFixed(1)}, ${cx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export function EqualizerPanel({ equalizer, t, onChange }: EqualizerPanelProps) {
  const basePresetLabel = equalizer.enabled
    ? t.equalizerPresets[equalizer.preset]
    : t.equalizerOffLabel;
  const activePresetLabel =
    equalizer.tuningHz === 432 ? `${basePresetLabel} · 432 Hz` : basePresetLabel;

  const handleToggleEnabled = () => {
    onChange({
      ...equalizer,
      enabled: !equalizer.enabled,
    });
  };

  const handleSelectPreset = (presetId: Exclude<EqualizerPresetId, 'custom'>) => {
    onChange({
      ...equalizer,
      enabled: true,
      preset: presetId,
      bands: getPresetBands(presetId),
    });
  };

  const handleBandChange = (index: number, rawVal: number) => {
    const nextBands: [number, number, number, number, number] = [...equalizer.bands];
    nextBands[index] = clampBandGain(rawVal);
    onChange({
      ...equalizer,
      enabled: true,
      preset: detectMatchingPreset(nextBands),
      bands: nextBands,
    });
  };

  const handleSelectTuning = (tuningHz: TuningReferenceHz) => {
    onChange({
      ...equalizer,
      tuningHz,
    });
  };

  const handleReset = () => {
    onChange({
      ...equalizer,
      preset: 'flat',
      bands: [0, 0, 0, 0, 0],
      tuningHz: 440,
    });
  };

  const curvePath = buildCurvePath(equalizer.bands);

  return (
    <div className="space-y-5">
      {/* Enable Switch & Reset */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium">{t.equalizerToggleLabel}</div>
          <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF] break-words">
            {activePresetLabel}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            aria-label={t.equalizerReset}
            title={t.equalizerReset}
            className="min-h-[44px] px-3 rounded-xl border border-black/12 dark:border-white/12 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors whitespace-nowrap"
          >
            <RotateCcw size={14} />
            <span>{t.equalizerReset}</span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={equalizer.enabled}
            aria-label={t.equalizerToggleLabel}
            onClick={handleToggleEnabled}
            className={`min-w-[52px] min-h-[44px] px-1.5 flex items-center rounded-xl transition-colors ${
              equalizer.enabled
                ? 'justify-end'
                : 'justify-start'
            }`}
          >
            <span
              className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors ${
                equalizer.enabled
                  ? 'bg-[#1D4ED8] justify-end'
                  : 'bg-black/20 dark:bg-white/20 justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
            </span>
          </button>
        </div>
      </div>

      {/* Curve Preview */}
      <div className="rounded-xl bg-[#F6F7F9] dark:bg-[#0D0F12] border border-black/8 dark:border-white/8 px-3 py-2">
        <svg
          viewBox="0 0 320 84"
          className={`w-full h-20 transition-opacity ${
            equalizer.enabled ? 'opacity-100' : 'opacity-40'
          }`}
          aria-hidden="true"
        >
          <line
            x1="16"
            y1="42"
            x2="304"
            y2="42"
            stroke="currentColor"
            strokeOpacity="0.14"
            strokeDasharray="3 3"
          />
          <path
            d={curvePath}
            fill="none"
            stroke="#1D4ED8"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          {equalizer.bands.map((db, idx) => {
            const x = 16 + (idx / (equalizer.bands.length - 1)) * 288;
            const norm = (db - EQUALIZER_MIN_DB) / (EQUALIZER_MAX_DB - EQUALIZER_MIN_DB);
            const y = 12 + (1 - norm) * 60;
            return (
              <circle
                key={EQUALIZER_BANDS[idx].freqHz}
                cx={x}
                cy={y}
                r="3.5"
                fill="#1D4ED8"
              />
            );
          })}
        </svg>
      </div>

      {/* Reference Tuning (440 Hz / 432 Hz) */}
      <div className="space-y-2.5 pt-2 border-t border-black/8 dark:border-white/8">
        <div className="space-y-0.5">
          <div className="text-sm font-medium">{t.equalizerTuningLabel}</div>
          <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] leading-relaxed">
            {t.equalizerTuningSubtitle}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t.equalizerTuningLabel}>
          <button
            type="button"
            role="radio"
            aria-checked={equalizer.tuningHz === 440}
            onClick={() => handleSelectTuning(440)}
            className={`min-h-[52px] px-3 py-2 rounded-xl border text-left transition-colors ${
              equalizer.tuningHz === 440
                ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                : 'bg-transparent border-black/10 dark:border-white/10 text-[#111318] dark:text-[#F2F4F7] hover:bg-black/5 dark:hover:bg-white/5'
            }`}
          >
            <div className="text-sm font-semibold font-mono-tabular">{t.equalizerTuning440Title}</div>
            <div
              className={`text-xs break-words ${
                equalizer.tuningHz === 440 ? 'text-white/85' : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              {t.equalizerTuning440Desc}
            </div>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={equalizer.tuningHz === 432}
            onClick={() => handleSelectTuning(432)}
            className={`min-h-[52px] px-3 py-2 rounded-xl border text-left transition-colors ${
              equalizer.tuningHz === 432
                ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                : 'bg-transparent border-black/10 dark:border-white/10 text-[#111318] dark:text-[#F2F4F7] hover:bg-black/5 dark:hover:bg-white/5'
            }`}
          >
            <div className="text-sm font-semibold font-mono-tabular">{t.equalizerTuning432Title}</div>
            <div
              className={`text-xs break-words ${
                equalizer.tuningHz === 432 ? 'text-white/85' : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              {t.equalizerTuning432Desc}
            </div>
          </button>
        </div>
      </div>

      {/* Presets */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium">{t.equalizerPresetsLabel}</span>
          {equalizer.preset === 'custom' && (
            <span className="text-xs text-[#1D4ED8] dark:text-[#60A5FA] font-medium">
              {t.equalizerPresets.custom}
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {EQUALIZER_PRESETS.map((preset) => {
            const active = equalizer.enabled && equalizer.preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset.id)}
                className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-medium transition-colors text-center leading-tight break-words border ${
                  active
                    ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                    : 'bg-transparent border-black/10 dark:border-white/10 text-[#111318] dark:text-[#F2F4F7] hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                {t.equalizerPresets[preset.id]}
              </button>
            );
          })}
        </div>
      </div>

      {/* 5-Band Sliders */}
      <div className="space-y-1.5 pt-2 border-t border-black/8 dark:border-white/8">
        <span className="block text-sm font-medium mb-1">{t.equalizerBandsLabel}</span>
        {EQUALIZER_BANDS.map((band, idx) => {
          const val = equalizer.bands[idx];
          return (
            <div key={band.freqHz} className="min-h-[44px] flex items-center gap-3">
              <label
                htmlFor={`eq-band-${band.freqHz}`}
                className="w-16 text-xs font-mono-tabular text-[#6B7280] dark:text-[#9CA3AF] shrink-0"
              >
                {band.label}
              </label>
              <input
                id={`eq-band-${band.freqHz}`}
                type="range"
                min={EQUALIZER_MIN_DB}
                max={EQUALIZER_MAX_DB}
                step={0.5}
                value={val}
                onChange={(e) => handleBandChange(idx, Number(e.target.value))}
                aria-label={`${band.label} (${formatDb(val)})`}
                className={`flex-1 h-2 accent-[#1D4ED8] cursor-pointer ${
                  equalizer.enabled ? 'opacity-100' : 'opacity-55'
                }`}
              />
              <span className="w-16 text-right text-xs font-mono-tabular text-[#111318] dark:text-[#F2F4F7] shrink-0">
                {formatDb(val)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface EqualizerViewProps {
  equalizer: EqualizerSettings;
  t: TranslationDictionary;
  onChange: (next: EqualizerSettings) => void;
  onBack: () => void;
}

export function EqualizerView({
  equalizer,
  t,
  onChange,
  onBack,
}: EqualizerViewProps) {
  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="min-h-[44px] px-3 -ml-3 rounded-xl flex items-center gap-2 text-sm font-medium hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
      >
        <ArrowLeft size={18} />
        <span>{t.back}</span>
      </button>

      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">{t.equalizerTitle}</h1>
        <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF]">{t.equalizerSubtitle}</p>
      </div>

      <div className="p-5 rounded-2xl bg-white dark:bg-[#16191F] border border-black/8 dark:border-white/8">
        <EqualizerPanel equalizer={equalizer} t={t} onChange={onChange} />
      </div>
    </div>
  );
}

interface EqualizerModalProps {
  isOpen: boolean;
  equalizer: EqualizerSettings;
  t: TranslationDictionary;
  onChange: (next: EqualizerSettings) => void;
  onClose: () => void;
}

export function EqualizerModal({
  isOpen,
  equalizer,
  t,
  onChange,
  onClose,
}: EqualizerModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t.equalizerTitle}
    >
      <div className="w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#16191F] text-[#111318] dark:text-[#F2F4F7] border border-black/10 dark:border-white/10 shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-black/8 dark:border-white/8 flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold tracking-tight">{t.equalizerTitle}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto pb-safe">
          <EqualizerPanel equalizer={equalizer} t={t} onChange={onChange} />
        </div>
      </div>
    </div>
  );
}
