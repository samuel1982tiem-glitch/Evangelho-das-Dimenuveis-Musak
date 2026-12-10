import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Album,
  DeviceTrack,
  EqualizerSettings,
  PlaybackState,
  PlayerDisplayTrack,
  RepeatMode,
  Track,
  TuningReferenceHz,
} from '../types/musak';
import { EQUALIZER_BANDS, TUNING_432_RATIO } from '../lib/equalizer';
import { fetchNativeArtwork } from '../lib/deviceArtworkLoader';
import { isAndroidNative, MusakNative } from '../lib/nativeBridge';
import { readArtworkDataUrl, readAudioPlaybackUrl } from '../lib/storage';

function applyWebAudioTuning(audio: HTMLAudioElement, tuningHz: TuningReferenceHz) {
  const rate = tuningHz === 432 ? TUNING_432_RATIO : 1;
  const anyAudio = audio as HTMLAudioElement & {
    preservesPitch?: boolean;
    mozPreservesPitch?: boolean;
    webkitPreservesPitch?: boolean;
  };
  const preserve = tuningHz !== 432;
  if ('preservesPitch' in anyAudio) anyAudio.preservesPitch = preserve;
  if ('mozPreservesPitch' in anyAudio) anyAudio.mozPreservesPitch = preserve;
  if ('webkitPreservesPitch' in anyAudio) anyAudio.webkitPreservesPitch = preserve;
  audio.defaultPlaybackRate = rate;
  audio.playbackRate = rate;
}

const INITIAL_STATE: PlaybackState = {
  currentTrackId: null,
  currentAlbumId: null,
  queueTrackIds: [],
  isPlaying: false,
  currentTimeSec: 0,
  durationSec: 0,
  volume: 1,
  shuffle: false,
  repeatMode: 'off',
};

export function useMusakPlayer(
  albums: Album[],
  tracks: Track[],
  equalizer: EqualizerSettings,
  deviceTracks: DeviceTrack[] = [],
  appName = 'Evangelho de Musak',
  onDeviceArtworkResolved?: (trackId: string, artworkDataUrl: string) => void
) {
  const [state, setState] = useState<PlaybackState>(INITIAL_STATE);
  const [shuffledOrder, setShuffledOrder] = useState<string[]>([]);
  const [resolvedArtMap, setResolvedArtMap] = useState<Record<string, string>>({});
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const eqFiltersRef = useRef<BiquadFilterNode[]>([]);
  const eqSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const eqSettingsRef = useRef<EqualizerSettings>(equalizer);
  const stateRef = useRef<PlaybackState>(state);
  const tracksRef = useRef<Track[]>(tracks);
  const albumsRef = useRef<Album[]>(albums);
  const deviceTracksRef = useRef<DeviceTrack[]>(deviceTracks);
  const appNameRef = useRef<string>(appName);
  const onDeviceArtworkResolvedRef = useRef(onDeviceArtworkResolved);
  const shuffledOrderRef = useRef<string[]>(shuffledOrder);

  stateRef.current = state;
  tracksRef.current = tracks;
  albumsRef.current = albums;
  deviceTracksRef.current = deviceTracks;
  appNameRef.current = appName;
  onDeviceArtworkResolvedRef.current = onDeviceArtworkResolved;
  shuffledOrderRef.current = shuffledOrder;
  eqSettingsRef.current = equalizer;

  const ensureWebEqualizerGraph = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || isAndroidNative()) return;

    try {
      if (!audioCtxRef.current) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const source = ctx.createMediaElementSource(audio);
        const filters = EQUALIZER_BANDS.map((band, idx) => {
          const filter = ctx.createBiquadFilter();
          filter.type =
            idx === 0
              ? 'lowshelf'
              : idx === EQUALIZER_BANDS.length - 1
                ? 'highshelf'
                : 'peaking';
          filter.frequency.value = band.freqHz;
          if (filter.type === 'peaking') {
            filter.Q.value = 1.0;
          }
          filter.gain.value = eqSettingsRef.current.enabled
            ? (eqSettingsRef.current.bands[idx] ?? 0)
            : 0;
          return filter;
        });

        let prev: AudioNode = source;
        for (const f of filters) {
          prev.connect(f);
          prev = f;
        }
        prev.connect(ctx.destination);

        audioCtxRef.current = ctx;
        eqSourceRef.current = source;
        eqFiltersRef.current = filters;
      }

      if (audioCtxRef.current.state === 'suspended') {
        await audioCtxRef.current.resume().catch(() => undefined);
      }
    } catch {
      // Fall back silently to direct HTMLAudio playback if Web Audio is unavailable
    }
  }, []);

  const trackById = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of tracks) map.set(t.id, t);
    return map;
  }, [tracks]);

  const deviceTrackById = useMemo(() => {
    const map = new Map<string, DeviceTrack>();
    for (const dt of deviceTracks) map.set(dt.id, dt);
    return map;
  }, [deviceTracks]);

  const albumById = useMemo(() => {
    const map = new Map<string, Album>();
    for (const a of albums) map.set(a.id, a);
    return map;
  }, [albums]);

  const activeQueue = useMemo(() => {
    return state.shuffle && shuffledOrder.length > 0 ? shuffledOrder : state.queueTrackIds;
  }, [state.shuffle, shuffledOrder, state.queueTrackIds]);

  const currentTrack = state.currentTrackId ? trackById.get(state.currentTrackId) ?? null : null;
  const currentDeviceTrack = state.currentTrackId
    ? deviceTrackById.get(state.currentTrackId) ?? null
    : null;
  const currentAlbum = currentTrack ? albumById.get(currentTrack.albumId) ?? null : null;
  const currentPositionIndex = state.currentTrackId
    ? activeQueue.indexOf(state.currentTrackId)
    : -1;

  const currentDisplayTrack: PlayerDisplayTrack | null = useMemo(() => {
    if (currentTrack) {
      const effectiveArtworkId = currentTrack.artworkId || currentAlbum?.artworkId;
      const fallbackEmbeddedUrl = !effectiveArtworkId
        ? resolvedArtMap[`file:${currentTrack.audioFileName}`]
        : undefined;
      return {
        id: currentTrack.id,
        title: currentTrack.title,
        artist: 'DIMENUVEL',
        albumTitle: currentAlbum?.title || appName,
        durationSec: currentTrack.durationSec,
        bitrateLabel: `${currentTrack.bitrateKbps} kbps MP3`,
        artworkId: effectiveArtworkId,
        artworkDataUrl: fallbackEmbeddedUrl,
        sourceTrack: currentTrack,
        isDeviceTrack: false,
      };
    }
    if (currentDeviceTrack) {
      const resolvedUrl = currentDeviceTrack.uri
        ? resolvedArtMap[`uri:${currentDeviceTrack.uri}`]
        : undefined;
      return {
        id: currentDeviceTrack.id,
        title: currentDeviceTrack.title,
        artist: currentDeviceTrack.artist,
        albumTitle: currentDeviceTrack.albumTitle,
        durationSec: currentDeviceTrack.durationSec,
        artworkDataUrl: currentDeviceTrack.artworkDataUrl || resolvedUrl,
        sourceDeviceTrack: currentDeviceTrack,
        isDeviceTrack: true,
      };
    }
    return null;
  }, [currentTrack, currentAlbum, currentDeviceTrack, appName, resolvedArtMap]);

  useEffect(() => {
    if (!isAndroidNative()) return;
    let cancelled = false;

    if (currentDeviceTrack && currentDeviceTrack.uri && !currentDeviceTrack.artworkDataUrl) {
      const cacheKey = `uri:${currentDeviceTrack.uri}`;
      if (!resolvedArtMap[cacheKey]) {
        void fetchNativeArtwork({ uri: currentDeviceTrack.uri, maxSize: 512 }, true).then((url) => {
          if (cancelled || !url) return;
          setResolvedArtMap((prev) => (prev[cacheKey] === url ? prev : { ...prev, [cacheKey]: url }));
          onDeviceArtworkResolvedRef.current?.(currentDeviceTrack.id, url);
        });
      }
    } else if (
      currentTrack &&
      !currentTrack.artworkId &&
      !currentAlbum?.artworkId &&
      currentTrack.audioFileName
    ) {
      const cacheKey = `file:${currentTrack.audioFileName}`;
      if (!resolvedArtMap[cacheKey]) {
        void fetchNativeArtwork({ audioFileName: currentTrack.audioFileName, maxSize: 512 }, true).then(
          (url) => {
            if (cancelled || !url) return;
            setResolvedArtMap((prev) => (prev[cacheKey] === url ? prev : { ...prev, [cacheKey]: url }));
          }
        );
      }
    }

    return () => {
      cancelled = true;
    };
  }, [currentDeviceTrack, currentTrack, currentAlbum, resolvedArtMap]);

  const loadWebAudioAnyTrack = useCallback(
    async (itemId: string, autoPlay: boolean) => {
      const audio = audioRef.current;
      if (!audio) return;

      const libraryTrack = tracksRef.current.find((t) => t.id === itemId);
      const devTrack = deviceTracksRef.current.find((dt) => dt.id === itemId);
      if (!libraryTrack && !devTrack) return;

      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }

      let url: string | null = null;
      if (libraryTrack) {
        url = await readAudioPlaybackUrl(libraryTrack.audioFileName);
      } else if (devTrack?.file) {
        url = URL.createObjectURL(devTrack.file);
      }

      const fallbackDuration = libraryTrack?.durationSec || devTrack?.durationSec || 0;
      const nextAlbumId = libraryTrack ? libraryTrack.albumId : null;

      if (!url) {
        setState((prev) => ({
          ...prev,
          currentTrackId: itemId,
          currentAlbumId: nextAlbumId,
          isPlaying: false,
          currentTimeSec: 0,
          durationSec: fallbackDuration,
        }));
        return;
      }

      activeObjectUrlRef.current = url;
      audio.src = url;
      audio.volume = stateRef.current.volume;
      applyWebAudioTuning(audio, eqSettingsRef.current.tuningHz);
      audio.load();
      applyWebAudioTuning(audio, eqSettingsRef.current.tuningHz);

      setState((prev) => ({
        ...prev,
        currentTrackId: itemId,
        currentAlbumId: nextAlbumId,
        currentTimeSec: 0,
        durationSec: fallbackDuration,
      }));

      // Update Web MediaSession metadata
      if ('mediaSession' in navigator) {
        if (libraryTrack) {
          const album = albumsRef.current.find((a) => a.id === libraryTrack.albumId);
          const artId = libraryTrack.artworkId || album?.artworkId;
          const artUrl = artId ? await readArtworkDataUrl(artId) : null;
          navigator.mediaSession.metadata = new MediaMetadata({
            title: libraryTrack.title,
            artist: 'DIMENUVEL',
            album: album?.title || appNameRef.current,
            artwork: artUrl ? [{ src: artUrl, sizes: '512x512', type: 'image/jpeg' }] : [],
          });
        } else if (devTrack) {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: devTrack.title,
            artist: devTrack.artist || appNameRef.current,
            album: devTrack.albumTitle || appNameRef.current,
            artwork: devTrack.artworkDataUrl
              ? [{ src: devTrack.artworkDataUrl, sizes: '512x512', type: 'image/jpeg' }]
              : [],
          });
        }
      }

      if (autoPlay) {
        try {
          await ensureWebEqualizerGraph();
          await audio.play();
          setState((prev) => ({ ...prev, isPlaying: true }));
        } catch {
          setState((prev) => ({ ...prev, isPlaying: false }));
        }
      }
    },
    [ensureWebEqualizerGraph]
  );

  const playQueue = useCallback(
    async (queueIds: string[], startTrackId: string, shuffleOverride?: boolean) => {
      const playableIds = queueIds.filter((id) => {
        const t = tracksRef.current.find((x) => x.id === id);
        return Boolean(t && !t.fileMissing);
      });
      if (playableIds.length === 0) return;

      const startId = playableIds.includes(startTrackId) ? startTrackId : playableIds[0];
      const useShuffle = shuffleOverride ?? stateRef.current.shuffle;

      let order = [...playableIds];
      if (useShuffle) {
        const rest = playableIds.filter((id) => id !== startId);
        for (let i = rest.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [rest[i], rest[j]] = [rest[j], rest[i]];
        }
        order = [startId, ...rest];
      }
      setShuffledOrder(useShuffle ? order : []);

      const firstTrack = tracksRef.current.find((t) => t.id === startId);
      if (!firstTrack) return;

      setState((prev) => ({
        ...prev,
        queueTrackIds: playableIds,
        currentTrackId: startId,
        currentAlbumId: firstTrack.albumId,
        shuffle: useShuffle,
      }));

      if (isAndroidNative()) {
        await MusakNative.ensureNotificationPermission().catch(() => undefined);
        const nativeItems = playableIds
          .map((id) => tracksRef.current.find((t) => t.id === id))
          .filter((t): t is Track => Boolean(t))
          .map((t) => {
            const alb = albumsRef.current.find((a) => a.id === t.albumId);
            return {
              trackId: t.id,
              albumId: t.albumId,
              title: t.title,
              albumTitle: alb?.title || appNameRef.current,
              artist: 'DIMENUVEL',
              audioFileName: t.audioFileName,
              artworkId: t.artworkId || alb?.artworkId,
              durationSec: t.durationSec,
            };
          });
        const startIdx = Math.max(0, nativeItems.findIndex((x) => x.trackId === startId));
        await MusakNative.setShuffle({ shuffle: useShuffle });
        await MusakNative.setEqualizer({
          enabled: eqSettingsRef.current.enabled,
          bands: eqSettingsRef.current.bands,
          tuningHz: eqSettingsRef.current.tuningHz,
        }).catch(() => undefined);
        await MusakNative.setPlaybackQueue({
          items: nativeItems,
          startIndex: startIdx,
          autoPlay: true,
        });
        return;
      }

      await loadWebAudioAnyTrack(firstTrack.id, true);
    },
    [loadWebAudioAnyTrack]
  );

  const playDeviceQueue = useCallback(
    async (queueIds: string[], startTrackId: string, shuffleOverride?: boolean) => {
      const playableIds = queueIds.filter((id) => {
        const dt = deviceTracksRef.current.find((x) => x.id === id);
        return Boolean(dt && (dt.uri || dt.file));
      });
      if (playableIds.length === 0) return;

      const startId = playableIds.includes(startTrackId) ? startTrackId : playableIds[0];
      const useShuffle = shuffleOverride ?? stateRef.current.shuffle;

      let order = [...playableIds];
      if (useShuffle) {
        const rest = playableIds.filter((id) => id !== startId);
        for (let i = rest.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [rest[i], rest[j]] = [rest[j], rest[i]];
        }
        order = [startId, ...rest];
      }
      setShuffledOrder(useShuffle ? order : []);

      const firstTrack = deviceTracksRef.current.find((t) => t.id === startId);
      if (!firstTrack) return;

      setState((prev) => ({
        ...prev,
        queueTrackIds: playableIds,
        currentTrackId: startId,
        currentAlbumId: null,
        shuffle: useShuffle,
      }));

      if (isAndroidNative()) {
        await MusakNative.ensureNotificationPermission().catch(() => undefined);
        const nativeItems = playableIds
          .map((id) => deviceTracksRef.current.find((t) => t.id === id))
          .filter((t): t is DeviceTrack => Boolean(t && t.uri))
          .map((t) => ({
            trackId: t.id,
            albumId: '',
            title: t.title,
            albumTitle: t.albumTitle || appNameRef.current,
            artist: t.artist || appNameRef.current,
            audioFileName: '',
            sourceUri: t.uri,
            durationSec: t.durationSec,
          }));
        const startIdx = Math.max(0, nativeItems.findIndex((x) => x.trackId === startId));
        await MusakNative.setShuffle({ shuffle: useShuffle });
        await MusakNative.setEqualizer({
          enabled: eqSettingsRef.current.enabled,
          bands: eqSettingsRef.current.bands,
          tuningHz: eqSettingsRef.current.tuningHz,
        }).catch(() => undefined);
        await MusakNative.setPlaybackQueue({
          items: nativeItems,
          startIndex: startIdx,
          autoPlay: true,
        });
        return;
      }

      await loadWebAudioAnyTrack(firstTrack.id, true);
    },
    [loadWebAudioAnyTrack]
  );

  const togglePlayPause = useCallback(async () => {
    if (!stateRef.current.currentTrackId) return;
    if (isAndroidNative()) {
      if (stateRef.current.isPlaying) {
        await MusakNative.pause();
      } else {
        await MusakNative.play();
      }
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      await ensureWebEqualizerGraph();
      await audio.play().catch(() => undefined);
    } else {
      audio.pause();
    }
  }, [ensureWebEqualizerGraph]);

  const stop = useCallback(async () => {
    setShuffledOrder([]);
    if (isAndroidNative()) {
      await MusakNative.stop().catch(() => undefined);
    } else {
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }
      if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = null;
      }
    }
    setState((prev) => ({
      ...prev,
      currentTrackId: null,
      currentAlbumId: null,
      queueTrackIds: [],
      isPlaying: false,
      currentTimeSec: 0,
      durationSec: 0,
    }));
  }, []);

  const seekTo = useCallback(async (positionSec: number) => {
    const clamped = Math.max(0, positionSec);
    if (isAndroidNative()) {
      await MusakNative.seekTo({ positionSec: clamped });
      setState((prev) => ({ ...prev, currentTimeSec: clamped }));
      return;
    }
    const audio = audioRef.current;
    if (audio && Number.isFinite(audio.duration)) {
      audio.currentTime = Math.min(clamped, audio.duration);
      setState((prev) => ({ ...prev, currentTimeSec: audio.currentTime }));
    }
  }, []);

  const next = useCallback(async () => {
    if (isAndroidNative()) {
      await MusakNative.next();
      return;
    }
    const cur = stateRef.current;
    const queue = cur.shuffle && shuffledOrderRef.current.length > 0
      ? shuffledOrderRef.current
      : cur.queueTrackIds;
    if (queue.length === 0 || !cur.currentTrackId) return;

    const idx = queue.indexOf(cur.currentTrackId);
    if (idx === -1) return;

    let nextIdx = idx + 1;
    if (nextIdx >= queue.length) {
      if (cur.repeatMode === 'all') {
        nextIdx = 0;
      } else {
        await stop();
        return;
      }
    }

    const nextId = queue[nextIdx];
    if (nextId) {
      await loadWebAudioAnyTrack(nextId, true);
    }
  }, [loadWebAudioAnyTrack, stop]);

  const previous = useCallback(async () => {
    if (isAndroidNative()) {
      await MusakNative.previous();
      return;
    }
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setState((prev) => ({ ...prev, currentTimeSec: 0 }));
      return;
    }
    const cur = stateRef.current;
    const queue = cur.shuffle && shuffledOrderRef.current.length > 0
      ? shuffledOrderRef.current
      : cur.queueTrackIds;
    if (queue.length === 0 || !cur.currentTrackId) return;

    const idx = queue.indexOf(cur.currentTrackId);
    const prevIdx = idx > 0 ? idx - 1 : cur.repeatMode === 'all' ? queue.length - 1 : 0;
    const prevId = queue[prevIdx];
    if (prevId) {
      await loadWebAudioAnyTrack(prevId, true);
    }
  }, [loadWebAudioAnyTrack]);

  const setVolume = useCallback(async (volume: number) => {
    const clamped = Math.max(0, Math.min(1, volume));
    setState((prev) => ({ ...prev, volume: clamped }));
    if (isAndroidNative()) {
      await MusakNative.setVolume({ volume: clamped });
      return;
    }
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
  }, []);

  const toggleShuffle = useCallback(async () => {
    const nextShuffle = !stateRef.current.shuffle;
    const queue = stateRef.current.queueTrackIds;
    const curId = stateRef.current.currentTrackId;

    if (nextShuffle && queue.length > 0) {
      const rest = queue.filter((id) => id !== curId);
      for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rest[i], rest[j]] = [rest[j], rest[i]];
      }
      setShuffledOrder(curId ? [curId, ...rest] : rest);
    } else {
      setShuffledOrder([]);
    }

    setState((prev) => ({ ...prev, shuffle: nextShuffle }));
    if (isAndroidNative()) {
      await MusakNative.setShuffle({ shuffle: nextShuffle });
    }
  }, []);

  const cycleRepeatMode = useCallback(async () => {
    const order: RepeatMode[] = ['off', 'all', 'one'];
    const current = stateRef.current.repeatMode;
    const nextMode = order[(order.indexOf(current) + 1) % order.length];
    setState((prev) => ({ ...prev, repeatMode: nextMode }));
    if (isAndroidNative()) {
      await MusakNative.setRepeatMode({ repeatMode: nextMode });
    }
  }, []);

  const stopIfTrackRemoved = useCallback(async (removedTrackIds: Set<string>) => {
    if (stateRef.current.currentTrackId && removedTrackIds.has(stateRef.current.currentTrackId)) {
      await stop();
    } else {
      setState((prev) => ({
        ...prev,
        queueTrackIds: prev.queueTrackIds.filter((id) => !removedTrackIds.has(id)),
      }));
    }
  }, [stop]);

  // Setup Web Audio + MediaSession listeners OR Android Native playbackStateChanged listener
  useEffect(() => {
    if (isAndroidNative()) {
      let active = true;
      let removeListener: (() => Promise<void>) | null = null;
      let pollTimer: number | null = null;

      MusakNative.getPlaybackState()
        .then((nativeState) => {
          if (!active) return;
          setState((prev) => ({
            ...prev,
            currentTrackId: nativeState.currentTrackId ?? prev.currentTrackId,
            isPlaying: nativeState.isPlaying,
            currentTimeSec: nativeState.currentTimeSec,
            durationSec: nativeState.durationSec || prev.durationSec,
            volume: nativeState.volume,
            shuffle: nativeState.shuffle,
            repeatMode: nativeState.repeatMode,
          }));
        })
        .catch(() => undefined);

      MusakNative.addListener('playbackStateChanged', (nativeState) => {
        if (!active) return;
        const matched = nativeState.currentTrackId
          ? tracksRef.current.find((t) => t.id === nativeState.currentTrackId)
          : undefined;
        const matchedDevice = nativeState.currentTrackId
          ? deviceTracksRef.current.find((dt) => dt.id === nativeState.currentTrackId)
          : undefined;
        setState((prev) => ({
          ...prev,
          currentTrackId: nativeState.currentTrackId,
          currentAlbumId: nativeState.currentTrackId
            ? (matched ? matched.albumId : matchedDevice ? null : prev.currentAlbumId)
            : null,
          isPlaying: nativeState.isPlaying,
          currentTimeSec: nativeState.currentTimeSec,
          durationSec: nativeState.currentTrackId
            ? (nativeState.durationSec || matched?.durationSec || matchedDevice?.durationSec || prev.durationSec)
            : 0,
          volume: nativeState.volume,
          shuffle: nativeState.shuffle,
          repeatMode: nativeState.repeatMode,
        }));
      }).then((handle) => {
        removeListener = () => handle.remove();
      });

      pollTimer = window.setInterval(() => {
        if (stateRef.current.isPlaying) {
          MusakNative.getPlaybackState()
            .then((ns) => {
              if (!active) return;
              setState((prev) => ({
                ...prev,
                currentTimeSec: ns.currentTimeSec,
                durationSec: ns.durationSec || prev.durationSec,
                isPlaying: ns.isPlaying,
              }));
            })
            .catch(() => undefined);
        }
      }, 500);

      return () => {
        active = false;
        if (pollTimer !== null) clearInterval(pollTimer);
        if (removeListener) void removeListener();
      };
    }

    const audio = new Audio();
    audio.preload = 'metadata';
    audioRef.current = audio;

    const onTimeUpdate = () => {
      setState((prev) => ({
        ...prev,
        currentTimeSec: audio.currentTime || 0,
        durationSec:
          Number.isFinite(audio.duration) && audio.duration > 0
            ? audio.duration
            : prev.durationSec,
      }));
    };
    const onLoadedMetadata = () => {
      applyWebAudioTuning(audio, eqSettingsRef.current.tuningHz);
      onTimeUpdate();
    };
    const onPlay = () => {
      if (audioCtxRef.current?.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => undefined);
      }
      applyWebAudioTuning(audio, eqSettingsRef.current.tuningHz);
      setState((prev) => ({ ...prev, isPlaying: true }));
    };
    const onPause = () => setState((prev) => ({ ...prev, isPlaying: false }));
    const onEnded = () => {
      if (stateRef.current.repeatMode === 'one') {
        audio.currentTime = 0;
        void audio.play().catch(() => undefined);
        return;
      }
      void next();
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);

    if ('mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('play', () => {
        void togglePlayPause();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        void togglePlayPause();
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => {
        void previous();
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        void next();
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          void seekTo(details.seekTime);
        }
      });
    }

    return () => {
      audio.pause();
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => undefined);
        audioCtxRef.current = null;
        eqFiltersRef.current = [];
        eqSourceRef.current = null;
      }
    };
  }, [next, previous, seekTo, togglePlayPause]);

  // Sync Equalizer & 432Hz/440Hz tuning settings to active Web Audio or Android ExoPlayer
  useEffect(() => {
    if (isAndroidNative()) {
      void MusakNative.setEqualizer({
        enabled: equalizer.enabled,
        bands: equalizer.bands,
        tuningHz: equalizer.tuningHz,
      }).catch(() => undefined);
      return;
    }
    eqFiltersRef.current.forEach((filter, idx) => {
      filter.gain.value = equalizer.enabled ? (equalizer.bands[idx] ?? 0) : 0;
    });
    if (audioRef.current) {
      applyWebAudioTuning(audioRef.current, equalizer.tuningHz);
    }
  }, [equalizer]);

  const invalidateDeviceArtwork = useCallback((uri: string) => {
    if (!uri) return;
    setResolvedArtMap((prev) => {
      const key = `uri:${uri}`;
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  return {
    state,
    activeQueue,
    currentTrack,
    currentAlbum,
    currentDisplayTrack,
    currentPositionIndex,
    playQueue,
    playDeviceQueue,
    togglePlayPause,
    stop,
    seekTo,
    next,
    previous,
    setVolume,
    toggleShuffle,
    cycleRepeatMode,
    stopIfTrackRemoved,
    invalidateDeviceArtwork,
  };
}
