# Evangelho de Musak (*Gospel of Musak*)

**Evangelho de Musak** (*Gospel of Musak* em inglês) é um reprodutor de música offline para Android e gerenciador de biblioteca pessoal dedicado a organizar, reproduzir e exportar a discografia **DIMENUVEL** e músicas do aparelho.

## Arquitetura Principal

- **100% Offline**: Sem streaming online, sem backend, sem contas de usuário, sem dependências em nuvem, sem anúncios e sem rastreamento ou telemetria.
- **Biblioteca Vazia na Inicialização**: Inicia sem faixas pré-carregadas ou álbuns de demonstração.
- **Conversão MP3 CBR 320 kbps**: Importa arquivos MP3, M4A e WAV localmente pelo Storage Access Framework do Android (`ACTION_OPEN_DOCUMENT`). Arquivos MP3 que já estão em 320 kbps CBR válidos são verificados e copiados sem recodificação; M4A, WAV e outras taxas de bits são decodificados localmente via `MediaExtractor` + `MediaCodec` do Android e codificados em MP3 CBR 320 kbps usando `de.sciss.jump3r.mp3.Lame` com metadados ID3v2.3 e capa embutida. Os arquivos originais permanecem intactos.
- **Reprodução em Segundo Plano e Barra de Notificações**: Baseada no AndroidX Media3 (`ExoPlayer` + `MediaSessionService`) com controles na barra de notificações e na tela de bloqueio, gerenciamento de foco de áudio, pausa automática ao desconectar fones de ouvido e solicitação da permissão `POST_NOTIFICATIONS` no Android 13+.
- **Equalizador de 5 Faixas e Afinação em 432 Hz**: Equalizador integrado com predefinições (Plano, Graves, Rock, Pop, Jazz, Clássica, Eletrônica, Vocal, Agudos e Personalizado) e opção de afinação de referência para reproduzir músicas em **432 Hz** (em vez do padrão **440 Hz**, utilizando `PlaybackParameters` no Android/ExoPlayer e reamostragem de tom no navegador).
- **Bilíngue e Tema Claro/Escuro**: Tradução completa para Português (Brasil) (`pt-BR`, idioma padrão na primeira abertura) e Inglês (`en`), além de modos Claro e Escuro persistidos localmente.
- **Exportação Organizada**: Exporta álbuns individuais, músicas selecionadas ou toda a discografia em arquivos ZIP estruturados em `MUSAK/DIMENUVEL/<Álbum>/` contendo `Cover.jpg`, `01 - Música.mp3` e arquivos de texto UTF-8 em `Lyrics/`.

## Matriz de Dependências Verificada

| Componente | Versão |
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
| `@breezystack/lamejs` (fallback Web) | 1.2.7 |
| Java JDK | 21 (Temurin) |
| Gradle Wrapper | 8.11.1 |
| Android Gradle Plugin | 8.7.2 |
| Android `compileSdk` / `targetSdk` | 35 (Android 15) |
| Android `minSdk` | 24 (Android 7.0) |
| AndroidX Media3 (`exoplayer`, `session`, `common`) | 1.6.1 |
| Jump3r (`io.github.raphimc:jump3r`) | 1.0.6 |

## Instruções de Compilação (Build)

### 1. Build Estático Web e Sincronização Capacitor

```bash
npm ci
npm run typecheck
npm run build
npx cap sync android
```

### 2. APK Release Android (Local com JDK 21 + Android SDK 35)

```bash
cd android
chmod +x gradlew
./gradlew assembleRelease --no-daemon
```

O APK será gerado em:
`android/app/build/outputs/apk/release/app-release.apk`

Opcionalmente, defina as variáveis de ambiente de assinatura de release (`MUSAK_KEYSTORE_PATH`, `MUSAK_KEYSTORE_PASSWORD`, `MUSAK_KEY_ALIAS`, `MUSAK_KEY_PASSWORD`); caso contrário, o `build.gradle` assina com a keystore de debug para que o APK gerado possa ser instalado diretamente para testes.

### 3. Build Automatizado de APK via GitHub Actions

Envie commits para `main`/`master` ou execute o workflow **Build Evangelho de Musak Android APK** manualmente no GitHub Actions para rodar `npm ci`, verificação TypeScript, exportação estática do Vite, `npx cap sync android` e `./gradlew assembleRelease`, fazendo depois o download do artefato `Evangelho de Musak 1.0` (`Evangelho de Musak 1.0.zip` contendo `Evangelho de Musak.apk`).

## Licença

Este projeto está licenciado sob a licença MIT — consulte o arquivo [LICENSE](LICENSE) para mais detalhes.
