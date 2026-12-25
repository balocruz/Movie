# MoviesHub downloads

This is the public MoviesHub download page. It is a small vanilla HTML, CSS, and JavaScript site. It detects the visitor's operating system and device class, then reads actual Android and desktop installer assets from public GitHub Releases through a cached Netlify Function. Platforms without a published installer are shown as planned; iPhone and iPad visitors are linked to the existing web app.

## Netlify sites

This repository contains two separate Netlify sites. Keep both sites' **Base directory** set to the repository root (blank in Netlify). The root `netlify.toml` publishes the main app from `www/`; this site's config publishes `download-site/` and places its release lookup function outside the public files.

The root `netlify.toml` explicitly anchors the main app's base directory to the repository root, publishes `www/`, and deploys `netlify/functions/`. This overrides an incorrect UI base-directory value such as `www`, which would make Netlify look for `www/www` and `www/netlify/functions`. Leave **Package directory** blank for the main app. For the APK site, use the repository root as the base and set **Package directory** to `download-site`. Keep `GEMINI_API_KEY` and `TMDB_ACCESS_TOKEN` as runtime environment variables on the main app's Netlify Functions; neither is embedded into the client bundle.

The ignore rules build the main app only for app/build inputs and this site only when `download-site/` or its release function changes.

Each Netlify build runs the local credential-pattern scanner against the files it is about to publish. The main app also checks generated frontend assets after creating its public configuration. These checks do not submit the site or its files to third-party scanners and do not assess malware reputation.

Desktop installers are built by `.github/workflows/desktop-release.yml` and attached to the same versioned GitHub Releases as Android APKs. Do not add a platform download URL by hand: the site only displays compatible assets that exist in the release feed. See [`DESKTOP_RELEASES.md`](../DESKTOP_RELEASES.md) for build, signing, and release instructions.

## Local preview

From the repository root, run `npx netlify-cli dev --port 8888` to preview the main app. To preview this site, run `npx netlify-cli dev --config download-site/netlify.toml --port 8889`. Release details need access to the public GitHub API.
