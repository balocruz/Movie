const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const webGeminiFunctionUrl = "/.netlify/functions/gemini-chat";
const nativeFunctionBaseUrl = "https://cruzflix.netlify.app/.netlify/functions";
const webTMDBFunctionUrl = "/.netlify/functions/tmdb";
const nativeTMDBFunctionUrl = `${nativeFunctionBaseUrl}/tmdb`;
const androidGeminiFunctionUrl = `${nativeFunctionBaseUrl}/gemini-chat`;

if (new URL(androidGeminiFunctionUrl).protocol !== "https:") {
    throw new Error("The Android chat function URL must use HTTPS.");
}

function configFor(geminiFunctionUrl, tmdbFunctionUrl) {
    return `export const GEMINI_FUNCTION_URL = ${JSON.stringify(geminiFunctionUrl)};\nexport const GEMINI_NATIVE_FUNCTION_URL = ${JSON.stringify(androidGeminiFunctionUrl)};\nexport const TMDB_FUNCTION_URL = ${JSON.stringify(tmdbFunctionUrl)};\nexport const TMDB_NATIVE_FUNCTION_URL = ${JSON.stringify(nativeTMDBFunctionUrl)};\n`;
}

const webConfigPath = path.join(projectRoot, "www/js/config.js");
const androidConfigPath = path.join(projectRoot, "android/app/src/main/assets/public/js/config.js");
fs.mkdirSync(path.dirname(webConfigPath), { recursive: true });
fs.mkdirSync(path.dirname(androidConfigPath), { recursive: true });
fs.writeFileSync(webConfigPath, configFor(webGeminiFunctionUrl, webTMDBFunctionUrl), "utf8");
fs.writeFileSync(androidConfigPath, configFor(androidGeminiFunctionUrl, nativeTMDBFunctionUrl), "utf8");

console.log("Generated web and Android app config without embedding service credentials.");
