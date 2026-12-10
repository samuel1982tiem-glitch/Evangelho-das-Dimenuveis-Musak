export type Language = 'en' | 'pt-BR';

export type ThemeMode = 'light' | 'dark';

export type RepeatMode = 'off' | 'all' | 'one';

export type SourceAudioFormat = 'mp3' | 'm4a' | 'wav';

export interface Album {
  id: string;
  title: string;
  releaseYear?: string;
  genre?: string;
  artworkId?: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
}

export interface Track {
  id: string;
  albumId: string;
  title: string;
  trackNumber: number;
  audioFileName: string;
  durationSec: number;
  bitrateKbps: number;
  sampleRateHz: number;
  channels: number;
  sourceFormat: SourceAudioFormat;
  reencoded: boolean;
  fileSizeBytes: number;
  artworkId?: string;
  lyrics?: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
  fileMissing?: boolean;
}

export type ConversionStage =
  | 'reading'
  | 'inspecting'
  | 'decoding'
  | 'encoding'
  | 'tagging'
  | 'verifying'
  | 'saving';

export interface ConversionProgress {
  stage: ConversionStage;
  percent: number;
  detail?: string;
}

export interface PickedAudioSource {
  kind: 'web' | 'android';
  name: string;
  size: number;
  mimeType: string;
  format: SourceAudioFormat;
  file?: File;
  uri?: string;
}

export interface PlaybackState {
  currentTrackId: string | null;
  currentAlbumId: string | null;
  queueTrackIds: string[];
  isPlaying: boolean;
  currentTimeSec: number;
  durationSec: number;
  volume: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
}

export type EqualizerPresetId =
  | 'flat'
  | 'bass_boost'
  | 'rock'
  | 'pop'
  | 'jazz'
  | 'classical'
  | 'electronic'
  | 'vocal'
  | 'treble_boost'
  | 'custom';

export type TuningReferenceHz = 440 | 432;

export interface EqualizerSettings {
  enabled: boolean;
  preset: EqualizerPresetId;
  bands: [number, number, number, number, number];
  tuningHz: TuningReferenceHz;
}

export interface DeviceTrack {
  id: string;
  title: string;
  artist: string;
  albumTitle: string;
  durationSec: number;
  uri?: string;
  file?: File;
  artworkDataUrl?: string;
  fileName?: string;
  fileSizeBytes?: number;
  dateAddedMs?: number;
  lastModifiedMs?: number;
}

export interface PlayerDisplayTrack {
  id: string;
  title: string;
  artist: string;
  albumTitle: string;
  durationSec: number;
  bitrateLabel?: string;
  artworkId?: string;
  artworkDataUrl?: string;
  sourceTrack?: Track;
  sourceDeviceTrack?: DeviceTrack;
  isDeviceTrack: boolean;
}
