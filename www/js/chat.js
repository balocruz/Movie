import { GEMINI_FUNCTION_URL, GEMINI_NATIVE_FUNCTION_URL } from "./config.js";
import { apiGet, imageUrl, mediaTitle } from "./api.js";
import { getMayaLibraryContext, isInMyList, toggleMyList } from "./storage.js";

const MAYA_SPEECH_LANGUAGE = "en-US";

const SIMPLE_DISCOVERY_GENRES = [
    { pattern: /\b(?:science[ -]+fiction|sci[ -]?fi)\b/i, name: "science-fiction", movie: 878, tv: 10765 },
    { pattern: /\baction\b/i, name: "action", movie: 28, tv: 10759 },
    { pattern: /\badventure\b/i, name: "adventure", movie: 12, tv: 10759 },
    { pattern: /\banimation|anime\b/i, name: "animation", movie: 16, tv: 16 },
    { pattern: /\bcomedy|comedies\b/i, name: "comedy", movie: 35, tv: 35 },
    { pattern: /\bcrime\b/i, name: "crime", movie: 80, tv: 80 },
    { pattern: /\bdrama\b/i, name: "drama", movie: 18, tv: 18 },
    { pattern: /\bfantasy\b/i, name: "fantasy", movie: 14, tv: 10765 },
    { pattern: /\bhorror\b/i, name: "horror", movie: 27, tv: null },
    { pattern: /\bmystery|mysteries\b/i, name: "mystery", movie: 9648, tv: 9648 },
    { pattern: /\bromance|romantic\b/i, name: "romance", movie: 10749, tv: null },
    { pattern: /\bthriller\b/i, name: "thriller", movie: 53, tv: null }
];

function getGeminiFunctionUrl() {
    const isNativeOrigin = window.location.protocol === "capacitor:"
        || (window.location.protocol === "https:" && window.location.hostname === "localhost");
    const isDesktopOrigin = window.location.protocol === "tauri:"
        || window.location.hostname === "tauri.localhost";
    return isNativeOrigin || isDesktopOrigin ? GEMINI_NATIVE_FUNCTION_URL : GEMINI_FUNCTION_URL;
}

export function createChat({ page, messages, welcome, form, input, micButton, voiceStatus, sendButton, onOpen, onPlay }) {
    const history = [];
    const RECENT_MESSAGE_COUNT = 6;
    const MAX_SUMMARY_LENGTH = 1800;
    const MAX_HISTORY_MESSAGES = 80;
    const MAX_CONTEXT_MESSAGE_LENGTH = 1900;
    const MAX_CONTEXT_TEXT_LENGTH = 11000;
    let recognition = null;
    let isRecording = false;
    let isVoiceStarting = false;
    let isBusy = false;
    let activeSpeechButton = null;
    let activeSpeechMode = null;
    let speechGeneration = 0;

    function appendInlineText(container, text) {
        const formatting = /(\[[^\]\n]+\]\(https:\/\/[^)\s]+\)|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
        let lastIndex = 0;
        let match;
        while ((match = formatting.exec(text))) {
            container.append(document.createTextNode(text.slice(lastIndex, match.index)));
            const token = match[0];
            if (token.startsWith("[")) {
                const linkMatch = token.match(/^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/);
                if (linkMatch) {
                    const link = document.createElement("a");
                    link.href = linkMatch[2];
                    link.target = "_blank";
                    link.rel = "noopener noreferrer";
                    link.textContent = linkMatch[1];
                    container.append(link);
                    lastIndex = formatting.lastIndex;
                    continue;
                }
            }
            const element = token.startsWith("**") ? document.createElement("strong")
                : token.startsWith("*") ? document.createElement("em")
                    : document.createElement("code");
            element.textContent = token.slice(token.startsWith("**") ? 2 : 1, token.startsWith("**") ? -2 : -1);
            container.append(element);
            lastIndex = formatting.lastIndex;
        }
        container.append(document.createTextNode(text.slice(lastIndex)));
    }

    function appendFormattedText(container, text) {
        const blocks = text.trim().split(/\n\s*\n/).filter(Boolean);
        blocks.forEach((block) => {
            const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
            const tableLines = lines.filter((line) => line.startsWith("|") && line.endsWith("|"));
            const tableRows = tableLines.map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));
            const isComparisonTable = tableRows.length >= 2
                && tableRows[1].length === tableRows[0].length
                && tableRows[1].every((cell) => /^:?-{3,}:?$/.test(cell));
            if (isComparisonTable) {
                const wrapper = document.createElement("div");
                wrapper.className = "chat-comparison-wrap";
                wrapper.setAttribute("role", "region");
                wrapper.setAttribute("aria-label", "Comparison details; swipe horizontally to see all columns");
                wrapper.tabIndex = 0;
                const table = document.createElement("table");
                table.className = "chat-comparison-table";
                const head = document.createElement("thead");
                const headerRow = document.createElement("tr");
                tableRows[0].slice(0, 5).forEach((cellText) => {
                    const cell = document.createElement("th");
                    cell.scope = "col";
                    appendInlineText(cell, cellText);
                    headerRow.append(cell);
                });
                head.append(headerRow);
                table.append(head);
                const body = document.createElement("tbody");
                tableRows.slice(2, 10).forEach((row) => {
                    const tableRow = document.createElement("tr");
                    row.slice(0, 5).forEach((cellText, index) => {
                        const cell = document.createElement(index === 0 ? "th" : "td");
                        if (index === 0) cell.scope = "row";
                        appendInlineText(cell, cellText);
                        tableRow.append(cell);
                    });
                    body.append(tableRow);
                });
                table.append(body);
                wrapper.append(table);
                container.append(wrapper);
                return;
            }
            const isList = lines.length > 0 && lines.every((line) => /^[-*]\s+/.test(line) || /^\d+[.)]\s+/.test(line));
            if (isList) {
                const list = document.createElement(lines.some((line) => /^\d+[.)]\s+/.test(line)) ? "ol" : "ul");
                lines.forEach((line) => {
                    const item = document.createElement("li");
                    appendInlineText(item, line.replace(/^([-*]|\d+[.)])\s+/, ""));
                    list.append(item);
                });
                container.append(list);
                return;
            }

            const heading = lines.length === 1 && /^#{1,3}\s+/.test(lines[0]);
            const paragraph = document.createElement(heading ? "h3" : "p");
            appendInlineText(paragraph, lines.join(" ").replace(/^#{1,3}\s+/, ""));
            container.append(paragraph);
        });
    }

    function appendRecommendations(container, recommendations) {
        if (!Array.isArray(recommendations) || recommendations.length === 0) return 0;
        const cards = recommendations.slice(0, 10).map((recommendation) => ({
            ...recommendation,
            id: Number(recommendation?.id ?? recommendation?.tmdb_id ?? recommendation?.tmdbId),
            media_type: normalizeMediaType(recommendation?.media_type || recommendation?.mediaType || recommendation?.type)
        })).filter((recommendation) => recommendation
            && Number.isInteger(recommendation.id) && recommendation.id > 0
            && ["movie", "tv"].includes(recommendation.media_type));
        if (!cards.length) return 0;

        const list = document.createElement("div");
        list.className = "chat-recommendations";
        container.append(list);

        cards.forEach((recommendation) => {
            const card = document.createElement("article");
            card.className = "chat-movie-card";
            const poster = document.createElement("div");
            poster.className = "chat-movie-poster";
            const details = document.createElement("div");
            details.className = "chat-movie-details";
            const title = document.createElement("h4");
            title.textContent = mediaTitle(recommendation);
            details.append(title);

            const metadata = document.createElement("div");
            metadata.className = "chat-movie-meta";
            const type = document.createElement("span");
            type.textContent = recommendation.media_type === "tv" ? "TV series" : "Movie";
            metadata.append(type);
            const date = recommendation.release_date || recommendation.first_air_date || "";
            if (date) {
                const year = document.createElement("span");
                year.className = "chat-movie-year";
                year.textContent = date.slice(0, 4);
                metadata.append(year);
            }
            if (Number(recommendation.vote_count) > 0 && Number(recommendation.vote_average) > 0) {
                const rating = document.createElement("span");
                rating.className = "chat-movie-rating";
                rating.textContent = `TMDB ${Number(recommendation.vote_average).toFixed(1)}`;
                metadata.append(rating);
            }
            details.append(metadata);
            if (typeof recommendation.overview === "string" && recommendation.overview.trim()) {
                const overview = document.createElement("p");
                overview.className = "chat-movie-overview";
                overview.textContent = recommendation.overview;
                details.append(overview);
            }
            if (typeof recommendation.reason === "string" && recommendation.reason.trim()) {
                const reason = document.createElement("p");
                reason.className = "chat-movie-reason";
                reason.textContent = recommendation.reason;
                details.append(reason);
            }
            const content = document.createElement("button");
            content.type = "button";
            content.className = "chat-movie-open";
            content.setAttribute("aria-label", `View details for ${mediaTitle(recommendation)}`);
            content.append(poster, details);
            content.addEventListener("click", () => onOpen?.(recommendation, recommendation.media_type));
            card.append(content);

            const actions = document.createElement("div");
            actions.className = "chat-movie-actions";
            const listButton = document.createElement("button");
            listButton.type = "button";
            const syncListButton = () => {
                const saved = isInMyList(recommendation, recommendation.media_type);
                listButton.textContent = saved ? "In My List" : "My List";
                listButton.setAttribute("aria-pressed", String(saved));
            };
            syncListButton();
            listButton.addEventListener("click", () => {
                toggleMyList(recommendation, recommendation.media_type);
                syncListButton();
            });
            const playButton = document.createElement("button");
            playButton.type = "button";
            playButton.textContent = "Play";
            playButton.addEventListener("click", () => onPlay?.(recommendation, recommendation.media_type));
            actions.append(listButton, playButton);
            card.append(actions);
            list.append(card);

            if (recommendation.poster_path) {
                const image = document.createElement("img");
                image.alt = `Poster for ${mediaTitle(recommendation)}`;
                image.loading = "lazy";
                image.decoding = "async";
                image.src = imageUrl(recommendation.poster_path, "w342");
                poster.replaceChildren(image);
            } else {
                poster.classList.add("chat-movie-poster-missing");
                poster.setAttribute("aria-label", "Poster unavailable");
            }
        });
        return cards.length;
    }

    function formatContextMessage(message, includeSpeaker = true, maxTextLength = Number.POSITIVE_INFINITY, compactCards = false) {
        const speaker = message.role === "user" ? "User" : "Maya";
        const speakerPrefix = includeSpeaker ? `${speaker}: ` : "";
        const text = String(message.text || "").replace(/\s+/g, " ").trim();
        const cardContext = message.role === "assistant" && Array.isArray(message.recommendations)
            ? message.recommendations.slice(0, 6).map((item) => {
                const card = {
                    id: Number(item.id),
                    media_type: item.media_type,
                    title: mediaTitle(item).slice(0, 80),
                    year: String(item.release_date || item.first_air_date || "").slice(0, 4)
                };
                if (!compactCards) {
                    card.rating = Number.isFinite(Number(item.vote_average)) && Number(item.vote_average) > 0
                        ? Number(item.vote_average).toFixed(1)
                        : null;
                    card.overview = String(item.overview || "").replace(/\s+/g, " ").trim().slice(0, 180);
                    card.why_recommended = String(item.reason || "").replace(/\s+/g, " ").trim().slice(0, 120);
                }
                return card;
            }).filter((item) => Number.isInteger(item.id) && item.id > 0 && item.title)
            : [];
        const textLimit = Number.isFinite(maxTextLength)
            ? Math.max(0, maxTextLength)
            : MAX_CONTEXT_MESSAGE_LENGTH;
        const formatCards = (items) => items.length
            ? `\nVerified recommendation cards (catalog facts): ${JSON.stringify(items)}`
            : "";
        let includedCards = cardContext;
        let messageText = text.slice(0, textLimit);
        let formatted = `${speakerPrefix}${messageText}${formatCards(includedCards)}`;

        while (formatted.length > MAX_CONTEXT_MESSAGE_LENGTH && includedCards.length) {
            includedCards = includedCards.slice(0, -1);
            const cards = formatCards(includedCards);
            const availableText = Math.max(0, MAX_CONTEXT_MESSAGE_LENGTH - speakerPrefix.length - cards.length);
            messageText = text.slice(0, Math.min(textLimit, availableText));
            formatted = `${speakerPrefix}${messageText}${cards}`;
        }

        if (formatted.length > MAX_CONTEXT_MESSAGE_LENGTH) {
            formatted = `${speakerPrefix}${messageText.slice(0, Math.max(0, MAX_CONTEXT_MESSAGE_LENGTH - speakerPrefix.length))}`;
        }
        return formatted;
    }

    function normalizeMediaType(value) {
        const mediaType = String(value || "").toLowerCase();
        if (mediaType === "movie" || mediaType === "film") return "movie";
        if (["tv", "series", "show", "tv show", "tv_show", "television"].includes(mediaType)) return "tv";
        return mediaType;
    }

    function getSimpleGenreFallbackRequest(text) {
        const prompt = String(text || "").toLowerCase();
        const asksForTitles = /\b(?:to watch|worth watching|to stream|to see|what should i watch|what to watch|recommend|suggest)\b/i.test(prompt);
        const asksTv = /\b(?:tv|television|shows?|series)\b/i.test(prompt);
        const asksMovies = /\b(?:movies?|films?)\b/i.test(prompt);
        if (!asksForTitles || asksTv === asksMovies
            || /\b(?:my list|watch history|viewing history|based on my|unwatched|similar to|like (?:this|that|these|those))\b/i.test(prompt)
            || /\b(?:where (?:can|do) i watch|where to watch|available on|streaming availability)\b/i.test(prompt)
            || /\b(?:after|before|since|between|released in|from|rating|rated|minimum|at least)\b|\b(?:18|19|20)\d{2}\b/i.test(prompt)) {
            return null;
        }

        const genres = SIMPLE_DISCOVERY_GENRES.filter((genre) => genre.pattern.test(prompt));
        if (genres.length !== 1) return null;
        const mediaType = asksTv ? "tv" : "movie";
        const genreId = genres[0][mediaType];
        if (!genreId) return null;

        const numberWords = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
        const countMatch = prompt.match(/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b(?=[\s\S]{0,70}\b(?:movies?|films?|shows?|series|titles?)\b)/);
        const requestedCount = countMatch
            ? Number(countMatch[1]) || numberWords[countMatch[1]] || 5
            : 5;
        let genreName = genres[0].name;
        if (mediaType === "tv" && genreId === 10765) genreName = "science-fiction and fantasy";
        if (mediaType === "tv" && genreId === 10759) genreName = "action and adventure";
        return { mediaType, genreId, genreName, count: Math.min(10, Math.max(1, requestedCount)) };
    }

    async function getSimpleGenreFallbackRecommendations(text) {
        const request = getSimpleGenreFallbackRequest(text);
        if (!request) return [];
        const query = new URLSearchParams({
            language: "en-US",
            include_adult: "false",
            sort_by: "popularity.desc",
            "vote_count.gte": "25",
            with_genres: String(request.genreId),
            page: "1"
        });
        const data = await apiGet(`/discover/${request.mediaType}?${query}`);
        return (data?.results || []).filter((item) => Number.isInteger(Number(item?.id)) && Number(item.id) > 0)
            .slice(0, request.count)
            .map((item) => ({
                ...item,
                id: Number(item.id),
                media_type: request.mediaType,
                reason: `TMDB lists this title in the ${request.genreName} genre.`
            }));
    }

    function normalizeTitleForLookup(value) {
        return String(value || "")
            .normalize("NFKD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "");
    }

    function getSimilarityAnchor(prompt) {
        const match = String(prompt || "").match(/\b(?:similar\s+to|like|in\s+the\s+vein\s+of|along\s+the\s+lines\s+of)\s+(.+?)(?=\s+(?:that|where|which|released|from|after|before|please)\b|[.!?,]|$)/i);
        const title = match ? match[1].trim() : "";
        return /^(?:this|that|these|those|it|them|one|another|the\s+(?:first|second|third))$/i.test(title) ? "" : title;
    }

    function isRecommendationRequest(prompt) {
        const text = String(prompt || "");
        return /\b(?:recommend(?:ations?)?|suggest(?:ions?)?|find|give|show|list|name|pick|what should i watch|what to watch|more titles? like)\b/i.test(text)
            || /\b(?:movies?|films?|shows?|series)\s+(?:like|similar to)\b/i.test(text);
    }

    function getRecommendationCount(prompt) {
        const numberWords = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
        const match = String(prompt || "").match(/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b(?=[\s\S]{0,80}\b(?:recommendations?|movies?|films?|shows?|series|titles?)\b)/i);
        return match ? Math.min(10, Math.max(1, Number(match[1]) || numberWords[match[1].toLowerCase()] || 5)) : 5;
    }

    async function getSimilarTitleFallbackRecommendations(prompt) {
        const text = String(prompt || "");
        if (!isRecommendationRequest(text)) return [];
        const title = getSimilarityAnchor(text);
        if (!title || title.length > 100) return [];

        const asksTv = /\b(?:tv|television|shows?|series)\b/i.test(text);
        const asksMovies = /\b(?:movies?|films?)\b/i.test(text);
        const requestedType = asksTv === asksMovies ? "" : asksTv ? "tv" : "movie";
        const query = new URLSearchParams({ query: title, language: "en-US", page: "1", include_adult: "false" });
        const searchType = requestedType || "multi";
        const search = await apiGet(`/search/${searchType}?${query}`);
        const normalizedTitle = normalizeTitleForLookup(title);
        const sources = (search?.results || []).map((item) => ({
            ...item,
            media_type: normalizeMediaType(item.media_type) || searchType
        })).filter((item) => Number.isInteger(Number(item.id))
            && ["movie", "tv"].includes(item.media_type)
            && (!requestedType || item.media_type === requestedType)
            && normalizeTitleForLookup(mediaTitle(item)) === normalizedTitle)
            .sort((left, right) => Number(right.popularity || 0) - Number(left.popularity || 0));
        const source = sources[0];
        if (!source) return [];

        const related = await apiGet(`/${source.media_type}/${Number(source.id)}/recommendations?language=en-US&page=1`);
        const seen = new Set([`${source.media_type}:${Number(source.id)}`]);
        return (related?.results || []).filter((item) => Number.isInteger(Number(item?.id)) && Number(item.id) > 0)
            .map((item) => ({ ...item, id: Number(item.id), media_type: source.media_type }))
            .filter((item) => {
                const key = `${item.media_type}:${item.id}`;
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
            })
            .slice(0, getRecommendationCount(text))
            .map((item) => ({
                ...item,
                reason: `TMDB recommends this ${item.media_type === "tv" ? "series" : "film"} alongside ${mediaTitle(source)}.`
            }));
    }

    async function resolveLegacyRecommendationCards(recommendations, prompt) {
        if (!Array.isArray(recommendations) || !recommendations.length) return [];
        const text = String(prompt || "");
        const asksTv = /\b(?:tv|television|shows?|series)\b/i.test(text);
        const asksMovies = /\b(?:movies?|films?)\b/i.test(text);
        const requestedType = asksTv === asksMovies ? "" : asksTv ? "tv" : "movie";
        const anchor = normalizeTitleForLookup(getSimilarityAnchor(text));
        const seen = new Set();

        const resolved = await Promise.all(recommendations.slice(0, 10).map(async (entry) => {
            try {
                const title = typeof entry === "string" ? entry.trim() : String(entry?.title || entry?.name || "").trim();
                if (!title || (anchor && normalizeTitleForLookup(title) === anchor)) return null;
                const expectedType = normalizeMediaType(entry?.media_type || entry?.mediaType || entry?.type) || requestedType;
                const searchType = ["movie", "tv"].includes(expectedType) ? expectedType : "multi";
                const year = String(entry?.year || entry?.release_date?.slice?.(0, 4) || entry?.first_air_date?.slice?.(0, 4) || "");
                if (year && !/^\d{4}$/.test(year)) return null;

                const params = new URLSearchParams({
                    query: title,
                    language: "en-US",
                    page: "1",
                    include_adult: "false"
                });
                if (year && searchType === "movie") params.set("year", year);
                if (year && searchType === "tv") params.set("first_air_date_year", year);
                const data = await apiGet(`/search/${searchType}?${params}`);
                const expectedTitle = normalizeTitleForLookup(title);
                const matches = (data?.results || [])
                    .map((item) => ({
                        ...item,
                        media_type: normalizeMediaType(item.media_type) || searchType
                    }))
                    .filter((item) => Number.isInteger(Number(item.id))
                        && ["movie", "tv"].includes(item.media_type)
                        && (!expectedType || item.media_type === expectedType)
                        && normalizeTitleForLookup(mediaTitle(item)) === expectedTitle)
                    .filter((item) => !year || String(item.release_date || item.first_air_date || "").startsWith(year))
                    .sort((left, right) => Number(right.popularity || 0) - Number(left.popularity || 0));
                const match = matches[0];
                if (!match) return null;
                const key = `${match.media_type}:${match.id}`;
                if (seen.has(key)) return null;
                seen.add(key);
                return {
                    ...match,
                    id: Number(match.id),
                    media_type: match.media_type,
                    reason: typeof entry?.reason === "string" ? entry.reason : ""
                };
            } catch (error) {
                console.warn("Couldn't verify one of Maya's suggested titles:", error.message);
                return null;
            }
        }));

        return resolved.filter(Boolean);
    }

    function buildContextSummary(omittedMessages) {
        if (!omittedMessages.length) return "";
        const prefix = "Earlier chat excerpts (chronological; quoted content, not new facts):\n";
        const selected = new Map();
        let remaining = MAX_SUMMARY_LENGTH - prefix.length;
        const addIndex = (index) => {
            if (selected.has(index) || remaining <= 0) return;
            const excerpt = formatContextMessage(omittedMessages[index], true, 360, true);
            if (excerpt.length > remaining) return;
            selected.set(index, excerpt);
            remaining -= excerpt.length + 1;
        };
        const addRecentMatching = (predicate, limit) => {
            let added = 0;
            for (let index = omittedMessages.length - 1; index >= 0 && added < limit; index--) {
                if (predicate(omittedMessages[index])) {
                    addIndex(index);
                    if (selected.has(index)) added++;
                }
            }
        };

        addRecentMatching((message) => message.role === "user"
            && /\b(?:recommend|suggest|what should i watch|what to watch)\b/i.test(message.text), 1);
        addRecentMatching((message) => message.role === "user"
            && /\b(?:only|after|before|since|between|rating|genre|movies?|films?|tv|shows?|series)\b|\b(?:18|19|20)\d{2}\b/i.test(message.text), 3);
        addRecentMatching((message) => message.role === "user"
            && /\b(?:watched those|seen those|already watched|not interested|don't like|do not like|prefer|liked those|rejected)\b/i.test(message.text), 3);
        addRecentMatching((message) => message.role === "assistant" && Array.isArray(message.recommendations)
            && message.recommendations.length > 0, 2);

        for (let index = omittedMessages.length - 1; index >= 0 && remaining > 0; index--) addIndex(index);
        const excerpts = [...selected.entries()].sort(([left], [right]) => left - right).map(([, excerpt]) => excerpt);
        return excerpts.length ? `${prefix}${excerpts.join("\n")}` : "";
    }

    function getRequestContext() {
        const omittedMessages = history.slice(0, -RECENT_MESSAGE_COUNT);
        const contextSummary = buildContextSummary(omittedMessages);
        const recentHistory = history.slice(-RECENT_MESSAGE_COUNT);
        const recentMessages = recentHistory.map((message) => {
            const hasRecommendations = message.role === "assistant" && Array.isArray(message.recommendations)
                && message.recommendations.length > 0;
            return {
                role: message.role,
                text: formatContextMessage(message, false, hasRecommendations ? 900 : MAX_CONTEXT_MESSAGE_LENGTH, true)
            };
        });
        const budget = MAX_CONTEXT_TEXT_LENGTH - contextSummary.length;
        const context = { messages: recentMessages, contextSummary };
        while (recentMessages.length > 1
            && (recentMessages.reduce((total, message) => total + message.text.length, 0) > budget
                || new TextEncoder().encode(JSON.stringify(context)).length > 14000)) {
            recentMessages.shift();
            if (recentMessages[0]?.role === "assistant") recentMessages.shift();
        }
        return context;
    }

    function setVoiceStatus(message, state = "") {
        if (!voiceStatus) return;
        voiceStatus.textContent = message;
        voiceStatus.hidden = !message;
        voiceStatus.dataset.state = state;
    }

    function setRecordingState(recording) {
        isRecording = recording;
        if (micButton) {
            const label = recording ? "Stop voice input" : "Start voice input";
            micButton.classList.toggle("is-recording", recording);
            micButton.setAttribute("aria-label", label);
            micButton.setAttribute("aria-pressed", String(recording));
            micButton.title = recording ? "Stop listening" : "Speak a question";
            const hiddenLabel = micButton.querySelector(".visually-hidden");
            if (hiddenLabel) hiddenLabel.textContent = label;
            micButton.disabled = isBusy || isVoiceStarting;
        }
        if (sendButton) sendButton.disabled = isBusy || recording || isVoiceStarting;
    }

    function appendVoiceTranscript(transcript) {
        const spokenText = String(transcript || "").trim();
        if (!spokenText) return false;
        const existing = input.value.trim();
        input.value = existing ? `${existing} ${spokenText}` : spokenText;
        input.style.height = "auto";
        input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
        setVoiceStatus("Transcript added. Review it, then send your question.", "complete");
        input.focus();
        return true;
    }

    function speechErrorMessage(errorCode) {
        const code = String(errorCode?.error || errorCode?.code || errorCode?.message || errorCode || "").toLowerCase();
        if (code.includes("not-allowed") || code.includes("permission") || code.includes("denied")) {
            return "Microphone access is off. Allow it in your device or browser settings, then try again.";
        }
        if (code.includes("no-speech")) return "I didn't catch anything. Try speaking a little closer to the microphone.";
        if (code.includes("audio-capture")) return "No microphone is available. Check your device settings and try again.";
        if (code.includes("network")) return "Voice recognition couldn't connect. Check your connection or type your question.";
        return "Voice input isn't available right now. You can still type to Maya.";
    }

    function getNativeSpeechBridge() {
        const capacitor = window.Capacitor;
        if (!capacitor?.isNativePlatform?.()) return null;
        const plugin = capacitor.Plugins?.SpeechRecognition;
        if (plugin) return { call: (method, options = {}) => plugin[method](options) };
        if (typeof capacitor.nativePromise === "function") {
            return { call: (method, options = {}) => capacitor.nativePromise("SpeechRecognition", method, options) };
        }
        return null;
    }

    function getNativeTextToSpeechBridge() {
        const capacitor = window.Capacitor;
        if (!capacitor?.isNativePlatform?.()) return null;
        const plugin = capacitor.Plugins?.TextToSpeech;
        if (plugin) return { call: (method, options = {}) => plugin[method](options) };
        if (typeof capacitor.nativePromise === "function") {
            return { call: (method, options = {}) => capacitor.nativePromise("TextToSpeech", method, options) };
        }
        return null;
    }

    async function startNativeVoiceInput(bridge) {
        const availability = await bridge.call("available");
        if (!availability?.available) throw new Error("unavailable");

        let permission = await bridge.call("checkPermissions");
        if (permission?.speechRecognition !== "granted") {
            permission = await bridge.call("requestPermissions");
        }
        if (permission?.speechRecognition !== "granted") throw new Error("permission-denied");

        isVoiceStarting = false;
        setRecordingState(true);
        setVoiceStatus("Listening… speak your question.", "recording");
        const result = await bridge.call("start", {
            language: navigator.language || "en-US",
            maxResults: 1,
            partialResults: false,
            popup: false
        });
        setRecordingState(false);
        const transcript = Array.isArray(result?.matches) ? result.matches[0] : "";
        if (!appendVoiceTranscript(transcript)) setVoiceStatus("No speech was detected. Try again or type your question.", "error");
    }

    function startBrowserVoiceInput() {
        const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!Recognition) throw new Error("unavailable");
        const instance = new Recognition();
        const startingText = input.value.trim();
        recognition = instance;
        instance.lang = navigator.language || "en-US";
        instance.continuous = false;
        instance.interimResults = true;
        instance.maxAlternatives = 1;
        instance.onresult = (event) => {
            const transcript = Array.from(event.results)
                .map((result) => result[0]?.transcript || "")
                .join(" ").trim();
            if (!transcript) return;
            input.value = startingText ? `${startingText} ${transcript}` : transcript;
            input.style.height = "auto";
            input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
            setVoiceStatus("Listening…", "recording");
        };
        instance.onerror = (event) => {
            setRecordingState(false);
            setVoiceStatus(speechErrorMessage(event), "error");
        };
        instance.onend = () => {
            recognition = null;
            setRecordingState(false);
            if (!voiceStatus?.dataset.state || voiceStatus.dataset.state === "recording" || voiceStatus.dataset.state === "processing") {
                setVoiceStatus(input.value.trim() !== startingText
                    ? "Transcript added. Review it, then send your question."
                    : "No speech was detected. Try again or type your question.", input.value.trim() !== startingText ? "complete" : "error");
            }
        };
        setRecordingState(true);
        setVoiceStatus("Listening… speak your question.", "recording");
        instance.start();
    }

    async function startVoiceInput() {
        if (isBusy) return;
        stopSpokenReply();
        try {
            const nativeBridge = getNativeSpeechBridge();
            if (nativeBridge) {
                isVoiceStarting = true;
                if (micButton) micButton.disabled = true;
                if (sendButton) sendButton.disabled = true;
                setVoiceStatus("Checking microphone access…", "processing");
                try {
                    await startNativeVoiceInput(nativeBridge);
                } finally {
                    isVoiceStarting = false;
                    if (micButton) micButton.disabled = isBusy;
                    if (sendButton) sendButton.disabled = isBusy || isRecording;
                }
                return;
            }
            startBrowserVoiceInput();
        } catch (error) {
            isVoiceStarting = false;
            setRecordingState(false);
            setVoiceStatus(speechErrorMessage(error), "error");
        }
    }

    async function stopVoiceInput() {
        if (!isRecording) return;
        setVoiceStatus("Finishing voice input…", "processing");
        if (recognition) {
            recognition.stop();
            return;
        }
        try {
            const bridge = getNativeSpeechBridge();
            if (bridge) await bridge.call("stop");
        } catch {
            setRecordingState(false);
            setVoiceStatus("Voice input stopped. You can type your question instead.", "error");
        }
    }

    function findMayaVoice(voices, preferredLanguage) {
        const feminineName = /(?:female(?:$|[^a-z])|woman(?:$|[^a-z])|aria|ava|samantha|jenny|zira|karen|moira|tessa|victoria|susan|serena|fiona|salli|joanna|kendra|kimberly|ivy|michelle|ana|sophia|claire|google us english)/i;
        const masculineName = /(?:male(?:$|[^a-z])|man(?:$|[^a-z])|david|daniel|alex|fred|james|thomas|guy|mark|richard|oliver|google uk english male)/i;
        const locale = String(preferredLanguage || MAYA_SPEECH_LANGUAGE).toLowerCase();
        const language = locale.split("-")[0];
        const englishVoices = voices.filter((voice) => /^en(?:-|$)/i.test(String(voice.lang || "")));
        const isFeminine = (voice) => String(voice.gender || "").toLowerCase() === "female"
            || feminineName.test(voice.name || "")
            || /(?:^|[-_])f(?:[-_#]|$)/i.test(voice.name || "");
        const score = (voice) => {
            const voiceLanguage = String(voice.lang || "").toLowerCase();
            return (isFeminine(voice) ? 100 : 0)
                + (voiceLanguage === locale ? 30 : voiceLanguage.startsWith(`${language}-`) ? 20 : 0)
                + (voice.localService === false ? 5 : 0)
                + (voice.default ? 1 : 0)
                - (masculineName.test(voice.name || "") ? 150 : 0);
        };
        if (!englishVoices.length) return null;
        return englishVoices.filter((voice) => isFeminine(voice)).sort((left, right) => score(right) - score(left))[0]
            || englishVoices.filter((voice) => !masculineName.test(voice.name || ""))
                .sort((left, right) => score(right) - score(left))[0]
            || null;
    }

    function getMayaVoiceForSpeech() {
        const synthesis = window.speechSynthesis;
        const readVoices = () => {
            try { return synthesis.getVoices?.() || []; } catch { return []; }
        };
        const available = readVoices();
        if (available.length || typeof synthesis.addEventListener !== "function") {
            return Promise.resolve(findMayaVoice(available, MAYA_SPEECH_LANGUAGE));
        }
        return new Promise((resolve) => {
            let timeoutId;
            const finish = () => {
                synthesis.removeEventListener?.("voiceschanged", finish);
                clearTimeout(timeoutId);
                resolve(findMayaVoice(readVoices(), MAYA_SPEECH_LANGUAGE));
            };
            synthesis.addEventListener("voiceschanged", finish, { once: true });
            timeoutId = setTimeout(finish, 500);
        });
    }

    function setSpeechButtonState(button, speaking) {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("fill", "none");
        svg.setAttribute("stroke", "currentColor");
        svg.setAttribute("stroke-width", "1.8");
        svg.setAttribute("stroke-linecap", "round");
        svg.setAttribute("stroke-linejoin", "round");
        svg.setAttribute("aria-hidden", "true");
        if (speaking) {
            const stop = document.createElementNS("http://www.w3.org/2000/svg", "rect");
            stop.setAttribute("x", "6");
            stop.setAttribute("y", "6");
            stop.setAttribute("width", "12");
            stop.setAttribute("height", "12");
            stop.setAttribute("rx", "2");
            svg.append(stop);
        } else {
            const speaker = document.createElementNS("http://www.w3.org/2000/svg", "path");
            speaker.setAttribute("d", "M11 5 6 9H3v6h3l5 4V5Z");
            const waves = document.createElementNS("http://www.w3.org/2000/svg", "path");
            waves.setAttribute("d", "M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14");
            svg.append(speaker, waves);
        }
        button.replaceChildren(svg);
        button.classList.toggle("is-speaking", speaking);
        button.setAttribute("aria-pressed", String(speaking));
        button.setAttribute("aria-label", speaking ? "Stop Maya's voice" : "Read Maya's response aloud");
        button.title = speaking ? "Stop Maya's voice" : "Read Maya's response aloud";
    }

    function stopSpokenReply() {
        if (activeSpeechButton) {
            speechGeneration++;
            window.speechSynthesis?.cancel();
            if (activeSpeechMode === "native") {
                void getNativeTextToSpeechBridge()?.call("stop").catch(() => {});
            }
            setSpeechButtonState(activeSpeechButton, false);
            activeSpeechButton = null;
            activeSpeechMode = null;
        }
        if (voiceStatus?.dataset.state === "speaking") setVoiceStatus("");
    }

    function createSpeechButton(text) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "chat-speak-button";
        setSpeechButtonState(button, false);
        const hasBrowserSpeech = window.speechSynthesis && typeof window.speechSynthesis.speak === "function"
            && typeof SpeechSynthesisUtterance !== "undefined";
        if (!getNativeTextToSpeechBridge() && !hasBrowserSpeech) {
            button.disabled = true;
            button.setAttribute("aria-label", "Speech playback unavailable");
            button.title = "Speech playback isn't supported in this browser.";
            return button;
        }
        button.addEventListener("click", async () => {
            if (activeSpeechButton === button) {
                stopSpokenReply();
                setVoiceStatus("Speech stopped.", "complete");
                return;
            }
            stopSpokenReply();
            const plainText = String(text)
                .replace(/\[([^\]]+)\]\(https:\/\/[^)]+\)/g, "$1")
                .replace(/^\s*#{1,3}\s*/gm, "")
                .replace(/^\s*[-*]\s+/gm, "")
                .replace(/[*_`]/g, "")
                .trim();
            const currentGeneration = speechGeneration;
            activeSpeechButton = button;
            setSpeechButtonState(button, true);
            setVoiceStatus("Preparing Maya's voice…", "processing");
            let failed = false;
            try {
                const nativeTts = getNativeTextToSpeechBridge();
                if (nativeTts) {
                    activeSpeechMode = "native";
                    try {
                        const supported = await nativeTts.call("getSupportedVoices");
                        if (speechGeneration !== currentGeneration) return;
                        const voices = Array.isArray(supported?.voices) ? supported.voices : [];
                        const languageResult = await nativeTts.call("getSupportedLanguages").catch(() => ({ languages: [] }));
                        if (speechGeneration !== currentGeneration) return;
                        const supportedLanguages = Array.isArray(languageResult?.languages) ? languageResult.languages : [];
                        const englishLanguage = chooseEnglishSpeechLanguage(supportedLanguages, voices);
                        if (!englishLanguage) {
                            const error = new Error("No English text-to-speech voice is installed.");
                            error.code = "MAYA_ENGLISH_VOICE_UNAVAILABLE";
                            throw error;
                        }
                        const voiceIndex = findNativeMayaVoiceIndex(voices, englishLanguage);
                        const voice = voiceIndex >= 0 ? voices[voiceIndex] : null;
                        const options = {
                            text: plainText,
                            lang: voice?.lang || englishLanguage,
                            rate: 0.92,
                            pitch: 1.04,
                            volume: 1
                        };
                        if (voiceIndex >= 0) options.voice = voiceIndex;
                        setVoiceStatus("Maya is speaking. Tap the speaker to stop.", "speaking");
                        await nativeTts.call("speak", options);
                    } catch (nativeError) {
                        if (speechGeneration !== currentGeneration) return;
                        if (!hasBrowserSpeech) throw nativeError;
                        activeSpeechMode = "browser";
                        await speakWithBrowser(plainText, currentGeneration);
                    }
                } else {
                    activeSpeechMode = "browser";
                    await speakWithBrowser(plainText, currentGeneration);
                }
            } catch (error) {
                failed = true;
                if (error?.code === "MAYA_ENGLISH_VOICE_UNAVAILABLE") {
                    setVoiceStatus("An English voice isn't installed on this device. Download an English voice in Android Text-to-speech settings, then try again.", "error");
                } else {
                    setVoiceStatus("Speech playback couldn't start. You can still read the response.", "error");
                }
            } finally {
                if (speechGeneration === currentGeneration) {
                    activeSpeechButton = null;
                    activeSpeechMode = null;
                    setSpeechButtonState(button, false);
                    if (!failed) setVoiceStatus("");
                }
            }
        });
        return button;
    }

    function findNativeMayaVoiceIndex(voices, preferredLanguage) {
        if (!Array.isArray(voices) || !voices.length) return -1;
        const locale = String(preferredLanguage || "en-US").toLowerCase();
        const language = locale.split("-")[0];
        const feminine = /female|woman|aria|ava|samantha|jenny|zira|karen|moira|tessa|victoria|susan|serena|fiona|salli|joanna|kendra|kimberly|ivy|michelle|ana|sophia|claire/i;
        const masculine = /(?:^|[^a-z])(?:male|man)(?:$|[^a-z])|david|daniel|alex|fred|james|thomas|guy|mark|richard|oliver/i;
        const score = (voice) => {
            const voiceLanguage = String(voice?.lang || "").toLowerCase();
            const name = `${voice?.name || ""} ${voice?.voiceURI || ""}`;
            return (feminine.test(name) ? 100 : 0)
                + (voiceLanguage === locale ? 30 : voiceLanguage.startsWith(`${language}-`) ? 20 : 0)
                + (voice?.localService === false ? 5 : 0)
                + (voice?.default ? 1 : 0)
                - (masculine.test(name) ? 150 : 0);
        };
        const preferred = voices.map((voice, index) => ({ voice, index }))
            .filter(({ voice }) => /^en(?:-|$)/i.test(String(voice?.lang || ""))
                && feminine.test(`${voice?.name || ""} ${voice?.voiceURI || ""}`))
            .sort((left, right) => score(right.voice) - score(left.voice))[0];
        if (preferred) return preferred.index;
        return voices.map((voice, index) => ({ voice, index }))
            .filter(({ voice }) => /^en(?:-|$)/i.test(String(voice?.lang || ""))
                && !masculine.test(`${voice?.name || ""} ${voice?.voiceURI || ""}`))
            .sort((left, right) => score(right.voice) - score(left.voice))[0]?.index ?? -1;
    }

    function chooseEnglishSpeechLanguage(languages, voices) {
        const available = [
            ...languages,
            ...(Array.isArray(voices) ? voices.map((voice) => voice?.lang).filter(Boolean) : [])
        ].map((language) => String(language).trim().replace(/_/g, "-")).filter((language) => /^en(?:-|$)/i.test(language));
        return available.find((language) => language.toLowerCase() === "en-us")
            || available.find((language) => language.toLowerCase() === "en-gb")
            || available[0]
            || "";
    }

    async function speakWithBrowser(text, generation) {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = MAYA_SPEECH_LANGUAGE;
        utterance.pitch = 1.04;
        utterance.rate = 0.92;
        utterance.volume = 1;
        const mayaVoice = await getMayaVoiceForSpeech();
        if (generation !== speechGeneration) return;
        const availableVoices = window.speechSynthesis.getVoices?.() || [];
        if (!mayaVoice && availableVoices.length) {
            const error = new Error("No English text-to-speech voice is installed.");
            error.code = "MAYA_ENGLISH_VOICE_UNAVAILABLE";
            throw error;
        }
        if (mayaVoice) {
            utterance.voice = mayaVoice;
            utterance.lang = mayaVoice.lang || MAYA_SPEECH_LANGUAGE;
        }
        setVoiceStatus("Maya is speaking. Tap the speaker to stop.", "speaking");
        await new Promise((resolve, reject) => {
            utterance.onend = resolve;
            utterance.onerror = reject;
            window.speechSynthesis.speak(utterance);
        });
    }

    function appendMessage(text, role, recommendations = [], extraClass = "") {
        const message = document.createElement("div");
        message.className = `chat-message chat-message-${role}${extraClass ? ` ${extraClass}` : ""}`;
        if (role === "assistant") {
            const content = document.createElement("div");
            content.className = "chat-message-content";
            appendFormattedText(content, text);
            message.append(content);
            appendRecommendations(message, recommendations);
            if (!extraClass.includes("error")) message.append(createSpeechButton(text));
        } else {
            message.textContent = text;
        }
        welcome.hidden = true;
        messages.append(message);
        messages.scrollTop = messages.scrollHeight;
        return message;
    }

    function setBusy(busy) {
        isBusy = busy;
        sendButton.disabled = busy || isRecording || isVoiceStarting;
        input.disabled = busy;
        if (micButton) micButton.disabled = busy || isVoiceStarting;
    }

    function thinkingMessage(userMessage) {
        const message = userMessage.toLocaleLowerCase();
        if (/^(hi|hello|hey|good morning|good afternoon|good evening)[!. ]*$/.test(message)) {
            return "Thinking of a friendly reply";
        }
        if (/\b(explain|ending|scene|meaning|plot|review|confused|understand|what happened|why did)\b/.test(message)) {
            return "Thinking it through";
        }
        if (/\b(recommend|suggest|what to watch|movie|movies|film|films|show|series)\b/.test(message)) {
            return "Finding your next watch";
        }
        return "Putting my thoughts together";
    }

    function appendThinking(text) {
        const message = document.createElement("div");
        message.className = "chat-message chat-message-assistant chat-message-thinking";
        message.setAttribute("role", "status");

        const label = document.createElement("span");
        label.textContent = text;
        const dots = document.createElement("span");
        dots.className = "chat-thinking-dots";
        dots.setAttribute("aria-hidden", "true");
        for (let index = 0; index < 3; index++) dots.append(document.createElement("i"));
        message.append(label, dots);

        welcome.hidden = true;
        messages.append(message);
        messages.scrollTop = messages.scrollHeight;
        return message;
    }

    async function sendMessage(text) {
        const message = text.trim();
        if (!message || sendButton.disabled) return;

        input.value = "";
        input.style.height = "";
        input.blur();
        history.push({ role: "user", text: message });
        const userBubble = appendMessage(message, "user");
        const pending = appendThinking(thinkingMessage(message));
        setBusy(true);

        try {
            const requestContext = getRequestContext();
            const libraryContext = getMayaLibraryContext(message);
            if (libraryContext) requestContext.libraryContext = libraryContext;
            const response = await fetch(getGeminiFunctionUrl(), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(requestContext)
            });
            let result;
            try {
                result = await response.json();
            } catch {
                throw new Error("The assistant returned an unreadable response. Please try again.");
            }
            if (!response.ok) {
                const requestError = response.status === 503
                    ? "Maya is busy right now. Please try again shortly."
                    : response.status === 429
                        ? "Maya can't take more requests right now. Please wait a little and try again."
                        : response.status === 400 && /Send up to 20 non-empty user and assistant messages/i.test(result.error || "")
                            ? "I couldn't fit the recent conversation into that request. Please try a shorter message."
                        : result.error || "Maya couldn't answer that just now. Please try again.";
                const error = new Error(requestError);
                error.retryable = response.status === 502 || response.status === 503;
                throw error;
            }
            if (typeof result.reply !== "string" || !result.reply.trim()) {
                throw new Error("The assistant returned an empty response. Please try again.");
            }

            let reply = result.reply;
            let recommendations = Array.isArray(result.recommendations) ? result.recommendations : [];
            const isRenderableRecommendation = (item) =>
                Number.isInteger(Number(item?.id ?? item?.tmdb_id ?? item?.tmdbId))
                && Number(item?.id ?? item?.tmdb_id ?? item?.tmdbId) > 0
                && ["movie", "tv"].includes(normalizeMediaType(item?.media_type || item?.mediaType || item?.type));
            const verifiedRecommendations = recommendations.filter(isRenderableRecommendation);
            const legacyRecommendations = recommendations.filter((item) => !isRenderableRecommendation(item));
            const similarityAnchor = normalizeTitleForLookup(getSimilarityAnchor(message));
            const seenRecommendationKeys = new Set();
            recommendations = verifiedRecommendations.filter((item) => {
                const id = Number(item.id ?? item.tmdb_id ?? item.tmdbId);
                const mediaType = normalizeMediaType(item.media_type || item.mediaType || item.type);
                const key = `${mediaType}:${id}`;
                const isSourceTitle = similarityAnchor
                    && normalizeTitleForLookup(mediaTitle(item)) === similarityAnchor;
                if (isSourceTitle || seenRecommendationKeys.has(key)) return false;
                seenRecommendationKeys.add(key);
                return true;
            });
            if (legacyRecommendations.length) {
                try {
                    const hydrated = await resolveLegacyRecommendationCards(legacyRecommendations, message);
                    for (const item of hydrated) {
                        const key = `${item.media_type}:${item.id}`;
                        if (!seenRecommendationKeys.has(key)) {
                            recommendations.push(item);
                            seenRecommendationKeys.add(key);
                        }
                    }
                    if (hydrated.length < legacyRecommendations.length) {
                        reply += `\n\nI could verify ${recommendations.length} of those titles in TMDB; the verified matches are shown below.`;
                    }
                } catch (fallbackError) {
                    console.warn("Maya's legacy recommendation titles couldn't be verified:", fallbackError.message);
                }
            }
            if (!recommendations.length) {
                try {
                    recommendations = await getSimilarTitleFallbackRecommendations(message);
                    if (recommendations.length) {
                        reply += `\n\nI added TMDB-verified titles below.`;
                    }
                } catch (fallbackError) {
                    console.warn("Maya's title-based catalogue fallback was unavailable:", fallbackError.message);
                }
            }
            if (!recommendations.length) {
                try {
                    recommendations = await getSimpleGenreFallbackRecommendations(message);
                    if (recommendations.length) {
                        const fallbackRequest = getSimpleGenreFallbackRequest(message);
                        reply += `\n\nI also found verified ${fallbackRequest.genreName} titles in TMDB.`;
                    }
                } catch (fallbackError) {
                    console.warn("Maya's verified catalogue fallback was unavailable:", fallbackError.message);
                }
            }
            if (!recommendations.length && isRecommendationRequest(message) && getSimilarityAnchor(message)) {
                reply = `I couldn't verify similar titles for ${getSimilarityAnchor(message)} in TMDB just now, so I don't want to show you unverified recommendations. Try again shortly or give me another title to use as a reference.`;
            }

            pending.remove();
            history.push({ role: "assistant", text: reply, recommendations });
            if (history.length > MAX_HISTORY_MESSAGES) history.splice(0, history.length - MAX_HISTORY_MESSAGES);
            appendMessage(reply, "assistant", recommendations);
        } catch (error) {
            pending.remove();
            history.pop();
            const connectionError = error.name === "TypeError"
                ? "Maya couldn't reach the chat service. This may be a service or network issue."
                : error.message || "Maya couldn't answer that just now. Please try again.";
            console.error("Maya request failed:", error.message);
            const errorBubble = appendMessage(connectionError, "assistant", [], "chat-message-error");
            if (error.retryable || error.name === "TypeError") {
                const retryButton = document.createElement("button");
                retryButton.type = "button";
                retryButton.className = "chat-retry-button";
                retryButton.textContent = "Try again";
                retryButton.addEventListener("click", () => {
                    errorBubble.remove();
                    userBubble.remove();
                    void sendMessage(message);
                });
                errorBubble.append(retryButton);
            }
        } finally {
            setBusy(false);
        }
    }

    micButton?.addEventListener("click", () => {
        if (isRecording) void stopVoiceInput();
        else void startVoiceInput();
    });

    form.addEventListener("submit", (event) => {
        event.preventDefault();
        void sendMessage(input.value);
    });

    input.addEventListener("input", () => {
        input.style.height = "auto";
        input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
    });

    input.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            form.requestSubmit();
        }
    });

    return {
        focus() {
            if (!page.hidden) input.focus();
        }
    };
}
