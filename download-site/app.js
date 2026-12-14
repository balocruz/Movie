const repo = 'balocruz/Movie';
const api = '/.netlify/functions/github-releases?v=3';
const publicApi = `https://api.github.com/repos/${repo}/releases?per_page=20`;
let autoDownloadPending = new URLSearchParams(window.location.search).get('download') === 'latest';
const requestedDownloadVersion = new URLSearchParams(window.location.search).get('version')?.replace(/^v/i, '');
let forceFreshUpdateLookup = autoDownloadPending;
const fallbackNotes = 'No notes were included with this update.';
const dateFormat = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
let releasesLoading = false;
let renderedReleaseSignature = '';
const platformDefinitions = [
  {
    id: 'windows',
    name: 'Windows',
    cardTitle: 'Windows',
    fileTypes: [{ extension: '.exe', label: 'Windows setup (.exe)' }, { extension: '.msi', label: 'Windows installer (.msi)' }],
    instructions: 'Download the installer only from the official MoviesHub release. Check its publisher and signature before running it.',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 4.1 10.8 2.9v8.4H2V4.1Zm10.2-1.4L22 1.3v10h-9.8V2.7ZM2 12.8h8.8v8.4L2 19.9v-7.1Zm10.2 0H22v10l-9.8-1.4v-8.6Z"/></svg>'
  },
  {
    id: 'macos',
    name: 'macOS',
    cardTitle: 'macOS',
    fileTypes: [{ extension: '.dmg', label: 'macOS disk image (.dmg)' }, { extension: '.pkg', label: 'macOS installer (.pkg)' }],
    instructions: 'Open the disk image and move MoviesHub to Applications when prompted.',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.4 12.7c0-2.1 1.7-3.1 1.8-3.2a4 4 0 0 0-3.2-1.7c-1.4-.2-2.7.8-3.4.8-.7 0-1.8-.8-3-.8a4.5 4.5 0 0 0-3.8 2.3c-1.6 2.8-.4 7 1.1 9.3.8 1.1 1.6 2.3 2.7 2.2 1.1 0 1.5-.7 2.9-.7 1.3 0 1.7.7 2.9.7 1.2 0 1.9-1.1 2.6-2.3.5-.8.9-1.6 1.1-2.5a3.8 3.8 0 0 1-2.7-3.6ZM14.2 6.4a4 4 0 0 0 1-3 4.2 4.2 0 0 0-2.7 1.4 3.8 3.8 0 0 0-1 2.9 3.5 3.5 0 0 0 2.7-1.3Z"/></svg>'
  },
  {
    id: 'linux',
    name: 'Linux',
    cardTitle: 'Linux',
    fileTypes: [{ extension: '.appimage', label: 'Linux AppImage' }, { extension: '.deb', label: 'Debian / Ubuntu package (.deb)' }, { extension: '.rpm', label: 'Fedora / RPM package (.rpm)' }],
    instructions: 'Choose the package for your distribution and compare its SHA-256 digest on GitHub before installing.',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.2a5 5 0 0 0-5 5v4.1l-2.5 3.1a2.1 2.1 0 0 0 1.6 3.4h.7a5.4 5.4 0 0 0 10.4 0h.7a2.1 2.1 0 0 0 1.6-3.4L17 11.3V7.2a5 5 0 0 0-5-5Zm-2 5.4a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8Zm4 0a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8Zm-3.2 4.2h2.4l1.2 1.7h-4.8l1.2-1.7Zm1.2 7.1a3 3 0 0 1-2.9-2.2h5.8a3 3 0 0 1-2.9 2.2Z"/></svg>'
  },
  {
    id: 'android',
    name: 'Android',
    cardTitle: 'Android',
    fileTypes: [{ extension: '.apk', label: 'Android APK' }],
    instructions: 'This is a sideloaded APK. Install only from the official MoviesHub release; cancel if Android or Play Protect reports a threat.',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.1 3.4 5.6 1.2a.5.5 0 0 1 .8-.5l1.7 2.5a9.1 9.1 0 0 1 7.8 0l1.7-2.5a.5.5 0 0 1 .8.5l-1.5 2.2a8.6 8.6 0 0 1 4.1 7.2H3a8.6 8.6 0 0 1 4.1-7.2ZM7 8.1a.9.9 0 1 0 0-1.8.9.9 0 0 0 0 1.8Zm10 0a.9.9 0 1 0 0-1.8.9.9 0 0 0 0 1.8ZM3 12h18v7a2 2 0 0 1-2 2h-1v1.5a1 1 0 0 1-2 0V21H8v1.5a1 1 0 0 1-2 0V21H5a2 2 0 0 1-2-2v-7Z"/></svg>'
  },
  {
    id: 'ios',
    name: 'iPhone / iPad',
    cardTitle: 'iPhone & iPad',
    fileTypes: [],
    instructions: 'A native iPhone or iPad app is not available. Open the MoviesHub web app in Safari; use Share → Add to Home Screen if you want a home-screen shortcut.',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.4 12.7c0-2.1 1.7-3.1 1.8-3.2a4 4 0 0 0-3.2-1.7c-1.4-.2-2.7.8-3.4.8-.7 0-1.8-.8-3-.8a4.5 4.5 0 0 0-3.8 2.3c-1.6 2.8-.4 7 1.1 9.3.8 1.1 1.6 2.3 2.7 2.2 1.1 0 1.5-.7 2.9-.7 1.3 0 1.7.7 2.9.7 1.2 0 1.9-1.1 2.6-2.3.5-.8.9-1.6 1.1-2.5a3.8 3.8 0 0 1-2.7-3.6ZM14.2 6.4a4 4 0 0 0 1-3 4.2 4.2 0 0 0-2.7 1.4 3.8 3.8 0 0 0-1 2.9 3.5 3.5 0 0 0 2.7-1.3Z"/></svg>'
  }
];
const detectedDevice = detectDevice();
let selectedPlatform = autoDownloadPending ? 'android' : detectedDevice.platform;
let currentReleases = [];
let currentPlatformSignature = '';

function detectDevice() {
  const userAgent = navigator.userAgent || '';
  const platform = navigator.userAgentData?.platform || navigator.platform || '';
  const touchPoints = navigator.maxTouchPoints || 0;
  const iosDevice = /iPhone|iPad|iPod/i.test(userAgent)
    || (/Mac/i.test(platform) && touchPoints > 1);
  const android = /Android/i.test(userAgent) || /Android/i.test(platform);
  const windows = /Windows/i.test(platform) || /Windows/i.test(userAgent);
  const macos = !iosDevice && (/Mac/i.test(platform) || /Macintosh|Mac OS/i.test(userAgent));
  const linux = !android && /Linux|X11/i.test(`${platform} ${userAgent}`);
  const isTablet = /\biPad\b|Tablet|PlayBook|Silk/i.test(userAgent)
    || (android && !/Mobile/i.test(userAgent))
    || (/Mac/i.test(platform) && touchPoints > 1);
  const deviceType = isTablet
    ? 'tablet'
    : /iPhone|iPod|Android.*Mobile|Mobile/i.test(userAgent) ? 'mobile'
      : navigator.userAgentData?.mobile ? 'mobile'
        : 'desktop';
  return {
    platform: iosDevice ? 'ios' : android ? 'android' : windows ? 'windows' : macos ? 'macos' : linux ? 'linux' : null,
    deviceType
  };
}

function assetsForPlatform(release, platform) {
  const definition = platformDefinitions.find((item) => item.id === platform);
  if (!definition || !definition.fileTypes.length) return [];
  return (release.assets || []).flatMap((asset) => {
    const fileType = definition.fileTypes.find((item) => asset.name.toLowerCase().endsWith(item.extension));
    return fileType && asset.browser_download_url?.startsWith('https://github.com/')
      ? [{ asset, fileType }]
      : [];
  });
}

function latestPlatformRelease(releases, platform) {
  return releases.find((release) => assetsForPlatform(release, platform).length) || null;
}

function renderPlatformCards(releases) {
  currentReleases = releases;
  const detectedName = platformDefinitions.find((item) => item.id === detectedDevice.platform)?.name;
  document.querySelector('#device-summary').textContent = detectedName
    ? `${detectedName} · ${detectedDevice.deviceType} · choose any platform`
    : 'Platform not detected · choose manually';

  document.querySelector('#platform-list').innerHTML = platformDefinitions.map((platform) => {
    const release = latestPlatformRelease(releases, platform.id);
    const files = release ? assetsForPlatform(release, platform.id) : [];
    const isRecommended = detectedDevice.platform === platform.id;
    const isSelected = selectedPlatform === platform.id;
    const version = release?.tag_name.replace(/^v/i, '');
    const unsignedMacFiles = files.filter(({ asset }) => asset.name.toLowerCase().includes('unsigned-not-notarized'));
    const signedMacFiles = files.filter(({ asset }) => asset.name.toLowerCase().includes('signed-notarized'));
    const unsignedWindowsFiles = files.filter(({ asset }) => asset.name.toLowerCase().includes('-unsigned.'));
    const signedWindowsFiles = files.filter(({ asset }) => asset.name.toLowerCase().includes('-signed.'));
    const unsignedLinuxFiles = files.filter(({ asset }) => asset.name.toLowerCase().includes('-unsigned.'));
    const macSigningStatus = unsignedMacFiles.length ? ' · unsigned / not notarized'
      : signedMacFiles.length ? ' · signed and notarized'
        : '';
    const windowsSigningStatus = unsignedWindowsFiles.length ? ' · unsigned'
      : signedWindowsFiles.length ? ' · Authenticode verified'
        : ' · signature unverified';
    const linuxSigningStatus = unsignedLinuxFiles.length ? ' · unsigned' : ' · signing status unverified';
    const status = platform.id === 'ios'
      ? 'No native iOS app published'
      : release ? `Available · v${escapeHTML(version)}${platform.id === 'macos' && files.length ? macSigningStatus || ' · signing status unverified' : platform.id === 'windows' && files.length ? windowsSigningStatus : platform.id === 'linux' && files.length ? linuxSigningStatus : ''}` : 'Planned · no installer published yet';
    const downloads = files.length
      ? `<div class="platform-downloads">${files.map(({ asset, fileType }) => `<a href="${escapeHTML(asset.browser_download_url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(fileType.label)} · ${formatSize(asset.size)}</a>`).join('')}</div>`
      : platform.id === 'ios'
        ? `<div class="platform-downloads"><a href="https://cruzflix.netlify.app/" target="_blank" rel="noopener noreferrer">Open the MoviesHub web app ↗</a></div>`
        : '<p class="platform-unavailable">A download link will appear here after a build is published.</p>';
    const macWarning = unsignedMacFiles.length
      ? '<p class="platform-warning">This macOS build is unsigned and not notarized. Gatekeeper may block it; unrestricted public installation is not supported.</p>'
      : platform.id === 'macos' && files.length
        ? signedMacFiles.length
          ? ''
          : '<p class="platform-warning">This macOS installer’s signing and notarization status could not be verified. Do not assume it is ready for public distribution.</p>'
      : '';
    const windowsWarning = platform.id === 'windows' && files.length
      ? unsignedWindowsFiles.length
        ? '<p class="platform-warning">These Windows installers are unsigned. The publisher cannot be verified; do not bypass SmartScreen or antivirus warnings.</p>'
        : signedWindowsFiles.length
          ? ''
          : '<p class="platform-warning">The Windows publisher signature is unverified. Do not assume this installer is trusted.</p>'
      : '';
    const linuxWarning = platform.id === 'linux' && files.length
      ? unsignedLinuxFiles.length
        ? '<p class="platform-warning">These Linux packages are unsigned. Compare the SHA-256 digest on GitHub before installing.</p>'
        : '<p class="platform-warning">Linux package signing status is unverified. Compare the SHA-256 digest on GitHub before installing.</p>'
      : '';
    const androidWarning = platform.id === 'android' && files.length
      ? '<p class="platform-warning">Sideloading can trigger Android security prompts. Do not bypass a Play Protect malware warning.</p>'
      : '';
    return `<article class="platform-card${release ? ' is-available' : ''}${isRecommended ? ' is-recommended' : ''}${isSelected ? ' is-selected' : ''}" data-platform="${platform.id}">
      <div class="platform-card-heading"><span class="platform-icon">${platform.icon}</span><h3>${escapeHTML(platform.cardTitle)}</h3>${isRecommended ? '<span class="platform-recommended-label">RECOMMENDED</span>' : ''}</div>
      <span class="platform-status">${status}${version ? ` <span class="platform-version">· ${escapeHTML(release.published_at ? dateFormat.format(new Date(release.published_at)) : 'release date unavailable')}</span>` : ''}</span>
      <p class="platform-details">${escapeHTML(platform.instructions)}</p>
      ${downloads}
      ${macWarning}
      ${windowsWarning}
      ${linuxWarning}
      ${androidWarning}
      <button class="platform-select" type="button" data-platform-select="${platform.id}" aria-pressed="${isSelected}">${isSelected ? 'Selected' : 'Choose this platform'}</button>
    </article>`;
  }).join('');
  updateRecommendedDownload();
}

function updateRecommendedDownload() {
  const selected = platformDefinitions.find((item) => item.id === selectedPlatform);
  const release = selected ? latestPlatformRelease(currentReleases, selected.id) : null;
  const files = release ? assetsForPlatform(release, selected.id) : [];
  const link = document.querySelector('#download');
  const eyebrow = document.querySelector('#platform-eyebrow');
  if (!selected) {
    eyebrow.textContent = 'MOVIESHUB DOWNLOADS';
    document.querySelector('#version').textContent = 'Choose a platform';
    document.querySelector('#release-meta').textContent = 'No platform detected · all options are listed below';
    link.href = '#platforms';
    link.removeAttribute('aria-disabled');
    document.querySelector('#download-label').textContent = 'Choose a download';
    return;
  }

  eyebrow.textContent = `MOVIESHUB FOR ${selected.name.toUpperCase()}`;
  if (files.length) {
    const { asset, fileType } = files[0];
    link.href = asset.browser_download_url;
    link.setAttribute('aria-disabled', 'false');
    document.querySelector('#download-label').textContent = `Download ${fileType.label}`;
    document.querySelector('#version').textContent = `${selected.name} · v${release.tag_name.replace(/^v/i, '')}`;
    document.querySelector('#release-meta').textContent = `${formatSize(asset.size)} · ${fileType.label}`;
  } else if (selected.id === 'ios') {
    link.href = 'https://cruzflix.netlify.app/';
    link.setAttribute('aria-disabled', 'false');
    document.querySelector('#download-label').textContent = 'Open MoviesHub in Safari';
    document.querySelector('#version').textContent = 'Web app available · no native iOS app';
    document.querySelector('#release-meta').textContent = 'Use the web app in Safari on iPhone or iPad';
  } else {
    link.href = '#platforms';
    link.setAttribute('aria-disabled', 'false');
    document.querySelector('#download-label').textContent = `${selected.name} build not released yet`;
    document.querySelector('#version').textContent = `${selected.name} · planned`;
    document.querySelector('#release-meta').textContent = 'No compatible installer has been published';
  }
}
function apkAsset(release) {
  return (release.assets || []).find((asset) =>
    (asset.name.toLowerCase() === 'movieshub.apk' || asset.name.toLowerCase().endsWith('.apk'))
      && asset.browser_download_url?.startsWith('https://github.com/')
  );
}
function formatSize(bytes) {
  if (!bytes) return 'File size unavailable';
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
function renderNotes(body) {
  const groups = [];
  let current = { title: "What's new", items: [] };
  groups.push(current);
  (body || fallbackNotes).split(/\r?\n/).forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line) return;
    const heading = line.match(/^#{1,3}\s+(.+)$/);
    if (heading) {
      current = { title: heading[1].replace(/[*_`]/g, '').trim(), items: [] };
      groups.push(current);
      return;
    }
    const item = line.replace(/^[-*+]\s+/, '').replace(/^\d+[.)]\s+/, '').trim();
    if (item) current.items.push(item);
  });
  const populated = groups.filter((group) => group.items.length);
  if (!populated.length) populated.push({ title: "What's new", items: [fallbackNotes] });
  return populated.map((group) => `<section class="release-note-group"><h3>${escapeHTML(group.title)}</h3><ul>${group.items.map((item) => `<li>${escapeHTML(item)}</li>`).join('')}</ul></section>`).join('');
}
async function releaseNotesFor(release) {
  try {
    const path = `release-notes/${encodeURIComponent(release.tag_name)}.md`;
    const response = await fetch(path);
    if (response.ok) return response.text();
  } catch {
    // Older releases may not have a site-side notes file.
  }
  return release.body || fallbackNotes;
}
async function fetchReleases() {
  const endpoint = forceFreshUpdateLookup ? `${api}&source=android-app` : api;
  let response = await fetch(endpoint, { headers: { Accept: 'application/json' } });
  if (response.status === 404 && ['localhost', '127.0.0.1'].includes(window.location.hostname)) {
    response = await fetch(publicApi, { headers: { Accept: 'application/vnd.github+json' } });
  }
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || `Release service returned ${response.status}`);
  forceFreshUpdateLookup = false;
  return body;
}
function startRequestedDownload() {
  if (!autoDownloadPending) return;
  const link = document.querySelector('#download');
  if (!link || link.getAttribute('aria-disabled') !== 'false' || !link.href) return;

  autoDownloadPending = false;
  history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`);
  document.querySelector('#release-meta').textContent = 'Starting the APK download. If it does not begin, tap Download APK.';
  link.click();
}
function renderRelease(release, isLatest, notes) {
  const asset = apkAsset(release);
  const version = release.tag_name.replace(/^v/i, '');
  const published = release.published_at ? dateFormat.format(new Date(release.published_at)) : 'Date unavailable';
  if (isLatest) {
    document.querySelector('#release-number').textContent = `v${version}`;
    document.querySelector('#release-title').textContent = release.name || `MoviesHub ${version}`;
    document.querySelector('#release-date').textContent = `Released ${published}`;
    document.querySelector('#release-notes').innerHTML = renderNotes(notes);
  }
  return `<article class="release-item"><b>v${escapeHTML(version)}</b><span>${escapeHTML(release.name || 'MoviesHub for Android')}</span><time>${escapeHTML(published)}</time>${asset ? `<a href="${escapeHTML(asset.browser_download_url)}">${formatSize(asset.size)} · Download APK ↗</a>` : '<span>No APK for this version</span>'}</article>`;
}
document.querySelector('#platform-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-platform-select]');
  if (!button) return;
  selectedPlatform = button.dataset.platformSelect;
  renderPlatformCards(currentReleases);
});
async function loadReleases() {
  if (releasesLoading) return;
  releasesLoading = true;
  try {
    const releases = (await fetchReleases()).filter((release) => !release.draft && !release.prerelease && /^v?\d+\.\d+\.\d+$/.test(release.tag_name));
    if (!releases.length) throw new Error('No published MoviesHub releases are available yet.');
    const platformSignature = JSON.stringify(releases.map((release) => [
      release.id,
      release.tag_name,
      (release.assets || []).map((asset) => [asset.id, asset.name, asset.size, asset.updated_at, asset.browser_download_url])
    ]));
    if (platformSignature !== currentPlatformSignature) {
      currentPlatformSignature = platformSignature;
      renderPlatformCards(releases);
    }

    const androidReleases = releases.filter(apkAsset);
    const requestedRelease = autoDownloadPending && requestedDownloadVersion
      ? androidReleases.find((release) => release.tag_name.replace(/^v/i, '') === requestedDownloadVersion)
      : null;
    const latest = requestedRelease || androidReleases[0];
    if (!latest) {
      document.querySelector('#release-number').textContent = '—';
      document.querySelector('#release-title').textContent = 'No Android APK has been published';
      document.querySelector('#release-date').textContent = 'Android download unavailable';
      document.querySelector('#release-notes').textContent = 'Check the platform list above for available MoviesHub downloads.';
      document.querySelector('#release-list').innerHTML = '<p class="muted">No Android APK is available yet. Other platforms may still have released downloads.</p>';
      return;
    }
    const asset = apkAsset(latest);
    const waitingForRequestedRelease = Boolean(
      autoDownloadPending && requestedDownloadVersion && (!requestedRelease || !asset)
    );
    const signature = JSON.stringify([
      latest.id, latest.tag_name, latest.published_at, latest.body,
      asset?.id, asset?.size, asset?.updated_at, asset?.browser_download_url,
      waitingForRequestedRelease, requestedDownloadVersion, platformSignature
    ]);
    if (signature !== renderedReleaseSignature) {
      renderedReleaseSignature = signature;
      document.querySelector('#release-list').innerHTML = androidReleases.filter((release) => release.id !== latest.id).length
        ? androidReleases.filter((release) => release.id !== latest.id).map((release) => renderRelease(release, false)).join('')
        : '<p class="muted">This is the first release. Earlier versions will show up here when they’re available.</p>';
      renderRelease(latest, true, latest.body || fallbackNotes);
      if (waitingForRequestedRelease) {
        const link = document.querySelector('#download');
        link.removeAttribute('href');
        link.setAttribute('aria-disabled', 'true');
        document.querySelector('#version').textContent = `Preparing version ${requestedDownloadVersion}`;
        document.querySelector('#release-number').textContent = `v${requestedDownloadVersion}`;
        document.querySelector('#release-title').textContent = 'Waiting for the matching APK';
        document.querySelector('#release-date').textContent = 'Checking the published release';
        document.querySelector('#download-label').textContent = 'Preparing download';
        document.querySelector('#release-meta').textContent = 'This page will download the version announced in the app as soon as its APK is available.';
        document.querySelector('#release-notes').textContent = 'The download will start automatically when the matching release is ready.';
      } else {
        const latestTag = latest.tag_name;
        const latestNotes = await releaseNotesFor(latest);
        if (renderedReleaseSignature === signature && latest.tag_name === latestTag) {
          document.querySelector('#release-notes').innerHTML = renderNotes(latestNotes);
        }
      }
    }
    if (!waitingForRequestedRelease) startRequestedDownload();
  } catch (error) {
    if (renderedReleaseSignature) return;
    document.querySelector('#platform-list').innerHTML = '<p class="muted">We couldn’t load available downloads. Try again shortly.</p>';
    document.querySelector('#version').textContent = 'Couldn’t load platform availability';
    document.querySelector('#download-label').textContent = 'Downloads unavailable right now';
    document.querySelector('#release-meta').textContent = 'We couldn’t load the latest release. Try again shortly.';
    document.querySelector('#release-title').textContent = "What's new is unavailable";
    document.querySelector('#release-notes').textContent = 'Please refresh the page in a little while.';
    document.querySelector('#release-list').innerHTML = '<p class="muted">We couldn’t load previous versions. Try again shortly.</p>';
  } finally {
    releasesLoading = false;
  }
}
document.querySelector('#year').textContent = new Date().getFullYear();
loadReleases();
window.setInterval(() => {
  if (!document.hidden) void loadReleases();
}, 60_000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void loadReleases();
});
