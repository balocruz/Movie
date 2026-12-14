function getAllowedOrigins() {
    const configuredOrigins = (process.env.GEMINI_ALLOWED_ORIGINS || "")
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean);
    return new Set([
        ...configuredOrigins,
        process.env.URL,
        process.env.DEPLOY_PRIME_URL,
        "http://localhost",
        "https://localhost",
        "http://tauri.localhost",
        "tauri://localhost",
        "capacitor://localhost"
    ].filter(Boolean));
}

function isRequestOrigin(origin, headers) {
    if (!origin) return false;
    try {
        const originHost = new URL(origin).host.toLowerCase();
        const forwardedHost = headers["x-forwarded-host"] || headers["X-Forwarded-Host"];
        const requestHost = forwardedHost || headers.host || headers.Host || "";
        return requestHost.split(",").some((host) => host.trim().toLowerCase() === originHost);
    } catch {
        return false;
    }
}

function getCorsHeaders(origin, requestHeaders = {}, methods = "POST, OPTIONS", allowedHeaders = "Content-Type") {
    if (!origin) return {};
    const allowedOrigins = getAllowedOrigins();
    if (!allowedOrigins.has(origin) && !isRequestOrigin(origin, requestHeaders)) return null;
    return {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": methods,
        "Access-Control-Allow-Headers": allowedHeaders,
        "Access-Control-Max-Age": "86400",
        Vary: "Origin"
    };
}

module.exports = { getCorsHeaders };
