# MUSAK

MUSAK is an offline Android music player and personal library manager dedicated to organizing, playing, and exporting the **DIMENUVEL** music library.

## Core Design

- **100% Offline**: No online streaming, no backend, no user accounts, no cloud dependencies, no ads, and no analytics.
- **Empty on First Launch**: Starts with an empty library with zero preloaded tracks or sample albums.
- **320 kbps CBR MP3 Conversion**: Imports MP3, M4A, and WAV files locally via Android's Storage Access Framework (`ACTION_OPEN_DOCUMENT`). Already-valid 320 kbps CBR MP3s are verified and copied without re-encoding; M4A, WAV, and other bitrates are decoded locally via Android `MediaExtractor` + `MediaCodec` and encoded to 320 kbps CBR MP3 using `de.sciss.jump3r.mp3.Lame` with ID3v2.3 metadata and cover art. Original source files remain untouched.
- **Background Playback**: Powered by AndroidX Media3 (`ExoPlayer` + `MediaSessionService`) with lockscreen controls, notification playback controls, audio focus handling, and automatic pause on headphone disconnection.
- **Bilingual & Dual Theme**: Complete English (`en`) and Portuguese (Brazil) (`pt-BR`) translations and Light/Dark modes, persisted locally.
- **Organized Exports**: Exports single albums, selected songs, or the complete discography as ZIP archives structured under `MUSAK/DIMENUVEL/<Album>/` with `Cover.jpg`, `01 - Song.mp3`, and UTF-8 `Lyrics/` text files.

## Verified Dependency Matrix

| Component | Version |
|---|---|
| Node.js | 22.x |
| npm | 10.9.x |
| React / React DOM | 19.3.1 |
| Vite (Static Export) | 8.4.1 |
| TypeScript | 7.0.2 |
| Capacitor Core / Android / CLI | 7.2.0 |
| Capacitor Filesystem | 7.1.0 |
| Capacitor Share / Preferences | 7.0.1 |
| JSZip | 3.10.2 |
| `@breezystack/lamejs` (Web fallback) | 1.2.7 |
| Java JDK | 21 (Temurin) |
| Gradle Wrapper | 8.11.1 |
| Android Gradle Plugin | 8.7.2 |
| Android `compileSdk` / `targetSdk` | 35 (Android 15) |
| Android `minSdk` | 24 (Android 7.0) |
| AndroidX Media3 (`exoplayer`, `session`, `common`) | 1.6.1 |
| Jump3r (`io.github.raphimc:jump3r`) | 1.0.6 |

## Build Instructions

### 1. Web Static Build & Capacitor Sync

```bash
npm ci
npm run typecheck
npm run build
npx cap sync android
```

### 2. Android Release APK (Local with JDK 21 + Android SDK 35)

```bash
cd android
chmod +x gradlew
./gradlew assembleRelease --no-daemon
```

The APK will be generated at:
`android/app/build/outputs/apk/release/app-release.apk`

Optionally provide custom release signing environment variables (`MUSAK_KEYSTORE_PATH`, `MUSAK_KEYSTORE_PASSWORD`, `MUSAK_KEY_ALIAS`, `MUSAK_KEY_PASSWORD`); otherwise `build.gradle` signs with the debug keystore so the generated APK remains directly installable for testing.

### 3. GitHub Actions Automated APK Build

Push to `main`/`master` or trigger **Build MUSAK Android APK** manually in GitHub Actions to run `npm ci`, TypeScript verification, Vite static export, `npx cap sync android`, and `./gradlew assembleRelease`, then download `musak-release-apk` from the workflow artifacts.
