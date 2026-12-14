const { test } = require("node:test");
const assert = require("node:assert/strict");
const geminiChat = require("../netlify/functions/gemini-chat");

test("Maya function allows native app preflights and rejects unapproved origins", async () => {
    for (const origin of ["tauri://localhost", "http://tauri.localhost", "capacitor://localhost"]) {
        const response = await geminiChat.handler({
            httpMethod: "OPTIONS",
            headers: { origin }
        });
        assert.equal(response.statusCode, 204);
        assert.equal(response.headers["Access-Control-Allow-Origin"], origin);
        assert.equal(response.headers["Access-Control-Allow-Methods"], "POST, OPTIONS");
    }

    const rejected = await geminiChat.handler({
        httpMethod: "OPTIONS",
        headers: { origin: "https://untrusted.example" }
    });
    assert.equal(rejected.statusCode, 403);
});
