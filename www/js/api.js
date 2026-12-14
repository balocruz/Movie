import { TMDB_FUNCTION_URL, TMDB_NATIVE_FUNCTION_URL } from "./config.js";
const API_ROOT = "https://api.themoviedb.org/3";
const API_ORIGIN = "https://api.themoviedb.org";

export const CATEGORIES = [
    { title: "Trending Movies", url: `${API_ROOT}/trending/movie/week`, type: "movie", featured: true },
    { title: "Popular Movies", url: `${API_ROOT}/movie/popular`, type: "movie" },
    { title: "Trending TV Shows", url: `${API_ROOT}/trending/tv/week`, type: "tv" },
    { title: "Popular TV Shows", url: `${API_ROOT}/tv/popular`, type: "tv" },
    { title: "Top Rated Movies", url: `${API_ROOT}/movie/top_rated`, type: "movie" },
    { title: "Now Playing in Theatres", url: `${API_ROOT}/movie/now_playing`, type: "movie" },
    { title: "Coming Soon", url: `${API_ROOT}/movie/upcoming`, type: "movie" },
    { title: "Top Rated TV Shows", url: `${API_ROOT}/tv/top_rated`, type: "tv" },
    { title: "Currently Airing", url: `${API_ROOT}/tv/on_the_air`, type: "tv" },
    { title: "Top 5 Action Movies", url: `${API_ROOT}/discover/movie?with_genres=28&sort_by=popularity.desc`, type: "movie", ranked: true },
    { title: "Top 5 Sci-Fi Movies", url: `${API_ROOT}/discover/movie?with_genres=878&sort_by=popularity.desc`, type: "movie", ranked: true },
    { title: "Top 5 Horror Movies", url: `${API_ROOT}/discover/movie?with_genres=27&sort_by=popularity.desc`, type: "movie", ranked: true },
    { title: "Top 5 Adventure Movies", url: `${API_ROOT}/discover/movie?with_genres=12&sort_by=popularity.desc`, type: "movie", ranked: true },
    { title: "Top 5 Thrillers", url: `${API_ROOT}/discover/movie?with_genres=53&sort_by=popularity.desc`, type: "movie", ranked: true },
    { title: "Top 5 Crime Series", url: `${API_ROOT}/discover/tv?with_genres=80&sort_by=popularity.desc`, type: "tv", ranked: true },
    { title: "Top 5 Sci-Fi Series", url: `${API_ROOT}/discover/tv?with_genres=10765&sort_by=popularity.desc`, type: "tv", ranked: true },
    { title: "Top 5 Drama Series", url: `${API_ROOT}/discover/tv?with_genres=18&sort_by=popularity.desc`, type: "tv", ranked: true },
    { title: "Popular Anime Series", url: `${API_ROOT}/discover/tv?with_genres=16&with_origin_country=JP&sort_by=popularity.desc`, type: "tv", ranked: true, anime: true },
    { title: "Top Rated Anime", url: `${API_ROOT}/discover/tv?with_genres=16&with_origin_country=JP&sort_by=vote_average.desc&vote_count.gte=100`, type: "tv", ranked: true, anime: true },
    { title: "Anime Movies", url: `${API_ROOT}/discover/movie?with_genres=16&with_origin_country=JP&sort_by=popularity.desc`, type: "movie", ranked: true, anime: true },
    { title: "Trending Anime", url: `${API_ROOT}/trending/tv/week`, type: "tv", ranked: true, animeTrending: true }
];

const responseCache = new Map();
const CACHE_TTL_MS = 120_000;
const STARTUP_CACHE_KEY = "movieshub.home.trendingMovies.v1";
const STARTUP_CACHE_TTL_MS = 30 * 60 * 1000;
const TMDB_REQUEST_TIMEOUT_MS = 12_000;
// Keep the first featured request alive until TMDB responds, as in the older
// startup flow. A short client-side abort was turning slow responses into a
// false startup failure and a retry loop.
export const STARTUP_REQUEST_TIMEOUT_MS = 0;

function getTMDBFunctionUrl(pathOrUrl) {
    const apiUrl = pathOrUrl.startsWith("http")
        ? new URL(pathOrUrl)
        : new URL(pathOrUrl.replace(/^\/+/, ""), `${API_ROOT}/`);
    if (apiUrl.origin !== API_ORIGIN || !apiUrl.pathname.startsWith("/3/") || apiUrl.hash) {
        throw new Error("TMDB requests must use an allowed API v3 endpoint.");
    }

    const isNativeOrigin = window.location.protocol === "capacitor:"
        || (window.location.protocol === "https:" && window.location.hostname === "localhost");
    const isDesktopOrigin = window.location.protocol === "tauri:"
        || window.location.hostname === "tauri.localhost";
    const functionUrl = new URL(
        isNativeOrigin || isDesktopOrigin ? TMDB_NATIVE_FUNCTION_URL : TMDB_FUNCTION_URL,
        window.location.href
    );
    functionUrl.searchParams.set("path", `${apiUrl.pathname.slice("/3/".length)}${apiUrl.search}`);
    return functionUrl.href;
}

function readStartupCache() {
    try {
        const entry = JSON.parse(localStorage.getItem(STARTUP_CACHE_KEY) || "null");
        if (!entry || Date.now() - Number(entry.timestamp) > STARTUP_CACHE_TTL_MS
            || !Array.isArray(entry.data?.results)) return null;
        return entry.data;
    } catch {
        return null;
    }
}

export function hasStartupCache() {
    return Boolean(readStartupCache());
}

function writeStartupCache(data) {
    if (!Array.isArray(data?.results)) return;
    const fields = [
        "id", "title", "name", "original_title", "release_date", "first_air_date",
        "vote_average", "poster_path", "backdrop_path", "genre_ids", "overview", "popularity"
    ];
    const compact = {
        page: data.page,
        total_pages: data.total_pages,
        results: data.results.map((item) => {
            const compactItem = {};
            fields.forEach((field) => {
                if (typeof item?.[field] !== "undefined") compactItem[field] = item[field];
            });
            return compactItem;
        })
    };
    try {
        localStorage.setItem(STARTUP_CACHE_KEY, JSON.stringify({ timestamp: Date.now(), data: compact }));
    } catch {
        // Storage can be unavailable or full; normal network loading still works.
    }
}

export async function apiGet(pathOrUrl, {
    cacheForStartup = false,
    timeoutMs = TMDB_REQUEST_TIMEOUT_MS
} = {}) {
    const url = getTMDBFunctionUrl(pathOrUrl);
    const cached = responseCache.get(url);
    if (cached?.data && Date.now() - cached.timestamp < CACHE_TTL_MS) return cached.data;
    if (cached?.promise) return cached.promise;
    if (cacheForStartup) {
        const startupData = readStartupCache();
        if (startupData) {
            responseCache.set(url, { data: startupData, timestamp: Date.now() });
            return startupData;
        }
    }
    const controller = timeoutMs > 0 ? new AbortController() : null;
    const timeoutId = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : null;
    const promise = fetch(url, {
        headers: { accept: "application/json" },
        ...(controller ? { signal: controller.signal } : {})
    }).then((response) => {
        if (!response.ok) throw new Error(`TMDB request failed: ${response.status}`);
        return response.json();
    }).then((data) => {
        responseCache.set(url, { data, timestamp: Date.now() });
        if (cacheForStartup) writeStartupCache(data);
        return data;
    }).catch((error) => {
        responseCache.delete(url);
        throw error;
    }).finally(() => {
        if (timeoutId !== null) window.clearTimeout(timeoutId);
    });
    responseCache.set(url, { promise, timestamp: Date.now() });
    return promise;
}

export function getYear(dateString) {
    return dateString ? dateString.slice(0, 4) : "N/A";
}

export function imageUrl(path, size = "w500") {
    return path ? `https://image.tmdb.org/t/p/${size}${path}` : "";
}

export function backdropImageSize() {
    return window.matchMedia?.("(max-width: 760px)").matches ? "w780" : "w1280";
}

export function mediaTitle(item) {
    return item.title || item.name || "Untitled";
}
