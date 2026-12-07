import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Disc3,
  Library,
  Moon,
  Music,
  Plus,
  Settings,
  Sun,
} from 'lucide-react';
import { MusakLogo } from './components/MusakLogo';
import { detectDefaultLanguage, translations } from './i18n/translations';
import type {
  Album,
  DeviceTrack,
  EqualizerSettings,
  Language,
  ThemeMode,
  Track,
} from './types/musak';
import {
  deleteAlbumAndTracks,
  deleteTrackRecordAndFiles,
  getAllAlbums,
  getAllTracks,
  loadEqualizerPreference,
  loadLanguagePreference,
  loadThemePreference,
  saveAlbum,
  saveEqualizerPreference,
  saveLanguagePreference,
  saveThemePreference,
  saveTrack,
  saveTracksBatch,
  verifyTracksIntegrity,
} from './lib/storage';
import { DEFAULT_EQUALIZER_SETTINGS } from './lib/equalizer';
import { useMusakPlayer } from './hooks/useMusakPlayer';
import { ArtworkBox } from './components/ArtworkBox';
import { AlbumFormModal } from './components/AlbumFormModal';
import { TrackFormModal } from './components/TrackFormModal';
import { AlbumDetailView } from './components/AlbumDetailView';
import { LyricsModal } from './components/LyricsModal';
import { FullPlayerModal, MiniPlayerBar } from './components/NowPlayingView';
import { ExportView } from './components/ExportView';
import { ImportView } from './components/ImportView';
import { EqualizerModal, EqualizerView } from './components/EqualizerView';
import { SettingsView } from './components/SettingsView';
import { DeviceMusicView } from './components/DeviceMusicView';
import { ConfirmDialog } from './components/ConfirmDialog';
import { parseId3v2Tags } from './lib/id3';
import { isAndroidNative, MusakNative } from './lib/nativeBridge';

type ActiveTab = 'library' | 'settings';
type LibraryMode = 'albums' | 'device';

async function readWebAudioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const audio = document.createElement('audio');
    const url = URL.createObjectURL(file);
    const cleanup = () => {
      audio.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve(0);
    }, 2500);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
      cleanup();
      resolve(dur);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(0);
    };
    audio.src = url;
  });
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [language, setLanguage] = useState<Language>(() => detectDefaultLanguage());
  const [theme, setTheme] = useState<ThemeMode>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  );

  const [albums, setAlbums] = useState<Album[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>('library');
  const [libraryMode, setLibraryMode] = useState<LibraryMode>('albums');
  const [settingsSubView, setSettingsSubView] = useState<'main' | 'export' | 'import' | 'equalizer'>('main');
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [equalizer, setEqualizer] = useState<EqualizerSettings>(() => ({
    ...DEFAULT_EQUALIZER_SETTINGS,
    bands: [...DEFAULT_EQUALIZER_SETTINGS.bands],
  }));

  // Device Music State (standalone player without creating albums)
  const [deviceTracks, setDeviceTracks] = useState<DeviceTrack[]>([]);
  const [deviceScanning, setDeviceScanning] = useState(false);
  const [devicePermissionGranted, setDevicePermissionGranted] = useState<boolean | null>(null);
  const [deviceScanError, setDeviceScanError] = useState<string | null>(null);
  const deviceArtworkUrlsRef = useRef<string[]>([]);

  // Modals
  const [albumModalOpen, setAlbumModalOpen] = useState(false);
  const [editingAlbum, setEditingAlbum] = useState<Album | null>(null);

  const [trackModalOpen, setTrackModalOpen] = useState(false);
  const [editingTrack, setEditingTrack] = useState<Track | null>(null);

  const [lyricsTrack, setLyricsTrack] = useState<Track | null>(null);
  const [equalizerModalOpen, setEqualizerModalOpen] = useState(false);
  const [playerExpanded, setPlayerExpanded] = useState(false);

  const [confirmAlbumDelete, setConfirmAlbumDelete] = useState<Album | null>(null);
  const [confirmTrackDelete, setConfirmTrackDelete] = useState<Track | null>(null);
  const [verifyingIntegrity, setVerifyingIntegrity] = useState(false);
  const [notificationsGranted, setNotificationsGranted] = useState(true);

  const t = translations[language];

  const applyThemeClass = useCallback((mode: ThemeMode) => {
    if (mode === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    async function init() {
      const [prefLang, prefTheme, prefEq, loadedAlbums, loadedTracks] = await Promise.all([
        loadLanguagePreference(),
        loadThemePreference(),
        loadEqualizerPreference(),
        getAllAlbums(),
        getAllTracks(),
      ]);
      const verifiedTracks = await verifyTracksIntegrity(loadedTracks);
      if (!mounted) return;
      setLanguage(prefLang);
      setTheme(prefTheme);
      setEqualizer(prefEq);
      applyThemeClass(prefTheme);
      setAlbums(loadedAlbums);
      setTracks(verifiedTracks);
      setReady(true);

      if (isAndroidNative()) {
        MusakNative.ensureNotificationPermission()
          .then((res) => {
            if (mounted) setNotificationsGranted(res.granted);
          })
          .catch(() => undefined);
        MusakNative.checkDeviceAudioPermission()
          .then((res) => {
            if (mounted) setDevicePermissionGranted(res.granted);
          })
          .catch(() => undefined);
      }
    }
    void init();
    return () => {
      mounted = false;
      for (const u of deviceArtworkUrlsRef.current) {
        URL.revokeObjectURL(u);
      }
      deviceArtworkUrlsRef.current = [];
    };
  }, [applyThemeClass]);

  const handleLanguageChange = async (nextLang: Language) => {
    setLanguage(nextLang);
    await saveLanguagePreference(nextLang);
  };

  const handleThemeChange = async (nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    applyThemeClass(nextTheme);
    await saveThemePreference(nextTheme);
  };

  const handleEqualizerChange = useCallback(async (nextEq: EqualizerSettings) => {
    setEqualizer(nextEq);
    await saveEqualizerPreference(nextEq);
  }, []);

  const player = useMusakPlayer(albums, tracks, equalizer, deviceTracks);

  useEffect(() => {
    if (!player.currentDisplayTrack && playerExpanded) {
      setPlayerExpanded(false);
    }
  }, [player.currentDisplayTrack, playerExpanded]);

  const selectedAlbum = useMemo(
    () => albums.find((a) => a.id === selectedAlbumId) ?? null,
    [albums, selectedAlbumId]
  );

  const selectedAlbumTracks = useMemo(() => {
    if (!selectedAlbum) return [];
    return tracks
      .filter((tr) => tr.albumId === selectedAlbum.id)
      .sort((a, b) => a.trackNumber - b.trackNumber || a.createdAt - b.createdAt);
  }, [tracks, selectedAlbum]);

  const nextDefaultTrackNumber = useMemo(() => {
    if (selectedAlbumTracks.length === 0) return 1;
    const maxNum = selectedAlbumTracks.reduce((m, tr) => Math.max(m, tr.trackNumber), 0);
    return maxNum + 1;
  }, [selectedAlbumTracks]);

  const missingFilesCount = useMemo(
    () => tracks.filter((tr) => tr.fileMissing).length,
    [tracks]
  );

  const handleSaveAlbum = async (saved: Album) => {
    await saveAlbum(saved);
    setAlbums((prev) => {
      const exists = prev.some((a) => a.id === saved.id);
      if (exists) {
        return prev.map((a) => (a.id === saved.id ? saved : a));
      }
      return [...prev, saved];
    });
  };

  const handleDeleteAlbumConfirmed = async () => {
    const target = confirmAlbumDelete;
    if (!target) return;
    setConfirmAlbumDelete(null);

    const albumTracks = tracks.filter((tr) => tr.albumId === target.id);
    await player.stopIfTrackRemoved(new Set(albumTracks.map((tr) => tr.id)));
    await deleteAlbumAndTracks(target, albumTracks);

    setAlbums((prev) => prev.filter((a) => a.id !== target.id));
    setTracks((prev) => prev.filter((tr) => tr.albumId !== target.id));
    if (selectedAlbumId === target.id) {
      setSelectedAlbumId(null);
    }
  };

  const handleSaveTrack = async (saved: Track) => {
    await saveTrack(saved);
    setTracks((prev) => {
      const exists = prev.some((tr) => tr.id === saved.id);
      const next = exists
        ? prev.map((tr) => (tr.id === saved.id ? saved : tr))
        : [...prev, saved];
      return next.sort((a, b) => a.trackNumber - b.trackNumber || a.createdAt - b.createdAt);
    });
  };

  const handleDeleteTrackConfirmed = async () => {
    const target = confirmTrackDelete;
    if (!target) return;
    setConfirmTrackDelete(null);

    await player.stopIfTrackRemoved(new Set([target.id]));
    await deleteTrackRecordAndFiles(target);
    setTracks((prev) => prev.filter((tr) => tr.id !== target.id));
  };

  const handleMoveTrack = async (trackId: string, direction: 'up' | 'down') => {
    if (!selectedAlbum) return;
    const ordered = [...selectedAlbumTracks];
    const index = ordered.findIndex((tr) => tr.id === trackId);
    if (index === -1) return;
    const swapIndex = direction === 'up' ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= ordered.length) return;

    const reordered = [...ordered];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(swapIndex, 0, moved);

    const now = Date.now();
    const updatedAlbumTracks = reordered.map((tr, idx) => ({
      ...tr,
      trackNumber: idx + 1,
      updatedAt: now,
    }));

    await saveTracksBatch(updatedAlbumTracks);
    const updatedMap = new Map(updatedAlbumTracks.map((tr) => [tr.id, tr]));
    setTracks((prev) =>
      prev
        .map((tr) => updatedMap.get(tr.id) ?? tr)
        .sort((a, b) => a.trackNumber - b.trackNumber || a.createdAt - b.createdAt)
    );
  };

  const handleVerifyIntegrity = async () => {
    setVerifyingIntegrity(true);
    try {
      const verified = await verifyTracksIntegrity(tracks);
      setTracks(verified);
    } finally {
      setVerifyingIntegrity(false);
    }
  };

  const refreshLibrary = useCallback(async () => {
    const [loadedAlbums, loadedTracks] = await Promise.all([
      getAllAlbums(),
      getAllTracks(),
    ]);
    const verifiedTracks = await verifyTracksIntegrity(loadedTracks);
    setAlbums(loadedAlbums);
    setTracks(verifiedTracks);
  }, []);

  const handleRequestNotifications = async () => {
    if (!isAndroidNative()) return;
    const res = await MusakNative.ensureNotificationPermission().catch(() => ({
      granted: false,
    }));
    setNotificationsGranted(res.granted);
  };

  const handleScanDeviceAudio = useCallback(async () => {
    if (!isAndroidNative()) return;
    setDeviceScanError(null);
    setDeviceScanning(true);
    try {
      const res = await MusakNative.scanDeviceAudio();
      setDevicePermissionGranted(res.granted);
      if (res.granted) {
        setDeviceTracks((prev) => {
          const pickedDocs = prev.filter((item) => item.id.startsWith('dev_doc_'));
          const scanned: DeviceTrack[] = res.tracks.map((item) => ({
            id: item.id,
            title: item.title,
            artist: item.artist,
            albumTitle: item.albumTitle,
            durationSec: item.durationSec,
            uri: item.uri,
            fileName: item.fileName,
          }));
          const seenUris = new Set(scanned.map((s) => s.uri));
          const extra = pickedDocs.filter((p) => !p.uri || !seenUris.has(p.uri));
          return [...scanned, ...extra];
        });
      }
    } catch (err) {
      setDeviceScanError(err instanceof Error ? err.message : 'Scan failed');
    } finally {
      setDeviceScanning(false);
    }
  }, []);

  const handlePickDeviceAudioFiles = useCallback(async () => {
    if (!isAndroidNative()) return;
    setDeviceScanError(null);
    try {
      const res = await MusakNative.pickMultipleAudioFiles();
      if (res.tracks.length > 0) {
        setDeviceTracks((prev) => {
          const seenUris = new Set(prev.map((x) => x.uri).filter(Boolean));
          const added: DeviceTrack[] = [];
          for (const item of res.tracks) {
            if (seenUris.has(item.uri)) continue;
            seenUris.add(item.uri);
            added.push({
              id: item.id,
              title: item.title,
              artist: item.artist,
              albumTitle: item.albumTitle,
              durationSec: item.durationSec,
              uri: item.uri,
              fileName: item.fileName,
            });
          }
          return [...prev, ...added];
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.toLowerCase().includes('cancel')) {
        setDeviceScanError(msg || 'Selection failed');
      }
    }
  }, []);

  const handleWebDeviceFilesSelected = useCallback(async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setDeviceScanError(null);
    setDeviceScanning(true);
    try {
      const audioFiles = Array.from(fileList).filter((file) => {
        const lower = file.name.toLowerCase();
        return (
          file.type.startsWith('audio/') ||
          /\.(mp3|m4a|wav|aac|flac|ogg|opus)$/i.test(lower)
        );
      });

      const parsedTracks: DeviceTrack[] = [];
      for (const file of audioFiles) {
        let title = file.name.replace(/\.[^/.]+$/, '');
        let artist = '';
        let albumTitle = '';
        let artworkDataUrl: string | undefined;

        if (file.name.toLowerCase().endsWith('.mp3')) {
          try {
            const headBuf = await file.slice(0, 512 * 1024).arrayBuffer();
            const tags = parseId3v2Tags(new Uint8Array(headBuf));
            if (tags.title) title = tags.title;
            if (tags.artist) artist = tags.artist;
            if (tags.album) albumTitle = tags.album;
            if (tags.coverArtBytes && tags.coverArtBytes.length > 0) {
              const artBlob = new Blob([tags.coverArtBytes.slice().buffer], {
                type: tags.coverMime || 'image/jpeg',
              });
              const objUrl = URL.createObjectURL(artBlob);
              deviceArtworkUrlsRef.current.push(objUrl);
              artworkDataUrl = objUrl;
            }
          } catch {
            // Fall back to filename
          }
        }

        const durationSec = await readWebAudioDuration(file);
        parsedTracks.push({
          id: `dev_web_${file.name}_${file.size}_${crypto.randomUUID().slice(0, 6)}`,
          title,
          artist,
          albumTitle,
          durationSec,
          file,
          artworkDataUrl,
          fileName: file.name,
        });
      }

      if (parsedTracks.length > 0) {
        setDeviceTracks((prev) => {
          const existingKeys = new Set(prev.map((x) => `${x.fileName}:${x.file?.size ?? 0}`));
          const unique = parsedTracks.filter(
            (nt) => !existingKeys.has(`${nt.fileName}:${nt.file?.size ?? 0}`)
          );
          return [...prev, ...unique].sort((a, b) => a.title.localeCompare(b.title));
        });
      }
    } finally {
      setDeviceScanning(false);
    }
  }, []);

  useEffect(() => {
    if (
      activeTab === 'library' &&
      libraryMode === 'device' &&
      isAndroidNative() &&
      devicePermissionGranted === true &&
      deviceTracks.length === 0 &&
      !deviceScanning
    ) {
      void handleScanDeviceAudio();
    }
  }, [
    activeTab,
    libraryMode,
    devicePermissionGranted,
    deviceTracks.length,
    deviceScanning,
    handleScanDeviceAudio,
  ]);

  const lyricsAlbum = useMemo(
    () => (lyricsTrack ? albums.find((a) => a.id === lyricsTrack.albumId) ?? null : null),
    [lyricsTrack, albums]
  );

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] dark:bg-[#0D0F12]" />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] dark:bg-[#0D0F12] text-[#111318] dark:text-[#F2F4F7]">
      {/* Compact Top App Bar */}
      <header className="sticky top-0 z-30 pt-safe bg-white/90 dark:bg-[#14171C]/90 backdrop-blur-md border-b border-black/8 dark:border-white/8">
        <div className="max-w-5xl mx-auto px-4 h-13 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              setActiveTab('library');
              setSettingsSubView('main');
              setSelectedAlbumId(null);
            }}
            className="flex items-center gap-2.5 min-h-[44px] text-left shrink-0"
          >
            <MusakLogo size={26} />
            <span className="text-base font-semibold tracking-tight whitespace-nowrap">
              {t.appName}
            </span>
          </button>

          {/* Desktop Inline Tabs */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => {
                setActiveTab('library');
                setSettingsSubView('main');
                setSelectedAlbumId(null);
              }}
              className={`min-h-[44px] px-1 transition-colors whitespace-nowrap ${
                activeTab === 'library'
                  ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                  : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111318] dark:hover:text-[#F2F4F7]'
              }`}
            >
              {t.navLibrary}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('settings');
                setSettingsSubView('main');
              }}
              className={`min-h-[44px] px-1 transition-colors whitespace-nowrap ${
                activeTab === 'settings'
                  ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                  : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111318] dark:hover:text-[#F2F4F7]'
              }`}
            >
              {t.navSettings}
            </button>
          </nav>

          {/* Language & Theme Selectors (Always Accessible) */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div
              className="flex items-center rounded-lg bg-black/5 dark:bg-white/6 p-0.5"
              role="group"
              aria-label={t.languageLabel}
            >
              <button
                type="button"
                onClick={() => void handleLanguageChange('pt-BR')}
                className={`min-h-[36px] px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  language === 'pt-BR'
                    ? 'bg-white dark:bg-[#222630] text-[#111318] dark:text-[#F2F4F7] shadow-xs'
                    : 'text-[#6B7280] dark:text-[#9CA3AF]'
                }`}
              >
                PT-BR
              </button>
              <button
                type="button"
                onClick={() => void handleLanguageChange('en')}
                className={`min-h-[36px] px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  language === 'en'
                    ? 'bg-white dark:bg-[#222630] text-[#111318] dark:text-[#F2F4F7] shadow-xs'
                    : 'text-[#6B7280] dark:text-[#9CA3AF]'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleThemeChange(theme === 'dark' ? 'light' : 'dark')}
              aria-label={theme === 'dark' ? t.themeLight : t.themeDark}
              title={theme === 'dark' ? t.themeLight : t.themeDark}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`flex-1 w-full max-w-5xl mx-auto px-4 py-6 ${
          player.currentDisplayTrack ? 'pb-40 md:pb-24' : 'pb-24 md:pb-12'
        }`}
      >
        {activeTab === 'library' && (
          <>
            {selectedAlbum ? (
              <AlbumDetailView
                album={selectedAlbum}
                tracks={selectedAlbumTracks}
                activeTrackId={player.state.currentTrackId}
                isPlaying={player.state.isPlaying}
                t={t}
                onBack={() => setSelectedAlbumId(null)}
                onEditAlbum={(alb) => {
                  setEditingAlbum(alb);
                  setAlbumModalOpen(true);
                }}
                onDeleteAlbum={(alb) => setConfirmAlbumDelete(alb)}
                onAddTrack={() => {
                  setEditingTrack(null);
                  setTrackModalOpen(true);
                }}
                onEditTrack={(tr) => {
                  setEditingTrack(tr);
                  setTrackModalOpen(true);
                }}
                onDeleteTrack={(tr) => setConfirmTrackDelete(tr)}
                onMoveTrack={(trId, dir) => void handleMoveTrack(trId, dir)}
                onPlayTrack={(tr) =>
                  void player.playQueue(
                    selectedAlbumTracks.map((x) => x.id),
                    tr.id
                  )
                }
                onPlayAlbum={(shuffle) => {
                  const first = selectedAlbumTracks.find((x) => !x.fileMissing);
                  if (first) {
                    void player.playQueue(
                      selectedAlbumTracks.map((x) => x.id),
                      first.id,
                      shuffle
                    );
                  }
                }}
                onOpenLyrics={(tr) => setLyricsTrack(tr)}
              />
            ) : (
              <div className="space-y-6">
                {/* Main Page Mode Switcher: Albums (DIMENUVEL) vs Device Songs */}
                <div
                  className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/5 dark:bg-white/6 max-w-md"
                  role="tablist"
                  aria-label={t.navLibrary}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={libraryMode === 'albums'}
                    onClick={() => setLibraryMode('albums')}
                    className={`min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                      libraryMode === 'albums'
                        ? 'bg-white dark:bg-[#16191F] text-[#111318] dark:text-[#F2F4F7] shadow-xs'
                        : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111318] dark:hover:text-[#F2F4F7]'
                    }`}
                  >
                    <Disc3 size={16} className="shrink-0" />
                    <span>{t.libraryModeAlbums}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={libraryMode === 'device'}
                    onClick={() => setLibraryMode('device')}
                    className={`min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                      libraryMode === 'device'
                        ? 'bg-white dark:bg-[#16191F] text-[#111318] dark:text-[#F2F4F7] shadow-xs'
                        : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111318] dark:hover:text-[#F2F4F7]'
                    }`}
                  >
                    <Music size={16} className="shrink-0" />
                    <span>{t.libraryModeDevice}</span>
                  </button>
                </div>

                {libraryMode === 'device' ? (
                  <DeviceMusicView
                    deviceTracks={deviceTracks}
                    scanning={deviceScanning}
                    permissionGranted={devicePermissionGranted}
                    activeTrackId={player.state.currentTrackId}
                    isPlaying={player.state.isPlaying}
                    errorMsg={deviceScanError}
                    t={t}
                    onScanDevice={() => void handleScanDeviceAudio()}
                    onPickDeviceFiles={() => void handlePickDeviceAudioFiles()}
                    onWebFilesSelected={(files) => void handleWebDeviceFilesSelected(files)}
                    onPlayTrack={(tr, list) =>
                      void player.playDeviceQueue(
                        list.map((x) => x.id),
                        tr.id
                      )
                    }
                    onPlayAll={(list, shuffle) => {
                      if (list.length > 0) {
                        void player.playDeviceQueue(
                          list.map((x) => x.id),
                          list[0].id,
                          shuffle
                        );
                      }
                    }}
                  />
                ) : albums.length === 0 ? (
                  /* Clean, empty first-launch screen */
                  <div className="min-h-[52vh] flex flex-col items-center justify-center text-center px-4">
                    <div className="max-w-md space-y-4">
                      <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">
                        {t.emptyLibraryTitle}
                      </h1>
                      <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF] leading-relaxed">
                        {t.emptyLibraryBody}
                      </p>
                      <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAlbum(null);
                            setAlbumModalOpen(true);
                          }}
                          className="min-h-[48px] px-6 py-3 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors"
                        >
                          <Plus size={18} />
                          <span>{t.createAlbum}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setLibraryMode('device')}
                          className="min-h-[48px] px-5 py-3 rounded-xl border border-black/12 dark:border-white/12 text-sm font-medium inline-flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                        >
                          <Music size={18} />
                          <span>{t.browseDeviceSongs}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Album Library Grid */
                  <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">
                      {t.artistLabel}
                    </h1>
                    <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] font-mono-tabular mt-0.5">
                      {t.albumsCount(albums.length)} · {t.tracksCount(tracks.length)}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingAlbum(null);
                      setAlbumModalOpen(true);
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium flex items-center gap-2 transition-colors shrink-0"
                  >
                    <Plus size={18} />
                    <span>{t.createAlbum}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {albums.map((album) => {
                    const albumTrackCount = tracks.filter(
                      (tr) => tr.albumId === album.id
                    ).length;
                    const meta = [
                      album.releaseYear,
                      album.genre,
                      t.tracksCount(albumTrackCount),
                    ]
                      .filter(Boolean)
                      .join(' · ');

                    return (
                      <button
                        key={album.id}
                        type="button"
                        onClick={() => setSelectedAlbumId(album.id)}
                        className="group text-left p-4 rounded-2xl bg-white dark:bg-[#16191F] border border-black/8 dark:border-white/8 hover:border-black/20 dark:hover:border-white/20 transition-colors flex items-start sm:flex-col sm:items-stretch gap-4"
                      >
                        <ArtworkBox
                          artworkId={album.artworkId}
                          alt={album.title}
                          className="w-20 h-20 sm:w-full sm:aspect-square sm:h-auto rounded-xl"
                          iconSize={32}
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <h2 className="text-base font-semibold tracking-tight break-words leading-snug">
                            {album.title}
                          </h2>
                          <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] break-words leading-snug">
                            {meta}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
                )}
              </div>
            )}
          </>
        )}

        {activeTab === 'settings' && (
          <>
            {settingsSubView === 'export' ? (
              <ExportView
                albums={albums}
                tracks={tracks}
                t={t}
                onBack={() => setSettingsSubView('main')}
              />
            ) : settingsSubView === 'import' ? (
              <ImportView
                albums={albums}
                tracks={tracks}
                t={t}
                onBack={() => setSettingsSubView('main')}
                onImportCompleted={refreshLibrary}
              />
            ) : settingsSubView === 'equalizer' ? (
              <EqualizerView
                equalizer={equalizer}
                t={t}
                onChange={(next) => void handleEqualizerChange(next)}
                onBack={() => setSettingsSubView('main')}
              />
            ) : (
              <SettingsView
                language={language}
                theme={theme}
                missingFilesCount={missingFilesCount}
                verifyingIntegrity={verifyingIntegrity}
                notificationsGranted={notificationsGranted}
                equalizer={equalizer}
                t={t}
                onChangeLanguage={(lang) => void handleLanguageChange(lang)}
                onChangeTheme={(mode) => void handleThemeChange(mode)}
                onVerifyIntegrity={() => void handleVerifyIntegrity()}
                onOpenEqualizer={() => setSettingsSubView('equalizer')}
                onOpenImport={() => setSettingsSubView('import')}
                onOpenExport={() => setSettingsSubView('export')}
                onRequestNotifications={() => void handleRequestNotifications()}
              />
            )}

            {/* Quiet Minimal Footer (Settings only) */}
            <footer className="mt-10 pt-5 border-t border-black/8 dark:border-white/8 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              <span className="font-mono-tabular">{t.appName} · {t.footerVersion}</span>
              <span aria-hidden="true">·</span>
              <a
                href="mailto:samuel.tiem@proton.me?subject=Musak"
                className="hover:text-[#111318] dark:hover:text-[#F2F4F7] underline underline-offset-4 transition-colors"
              >
                {t.footerContact}
              </a>
            </footer>
          </>
        )}
      </main>

      {/* Fixed Bottom Mini-Player & Mobile Navigation */}
      <div className="fixed bottom-0 left-0 right-0 z-40 pb-safe">
        <MiniPlayerBar
          track={player.currentDisplayTrack}
          state={player.state}
          t={t}
          onTogglePlay={() => void player.togglePlayPause()}
          onStop={() => void player.stop()}
          onNext={() => void player.next()}
          onOpenExpanded={() => setPlayerExpanded(true)}
        />

        {/* Mobile Bottom Tab Bar */}
        <nav
          className="md:hidden grid grid-cols-2 h-14 bg-white/95 dark:bg-[#14171C]/95 backdrop-blur-md border-t border-black/8 dark:border-white/8"
          aria-label="Primary navigation"
        >
          <button
            type="button"
            onClick={() => {
              setActiveTab('library');
              setSettingsSubView('main');
              setSelectedAlbumId(null);
            }}
            className={`flex flex-col items-center justify-center gap-0.5 ${
              activeTab === 'library'
                ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                : 'text-[#6B7280] dark:text-[#9CA3AF]'
            }`}
          >
            <Library size={20} />
            <span className="text-[11px] font-medium">{t.navLibrary}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('settings');
              setSettingsSubView('main');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 ${
              activeTab === 'settings'
                ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                : 'text-[#6B7280] dark:text-[#9CA3AF]'
            }`}
          >
            <Settings size={20} />
            <span className="text-[11px] font-medium">{t.navSettings}</span>
          </button>
        </nav>
      </div>

      {/* Modals */}
      <AlbumFormModal
        isOpen={albumModalOpen}
        album={editingAlbum}
        t={t}
        onClose={() => setAlbumModalOpen(false)}
        onSaved={handleSaveAlbum}
      />

      {selectedAlbum && (
        <TrackFormModal
          isOpen={trackModalOpen}
          album={selectedAlbum}
          track={editingTrack}
          defaultTrackNumber={nextDefaultTrackNumber}
          t={t}
          onClose={() => setTrackModalOpen(false)}
          onSaved={handleSaveTrack}
        />
      )}

      <FullPlayerModal
        isOpen={playerExpanded}
        track={player.currentDisplayTrack}
        state={player.state}
        positionIndex={player.currentPositionIndex}
        queueLength={player.activeQueue.length}
        t={t}
        onClose={() => setPlayerExpanded(false)}
        onTogglePlay={() => void player.togglePlayPause()}
        onStop={() => void player.stop()}
        onPrevious={() => void player.previous()}
        onNext={() => void player.next()}
        onSeek={(sec) => void player.seekTo(sec)}
        onVolumeChange={(vol) => void player.setVolume(vol)}
        onToggleShuffle={() => void player.toggleShuffle()}
        onCycleRepeat={() => void player.cycleRepeatMode()}
        onOpenLyrics={(tr) => {
          setPlayerExpanded(false);
          setLyricsTrack(tr);
        }}
        equalizerEnabled={equalizer.enabled}
        onOpenEqualizer={() => setEqualizerModalOpen(true)}
      />

      <EqualizerModal
        isOpen={equalizerModalOpen}
        equalizer={equalizer}
        t={t}
        onChange={(next) => void handleEqualizerChange(next)}
        onClose={() => setEqualizerModalOpen(false)}
      />

      <LyricsModal
        track={lyricsTrack}
        album={lyricsAlbum}
        t={t}
        onClose={() => setLyricsTrack(null)}
        onEditTrack={(tr) => {
          setSelectedAlbumId(tr.albumId);
          setEditingTrack(tr);
          setTrackModalOpen(true);
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(confirmAlbumDelete)}
        title={t.deleteAlbum}
        message={t.deleteAlbumConfirm}
        confirmLabel={t.confirmDelete}
        cancelLabel={t.cancel}
        onConfirm={() => void handleDeleteAlbumConfirmed()}
        onCancel={() => setConfirmAlbumDelete(null)}
      />

      <ConfirmDialog
        isOpen={Boolean(confirmTrackDelete)}
        title={t.deleteTrack}
        message={t.deleteTrackConfirm}
        confirmLabel={t.confirmDelete}
        cancelLabel={t.cancel}
        onConfirm={() => void handleDeleteTrackConfirmed()}
        onCancel={() => setConfirmTrackDelete(null)}
      />
    </div>
  );
}
