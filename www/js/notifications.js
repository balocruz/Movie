import { apiGet } from "./api.js";
import { getHistory, getMyList } from "./storage.js";

const PREFERENCES_KEY = "movieshub.notifications.preferences.v1";
const LAST_CHECK_KEY = "movieshub.notifications.lastCheck.v1";
const RECENT_ALERTS_KEY = "movieshub.notifications.recentAlerts.v1";
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const MAX_LOOKBACK_MS = 7 * CHECK_INTERVAL_MS;
const CHANNEL_ID = "movieshub-discovery";

function readJson(key, fallback) {
    try {
        const value = JSON.parse(localStorage.getItem(key) || "null");
        return value && typeof value === "object" ? value : fallback;
    } catch {
        return fallback;
    }
}

function readPreferences() {
    const saved = readJson(PREFERENCES_KEY, {});
    return {
        enabled: saved.enabled === true,
        promptSeen: saved.promptSeen === true
    };
}

function writePreferences(preferences) {
    try {
        localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
        document.body.classList.toggle("notifications-enabled", preferences.enabled);
        const button = document.getElementById("notification-preferences-button");
        button?.setAttribute("aria-pressed", String(preferences.enabled));
        return true;
    } catch (error) {
        console.warn("MoviesHub couldn't save notification preferences:", error);
        return false;
    }
}

function dateString(date) {
    return date.toISOString().slice(0, 10);
}

function itemKey(item) {
    return `${item.media_type}:${Number(item.id)}`;
}

function normalizedGenres(item) {
    return new Set((Array.isArray(item?.genre_ids) ? item.genre_ids : [])
        .map(Number)
        .filter((id) => Number.isInteger(id) && id > 0));
}

function getTasteSignals() {
    const signals = [
        ...getMyList().map((item) => ({ item, source: "list", weight: 3 })),
        ...getHistory().map((item) => ({ item, source: "history", weight: 1 }))
    ].filter(({ item }) => item?.id && ["movie", "tv"].includes(item.media_type) && normalizedGenres(item).size);

    const excluded = new Set([
        ...getMyList(),
        ...getHistory()
    ].filter((item) => item?.id && ["movie", "tv"].includes(item.media_type)).map(itemKey));

    return { signals, excluded };
}

function pickForLibrary(candidates, signals, excluded) {
    const ranked = [];
    for (const candidate of candidates || []) {
        if (!candidate?.id || !["movie", "tv"].includes(candidate.media_type) || excluded.has(itemKey(candidate))) continue;
        const candidateGenres = normalizedGenres(candidate);
        if (!candidateGenres.size) continue;

        for (const signal of signals) {
            if (signal.item.media_type !== candidate.media_type) continue;
            const overlap = [...normalizedGenres(signal.item)].filter((genre) => candidateGenres.has(genre)).length;
            if (!overlap) continue;
            ranked.push({
                candidate,
                source: signal,
                score: overlap * signal.weight,
                popularity: Number(candidate.popularity) || 0
            });
        }
    }

    ranked.sort((left, right) => right.score - left.score || right.popularity - left.popularity);
    return ranked[0] || null;
}

function readRecentAlerts(now = Date.now()) {
    const entries = readJson(RECENT_ALERTS_KEY, []);
    if (!Array.isArray(entries)) return [];
    return entries.filter((entry) => entry && typeof entry.key === "string"
        && Number(entry.at) > now - 30 * 24 * 60 * 60 * 1000);
}

function rememberAlert(item, now = Date.now()) {
    try {
        const entries = readRecentAlerts(now).filter((entry) => entry.key !== itemKey(item));
        entries.unshift({ key: itemKey(item), at: now });
        localStorage.setItem(RECENT_ALERTS_KEY, JSON.stringify(entries.slice(0, 40)));
    } catch (error) {
        console.warn("MoviesHub couldn't save its notification history:", error);
    }
}

function filterRecentAlerts(items) {
    const alreadyNotified = new Set(readRecentAlerts().map((entry) => entry.key));
    return items.filter((item) => !alreadyNotified.has(itemKey(item)));
}

async function getNewPremieres(lastCheckAt, now) {
    const startDate = new Date(Math.max(lastCheckAt, now - MAX_LOOKBACK_MS));
    const endDate = new Date(now);
    const from = dateString(startDate);
    const to = dateString(endDate);
    const params = new URLSearchParams({ sort_by: "popularity.desc", page: "1" });

    const [shows, movies] = await Promise.all([
        apiGet(`/discover/tv?${new URLSearchParams({ ...Object.fromEntries(params), "first_air_date.gte": from, "first_air_date.lte": to })}`),
        apiGet(`/discover/movie?${new URLSearchParams({ ...Object.fromEntries(params), "primary_release_date.gte": from, "primary_release_date.lte": to })}`)
    ]);

    const titles = [
        ...(shows?.results || []).map((item) => ({ ...item, media_type: "tv" })),
        ...(movies?.results || []).map((item) => ({ ...item, media_type: "movie" }))
    ].filter((item) => item.id && (item.name || item.title));
    return filterRecentAlerts(titles).sort((left, right) =>
        (Number(right.popularity) || 0) - (Number(left.popularity) || 0)
    );
}

async function getTrendingTitles() {
    const response = await apiGet("/trending/all/week");
    return (response?.results || []).map((item) => ({
        ...item,
        media_type: item.media_type
    })).filter((item) => item.id && ["movie", "tv"].includes(item.media_type));
}

function makeNotification(item, kind, source = null) {
    const title = String(item.title || item.name || "A new title").trim();
    const mediaLabel = item.media_type === "tv" ? "series" : "movie";
    let notificationTitle;
    let body;

    if (kind === "premiere") {
        notificationTitle = `New ${mediaLabel} to discover`;
        body = `${title} has a new release. Tap to explore its details in MoviesHub.`;
    } else {
        notificationTitle = "A pick for your next watch";
        const seed = source?.item?.title || source?.item?.name;
        body = seed
            ? source.source === "list"
                ? `Since you saved ${seed}, ${title} may be a good fit. Tap for details.`
                : `Based on your recent watching, ${title} may be a good fit. Tap for details.`
            : `Take a look at ${title} in MoviesHub.`;
    }

    return {
        title: notificationTitle,
        body: body.slice(0, 180),
        extra: {
            item: {
                id: Number(item.id),
                media_type: item.media_type,
                title: title.slice(0, 100),
                name: title.slice(0, 100),
                release_date: item.release_date || "",
                first_air_date: item.first_air_date || "",
                poster_path: item.poster_path || "",
                genre_ids: Array.isArray(item.genre_ids) ? item.genre_ids.slice(0, 10) : []
            }
        }
    };
}

export function createNotifications() {
    const button = document.getElementById("notification-preferences-button");
    const dialog = document.getElementById("notification-dialog");
    const description = document.getElementById("notification-description");
    const status = document.getElementById("notification-status");
    const enableButton = document.getElementById("notification-enable");
    const disableButton = document.getElementById("notification-disable");
    const closeButton = document.getElementById("notification-dialog-close");
    const laterButton = document.getElementById("notification-later");
    let plugin = null;
    let checkPromise = null;

    function showStatus(message) {
        if (!status) return;
        status.textContent = message;
        status.hidden = !message;
    }

    function showPreferences() {
        const preferences = readPreferences();
        if (description) {
            description.textContent = preferences.enabled
                ? "Alerts are checked when you open MoviesHub. We use your saved titles and watch history on this device, send no more than one alert per day, and don't check in the background."
                : "Get an occasional note when a new series premieres or a title matches your saved list. MoviesHub checks when you open the app—not in the background—and keeps your library on this device.";
        }
        if (enableButton) enableButton.hidden = preferences.enabled;
        if (disableButton) disableButton.hidden = !preferences.enabled;
        showStatus("");
        if (dialog?.showModal) dialog.showModal();
        else dialog?.setAttribute("open", "");
    }

    function dismissPreferences() {
        const preferences = readPreferences();
        if (!preferences.enabled) writePreferences({ ...preferences, promptSeen: true });
        dialog?.close?.();
    }

    async function notify(item, kind, source = null) {
        if (!plugin) return false;
        const message = makeNotification(item, kind, source);
        try {
            await plugin.schedule({
                notifications: [{
                    id: Math.max(1, Math.floor(Date.now() % 2147483646)),
                    title: message.title,
                    body: message.body,
                    schedule: { at: new Date(Date.now() + 900) },
                    channelId: CHANNEL_ID,
                    extra: message.extra
                }]
            });
            rememberAlert(item);
            return true;
        } catch (error) {
            console.warn("MoviesHub couldn't display a notification:", error);
            return false;
        }
    }

    async function checkForContent(forcePersonalPick = false) {
        if (!plugin || checkPromise || !readPreferences().enabled) return;
        const now = Date.now();
        let lastCheckAt = 0;
        try {
            lastCheckAt = Number(localStorage.getItem(LAST_CHECK_KEY)) || 0;
        } catch {
            lastCheckAt = 0;
        }
        if (!forcePersonalPick && lastCheckAt && now - lastCheckAt < CHECK_INTERVAL_MS) return;

        checkPromise = (async () => {
            try {
                const permission = await plugin.checkPermissions();
                if (permission.display !== "granted") return;

                const { signals, excluded } = getTasteSignals();
                let newTitles = [];
                if (lastCheckAt) newTitles = await getNewPremieres(lastCheckAt, now);

                let selection = null;
                if (newTitles.length && signals.length) {
                    selection = pickForLibrary(newTitles, signals, excluded);
                }
                if (selection) {
                    if (!await notify(selection.candidate, "pick", selection.source)) {
                        throw new Error("The personalized notification couldn't be scheduled.");
                    }
                } else if (newTitles.length) {
                    if (!await notify(newTitles[0], "premiere")) {
                        throw new Error("The premiere notification couldn't be scheduled.");
                    }
                } else if (signals.length) {
                    const trending = await getTrendingTitles();
                    selection = pickForLibrary(trending, signals, excluded);
                    if (selection && !await notify(selection.candidate, "pick", selection.source)) {
                        throw new Error("The personalized notification couldn't be scheduled.");
                    }
                }

                localStorage.setItem(LAST_CHECK_KEY, String(now));
            } catch (error) {
                console.warn("MoviesHub couldn't check for new title alerts:", error);
            } finally {
                checkPromise = null;
            }
        })();
        return checkPromise;
    }

    async function enableNotifications() {
        if (!plugin) return;
        showStatus("Waiting for Android notification permission…");
        try {
            const current = await plugin.checkPermissions();
            const permission = current.display === "granted" ? current : await plugin.requestPermissions();
            if (permission.display !== "granted") {
                showStatus("Notifications are off. You can allow them later in Android settings.");
                writePreferences({ enabled: false, promptSeen: true });
                return;
            }

            writePreferences({ enabled: true, promptSeen: true });
            dialog?.close?.();
            await checkForContent(true);
        } catch (error) {
            console.warn("MoviesHub couldn't request notification permission:", error);
            showStatus("Android couldn't enable notifications. Please try again from the bell button.");
        }
    }

    function disableNotifications() {
        writePreferences({ enabled: false, promptSeen: true });
        dialog?.close?.();
    }

    async function initialize() {
        const capacitor = window.Capacitor;
        const nativePlatform = capacitor?.getPlatform?.();
        plugin = capacitor?.Plugins?.LocalNotifications || null;
        if (!plugin || nativePlatform === "web") return;

        document.body.classList.add("notifications-native");
        writePreferences(readPreferences());
        try {
            await plugin.createChannel({
                id: CHANNEL_ID,
                name: "MoviesHub discoveries",
                description: "New premieres and occasional personalized movie or TV picks",
                importance: 4,
                lights: true,
                lightColor: "#e50914",
                vibration: true
            });
        } catch (error) {
            console.warn("MoviesHub notification channel setup was unavailable:", error);
        }

        button?.addEventListener("click", showPreferences);
        enableButton?.addEventListener("click", () => void enableNotifications());
        disableButton?.addEventListener("click", disableNotifications);
        closeButton?.addEventListener("click", dismissPreferences);
        laterButton?.addEventListener("click", dismissPreferences);
        dialog?.addEventListener("cancel", dismissPreferences);
        dialog?.addEventListener("click", (event) => {
            if (event.target === dialog) dismissPreferences();
        });

        try {
            await plugin.addListener("localNotificationActionPerformed", (event) => {
                const item = event?.notification?.extra?.item;
                if (!item || !Number.isInteger(Number(item.id)) || !["movie", "tv"].includes(item.media_type)) return;
                window.dispatchEvent(new CustomEvent("movieshub:open-notification-title", {
                    detail: { item: { ...item, id: Number(item.id) }, mediaType: item.media_type }
                }));
            });
            const app = capacitor?.Plugins?.App;
            await app?.addListener?.("appStateChange", ({ isActive }) => {
                if (isActive) void checkForContent();
            });
        } catch (error) {
            console.warn("MoviesHub notification listeners couldn't be registered:", error);
        }

        if (readPreferences().enabled) {
            void checkForContent();
        } else if (!readPreferences().promptSeen) {
            window.setTimeout(() => {
                if (!dialog?.open && !document.hidden) showPreferences();
            }, 5000);
        }
    }

    return { initialize };
}
