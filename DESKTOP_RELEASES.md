# MoviesHub desktop builds

MoviesHub keeps its existing vanilla JavaScript frontend in `www/`. Tauri packages that directory directly; there is no frontend framework or separate desktop UI. Capacitor and the Android project are unchanged. The Tauri shell uses the existing local storage and calls the same TMDB and Netlify services as the web app, so network-backed catalog, Maya AI, images, and embed playback still require an internet connection. Cached startup titles and saved collections remain available locally.

## Local development

Install Node.js, Rust with `rustup`, and the platform build prerequisites:

- **Windows:** Visual Studio C++ Build Tools and WebView2 Runtime.
- **macOS:** Xcode Command Line Tools.
- **Linux:** GTK/WebKitGTK 4.1 development libraries, `librsvg2-dev`, `libayatana-appindicator3-dev`, `libxdo-dev`, and a C/C++ toolchain.

Set `TMDB_ACCESS_TOKEN` in `.env` (or the environment) before generating the frontend configuration. From the repository root:

```sh
npm ci
npm run build:config
npm run desktop:dev
```

Build installers on their respective operating systems:

```sh
# Windows: MSI and NSIS setup executable
npm run desktop:build -- --bundles msi,nsis

# macOS Apple Silicon: DMG
npm run desktop:build -- --bundles dmg --target aarch64-apple-darwin

# macOS Intel: DMG
npm run desktop:build -- --bundles dmg --target x86_64-apple-darwin

# Linux: AppImage, Debian package, and RPM
npm run desktop:build -- --bundles appimage,deb,rpm
```

Installers are written under `src-tauri/target/<triple>/release/bundle/` for explicit cross-target macOS builds and `src-tauri/target/release/bundle/` otherwise. A release build packages the static `www/` frontend, so it does not need a separate web development server.

## GitHub releases

`.github/workflows/desktop-release.yml` builds Windows x64, macOS Apple Silicon and Intel, and Linux x64 installers for `v*` tags and manual workflow runs, then attaches the resulting files to the matching GitHub Release. It requires the existing `TMDB_ACCESS_TOKEN` Actions secret and a matching `download-site/release-notes/vX.Y.Z.md` file. The Android and desktop release workflows share a concurrency group so they update the same versioned release in sequence instead of racing to create it. Android APK signing and Netlify deployment are not changed.

The workflow sets the Tauri and Cargo package versions from the release tag at build time. For a manual run, enter a version in `x.y.z` form and add its release-notes file first.

macOS installers are unsigned and not notarized unless the repository has all six Apple Actions secrets configured: `APPLE_CERTIFICATE` (base64-encoded Developer ID Application `.p12`), `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`, and `APPLE_TEAM_ID`. The workflow imports the certificate into a temporary CI keychain and rejects a partially configured set. Unsigned DMGs are explicitly named `*-unsigned-not-notarized-<arch>.dmg` and the download page warns that Gatekeeper may block them; signed builds are named `*-signed-notarized-<arch>.dmg`. An unsigned build is **not** ready for unrestricted public distribution. Configure and verify Apple signing/notarization before presenting macOS builds as suitable for general public installation.

Linux packages are built on Ubuntu x64. macOS Intel and Apple Silicon installers are cross-built on the hosted macOS runner and labeled separately. Linux support uses the same frontend and Tauri application; it does not require a separate app implementation.

## Platform-aware download page

The existing `download-site/` Netlify site still reads public GitHub Releases through its cached Netlify Function. It detects Windows, macOS, Linux, Android, iPhone, and iPad from browser platform and user-agent information, labels the device class where available, and lists only release assets with real GitHub download URLs. Windows `.exe`/`.msi`, macOS `.dmg`/`.pkg`, Linux `.AppImage`/`.deb`/`.rpm`, and Android `.apk` assets are discovered from published releases. Unsupported or unreleased native builds are marked as planned; iOS visitors are directed to the existing web app instead of being offered an APK.

As of the current `v1.3.4` release, GitHub Releases contain an Android APK only. Windows, macOS, and Linux cards therefore remain planned until the desktop workflow has successfully published installers. macOS signing status is reported from the installer filename produced by the release workflow; other macOS assets with unknown signing status are explicitly marked unverified.

## Tauri security and scope

The desktop shell has one resizable, natively decorated window. A restrictive Content Security Policy allows the current TMDB, Netlify, image, and video embed origins. The `main-capability` capability grants only Tauri's default core permissions; no plugins or additional Rust dependencies are used. Tauri itself and `tauri-build` are the required Rust crates; `@tauri-apps/cli` is a development dependency.

The application UI and mobile layouts are not modified for desktop. Tauri includes the local frontend for offline startup and local collections; discovery, Maya, artwork, and third-party playback retain their existing network requirements. No native desktop notification, auto-update, or window-state plugin is configured.
