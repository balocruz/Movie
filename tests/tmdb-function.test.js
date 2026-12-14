const { afterEach, test } = require("node:test");
const assert = require("node:assert/strict");
const tmdb = require("../netlify/functions/tmdb");

const originalFetch = global.fetch;
const originalToken = process.env.TMDB_ACCESS_TOKEN;

afterEach(() => {
    global.fetch = originalFetch;
    if (typeof originalToken === "undefined") delete process.env.TMDB_ACCESS_TOKEN;
    else process.env.TMDB_ACCESS_TOKEN = originalToken;
});

test("TMDB function preflight allows Tauri and Capacitor origins", async () => {
    for (const origin of ["tauri://localhost", "http://tauri.localhost", "capacitor://localhost"]) {
        const response = await tmdb.handler({
            httpMethod: "OPTIONS",
            headers: { origin }
        });
        assert.equal(response.statusCode, 204);
        assert.equal(response.headers["Access-Control-Allow-Origin"], origin);
        assert.equal(response.headers["Access-Control-Allow-Methods"], "GET, OPTIONS");
    }
});

test("TMDB function rejects unapproved origins and endpoints", async () => {
    const rejectedOrigin = await tmdb.handler({
        httpMethod: "GET",
        headers: { origin: "https://untrusted.example" },
        queryStringParameters: { path: "movie/popular" }
    });
    assert.equal(rejectedOrigin.statusCode, 403);

    const invalidEndpoint = await tmdb.handler({
        httpMethod: "GET",
        headers: { origin: "tauri://localhost" },
        queryStringParameters: { path: "configuration" }
    });
    assert.equal(invalidEndpoint.statusCode, 400);
});

test("TMDB function proxies allowed paths with the server-side token", async () => {
    process.env.TMDB_ACCESS_TOKEN = "test-token";
    let requestedUrl;
    let requestHeaders;
    global.fetch = async (url, options) => {
        requestedUrl = new URL(url);
        requestHeaders = options.headers;
        return new Response('{"results":[]}', {
            status: 200,
            headers: { "content-type": "application/json" }
        });
    };

    const response = await tmdb.handler({
        httpMethod: "GET",
        headers: { origin: "http://tauri.localhost" },
        queryStringParameters: { path: "/discover/movie?with_genres=28&page=2" }
    });

    assert.equal(response.statusCode, 200);
    assert.equal(requestedUrl.href, "https://api.themoviedb.org/3/discover/movie?with_genres=28&page=2");
    assert.equal(requestHeaders.Authorization, "Bearer test-token");
    assert.equal(response.headers["Access-Control-Allow-Origin"], "http://tauri.localhost");
});
