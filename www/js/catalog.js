import { apiGet, CATEGORIES, hasStartupCache, STARTUP_REQUEST_TIMEOUT_MS } from "./api.js";
import { createMovieCard } from "./cards.js";

const MAX_PARALLEL_HOME_REQUESTS = 2;
const ROW_SIZE = 5;

export function createCatalog({ container, onOpen, isPlaying, minimizePlayer, onFeatured, onFeaturedError, onHomeReady, onHomeStart, onExpanded }) {
    let currentCategory = null;
    let currentPage = 1;
    let totalPages = 1;
    let isLoadingMore = false;
    let expandedGrid = null;
    let expandedLoader = null;
    let catalogRequestId = 0;
    let currentGenre = null;
    let homeObserver = null;
    let activeHomeLoads = 0;
    let homeQueue = [];
    let homeSections = [];
    const failedRowRetries = new Map();
    let sharedRetryContainer = null;

    function clearFailedRowRetries() {
        failedRowRetries.clear();
        sharedRetryContainer?.remove();
        sharedRetryContainer = null;
    }

    function updateSharedRetryControl() {
        if (!failedRowRetries.size) {
            sharedRetryContainer?.remove();
            sharedRetryContainer = null;
            return;
        }
        if (!sharedRetryContainer) {
            const retryContainer = document.createElement("div");
            retryContainer.className = "catalog-retry-container";
            const retry = document.createElement("button");
            retry.type = "button";
            retry.className = "catalog-retry";
            retry.textContent = "Try again";
            retry.addEventListener("click", () => {
                const retries = [...failedRowRetries.values()];
                clearFailedRowRetries();
                retries.forEach((retryRow) => retryRow());
            });
            retryContainer.appendChild(retry);
            sharedRetryContainer = retryContainer;
        }
        if (sharedRetryContainer.parentElement !== container) container.appendChild(sharedRetryContainer);
    }

    function createSection(category) {
        const section = document.createElement("section");
        section.className = `category-row${category.ranked ? " is-ranked" : ""}${category.anime ? " is-anime" : ""}`;
        section.dataset.categoryTitle = category.title;

        const header = document.createElement("div");
        header.className = "category-header-wrapper";
        const heading = document.createElement("h2");
        heading.className = "category-title";
        heading.textContent = category.title;
        header.appendChild(heading);

        const more = document.createElement("button");
        more.className = "see-more-btn";
        more.type = "button";
        more.textContent = "See all";
        more.addEventListener("click", () => showExpanded(category));
        header.appendChild(more);
        section.appendChild(header);

        const row = document.createElement("div");
        row.className = "horizontal-row";
        row.setAttribute("aria-label", category.title);
        section.appendChild(row);
        return section;
    }

    function renderItems(row, items, category) {
        row.replaceChildren();
        const unique = new Map();
        (items || []).forEach((item) => {
            if (item && item.id && item.media_type !== "person" && !unique.has(item.id)) unique.set(item.id, item);
        });
        const matchingItems = [...unique.values()].filter((item) => !category.animeTrending
            || (item.genre_ids || []).includes(16) && (item.origin_country || []).includes("JP"));
        matchingItems.slice(0, category.ranked ? ROW_SIZE : 20).forEach((item, index) => {
            const card = createMovieCard(item, { type: category.type, onOpen });
            card.dataset.tmdbId = String(item.id);
            if (category.ranked) {
                card.classList.add("ranked-movie-card");
                card.dataset.rank = String(index + 1);
                card.setAttribute("aria-label", `${category.title}, number ${index + 1}: ${item.title || item.name || "Untitled"}`);
            }
            row.appendChild(card);
        });
        if (!row.childElementCount) {
            const empty = document.createElement("p");
            empty.className = "catalog-inline-state";
            empty.textContent = category.animeTrending
                ? "No Japanese-origin anime appeared in this week's trending TV results."
                : "No titles are available in this section right now.";
            row.appendChild(empty);
        }
    }

    function finishHomeRequest(category, section, requestId, data, error = null) {
        if (requestId !== catalogRequestId) return;
        const row = section.querySelector(".horizontal-row");
        section.classList.remove("is-loading");
        section.dataset.loading = "false";
        if (error) {
            const message = document.createElement("p");
            message.className = "catalog-inline-state";
            message.textContent = "This row couldn't load.";
            row.replaceChildren(message);
            failedRowRetries.set(section, () => enqueueHomeCategory(category, section, requestId));
            updateSharedRetryControl();
            console.warn(`Failed loading ${category.title}:`, error);
        } else {
            failedRowRetries.delete(section);
            updateSharedRetryControl();
            section.dataset.loaded = "true";
            const items = data?.results || [];
            if (category.featured) onFeatured?.(items);
            renderItems(row, items, category);
        }
        if (category.featured) {
            if (error) onFeaturedError?.(error);
            onHomeReady?.();
        }
    }

    function pumpHomeQueue() {
        while (activeHomeLoads < MAX_PARALLEL_HOME_REQUESTS && homeQueue.length) {
            const task = homeQueue.shift();
            if (task.requestId !== catalogRequestId) continue;
            activeHomeLoads++;
            apiGet(task.category.url, {
                cacheForStartup: Boolean(task.category.featured),
                timeoutMs: task.category.featured ? STARTUP_REQUEST_TIMEOUT_MS : undefined
            })
                .then((data) => finishHomeRequest(task.category, task.section, task.requestId, data))
                .catch((error) => finishHomeRequest(task.category, task.section, task.requestId, null, error))
                .finally(() => {
                    activeHomeLoads--;
                    pumpHomeQueue();
                });
        }
    }

    function enqueueHomeCategory(category, section, requestId) {
        if (requestId !== catalogRequestId || section.dataset.loaded === "true" || section.dataset.loading === "true") return;
        failedRowRetries.delete(section);
        updateSharedRetryControl();
        section.dataset.loading = "true";
        section.classList.add("is-loading");
        homeQueue.push({ category, section, requestId });
        pumpHomeQueue();
    }

    function loadHome() {
        const requestId = ++catalogRequestId;
        currentGenre = null;
        currentCategory = null;
        isLoadingMore = false;
        expandedGrid = null;
        expandedLoader = null;
        homeQueue = [];
        homeObserver?.disconnect();
        homeObserver = null;
        homeSections = [];
        clearFailedRowRetries();
        onHomeStart?.();
        container.replaceChildren();
        if (!navigator.onLine && !hasStartupCache()) {
            onFeaturedError?.();
            onHomeReady?.();
            showOfflineState();
            return;
        }

        const sections = CATEGORIES.map((category) => {
            const section = createSection(category);
            section.classList.add("is-loading");
            section.dataset.loading = "false";
            section.dataset.loaded = "false";
            container.appendChild(section);
            return { category, section };
        });
        homeSections = sections;
        if ("IntersectionObserver" in window) {
            homeObserver = new IntersectionObserver((entries) => {
                entries.forEach((entry) => {
                    if (!entry.isIntersecting) return;
                    const section = entry.target;
                    homeObserver.unobserve(section);
                    const record = sections.find((item) => item.section === section);
                    if (record) {
                        enqueueHomeCategory(record.category, section, requestId);
                    }
                });
            }, { rootMargin: "500px 0px", threshold: 0.01 });
            sections.forEach(({ section }) => homeObserver.observe(section));
        } else {
            sections.slice(0, 3).forEach(({ category, section }) => enqueueHomeCategory(category, section, requestId));
        }
    }

    function showOfflineState() {
        const status = document.createElement("div");
        status.className = "state-message offline-state";
        status.setAttribute("role", "status");
        const message = document.createElement("p");
        message.textContent = navigator.onLine
            ? "Couldn't load movies and shows. Check your connection and try again."
            : "You're offline. Connect to the internet, then try again.";
        const retry = document.createElement("button");
        retry.className = "secondary-action";
        retry.type = "button";
        retry.textContent = "Retry";
        retry.addEventListener("click", loadHome);
        status.append(message, retry);
        container.replaceChildren(status);
    }

    async function loadGenre(movieGenreId, tvGenreId, genreName, tvGenreName = genreName) {
        const requestId = ++catalogRequestId;
        currentGenre = { movieGenreId, tvGenreId, genreName, tvGenreName };
        isLoadingMore = false;
        expandedGrid = null;
        expandedLoader = null;
        homeObserver?.disconnect();
        homeSections = [];
        homeQueue = [];
        currentCategory = null;
        container.replaceChildren();
        const categories = [];
        if (movieGenreId) {
            const base = `https://api.themoviedb.org/3/discover/movie?with_genres=${encodeURIComponent(movieGenreId)}`;
            categories.push({ title: `Popular ${genreName} Movies`, url: `${base}&sort_by=popularity.desc`, type: "movie" });
            categories.push({ title: `Top Rated ${genreName} Movies`, url: `${base}&sort_by=vote_average.desc&vote_count.gte=100`, type: "movie" });
        }
        if (tvGenreId) {
            const base = `https://api.themoviedb.org/3/discover/tv?with_genres=${encodeURIComponent(tvGenreId)}`;
            categories.push({ title: `Popular ${tvGenreName} TV Shows`, url: `${base}&sort_by=popularity.desc`, type: "tv" });
            categories.push({ title: `Top Rated ${tvGenreName} TV Shows`, url: `${base}&sort_by=vote_average.desc&vote_count.gte=50`, type: "tv" });
        }
        if (!categories.length) {
            showMessage(`No ${genreName.toLowerCase()} titles found.`);
            return;
        }

        const rows = categories.map((category) => {
            const section = createSection(category);
            const row = section.querySelector(".horizontal-row");
            section.classList.add("is-loading");
            const message = document.createElement("p");
            message.className = "catalog-inline-state";
            message.textContent = "Loading titles...";
            row.replaceChildren(message);
            container.appendChild(section);
            return { category, section, row };
        });

        async function loadGenreRow(category, section, row) {
            failedRowRetries.delete(section);
            updateSharedRetryControl();
            section.classList.add("is-loading");
            const message = document.createElement("p");
            message.className = "catalog-inline-state";
            message.textContent = "Loading titles...";
            row.replaceChildren(message);
            try {
                const data = await apiGet(category.url);
                if (requestId !== catalogRequestId) return null;
                const items = data?.results || [];
                section.classList.remove("is-loading");
                section.dataset.loaded = "true";
                failedRowRetries.delete(section);
                updateSharedRetryControl();
                renderItems(row, items, category);
                return items.length > 0;
            } catch (error) {
                if (requestId !== catalogRequestId) return null;
                section.classList.remove("is-loading");
                console.warn(`Failed loading ${category.title}:`, error);
                message.textContent = "This row couldn't load.";
                row.replaceChildren(message);
                failedRowRetries.set(section, () => loadGenreRow(category, section, row));
                updateSharedRetryControl();
                return null;
            }
        }

        clearFailedRowRetries();
        try {
            const results = await Promise.all(rows.map(({ category, section, row }) =>
                loadGenreRow(category, section, row)
            ));
            if (requestId !== catalogRequestId) return;
            if (results.every((hasResults) => hasResults === false)) showMessage(`No ${genreName.toLowerCase()} titles found.`);
        } catch (error) {
            if (requestId !== catalogRequestId) return;
            console.error("Genre fetch failed:", error);
            showMessage(`Could not load ${genreName.toLowerCase()} titles. Please try again.`);
        }
    }

    function showResults(title, items, emptyMessage = "No titles found.") {
        catalogRequestId++;
        clearFailedRowRetries();
        currentGenre = null;
        homeObserver?.disconnect();
        homeSections = [];
        currentCategory = null;
        isLoadingMore = false;
        expandedGrid = null;
        expandedLoader = null;
        container.replaceChildren();
        if (!items.length) {
            showMessage(emptyMessage);
            return;
        }
        const category = { title, type: null };
        const section = createSection(category);
        section.querySelector(".see-more-btn").hidden = true;
        renderItems(section.querySelector(".horizontal-row"), items, category);
        container.appendChild(section);
    }

    function showMessage(message, loading = false) {
        clearFailedRowRetries();
        const status = document.createElement("p");
        status.className = loading ? "state-message is-loading" : "state-message";
        status.textContent = message;
        container.replaceChildren(status);
    }

    async function showExpanded(category) {
        const requestId = ++catalogRequestId;
        clearFailedRowRetries();
        homeObserver?.disconnect();
        homeQueue = [];
        homeSections = [];
        currentCategory = category;
        onExpanded?.();
        currentPage = 1;
        totalPages = 1;
        isLoadingMore = false;
        if (isPlaying()) minimizePlayer();
        container.replaceChildren();

        const section = document.createElement("section");
        section.className = "expanded-category";
        const back = document.createElement("button");
        back.type = "button";
        back.className = "back-button";
        back.textContent = "Back to titles";
        back.addEventListener("click", () => {
            if (currentGenre) {
                const { movieGenreId, tvGenreId, genreName, tvGenreName } = currentGenre;
                loadGenre(movieGenreId, tvGenreId, genreName, tvGenreName);
            } else {
                loadHome();
            }
        });
        const heading = document.createElement("h2");
        heading.className = "page-title";
        heading.textContent = category.title;
        const grid = document.createElement("div");
        grid.className = "grid-container expanded-grid";
        const loader = document.createElement("p");
        loader.className = "loading-indicator active infinite-loader";
        loader.textContent = "Loading titles...";
        expandedGrid = grid;
        expandedLoader = loader;
        section.append(back, heading, grid, loader);
        container.appendChild(section);
        await fetchNextPage(requestId);
    }

    async function fetchNextPage(requestId = catalogRequestId) {
        if (!currentCategory || isLoadingMore || currentPage > totalPages) return;
        const category = currentCategory;
        const grid = expandedGrid;
        const loader = expandedLoader;
        if (!grid || !loader) return;
        isLoadingMore = true;
        loader.classList.add("active");
        try {
            const separator = category.url.includes("?") ? "&" : "?";
            const data = await apiGet(`${category.url}${separator}page=${currentPage}`);
            if (requestId !== catalogRequestId || category !== currentCategory || grid !== expandedGrid) return;
            totalPages = data.total_pages || 1;
            const existingIds = new Set(Array.from(grid.querySelectorAll("[data-tmdb-id]"), (card) => card.dataset.tmdbId));
            (data.results || [])
                .filter((item) => item.media_type !== "person")
                .filter((item) => !category.animeTrending || (item.genre_ids || []).includes(16) && (item.origin_country || []).includes("JP"))
                .filter((item) => item.id && !existingIds.has(String(item.id)))
                .forEach((item) => {
                    const card = createMovieCard(item, { type: category.type, onOpen });
                    card.dataset.tmdbId = String(item.id);
                    grid.appendChild(card);
                });
            currentPage++;
        } catch (error) {
            if (requestId !== catalogRequestId || category !== currentCategory) return;
            console.error("Failed loading category titles:", error);
            loader.textContent = "Could not load titles. Scroll to retry.";
        } finally {
            if (requestId === catalogRequestId) {
                isLoadingMore = false;
                if (currentPage > totalPages) loader.classList.remove("active");
            }
        }
    }

    function onScroll() {
        if (container.closest("[hidden]")) return;
        if (!homeObserver && homeSections.length) {
            const requestId = catalogRequestId;
            homeSections.forEach(({ category, section }) => {
                if (section.dataset.loaded === "true" || section.dataset.loading === "true") return;
                const rect = section.getBoundingClientRect();
                if (rect.top < window.innerHeight + 500 && rect.bottom > -100) enqueueHomeCategory(category, section, requestId);
            });
        }
        if (currentCategory && expandedGrid?.isConnected && container.contains(expandedGrid)
            && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 400) {
            fetchNextPage(catalogRequestId);
        }
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("touchmove", onScroll, { passive: true });
    window.addEventListener("online", () => { if (container.querySelector(".offline-state")) loadHome(); });
    return { loadHome, loadGenre, showResults, showMessage };
}
