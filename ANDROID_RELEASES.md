# Android APK releases

The `Android release` workflow runs only when a `v*` tag is pushed or when someone starts it from GitHub Actions. A tag such as `v1.1.0` creates version name `1.1.0`; a manual run asks for the version name. The Android version code increases for each workflow run. Ordinary commits do not build or publish an APK.

## GitHub Actions secrets

In GitHub, open **Settings > Secrets and variables > Actions > New repository secret** and add:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Base64 encoding of the release `.jks`/`.keystore` file (single line) |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Signing key alias |
| `ANDROID_KEY_PASSWORD` | Signing key password |

Keep a secure backup of the keystore. Future APKs must use the same signing key for Android to recognize them as updates. Never commit the keystore or its passwords. The workflow writes the decoded keystore only to the temporary GitHub runner directory.

On the main app's Netlify site, set `TMDB_ACCESS_TOKEN` and `GEMINI_API_KEY` as function runtime environment variables. These credentials stay server-side; they are not needed by the Android or desktop build jobs.

For PowerShell, create the one-line keystore secret with:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes('C:\path\to\release-keystore.jks'))
```

For macOS/Linux:

```sh
base64 -w 0 release-keystore.jks
```

## Run and inspect a build

Before each release, add a short Markdown bullet list at `download-site/release-notes/vX.Y.Z.md` for that version (for example, `download-site/release-notes/v1.1.0.md`). The workflow uses that file as the GitHub release description, and the download page displays the same notes beside the APK. The build stops before signing if the notes file is missing.

Push a new version tag such as `v1.1.0`, or manually run the workflow from the GitHub Actions tab and enter the desired release version. Manual runs require an explicit version, and the workflow refuses to replace a `MoviesHub.apk` already attached to that release. A successful job verifies the APK signature and publishes `MoviesHub.apk` to GitHub Releases. The download page reads the latest release and APK link automatically; no download URL needs to be edited. A build fails if the notes or APK signing credentials are missing.

Before packaging and publication, the workflow scans tracked source and generated Android client assets for TMDB/Gemini credential patterns. It also scans the unpacked client assets from the final APK. Findings report only file paths and line numbers, never matched values. This is a credential-leak check, not an antivirus or malware-reputation service.

## Netlify sites

The main app site's root `netlify.toml` explicitly sets **Base directory** to `.` (the repository root), publishes `www/`, and deploys `netlify/functions/`. This overrides a stale `www` base-directory setting in the Netlify UI that would otherwise resolve the publish path as `www/www` and the functions path as `www/netlify/functions`. Leave **Package directory** blank for the main app. On the APK site, use the repository root as its base directory and set **Package directory** to `download-site`; its `netlify.toml` publishes `download-site/` and uses `netlify/download-site-functions/`. Do not set the main app's Package directory to `download-site`, or it will serve the APK page instead. Each site's ignore rule skips commits outside its source files.
