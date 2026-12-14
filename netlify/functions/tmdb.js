const { getCorsHeaders } = require("./utils/cors");

const TMDB_API_ROOT = "https://api.themoviedb.org/3";
const ALLOWED_ENDPOINTS = new Set([
    "collection",
    "discover",
    "find",
    "genre",
    "keyword",
    "movie",
    "person",
    "search",
    "trending",
    "tv"
]);
const MAX_PATH_LENGTH = 2048;

function respond(statusCode, body, corsHeaders = {}) {
    return {
        statusCode,
        headers: {
            "Content-Type": "application/json; charset=utf-8",
            ...corsHeaders
        },
        body: JSON.stringify(body)
    };
}

function getTMDBUrl(rawPath) {
    if (typeof rawPath !== "string" || !rawPath.trim() || rawPath.length > MAX_PATH_LENGTH || rawPath.includes("\\")) {
        return null;
    }

    let url;
    try {
        url = new URL(rawPath.replace(/^\/+/, ""), `${TMDB_API_ROOT}/`);
    } catch {
        return null;
    }
    if (url.origin !== "https://api.themoviedb.org" || !url.pathname.startsWith("/3/")) return null;
    const endpoint = url.pathname.slice("/3/".length).split("/")[0];
    return ALLOWED_ENDPOINTS.has(endpoint) ? url : null;
}

exports.handler = async (event) => {
    const headers = event.headers || {};
    const origin = headers.origin || headers.Origin || "";
    const corsHeaders = getCorsHeaders(origin, headers, "GET, OPTIONS", "Accept");
    if (corsHeaders === null) return respond(403, { error: "This app origin is not allowed." });

    if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: corsHeaders, body: "" };
    if (event.httpMethod !== "GET") return respond(405, { error: "Use GET to request TMDB data." }, corsHeaders);

    const url = getTMDBUrl(event.queryStringParameters?.path);
    if (!url) return respond(400, { error: "The requested TMDB endpoint is invalid." }, corsHeaders);

    const token = process.env.TMDB_ACCESS_TOKEN?.trim();
    if (!token) return respond(503, { error: "TMDB is not configured for MoviesHub." }, corsHeaders);

    try {
        const upstream = await fetch(url, {
            headers: {
                Accept: "application/json",
                Authorization: `Bearer ${token}`
            }
        });
        const body = await upstream.text();
        return {
            statusCode: upstream.status,
            headers: {
                "Content-Type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
                "Cache-Control": upstream.ok ? "public, max-age=60" : "no-store",
                ...corsHeaders
            },
            body
        };
    } catch (error) {
        console.error("TMDB request failed.", error.message);
        return respond(502, { error: "TMDB is temporarily unavailable." }, corsHeaders);
    }
};
