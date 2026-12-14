const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const excludedDirectories = new Set([".git", "node_modules", "target", ".gradle", "build", "dist"]);
const textExtensions = new Set([
    ".bat", ".cjs", ".cmd", ".conf", ".config", ".css", ".env", ".example", ".gradle",
    ".html", ".htm", ".java", ".js", ".json", ".jsonc", ".kt", ".md", ".mjs", ".plist",
    ".properties", ".ps1", ".py", ".rs", ".sh", ".svg", ".toml", ".ts", ".tsx", ".txt",
    ".xml", ".yaml", ".yml"
]);
const secretPatterns = [
    {
        kind: "TMDB access token",
        pattern: /\beyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g
    },
    {
        kind: "Google API key",
        pattern: /\bAIza[0-9A-Za-z_-]{30,}\b/g
    },
    {
        kind: "credential assignment",
        pattern: /\b(?:TMDB_ACCESS_TOKEN|GEMINI_API_KEY)\s*[:=]\s*["'`]([^"'`\r\n]{20,})["'`]/g
    },
    {
        kind: "TMDB v3 API key",
        pattern: /[?&]api_key=([A-Fa-f0-9]{32})\b/g
    }
];

function isPlaceholder(value) {
    return /^(?:your|replace|placeholder|example|changeme|todo|<|\$\{)/i.test(value.trim());
}

function findSecrets(content) {
    const findings = [];

    for (const { kind, pattern } of secretPatterns) {
        pattern.lastIndex = 0;
        let match;
        while ((match = pattern.exec(content)) !== null) {
            const value = match[1] || match[0];
            if (isPlaceholder(value)) continue;
            const line = content.slice(0, match.index).split("\n").length;
            findings.push({ kind, line });
        }
    }

    return findings;
}

function scanFile(filePath, root) {
    const extension = path.extname(filePath).toLowerCase();
    if (extension && !textExtensions.has(extension)) return [];

    const buffer = fs.readFileSync(filePath);
    if (buffer.includes(0)) return [];

    return findSecrets(buffer.toString("utf8")).map((finding) => ({
        ...finding,
        file: path.relative(root, filePath) || path.basename(filePath)
    }));
}

function scanPath(targetPath, root, findings) {
    if (!fs.existsSync(targetPath)) {
        throw new Error(`Scan target does not exist: ${path.relative(root, targetPath)}`);
    }

    const stat = fs.lstatSync(targetPath);
    if (stat.isSymbolicLink()) return;
    if (stat.isFile()) {
        findings.push(...scanFile(targetPath, root));
        return;
    }
    if (!stat.isDirectory()) return;

    for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
        if (entry.isDirectory() && excludedDirectories.has(entry.name)) continue;
        scanPath(path.join(targetPath, entry.name), root, findings);
    }
}

function trackedFiles(root) {
    const output = execFileSync("git", ["ls-files", "-z"], {
        cwd: root,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"]
    });
    return output.split("\0").filter(Boolean).map((file) => path.join(root, file));
}

function main(args) {
    const root = path.resolve(__dirname, "..");
    const scanTracked = args.includes("--tracked");
    const targets = args.filter((arg) => arg !== "--tracked");
    const files = scanTracked ? trackedFiles(root) : [];
    const findings = [];

    for (const file of files) findings.push(...scanFile(file, root));
    for (const target of targets) scanPath(path.resolve(root, target), root, findings);

    if (findings.length) {
        for (const finding of findings) {
            console.error(`${finding.file}:${finding.line}: possible ${finding.kind} detected`);
        }
        process.exitCode = 1;
        return;
    }

    console.log("Public source and assets contain no detected service credentials.");
}

if (require.main === module) {
    main(process.argv.slice(2));
}

module.exports = { findSecrets, scanFile };
