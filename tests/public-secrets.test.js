const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { findSecrets } = require("../scripts/check-public-secrets");

test("detects TMDB tokens, Gemini keys, and named credential assignments", () => {
    const tmdbToken = `eyJ${"a".repeat(24)}.eyJ${"b".repeat(16)}.${"c".repeat(16)}`;
    const geminiKey = `AIza${"x".repeat(35)}`;
    const findings = findSecrets([
        `const token = "${tmdbToken}";`,
        `const apiKey = "${geminiKey}";`,
        `TMDB_ACCESS_TOKEN = "${"d".repeat(32)}";`
    ].join("\n"));

    assert.deepEqual(findings.map(({ kind, line }) => ({ kind, line })), [
        { kind: "TMDB access token", line: 1 },
        { kind: "Google API key", line: 2 },
        { kind: "credential assignment", line: 3 }
    ]);
});

test("ignores placeholders and environment-variable references", () => {
    const findings = findSecrets([
        'TMDB_ACCESS_TOKEN = "replace-with-a-real-token"',
        "const key = process.env.GEMINI_API_KEY;"
    ].join("\n"));

    assert.deepEqual(findings, []);
});

test("reports a credential location without printing its value", () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "movieshub-secret-scan-"));
    const token = `AIza${"z".repeat(35)}`;
    const file = path.join(directory, "config.js");
    fs.writeFileSync(file, `const key = "${token}";`);

    try {
        const result = spawnSync(process.execPath, [
            path.join(__dirname, "../scripts/check-public-secrets.js"),
            directory
        ], { encoding: "utf8" });

        assert.equal(result.status, 1);
        assert.match(result.stderr, /config\.js:1: possible Google API key detected/);
        assert.equal(result.stdout.includes(token), false);
        assert.equal(result.stderr.includes(token), false);
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});
