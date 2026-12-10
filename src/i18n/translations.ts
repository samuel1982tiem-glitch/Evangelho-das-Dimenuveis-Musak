import type { ConversionStage, Language } from '../types/musak';

export interface TranslationDictionary {
  appName: string;
  artistLabel: string;
  navLibrary: string;
  navImport: string;
  navExport: string;
  navSettings: string;
  createAlbum: string;
  editAlbum: string;
  deleteAlbum: string;
  deleteAlbumConfirm: string;
  emptyLibraryTitle: string;
  emptyLibraryBody: string;
  albumsCount: (count: number) => string;
  tracksCount: (count: number) => string;
  albumTitleLabel: string;
  albumTitlePlaceholder: string;
  albumTitleRequired: string;
  releaseYearLabel: string;
  releaseYearPlaceholder: string;
  genreLabel: string;
  genrePlaceholder: string;
  artworkLabel: string;
  chooseArtwork: string;
  removeArtwork: string;
  descriptionLabel: string;
  descriptionPlaceholder: string;
  save: string;
  cancel: string;
  close: string;
  back: string;
  edit: string;
  delete: string;
  confirmDelete: string;
  addTrack: string;
  editTrack: string;
  deleteTrack: string;
  deleteTrackConfirm: string;
  emptyAlbumTitle: string;
  emptyAlbumBody: string;
  playAlbum: string;
  shuffleAlbum: string;
  trackTitleLabel: string;
  trackTitlePlaceholder: string;
  trackTitleRequired: string;
  trackNumberLabel: string;
  trackNumberInvalid: string;
  audioFileLabel: string;
  chooseAudioFile: string;
  audioFileRequired: string;
  supportedFormatsHint: string;
  unsupportedFormatError: string;
  trackArtworkLabel: string;
  useAlbumArtwork: string;
  lyricsLabel: string;
  lyricsPlaceholder: string;
  trackDescriptionLabel: string;
  trackDescriptionPlaceholder: string;
  moveUp: string;
  moveDown: string;
  viewLyrics: string;
  noLyricsTitle: string;
  noLyricsBody: string;
  editLyrics: string;
  conversionInProgress: string;
  cancelImport: string;
  importCancelled: string;
  conversionFailed: string;
  fileMissingLabel: string;
  fileMissingDetail: string;
  reimportAudio: string;
  conversionStages: Record<ConversionStage, string>;
  directMp3CopyNote: string;
  nowPlaying: string;
  noTrackPlaying: string;
  play: string;
  pause: string;
  stop: string;
  previous: string;
  next: string;
  shuffle: string;
  repeatOff: string;
  repeatAll: string;
  repeatOne: string;
  volume: string;
  trackPosition: (current: number, total: number) => string;
  exportTitle: string;
  exportSubtitle: string;
  exportSingleAlbum: string;
  exportSelectedTracks: string;
  exportFullDiscography: string;
  selectAlbumToExport: string;
  selectTracksToExport: string;
  selectedCount: (count: number) => string;
  exportButtonZip: string;
  exportButtonFiles: string;
  exportingProgress: string;
  exportComplete: string;
  exportFailed: string;
  exportNothingAvailable: string;
  exportNoSelection: string;
  exportStructurePreview: string;
  importTitle: string;
  importSubtitle: string;
  chooseZipFile: string;
  importingProgress: string;
  importingTrackCounter: (current: number, total: number) => string;
  importComplete: (albumsAdded: number, tracksAdded: number, skippedDuplicates: number) => string;
  importNoTracksFound: string;
  importInvalidZipError: string;
  importStructureHint: string;
  importFailed: string;
  equalizerTitle: string;
  equalizerSubtitle: string;
  equalizerButton: string;
  equalizerToggleLabel: string;
  equalizerOffLabel: string;
  equalizerPresetsLabel: string;
  equalizerBandsLabel: string;
  equalizerReset: string;
  equalizerTuningLabel: string;
  equalizerTuningSubtitle: string;
  equalizerTuning440Title: string;
  equalizerTuning440Desc: string;
  equalizerTuning432Title: string;
  equalizerTuning432Desc: string;
  equalizerPresets: Record<
    | 'flat'
    | 'bass_boost'
    | 'rock'
    | 'pop'
    | 'jazz'
    | 'classical'
    | 'electronic'
    | 'vocal'
    | 'treble_boost'
    | 'custom',
    string
  >;
  settingsTitle: string;
  languageLabel: string;
  languageEnglish: string;
  languagePortuguese: string;
  themeLabel: string;
  themeLight: string;
  themeDark: string;
  libraryIntegrityLabel: string;
  verifyLibraryButton: string;
  libraryHealthy: string;
  libraryMissingFiles: (count: number) => string;
  storageNotice: string;
  bitrateBadge: string;
  footerVersion: string;
  footerContact: string;
  notificationsLabel: string;
  notificationsGranted: string;
  notificationsDisabled: string;
  notificationsEnableButton: string;
  libraryModeAlbums: string;
  libraryModeDevice: string;
  deviceSongsTitle: string;
  deviceSongsSubtitle: string;
  deviceSearchPlaceholder: string;
  deviceScanButton: string;
  deviceRescanButton: string;
  deviceSelectFilesButton: string;
  deviceSelectFolderButton: string;
  deviceScanningLabel: string;
  devicePermissionTitle: string;
  devicePermissionBody: string;
  deviceWebEmptyTitle: string;
  deviceWebEmptyBody: string;
  deviceNoSearchResults: string;
  deviceNoSongsFound: string;
  deviceSongsCount: (count: number) => string;
  deviceFilteredCount: (shown: number, total: number) => string;
  devicePlayAll: string;
  deviceUnknownArtist: string;
  deviceAudioSourceBadge: string;
  clearSearch: string;
  browseDeviceSongs: string;
  homeHeroKicker: string;
  homeHeroTitle: string;
  homeHeroSubtitle: string;
  createAlbumButtonTitle: string;
  createAlbumButtonDesc: string;
  deviceSongsButtonDesc: string;
  id3EditButton: string;
  id3CreateButton: string;
  id3ModalEditTitle: string;
  id3ModalCreateTitle: string;
  id3ExistingTagBadge: (version: string) => string;
  id3NoTagBadge: string;
  id3ReadingTag: string;
  id3ArtistLabel: string;
  id3ArtistPlaceholder: string;
  id3AlbumPlaceholder: string;
  id3TrackNumberOptionalLabel: string;
  id3SaveTag: string;
  id3CreateTag: string;
  id3Saving: string;
  id3SaveSuccess: string;
  id3SavedCopySuccess: string;
  id3PermissionReadOnlyError: string;
  id3SaveAsCopyButton: string;
  id3WebSaveNote: string;
  deviceSortLabel: string;
  deviceSortAsc: string;
  deviceSortDesc: string;
  deviceSortFields: Record<'title' | 'fileName' | 'date' | 'size' | 'artist' | 'duration', string>;
  playerModifyId3: string;
  playerFileInfo: string;
  fileInfoModalTitle: string;
  fileInfoLoading: string;
  fileInfoFileName: string;
  fileInfoSize: string;
  fileInfoEncoding: string;
  fileInfoBitrate: string;
  fileInfoSampleRate: string;
  fileInfoChannels: string;
  fileInfoDuration: string;
  fileInfoId3Tag: string;
  fileInfoId3None: string;
  fileInfoCreatedAt: string;
  fileInfoModifiedAt: string;
  fileInfoLocation: string;
  fileInfoUnknown: string;
  fileInfoMono: string;
  fileInfoStereo: string;
}

const en: TranslationDictionary = {
  appName: 'Gospel of Musak',
  artistLabel: 'DIMENUVEL',
  navLibrary: 'Library',
  navImport: 'Import',
  navExport: 'Export',
  navSettings: 'Settings',
  createAlbum: 'CREATE ALBUM',
  editAlbum: 'Edit Album',
  deleteAlbum: 'Delete Album',
  deleteAlbumConfirm: 'Delete this album and all of its imported tracks from Gospel of Musak? Original files on your device are never deleted.',
  emptyLibraryTitle: 'No albums in your library yet',
  emptyLibraryBody: 'Create your first DIMENUVEL album above to organize 320 kbps tracks, artwork, and lyrics, or switch to Device Songs to play files directly.',
  albumsCount: (count) => (count === 1 ? '1 album' : `${count} albums`),
  tracksCount: (count) => (count === 1 ? '1 track' : `${count} tracks`),
  albumTitleLabel: 'Album title',
  albumTitlePlaceholder: 'Enter album title',
  albumTitleRequired: 'Album title is required.',
  releaseYearLabel: 'Release year',
  releaseYearPlaceholder: 'e.g. 2026',
  genreLabel: 'Genre',
  genrePlaceholder: 'e.g. Electronic, Ambient',
  artworkLabel: 'Album artwork',
  chooseArtwork: 'Select artwork',
  removeArtwork: 'Remove artwork',
  descriptionLabel: 'Description',
  descriptionPlaceholder: 'Optional notes about this release',
  save: 'Save',
  cancel: 'Cancel',
  close: 'Close',
  back: 'Back',
  edit: 'Edit',
  delete: 'Delete',
  confirmDelete: 'Confirm delete',
  addTrack: 'ADD TRACK',
  editTrack: 'Edit Track',
  deleteTrack: 'Delete Track',
  deleteTrackConfirm: 'Remove this track from the album? Your original source audio file on the device remains untouched.',
  emptyAlbumTitle: 'No tracks in this album',
  emptyAlbumBody: 'Import an MP3, M4A, or WAV file. Gospel of Musak converts and verifies every track as 320 kbps MP3 in private storage.',
  playAlbum: 'Play Album',
  shuffleAlbum: 'Shuffle',
  trackTitleLabel: 'Song title',
  trackTitlePlaceholder: 'Enter song title',
  trackTitleRequired: 'Song title is required.',
  trackNumberLabel: 'Track number',
  trackNumberInvalid: 'Track number must be 1 or greater.',
  audioFileLabel: 'Audio file',
  chooseAudioFile: 'Select audio file',
  audioFileRequired: 'Please select an MP3, M4A, or WAV audio file.',
  supportedFormatsHint: 'Supported: MP3, M4A, WAV. Stored locally as 320 kbps MP3.',
  unsupportedFormatError: 'Unsupported audio format. Please select an MP3, M4A, or WAV file.',
  trackArtworkLabel: 'Individual track artwork',
  useAlbumArtwork: 'Uses album artwork when omitted',
  lyricsLabel: 'Lyrics',
  lyricsPlaceholder: 'Enter song lyrics (UTF-8 supported)',
  trackDescriptionLabel: 'Track description',
  trackDescriptionPlaceholder: 'Optional production or liner notes',
  moveUp: 'Move track up',
  moveDown: 'Move track down',
  viewLyrics: 'Lyrics',
  noLyricsTitle: 'No lyrics added',
  noLyricsBody: 'This track does not have lyrics yet. Edit the track to add lyrics.',
  editLyrics: 'Edit track',
  conversionInProgress: 'Converting and verifying 320 kbps MP3',
  cancelImport: 'Cancel import',
  importCancelled: 'Import cancelled. No incomplete track was saved.',
  conversionFailed: 'Audio conversion failed. The original file was not modified.',
  fileMissingLabel: 'Audio file missing',
  fileMissingDetail: 'The stored MP3 file could not be found in private storage.',
  reimportAudio: 'Re-import audio',
  conversionStages: {
    reading: 'Reading source audio file…',
    inspecting: 'Inspecting audio format and bitrate…',
    decoding: 'Decoding source audio to PCM…',
    encoding: 'Encoding MP3 at 320 kbps CBR…',
    tagging: 'Embedding metadata and artwork…',
    verifying: 'Verifying MP3 320 kbps output…',
    saving: 'Saving to Gospel of Musak private storage…',
  },
  directMp3CopyNote: 'Verified 320 kbps CBR MP3 (copied without re-encoding).',
  nowPlaying: 'Now Playing',
  noTrackPlaying: 'No track selected',
  play: 'Play',
  pause: 'Pause',
  stop: 'Stop',
  previous: 'Previous track',
  next: 'Next track',
  shuffle: 'Shuffle',
  repeatOff: 'Repeat off',
  repeatAll: 'Repeat all',
  repeatOne: 'Repeat track',
  volume: 'Volume',
  trackPosition: (current, total) => `${current} / ${total}`,
  exportTitle: 'Export Discography',
  exportSubtitle: 'Generate clean 320 kbps MP3 folders, artwork, UTF-8 lyrics, and ZIP archives without modifying your library.',
  exportSingleAlbum: 'Export Album (ZIP)',
  exportSelectedTracks: 'Export Selected Songs',
  exportFullDiscography: 'Export Full Discography (ZIP)',
  selectAlbumToExport: 'Select album',
  selectTracksToExport: 'Select songs to export',
  selectedCount: (count) => (count === 1 ? '1 song selected' : `${count} songs selected`),
  exportButtonZip: 'Export ZIP Archive',
  exportButtonFiles: 'Export Selected (ZIP)',
  exportingProgress: 'Preparing export package…',
  exportComplete: 'Export ready.',
  exportFailed: 'Export failed.',
  exportNothingAvailable: 'Add at least one album and track before exporting.',
  exportNoSelection: 'Select at least one song to export.',
  exportStructurePreview: 'Output layout: MUSAK/DIMENUVEL/<Album>/01 - Song.mp3 + Cover.jpg + Lyrics/',
  importTitle: 'Import Library (ZIP)',
  importSubtitle: 'Restore an exported Gospel of Musak ZIP archive or import zipped album folders with artwork, UTF-8 lyrics, and audio tracks completely offline.',
  chooseZipFile: 'Select ZIP Archive',
  importingProgress: 'Importing ZIP archive…',
  importingTrackCounter: (current, total) => `${current} of ${total}`,
  importComplete: (albumsAdded, tracksAdded, skippedDuplicates) => {
    if (tracksAdded === 0 && skippedDuplicates > 0) {
      return skippedDuplicates === 1
        ? 'The track in this archive is already in your library.'
        : `All ${skippedDuplicates} tracks in this archive are already in your library.`;
    }
    const albLabel = albumsAdded === 1 ? '1 album' : `${albumsAdded} albums`;
    const trkLabel = tracksAdded === 1 ? '1 track' : `${tracksAdded} tracks`;
    const skipPart = skippedDuplicates > 0 ? ` (${skippedDuplicates} already present skipped)` : '';
    return `Import complete: ${albLabel} and ${trkLabel} added${skipPart}.`;
  },
  importNoTracksFound: 'No supported audio tracks (MP3, M4A, WAV) were found in this ZIP archive.',
  importInvalidZipError: 'Please select a valid .zip archive.',
  importStructureHint: 'Supports Gospel of Musak ZIP exports or folders with Cover.jpg, Lyrics/*.txt, and MP3/M4A/WAV files. Valid 320 kbps MP3s are kept without re-encoding.',
  importFailed: 'ZIP import failed.',
  equalizerTitle: 'Equalizer',
  equalizerSubtitle: 'Shape playback tone across five frequency bands with ready-made audio presets.',
  equalizerButton: 'Open Equalizer',
  equalizerToggleLabel: 'Enable equalizer',
  equalizerOffLabel: 'Off (Flat)',
  equalizerPresetsLabel: 'Presets',
  equalizerBandsLabel: 'Frequency Bands',
  equalizerReset: 'Reset',
  equalizerTuningLabel: 'Reference Tuning',
  equalizerTuningSubtitle: 'Switch playback pitch between standard 440 Hz and 432 Hz tuning.',
  equalizerTuning440Title: '440 Hz',
  equalizerTuning440Desc: 'Standard concert pitch',
  equalizerTuning432Title: '432 Hz',
  equalizerTuning432Desc: 'Lowered pitch (-31.77 cents)',
  equalizerPresets: {
    flat: 'Flat',
    bass_boost: 'Bass Boost',
    rock: 'Rock',
    pop: 'Pop',
    jazz: 'Jazz',
    classical: 'Classical',
    electronic: 'Electronic',
    vocal: 'Vocal',
    treble_boost: 'Treble Boost',
    custom: 'Custom',
  },
  settingsTitle: 'Settings',
  languageLabel: 'Interface language',
  languageEnglish: 'English',
  languagePortuguese: 'Português (Brasil)',
  themeLabel: 'Appearance',
  themeLight: 'Light',
  themeDark: 'Dark',
  libraryIntegrityLabel: 'Local Storage Verification',
  verifyLibraryButton: 'Verify Audio Files',
  libraryHealthy: 'All stored MP3 files verified.',
  libraryMissingFiles: (count) =>
    count === 1 ? '1 track has a missing audio file.' : `${count} tracks have missing audio files.`,
  storageNotice: 'Gospel of Musak stores converted 320 kbps MP3 files and artwork strictly in private offline storage. Original files remain untouched.',
  bitrateBadge: '320 kbps MP3',
  footerVersion: 'Version 1.0',
  footerContact: 'Contact',
  notificationsLabel: 'Playback Notifications',
  notificationsGranted: 'Enabled for background player controls.',
  notificationsDisabled: 'Permission needed to show player controls in the notification bar.',
  notificationsEnableButton: 'Allow Notifications',
  libraryModeAlbums: 'Albums',
  libraryModeDevice: 'Device Songs',
  deviceSongsTitle: 'Device Songs',
  deviceSongsSubtitle: 'Search and play any song stored on your device without creating an album.',
  deviceSearchPlaceholder: 'Search songs, artists, or albums…',
  deviceScanButton: 'Scan Device Music',
  deviceRescanButton: 'Refresh',
  deviceSelectFilesButton: 'Select Files',
  deviceSelectFolderButton: 'Select Folder',
  deviceScanningLabel: 'Scanning audio on device…',
  devicePermissionTitle: 'Search and play songs on your device',
  devicePermissionBody: 'Allow audio access to list songs saved on your phone, or pick audio files directly.',
  deviceWebEmptyTitle: 'Play songs from your device',
  deviceWebEmptyBody: 'Select audio files or a music folder to search and play tracks directly without creating an album.',
  deviceNoSearchResults: 'No songs matched your search.',
  deviceNoSongsFound: 'No audio songs were found on this device.',
  deviceSongsCount: (count) => (count === 1 ? '1 song' : `${count} songs`),
  deviceFilteredCount: (shown, total) => `${shown} of ${total} songs`,
  devicePlayAll: 'Play All',
  deviceUnknownArtist: 'Unknown artist',
  deviceAudioSourceBadge: 'Device audio',
  clearSearch: 'Clear search',
  browseDeviceSongs: 'Browse Device Songs',
  homeHeroKicker: 'Offline Library & Player',
  homeHeroTitle: 'High-fidelity music, organized your way.',
  homeHeroSubtitle: 'Build DIMENUVEL albums in 320 kbps MP3 with artwork and lyrics, or search and play songs straight from your device.',
  createAlbumButtonTitle: 'Create Album',
  createAlbumButtonDesc: 'New album with cover art, tracklist, and 320 kbps audio',
  deviceSongsButtonDesc: 'Search and play any song stored on your device',
  id3EditButton: 'ID3',
  id3CreateButton: 'ID3',
  id3ModalEditTitle: 'Edit MP3 ID3 Tag',
  id3ModalCreateTitle: 'Create MP3 ID3 Tag',
  id3ExistingTagBadge: (version) =>
    version ? `Existing ${version} tag found` : 'Existing ID3 tag found',
  id3NoTagBadge: 'No ID3 tag found — saving will create a new ID3v2.3 tag.',
  id3ReadingTag: 'Reading MP3 ID3 tag…',
  id3ArtistLabel: 'Artist',
  id3ArtistPlaceholder: 'e.g. Artist or band name',
  id3AlbumPlaceholder: 'e.g. Album title',
  id3TrackNumberOptionalLabel: 'Track number (optional)',
  id3SaveTag: 'Save ID3 Tag',
  id3CreateTag: 'Create ID3 Tag',
  id3Saving: 'Writing ID3v2.3 tag…',
  id3SaveSuccess: 'ID3v2.3 tag saved to MP3.',
  id3SavedCopySuccess: 'Tagged MP3 copy saved successfully.',
  id3PermissionReadOnlyError:
    'Android did not allow overwriting this original file directly. You can save a tagged copy instead.',
  id3SaveAsCopyButton: 'Save Tagged MP3 Copy',
  id3WebSaveNote:
    'In browser mode, saving updates the track in the player and downloads the tagged MP3 file.',
  deviceSortLabel: 'Sort',
  deviceSortAsc: 'Ascending',
  deviceSortDesc: 'Descending',
  deviceSortFields: {
    title: 'Song Title',
    fileName: 'File Name',
    date: 'Date',
    size: 'File Size',
    artist: 'Artist',
    duration: 'Duration',
  },
  playerModifyId3: 'Modify ID3',
  playerFileInfo: 'File Info',
  fileInfoModalTitle: 'File Info',
  fileInfoLoading: 'Inspecting audio file…',
  fileInfoFileName: 'File Name',
  fileInfoSize: 'File Size',
  fileInfoEncoding: 'Format / Encoding',
  fileInfoBitrate: 'Bitrate',
  fileInfoSampleRate: 'Sample Rate',
  fileInfoChannels: 'Channels',
  fileInfoDuration: 'Duration',
  fileInfoId3Tag: 'ID3 Tag',
  fileInfoId3None: 'None',
  fileInfoCreatedAt: 'Created / Added',
  fileInfoModifiedAt: 'Last Modified',
  fileInfoLocation: 'Location',
  fileInfoUnknown: 'Unavailable',
  fileInfoMono: 'Mono (1 ch)',
  fileInfoStereo: 'Stereo (2 ch)',
};

const ptBR: TranslationDictionary = {
  appName: 'Evangelho de Musak',
  artistLabel: 'DIMENUVEL',
  navLibrary: 'Biblioteca',
  navImport: 'Importar',
  navExport: 'Exportar',
  navSettings: 'Ajustes',
  createAlbum: 'CRIAR ÁLBUM',
  editAlbum: 'Editar Álbum',
  deleteAlbum: 'Excluir Álbum',
  deleteAlbumConfirm: 'Excluir este álbum e todas as faixas importadas do Evangelho de Musak? Os arquivos originais no seu aparelho nunca serão apagados.',
  emptyLibraryTitle: 'Nenhum álbum na biblioteca ainda',
  emptyLibraryBody: 'Crie seu primeiro álbum da DIMENUVEL acima para organizar faixas em 320 kbps, capas e letras, ou abra Músicas do Aparelho para tocar arquivos direto.',
  albumsCount: (count) => (count === 1 ? '1 álbum' : `${count} álbuns`),
  tracksCount: (count) => (count === 1 ? '1 faixa' : `${count} faixas`),
  albumTitleLabel: 'Título do álbum',
  albumTitlePlaceholder: 'Digite o título do álbum',
  albumTitleRequired: 'O título do álbum é obrigatório.',
  releaseYearLabel: 'Ano de lançamento',
  releaseYearPlaceholder: 'ex.: 2026',
  genreLabel: 'Gênero',
  genrePlaceholder: 'ex.: Eletrônica, Ambiente',
  artworkLabel: 'Capa do álbum',
  chooseArtwork: 'Selecionar capa',
  removeArtwork: 'Remover capa',
  descriptionLabel: 'Descrição',
  descriptionPlaceholder: 'Notas opcionais sobre este lançamento',
  save: 'Salvar',
  cancel: 'Cancelar',
  close: 'Fechar',
  back: 'Voltar',
  edit: 'Editar',
  delete: 'Excluir',
  confirmDelete: 'Confirmar exclusão',
  addTrack: 'ADICIONAR FAIXA',
  editTrack: 'Editar Faixa',
  deleteTrack: 'Excluir Faixa',
  deleteTrackConfirm: 'Remover esta faixa do álbum? O arquivo de áudio original no seu dispositivo permanece intacto.',
  emptyAlbumTitle: 'Nenhuma faixa neste álbum',
  emptyAlbumBody: 'Importe um arquivo MP3, M4A ou WAV. O Evangelho de Musak converte e verifica cada faixa em MP3 320 kbps no armazenamento privado.',
  playAlbum: 'Reproduzir Álbum',
  shuffleAlbum: 'Aleatório',
  trackTitleLabel: 'Título da música',
  trackTitlePlaceholder: 'Digite o título da música',
  trackTitleRequired: 'O título da música é obrigatório.',
  trackNumberLabel: 'Número da faixa',
  trackNumberInvalid: 'O número da faixa deve ser 1 ou maior.',
  audioFileLabel: 'Arquivo de áudio',
  chooseAudioFile: 'Selecionar arquivo de áudio',
  audioFileRequired: 'Selecione um arquivo de áudio MP3, M4A ou WAV.',
  supportedFormatsHint: 'Suportados: MP3, M4A, WAV. Armazenado localmente em MP3 320 kbps.',
  unsupportedFormatError: 'Formato de áudio não suportado. Selecione um arquivo MP3, M4A ou WAV.',
  trackArtworkLabel: 'Capa individual da faixa',
  useAlbumArtwork: 'Usa a capa do álbum se omitida',
  lyricsLabel: 'Letra',
  lyricsPlaceholder: 'Digite a letra da música (suporte a UTF-8)',
  trackDescriptionLabel: 'Descrição da faixa',
  trackDescriptionPlaceholder: 'Notas opcionais de produção ou ficha técnica',
  moveUp: 'Mover faixa para cima',
  moveDown: 'Mover faixa para baixo',
  viewLyrics: 'Letra',
  noLyricsTitle: 'Nenhuma letra cadastrada',
  noLyricsBody: 'Esta faixa ainda não possui letra. Edite a faixa para adicionar a letra.',
  editLyrics: 'Editar faixa',
  conversionInProgress: 'Convertendo e verificando MP3 320 kbps',
  cancelImport: 'Cancelar importação',
  importCancelled: 'Importação cancelada. Nenhuma faixa incompleta foi salva.',
  conversionFailed: 'Falha na conversão de áudio. O arquivo original não foi alterado.',
  fileMissingLabel: 'Arquivo de áudio ausente',
  fileMissingDetail: 'O arquivo MP3 salvo não foi encontrado no armazenamento privado.',
  reimportAudio: 'Reimportar áudio',
  conversionStages: {
    reading: 'Lendo arquivo de áudio original…',
    inspecting: 'Verificando formato e taxa de bits…',
    decoding: 'Decodificando áudio para PCM…',
    encoding: 'Codificando MP3 em 320 kbps CBR…',
    tagging: 'Gravando metadados e capa…',
    verifying: 'Verificando saída MP3 320 kbps…',
    saving: 'Salvando no armazenamento privado do Evangelho de Musak…',
  },
  directMp3CopyNote: 'MP3 CBR 320 kbps verificado (copiado sem recodificação).',
  nowPlaying: 'Tocando Agora',
  noTrackPlaying: 'Nenhuma faixa selecionada',
  play: 'Reproduzir',
  pause: 'Pausar',
  stop: 'Parar',
  previous: 'Faixa anterior',
  next: 'Próxima faixa',
  shuffle: 'Aleatório',
  repeatOff: 'Repetir desativado',
  repeatAll: 'Repetir tudo',
  repeatOne: 'Repetir faixa',
  volume: 'Volume',
  trackPosition: (current, total) => `${current} / ${total}`,
  exportTitle: 'Exportar Discografia',
  exportSubtitle: 'Gere pastas organizadas em MP3 320 kbps, capas, letras em UTF-8 e arquivos ZIP sem alterar sua biblioteca.',
  exportSingleAlbum: 'Exportar Álbum (ZIP)',
  exportSelectedTracks: 'Exportar Músicas Selecionadas',
  exportFullDiscography: 'Exportar Discografia Completa (ZIP)',
  selectAlbumToExport: 'Selecionar álbum',
  selectTracksToExport: 'Selecionar músicas para exportar',
  selectedCount: (count) => (count === 1 ? '1 música selecionada' : `${count} músicas selecionadas`),
  exportButtonZip: 'Exportar Arquivo ZIP',
  exportButtonFiles: 'Exportar Selecionadas (ZIP)',
  exportingProgress: 'Preparando pacote de exportação…',
  exportComplete: 'Exportação pronta.',
  exportFailed: 'Falha na exportação.',
  exportNothingAvailable: 'Adicione ao menos um álbum e uma faixa antes de exportar.',
  exportNoSelection: 'Selecione ao menos uma música para exportar.',
  exportStructurePreview: 'Estrutura: MUSAK/DIMENUVEL/<Álbum>/01 - Música.mp3 + Cover.jpg + Lyrics/',
  importTitle: 'Importar Biblioteca (ZIP)',
  importSubtitle: 'Restaure um arquivo ZIP exportado do Evangelho de Musak ou importe pastas compactadas com capas, letras em UTF-8 e faixas de áudio totalmente offline.',
  chooseZipFile: 'Selecionar Arquivo ZIP',
  importingProgress: 'Importando arquivo ZIP…',
  importingTrackCounter: (current, total) => `${current} de ${total}`,
  importComplete: (albumsAdded, tracksAdded, skippedDuplicates) => {
    if (tracksAdded === 0 && skippedDuplicates > 0) {
      return skippedDuplicates === 1
        ? 'A faixa deste arquivo já está na sua biblioteca.'
        : `Todas as ${skippedDuplicates} faixas deste arquivo já estão na sua biblioteca.`;
    }
    const albLabel = albumsAdded === 1 ? '1 álbum' : `${albumsAdded} álbuns`;
    const trkLabel = tracksAdded === 1 ? '1 faixa' : `${tracksAdded} faixas`;
    const skipPart = skippedDuplicates > 0 ? ` (${skippedDuplicates} já existentes ignoradas)` : '';
    return `Importação concluída: ${albLabel} e ${trkLabel} adicionados${skipPart}.`;
  },
  importNoTracksFound: 'Nenhuma faixa de áudio compatível (MP3, M4A, WAV) foi encontrada neste arquivo ZIP.',
  importInvalidZipError: 'Selecione um arquivo .zip válido.',
  importStructureHint: 'Suporta exportações ZIP do Evangelho de Musak ou pastas com Cover.jpg, Lyrics/*.txt e arquivos MP3/M4A/WAV. MP3s em 320 kbps são mantidos sem recodificação.',
  importFailed: 'Falha na importação do ZIP.',
  equalizerTitle: 'Equalizador',
  equalizerSubtitle: 'Ajuste o timbre da reprodução em cinco faixas de frequência com predefinições comuns.',
  equalizerButton: 'Abrir Equalizador',
  equalizerToggleLabel: 'Ativar equalizador',
  equalizerOffLabel: 'Desativado',
  equalizerPresetsLabel: 'Predefinições',
  equalizerBandsLabel: 'Faixas de Frequência',
  equalizerReset: 'Redefinir',
  equalizerTuningLabel: 'Afinação de Referência',
  equalizerTuningSubtitle: 'Alterne a afinação da reprodução entre o padrão de 440 Hz e 432 Hz.',
  equalizerTuning440Title: '440 Hz',
  equalizerTuning440Desc: 'Afinação padrão',
  equalizerTuning432Title: '432 Hz',
  equalizerTuning432Desc: 'Afinação reduzida (-31,77 cents)',
  equalizerPresets: {
    flat: 'Plano',
    bass_boost: 'Graves',
    rock: 'Rock',
    pop: 'Pop',
    jazz: 'Jazz',
    classical: 'Clássica',
    electronic: 'Eletrônica',
    vocal: 'Vocal',
    treble_boost: 'Agudos',
    custom: 'Personalizado',
  },
  settingsTitle: 'Ajustes',
  languageLabel: 'Idioma da interface',
  languageEnglish: 'English',
  languagePortuguese: 'Português (Brasil)',
  themeLabel: 'Aparência',
  themeLight: 'Claro',
  themeDark: 'Escuro',
  libraryIntegrityLabel: 'Verificação do Armazenamento Local',
  verifyLibraryButton: 'Verificar Arquivos de Áudio',
  libraryHealthy: 'Todos os arquivos MP3 salvos foram verificados.',
  libraryMissingFiles: (count) =>
    count === 1 ? '1 faixa está com o arquivo de áudio ausente.' : `${count} faixas estão com arquivos de áudio ausentes.`,
  storageNotice: 'O Evangelho de Musak armazena arquivos MP3 320 kbps convertidos e capas exclusivamente no armazenamento privado offline. Os arquivos originais permanecem intactos.',
  bitrateBadge: 'MP3 320 kbps',
  footerVersion: 'Versão 1.0',
  footerContact: 'Contato',
  notificationsLabel: 'Notificações de Reprodução',
  notificationsGranted: 'Ativadas para os controles na barra de notificações.',
  notificationsDisabled: 'Permissão necessária para exibir o player na barra de notificações.',
  notificationsEnableButton: 'Permitir Notificações',
  libraryModeAlbums: 'Álbuns',
  libraryModeDevice: 'Músicas do Aparelho',
  deviceSongsTitle: 'Músicas do Aparelho',
  deviceSongsSubtitle: 'Pesquise e toque qualquer música salva no aparelho sem precisar criar um álbum.',
  deviceSearchPlaceholder: 'Buscar músicas, artistas ou álbuns…',
  deviceScanButton: 'Buscar Músicas no Aparelho',
  deviceRescanButton: 'Atualizar',
  deviceSelectFilesButton: 'Selecionar Arquivos',
  deviceSelectFolderButton: 'Selecionar Pasta',
  deviceScanningLabel: 'Buscando músicas no aparelho…',
  devicePermissionTitle: 'Busque e toque músicas do aparelho',
  devicePermissionBody: 'Permita o acesso ao áudio para listar as músicas salvas no celular ou escolha arquivos diretamente.',
  deviceWebEmptyTitle: 'Toque músicas do seu dispositivo',
  deviceWebEmptyBody: 'Selecione arquivos de áudio ou uma pasta de músicas para buscar e tocar diretamente sem criar álbum.',
  deviceNoSearchResults: 'Nenhuma música encontrada para esta busca.',
  deviceNoSongsFound: 'Nenhuma música foi encontrada neste aparelho.',
  deviceSongsCount: (count) => (count === 1 ? '1 música' : `${count} músicas`),
  deviceFilteredCount: (shown, total) => `${shown} de ${total} músicas`,
  devicePlayAll: 'Reproduzir Tudo',
  deviceUnknownArtist: 'Artista desconhecido',
  deviceAudioSourceBadge: 'Áudio do aparelho',
  clearSearch: 'Limpar busca',
  browseDeviceSongs: 'Ouvir Músicas do Aparelho',
  homeHeroKicker: 'Biblioteca & Reprodutor Offline',
  homeHeroTitle: 'Sua música em alta fidelidade, do seu jeito.',
  homeHeroSubtitle: 'Monte álbuns da DIMENUVEL em MP3 320 kbps com capas e letras, ou pesquise e toque músicas direto do seu aparelho.',
  createAlbumButtonTitle: 'Criar Álbum',
  createAlbumButtonDesc: 'Novo álbum com capa, ordem e áudio em 320 kbps',
  deviceSongsButtonDesc: 'Pesquise e toque qualquer música salva no aparelho',
  id3EditButton: 'ID3',
  id3CreateButton: 'ID3',
  id3ModalEditTitle: 'Editar Tag ID3 do MP3',
  id3ModalCreateTitle: 'Criar Tag ID3 no MP3',
  id3ExistingTagBadge: (version) =>
    version ? `Tag ${version} encontrada no arquivo` : 'Tag ID3 encontrada no arquivo',
  id3NoTagBadge: 'Nenhuma tag ID3 encontrada — salvar criará uma nova tag ID3v2.3.',
  id3ReadingTag: 'Lendo tag ID3 do MP3…',
  id3ArtistLabel: 'Artista',
  id3ArtistPlaceholder: 'ex.: Nome do artista ou banda',
  id3AlbumPlaceholder: 'ex.: Título do álbum',
  id3TrackNumberOptionalLabel: 'Número da faixa (opcional)',
  id3SaveTag: 'Salvar Tag ID3',
  id3CreateTag: 'Criar Tag ID3',
  id3Saving: 'Gravando tag ID3v2.3…',
  id3SaveSuccess: 'Tag ID3v2.3 salva no arquivo MP3.',
  id3SavedCopySuccess: 'Cópia do MP3 com tag salva com sucesso.',
  id3PermissionReadOnlyError:
    'O Android não permitiu sobrescrever o arquivo original diretamente. Você pode salvar uma cópia com a tag.',
  id3SaveAsCopyButton: 'Salvar Cópia MP3 com Tag',
  id3WebSaveNote:
    'No navegador, salvar atualiza a faixa no reprodutor e baixa o arquivo MP3 com a tag.',
  deviceSortLabel: 'Ordenar',
  deviceSortAsc: 'Crescente',
  deviceSortDesc: 'Decrescente',
  deviceSortFields: {
    title: 'Título da Música',
    fileName: 'Nome do Arquivo',
    date: 'Data',
    size: 'Tamanho',
    artist: 'Artista',
    duration: 'Duração',
  },
  playerModifyId3: 'Editar ID3',
  playerFileInfo: 'Info do Arquivo',
  fileInfoModalTitle: 'Informações do Arquivo',
  fileInfoLoading: 'Analisando arquivo de áudio…',
  fileInfoFileName: 'Nome do Arquivo',
  fileInfoSize: 'Tamanho',
  fileInfoEncoding: 'Formato / Codificação',
  fileInfoBitrate: 'Taxa de Bits',
  fileInfoSampleRate: 'Taxa de Amostragem',
  fileInfoChannels: 'Canais',
  fileInfoDuration: 'Duração',
  fileInfoId3Tag: 'Tag ID3',
  fileInfoId3None: 'Nenhuma',
  fileInfoCreatedAt: 'Data de Criação / Adição',
  fileInfoModifiedAt: 'Última Modificação',
  fileInfoLocation: 'Localização',
  fileInfoUnknown: 'Indisponível',
  fileInfoMono: 'Mono (1 canal)',
  fileInfoStereo: 'Estéreo (2 canais)',
};

export const translations: Record<Language, TranslationDictionary> = {
  en,
  'pt-BR': ptBR,
};

export function detectDefaultLanguage(): Language {
  return 'pt-BR';
}
