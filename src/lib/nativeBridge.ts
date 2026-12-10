import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import type { Album, ConversionStage, RepeatMode, Track } from '../types/musak';

export interface NativePickedAudio {
  uri: string;
  name: string;
  size: number;
  mimeType: string;
}

export interface NativePickedZip {
  uri: string;
  name: string;
  size: number;
  mimeType: string;
}

export interface NativeZipImportProgress {
  jobId: string;
  percent: number;
  current: number;
  total: number;
  fileName: string;
}

export interface NativeZipImportResult {
  albums: Album[];
  tracks: Track[];
}

export interface NativeConversionResult {
  audioFileName: string;
  durationSec: number;
  bitrateKbps: number;
  sampleRateHz: number;
  channels: number;
  reencoded: boolean;
  fileSizeBytes: number;
  extractedArtworkId?: string;
}

export interface NativePlaybackState {
  currentTrackId: string | null;
  isPlaying: boolean;
  currentTimeSec: number;
  durationSec: number;
  volume: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
}

export interface NativeQueueItem {
  trackId: string;
  albumId: string;
  title: string;
  albumTitle: string;
  artist: string;
  audioFileName: string;
  sourceUri?: string;
  artworkId?: string;
  durationSec: number;
}

export interface NativeDeviceTrack {
  id: string;
  title: string;
  artist: string;
  albumTitle: string;
  durationSec: number;
  uri: string;
  fileName: string;
  artworkDataUrl?: string;
  fileSizeBytes?: number;
  dateAddedMs?: number;
  lastModifiedMs?: number;
}

export interface NativeDeviceId3ReadResult {
  hasId3Tag: boolean;
  tagVersion: string;
  title: string;
  artist: string;
  album: string;
  trackNumber: number | null;
  year: string;
  genre: string;
  artworkDataUrl: string | null;
}

export interface NativeDeviceId3WriteResult {
  savedUri: string;
  savedAsCopy: boolean;
  title: string;
  artist: string;
  album: string;
  trackNumber: number;
  year: string;
  artworkDataUrl: string | null;
}

export interface NativeTrackFileInfoResult {
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  encoding: string;
  bitrateKbps: number;
  isCbr320: boolean;
  sampleRateHz: number;
  channels: number;
  durationSec: number;
  tagVersion: string;
  createdAtMs: number;
  modifiedAtMs: number;
  locationLabel: string;
}

export interface MusakNativePlugin {
  checkNotificationPermission(): Promise<{ granted: boolean }>;
  ensureNotificationPermission(): Promise<{ granted: boolean }>;
  pickAudioFile(): Promise<NativePickedAudio>;
  importAndConvertTrack(options: {
    jobId: string;
    sourceUri: string;
    trackId: string;
    title: string;
    albumTitle: string;
    trackNumber: number;
    year?: string;
    genre?: string;
    artworkId?: string;
  }): Promise<NativeConversionResult>;
  cancelConversion(options: { jobId: string }): Promise<void>;
  saveArtworkFile(options: { artworkId: string; base64Data: string }): Promise<void>;
  readArtworkFile(options: { artworkId: string }): Promise<{ base64Data: string }>;
  deleteArtworkFile(options: { artworkId: string }): Promise<void>;
  checkAudioFileExists(options: { audioFileName: string }): Promise<{ exists: boolean; sizeBytes: number }>;
  readAudioFileBase64(options: { audioFileName: string }): Promise<{ base64Data: string }>;
  deleteAudioFile(options: { audioFileName: string }): Promise<void>;
  saveExportFile(options: {
    fileName: string;
    mimeType: string;
    base64Data: string;
  }): Promise<{ savedUri: string }>;
  shareExportFile(options: {
    fileName: string;
    mimeType: string;
    base64Data: string;
    chooserTitle: string;
  }): Promise<void>;
  setPlaybackQueue(options: {
    items: NativeQueueItem[];
    startIndex: number;
    autoPlay: boolean;
  }): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  stop(): Promise<void>;
  seekTo(options: { positionSec: number }): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  setVolume(options: { volume: number }): Promise<void>;
  setShuffle(options: { shuffle: boolean }): Promise<void>;
  setRepeatMode(options: { repeatMode: RepeatMode }): Promise<void>;
  setEqualizer(options: { enabled: boolean; bands: number[]; tuningHz?: 440 | 432 }): Promise<void>;
  getPlaybackState(): Promise<NativePlaybackState>;
  checkDeviceAudioPermission(): Promise<{ granted: boolean }>;
  scanDeviceAudio(): Promise<{ granted: boolean; tracks: NativeDeviceTrack[] }>;
  pickMultipleAudioFiles(): Promise<{ tracks: NativeDeviceTrack[] }>;
  getDeviceAudioArtwork(options: {
    uri?: string;
    audioFileName?: string;
    maxSize?: number;
  }): Promise<{ artworkDataUrl: string | null }>;
  readDeviceMp3Id3Tag(options: { uri?: string; audioFileName?: string }): Promise<NativeDeviceId3ReadResult>;
  writeDeviceMp3Id3Tag(options: {
    uri?: string;
    audioFileName?: string;
    title: string;
    artist: string;
    album: string;
    trackNumber: number;
    year: string;
    genre: string;
    coverBase64?: string;
    removeCover?: boolean;
    keepExistingCover?: boolean;
    saveAsCopy?: boolean;
    suggestedFileName?: string;
  }): Promise<NativeDeviceId3WriteResult>;
  getTrackFileInfo(options: { uri?: string; audioFileName?: string }): Promise<NativeTrackFileInfoResult>;
  pickZipFile(): Promise<NativePickedZip>;
  importLibraryZip(options: { jobId: string; sourceUri: string }): Promise<NativeZipImportResult>;
  cancelZipImport(options: { jobId: string }): Promise<void>;
  addListener(
    eventName: 'conversionProgress',
    listenerFunc: (data: { jobId: string; stage: ConversionStage; percent: number }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'playbackStateChanged',
    listenerFunc: (state: NativePlaybackState) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'zipImportProgress',
    listenerFunc: (data: NativeZipImportProgress) => void
  ): Promise<PluginListenerHandle>;
}

export const MusakNative = registerPlugin<MusakNativePlugin>('MusakAudio');

export function isAndroidNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}
