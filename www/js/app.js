import { createCatalog } from "./catalog.js";
import { createDetails } from "./details.js";
import { createFeaturedHero } from "./hero.js";
import { createLibrary } from "./library.js";
import { createNotifications } from "./notifications.js";
import { createPlayer } from "./player.js";
import { createSearch } from "./search.js";
import { checkForAppUpdate } from "./updates.js";

const browseContent = document.getElementById("browse-content");
const genreBar = document.getElementById("genre-bar");
const genrePage = document.getElementById("genre-page");
const genrePageTitle = document.getElementById("genre-page-title");
const genrePageBack = document.getElementById("genre-page-back");
const genreContentContainer = document.getElementById("genre-categories-container");
const contentContainer = document.getElementById("categories-container");
const detailsPage = document.getElementById("details-page");
const browsePage = document.getElementById("browse-page");
const chatPage = document.getElementById("chat-page");
const genreOptions = document.getElementById("genre-options");
const genrePickerToggle = document.getElementById("genre-picker-toggle");
const genrePickerSelection = document.getElementById("genre-picker-selection");
const clearSearchButton = document.getElementById("clear-search");
const searchExperience = document.getElementById("search-experience");
const searchExperienceContent = document.getElementById("search-experience-content");
const navButtons = document.querySelectorAll(".nav-btn");
const genreButtons = document.querySelectorAll(".genre-btn");
const searchInput = document.getElementById("search");
const searchButton = document.getElementById("btn");
const loadingScreen = document.getElementById("app-loading");
let currentView = "home";
let isHomeFeed = true;
let isSearchMode = false;
let homeScrollPosition = 0;
let searchController;
let backgroundStartupScheduled = false;
let chat;
let chatInitialization;

function ensureChat() {
    if (chat) return Promise.resolve(chat);
    if (!chatInitialization) {
        chatInitialization = import("./chat.js").then(({ createChat }) => {
            chat = createChat({
                page: chatPage,
                messages: document.getElementById("chat-messages"),
                welcome: document.getElementById("chat-welcome"),
                form: document.getElementById("chat-form"),
                input: document.getElementById("chat-input"),
                micButton: document.getElementById("chat-mic"),
                voiceStatus: document.getElementById("chat-voice-status"),
                sendButton: document.getElementById("chat-send"),
                onOpen: (item, type) => {
                    browsePage.classList.remove("chat-mode");
                    chatPage.hidden = true;
                    hero.setVisible(false);
                    details.show(item, type);
                },
                onPlay: (item, type) => player.play(item, type)
            });
            return chat;
        }).catch((error) => {
            chatInitialization = null;
            console.error("MoviesHub couldn't load Maya:", error);
            return null;
        });
    }
    return chatInitialization;
}

function dismissLoading() {
    if (!loadingScreen?.isConnected) return;
    loadingScreen.classList.add("is-dismissed");
    window.setTimeout(() => loadingScreen.remove(), 350);
}

function scheduleBackgroundStartupTasks() {
    if (backgroundStartupScheduled) return;
    backgroundStartupScheduled = true;

    const run = () => {
        void checkForAppUpdate();
        void notifications.checkNow();
    };

    if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(run, { timeout: 5000 });
    } else {
        window.setTimeout(run, 1800);
    }
}

function handleHomeReady() {
    dismissLoading();
    scheduleBackgroundStartupTasks();
}

function setNavigation(view) {
    currentView = view;
    navButtons.forEach((button) => {
        const current = button.dataset.view === view;
        button.classList.toggle("active", current);
        if (current) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
    });
}

function setGenrePickerOpen(open, restoreFocus = false) {
    genreOptions.hidden = !open;
    genrePickerToggle.setAttribute("aria-expanded", String(open));
    if (restoreFocus) genrePickerToggle.focus({ preventScroll: true });
}

function setActiveGenre(button) {
    genreButtons.forEach((genre) => {
        const selected = genre === button;
        genre.classList.toggle("active", selected);
        genre.setAttribute("aria-pressed", String(selected));
    });
    const selectedLabel = button.textContent.trim();
    genrePickerSelection.textContent = selectedLabel;
    genrePickerToggle.setAttribute("aria-label", `Browse genres. Current selection: ${selectedLabel}`);
}

genrePickerToggle.addEventListener("click", () => {
    setGenrePickerOpen(genreOptions.hidden);
});

document.addEventListener("click", (event) => {
    if (!genreBar.contains(event.target)) setGenrePickerOpen(false);
});

document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || genreOptions.hidden) return;
    event.preventDefault();
    setGenrePickerOpen(false, true);
});

let library;
let hero;
const player = createPlayer({
    onHistoryChange: () => {
        if (currentView === "history") library?.renderRecent();
    },
    onPlayerVisibilityChange: (isOpen) => {
        hero?.setVisible(!isOpen && currentView === "home" && isHomeFeed && !browseContent.hidden);
    }
});

let details;
let catalog;
hero = createFeaturedHero({
    root: document.getElementById("featured-hero"),
    onPlay: (item, type) => player.play(item, type),
    onMoreInfo: (item, type) => {
        hero.setVisible(false);
        details.show(item, type);
    }
});

catalog = createCatalog({
    container: contentContainer,
    onOpen: (item, type, historyEntry) => {
        hero.setVisible(false);
        details.show(item, type, historyEntry);
    },
    isPlaying: player.isPlaying,
    minimizePlayer: player.minimize,
    onFeatured: (items) => hero.setMovies(items),
    onFeaturedError: () => hero.showError(),
    onHomeReady: handleHomeReady,
    onHomeStart: () => {
        isHomeFeed = true;
        hero.startLoading();
        hero.setVisible(currentView === "home");
    },
    onExpanded: () => {
        isHomeFeed = false;
        hero.setVisible(false);
    }
});

library = createLibrary({
    container: contentContainer,
    onOpen: (item, type, historyEntry) => details.show(item, type, historyEntry)
});

const genreCatalog = createCatalog({
    container: genreContentContainer,
    onOpen: (item, type, historyEntry) => details.show(item, type, historyEntry),
    isPlaying: player.isPlaying,
    minimizePlayer: player.minimize,
    onExpanded: () => hero.setVisible(false)
});

function restoreCurrentView() {
    setGenrePickerOpen(false);
    const searchOpen = currentView === "search" && isSearchMode;
    browsePage.classList.toggle("chat-mode", currentView === "chat");
    browsePage.classList.toggle("search-mode", searchOpen);
    detailsPage.hidden = true;
    genrePage.hidden = currentView !== "genre";
    chatPage.hidden = currentView !== "chat";
    browseContent.hidden = currentView === "chat";
    searchExperience.hidden = !searchOpen;
    contentContainer.hidden = searchOpen || currentView === "genre";
    genreBar.hidden = currentView !== "home" || searchOpen;
    hero.setVisible(currentView === "home" && isHomeFeed && !searchOpen);
    if (currentView === "history") library.renderRecent();
    if (currentView === "my-list") library.renderMyList();
}

details = createDetails({
    page: detailsPage,
    browseContent,
    onShow: () => {
        setGenrePickerOpen(false);
        genreBar.hidden = true;
    },
    onBack: restoreCurrentView,
    onPlay: (item, type, historyEntry) => player.play(item, type, historyEntry),
    onListChange: () => {
        if (currentView === "my-list") library.renderMyList();
    }
});

function showView(view) {
    setGenrePickerOpen(false);
    setNavigation(view);
    browsePage.classList.remove("details-open");
    if (view === "search") {
        isHomeFeed = false;
        genrePage.hidden = true;
        browsePage.classList.remove("chat-mode");
        detailsPage.hidden = true;
        chatPage.hidden = true;
        browseContent.hidden = false;
        genreBar.hidden = true;
        hero.setVisible(false);
        searchController?.openDiscovery();
        return;
    }

    if (isSearchMode) searchController?.close();
    isSearchMode = false;
    isHomeFeed = view === "home";
    genrePage.hidden = true;
    hero.setVisible(view === "home");
    browsePage.classList.toggle("chat-mode", view === "chat");
    browsePage.classList.remove("search-mode");
    detailsPage.hidden = true;
    chatPage.hidden = view !== "chat";
    browseContent.hidden = view === "chat";
    searchExperience.hidden = true;
    contentContainer.hidden = false;
    genreBar.hidden = view !== "home";
    if (view === "home") {
        const allGenresButton = Array.from(genreButtons).find((button) => button.dataset.genre === "all");
        if (allGenresButton) setActiveGenre(allGenresButton);
        catalog.loadHome();
    }
    else if (view === "history") library.renderRecent();
    else if (view === "my-list") library.renderMyList();
    else if (view === "chat") void ensureChat().then((instance) => instance?.focus());
}

navButtons.forEach((button) => {
    button.addEventListener("click", () => {
        showView(button.dataset.view);
    });
});

genreButtons.forEach((button) => {
    button.addEventListener("click", () => {
        if (currentView === "home") homeScrollPosition = window.scrollY;
        else if (currentView === "search") homeScrollPosition = 0;
        setNavigation("home");
        if (isSearchMode) searchController?.close();
        isSearchMode = false;
        currentView = "genre";
        genrePage.hidden = false;
        contentContainer.hidden = true;
        genreContentContainer.hidden = false;
        genrePageTitle.textContent = button.textContent.trim();
        hero.setVisible(false);
        detailsPage.hidden = true;
        browseContent.hidden = false;
        genreBar.hidden = true;
        browsePage.classList.remove("chat-mode", "search-mode", "details-open");
        chatPage.hidden = true;
        searchExperience.hidden = true;
        searchInput.value = "";
        setActiveGenre(button);
        setGenrePickerOpen(false);
        if (player.isPlaying()) player.minimize();
        if (button.dataset.genre === "all") {
            currentView = "home";
            genrePage.hidden = true;
            contentContainer.hidden = false;
            genreBar.hidden = false;
            hero.setVisible(true);
            catalog.loadHome();
            window.requestAnimationFrame(() => genrePickerToggle.focus({ preventScroll: true }));
            return;
        }
        genreCatalog.loadGenre(
            button.dataset.movieGenre,
            button.dataset.tvGenre,
            button.textContent.trim(),
            button.dataset.tvLabel || button.textContent.trim()
        );
        window.scrollTo({ top: 0, behavior: "auto" });
        window.requestAnimationFrame(() => genrePageBack.focus({ preventScroll: true }));
    });
});

genrePageBack.addEventListener("click", () => {
    genrePage.hidden = true;
    contentContainer.hidden = false;
    currentView = "home";
    setNavigation("home");
    isHomeFeed = true;
    genreBar.hidden = false;
    hero.setVisible(true);
    browsePage.classList.remove("details-open", "search-mode", "chat-mode");
    window.scrollTo({ top: homeScrollPosition, behavior: "auto" });
    window.requestAnimationFrame(() => genrePickerToggle.focus({ preventScroll: true }));
});

searchController = createSearch({
    input: searchInput,
    button: searchButton,
    clearButton: clearSearchButton,
    experience: searchExperience,
    content: searchExperienceContent,
    genres: Array.from(genreButtons)
        .filter((button) => button.dataset.movieGenre || button.dataset.tvGenre)
        .map((button) => ({
            label: button.textContent.trim(),
            movieId: button.dataset.movieGenre || "",
            tvId: button.dataset.tvGenre || ""
        })),
    onModeChange: (open) => {
        isSearchMode = open;
        searchExperience.hidden = !open;
        contentContainer.hidden = open;
        browsePage.classList.toggle("search-mode", open);
        if (open) {
            setNavigation("search");
            genrePage.hidden = true;
            browsePage.classList.remove("chat-mode");
            hero.setVisible(false);
            detailsPage.hidden = true;
            chatPage.hidden = true;
            browseContent.hidden = false;
            genreBar.hidden = true;
        } else {
            if (currentView === "search") {
                setNavigation("home");
                isHomeFeed = true;
                genrePage.hidden = true;
                browseContent.hidden = false;
                genreBar.hidden = false;
                contentContainer.hidden = false;
                hero.setVisible(true);
                catalog.loadHome();
            } else {
                genreBar.hidden = currentView !== "home";
                hero.setVisible(currentView === "home" && isHomeFeed);
            }
        }
    },
    onGenre: (selectedGenre) => {
        const genreButton = Array.from(genreButtons).find((button) =>
            button.textContent.trim() === selectedGenre.label
            && (button.dataset.movieGenre || "") === selectedGenre.movieId
            && (button.dataset.tvGenre || "") === selectedGenre.tvId
        );
        genreButton?.click();
    },
    onOpen: (item, type) => details.show(item, type)
});

const notifications = createNotifications();
window.addEventListener("movieshub:open-notification-title", (event) => {
    const { item, mediaType } = event.detail || {};
    if (!item || !["movie", "tv"].includes(mediaType)) return;
    if (isSearchMode) searchController?.close();
    isSearchMode = false;
    isHomeFeed = true;
    genrePage.hidden = true;
    currentView = "home";
    setNavigation("home");
    browsePage.classList.remove("chat-mode", "search-mode");
    chatPage.hidden = true;
    searchExperience.hidden = true;
    contentContainer.hidden = false;
    hero.setVisible(false);
    details.show(item, mediaType);
});
void notifications.initialize({ deferInitialCheck: true });

async function handleAndroidBack() {
    const playerContainer = document.getElementById("player-container");

    if (player.isPlaying() && playerContainer?.classList.contains("player-open")) {
        player.close();
        return;
    }
    if (!detailsPage.hidden) {
        details.close();
        return;
    }
    if (!genreOptions.hidden) {
        setGenrePickerOpen(false);
        return;
    }
    if (!genrePage.hidden) {
        genrePageBack.click();
        return;
    }
    if (isSearchMode || currentView === "search") {
        searchController?.close();
        return;
    }
    if (currentView !== "home" || !isHomeFeed) {
        showView("home");
        return;
    }

    try {
        await window.Capacitor?.Plugins?.App?.exitApp?.();
    } catch (error) {
        console.warn("MoviesHub couldn't close from the Android Back button:", error);
    }
}

const nativeApp = window.Capacitor?.Plugins?.App;
if (nativeApp?.addListener) {
    try {
        // Capacitor's native Android bridge returns a handle object synchronously,
        // while the JS wrapper returns a Promise, so normalize before calling .catch().
        Promise.resolve(nativeApp.addListener("backButton", () => {
            void handleAndroidBack();
        })).catch((error) => {
            console.warn("MoviesHub couldn't register Android Back navigation:", error);
        });
    } catch (error) {
        console.warn("MoviesHub couldn't register Android Back navigation:", error);
    }
}

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !detailsPage.hidden && !player.isPlaying()) details.close();
});

catalog.loadHome();
