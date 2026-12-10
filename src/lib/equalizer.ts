import type { EqualizerPresetId, EqualizerSettings, TuningReferenceHz } from '../types/musak';

export interface EqualizerBandMeta {
  index: number;
  freqHz: number;
  label: string;
}

export const EQUALIZER_BANDS: EqualizerBandMeta[] = [
  { index: 0, freqHz: 60, label: '60 Hz' },
  { index: 1, freqHz: 230, label: '230 Hz' },
  { index: 2, freqHz: 910, label: '910 Hz' },
  { index: 3, freqHz: 3600, label: '3.6 kHz' },
  { index: 4, freqHz: 14000, label: '14 kHz' },
];

export const EQUALIZER_MIN_DB = -12;
export const EQUALIZER_MAX_DB = 12;

export interface EqualizerPresetDefinition {
  id: Exclude<EqualizerPresetId, 'custom'>;
  bands: [number, number, number, number, number];
}

export const EQUALIZER_PRESETS: EqualizerPresetDefinition[] = [
  { id: 'flat', bands: [0, 0, 0, 0, 0] },
  { id: 'bass_boost', bands: [6, 4, 0, 0, 1] },
  { id: 'rock', bands: [5, 2, -1.5, 3.5, 5] },
  { id: 'pop', bands: [-1.5, 2.5, 4.5, 2, -1] },
  { id: 'jazz', bands: [3.5, 2, -1.5, 2, 4] },
  { id: 'classical', bands: [4, 2.5, -1, 3, 4.5] },
  { id: 'electronic', bands: [5.5, 3.5, 0, 2.5, 5] },
  { id: 'vocal', bands: [-2.5, -1, 4.5, 3.5, 1] },
  { id: 'treble_boost', bands: [0, 0, 1, 4, 6] },
];

export const TUNING_432_RATIO = 432 / 440;

export const DEFAULT_EQUALIZER_SETTINGS: EqualizerSettings = {
  enabled: false,
  preset: 'flat',
  bands: [0, 0, 0, 0, 0],
  tuningHz: 440,
};

export function normalizeTuningHz(value: unknown): TuningReferenceHz {
  return value === 432 ? 432 : 440;
}

export function clampBandGain(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const clamped = Math.max(EQUALIZER_MIN_DB, Math.min(EQUALIZER_MAX_DB, value));
  return Math.round(clamped * 2) / 2;
}

export function getPresetBands(
  presetId: Exclude<EqualizerPresetId, 'custom'>
): [number, number, number, number, number] {
  const found = EQUALIZER_PRESETS.find((p) => p.id === presetId);
  return found ? [...found.bands] : [0, 0, 0, 0, 0];
}

export function detectMatchingPreset(
  bands: [number, number, number, number, number]
): EqualizerPresetId {
  for (const preset of EQUALIZER_PRESETS) {
    if (
      preset.bands.every((val, idx) => Math.abs(val - bands[idx]) < 0.01)
    ) {
      return preset.id;
    }
  }
  return 'custom';
}
