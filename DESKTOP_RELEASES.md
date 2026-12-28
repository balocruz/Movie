# MoviesHub desktop builds

MoviesHub keeps its existing vanilla JavaScript frontend in `www/`. Tauri packages that directory directly; there is no frontend framework or separate desktop UI. Capacitor and the Android project are unchanged. The Tauri shell uses the existing local storage and calls the same TMDB and Netlify services as the web app, so network-backed catalog, Maya AI, images, and embed playback still require an internet connection. Cached startup titles and saved collections remain available locally.

## Local development

Install Node.js, Rust with `rustup`, and the platform build prerequisites:

- **Windows:** Visual Studio C++ Build Tools and WebView2 Runtime.
- **macOS:** Xcode Command Line Tools.
- **Linux:** GTK/WebKitGTK 4.1 development libraries, `librsvg2-dev`, `libayatana-appindicator3-dev`, `libxdo-dev`, and a C/C++ toolchain.

TMDB and Maya credentials are used by the existing Netlify functions at runtime; they are not embedded into the frontend or needed to package the desktop app. From the repository root:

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

For local playback diagnostics only, build a separate Windows app with DevTools enabled:

```sh
npm run desktop:build:diagnostic
```

This diagnostic build adds **Developer > Developer Tools** and the **F12** shortcut. Do not publish or distribute diagnostic builds; use the regular `desktop:build` release without the `diagnostics` feature for public installers.

## GitHub releases

`.github/workflows/desktop-release.yml` builds Windows x64, macOS Apple Silicon and Intel, and Linux x64 installers for `v*` tags and manual workflow runs, then attaches the resulting files to the matching GitHub Release. It requires a matching `download-site/release-notes/vX.Y.Z.md` file. Release actions and Rust tooling are pinned to immutable revisions; the Rust toolchain and NSIS version are fixed for reproducible builds. The Android and desktop release workflows share a concurrency group so they update the same versioned release in sequence instead of racing to create it.

The workflow sets the Tauri and Cargo package versions from the release tag at build time. For a manual run, enter a version in `x.y.z` form and add its release-notes file first.

Before packaging, the workflow scans tracked source and generated desktop client assets for TMDB/Gemini credential patterns. Findings report only file paths and line numbers, never matched values. This is a credential-leak check, not an antivirus or malware-reputation service.

Windows installers are unsigned unless `WINDOWS_CERTIFICATE` (base64-encoded Authenticode `.pfx`) and `WINDOWS_CERTIFICATE_PASSWORD` are configured as Actions secrets. When configured, the workflow signs each installer with SHA-256, timestamps it, and verifies its Authenticode signature before upload. Otherwise, the installers are labeled unsigned and the download site warns users not to bypass SmartScreen or antivirus alerts. A trusted code-signing certificate and publisher reputation require an eligible certificate/account; neither is created by this workflow.

macOS installers are unsigned and not notarized unless all six Apple Actions secrets are configured: `APPLE_CERTIFICATE` (base64-encoded Developer ID Application `.p12`), `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`, and `APPLE_TEAM_ID`. The workflow imports the certificate into a temporary CI keychain, rejects a partially configured set, and validates the app signature, Gatekeeper assessment, and stapled notarization ticket before publishing a signed/notarized filename. Unsigned DMGs are explicitly named `*-unsigned-not-notarized-<arch>.dmg`; they are not ready for unrestricted public distribution. A paid Apple Developer Program account and valid Developer ID credentials are required.

Linux packages are built on Ubuntu x64 and explicitly labeled unsigned. macOS Intel and Apple Silicon installers are cross-built on the hosted macOS runner and labeled separately. Linux support uses the same frontend and Tauri application; it does not require a separate app implementation. Compare package SHA-256 digests on GitHub before installing; this does not replace package signing.

## Platform-aware download page

The existing `download-site/` Netlify site still reads public GitHub Releases through its cached Netlify Function. It detects Windows, macOS, Linux, Android, iPhone, and iPad from browser platform and user-agent information, labels the device class where available, and lists only release assets with real GitHub download URLs. Windows `.exe`/`.msi`, macOS `.dmg`/`.pkg`, Linux `.AppImage`/`.deb`/`.rpm`, and Android `.apk` assets are discovered from published releases. Unsupported or unreleased native builds are marked as planned; iOS visitors are directed to the existing web app instead of being offered an APK.

The published `v1.3.5` release contains Android and desktop installers. Its Android APK is signed; its Windows installers are unsigned; its Intel and Apple Silicon macOS DMGs are unsigned and not notarized; and its Linux packages are unsigned. The download page shows these platform-specific trust warnings and only links to assets returned by published GitHub Releases.

## Tauri security and scope

The desktop shell has one resizable, natively decorated window. A restrictive Content Security Policy allows the current Netlify, image, and video embed origins. TMDB requests use a same-site/Netlify function proxy so the access token stays in server-side environment configuration. The `main-capability` capability grants only Tauri's default core permissions; no plugins or additional Rust dependencies are used. Tauri itself and `tauri-build` are the required Rust crates; `@tauri-apps/cli` is a development dependency.

The application UI and mobile layouts are not modified for desktop. Tauri includes the local frontend for offline startup and local collections; discovery, Maya, artwork, and third-party playback retain their existing network requirements. No native desktop notification, auto-update, or window-state plugin is configured.
