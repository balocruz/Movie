const RELEASES_URL = 'https://api.github.com/repos/balocruz/Movie/releases?per_page=20';

function responseHeaders(cacheControl = 'no-store') {
  return {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheControl,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Accept, Content-Type',
    'Access-Control-Max-Age': '86400'
  };
}

function githubHeaders() {
  return {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'MoviesHub-download-site',
    'X-GitHub-Api-Version': '2022-11-28'
  };
}

exports.handler = async function (event) {
  const method = event?.httpMethod || 'GET';
  if (method === 'OPTIONS') {
    return { statusCode: 204, headers: responseHeaders(), body: '' };
  }
  if (method !== 'GET') {
    return { statusCode: 405, headers: responseHeaders(), body: JSON.stringify({ error: 'Method not allowed.' }) };
  }

  try {
    const upstream = await fetch(RELEASES_URL, { headers: githubHeaders() });

    if (!upstream.ok) {
      return {
        statusCode: upstream.status === 403 ? 503 : 502,
        headers: responseHeaders(),
        body: JSON.stringify({
        error: upstream.status === 403
          ? 'GitHub temporarily rate limited release requests. Please try again shortly.'
          : 'GitHub release information is temporarily unavailable.'
        })
      };
    }

    const releases = await upstream.json();
    if (!Array.isArray(releases)) {
      return {
        statusCode: 502,
        headers: responseHeaders(),
        body: JSON.stringify({ error: 'GitHub returned an invalid release list.' })
      };
    }
    const orderedReleases = [...releases].sort((left, right) => {
      const leftVersion = String(left?.tag_name || '').match(/^v?(\d+)\.(\d+)\.(\d+)$/)?.slice(1).map(Number);
      const rightVersion = String(right?.tag_name || '').match(/^v?(\d+)\.(\d+)\.(\d+)$/)?.slice(1).map(Number);
      if (leftVersion && rightVersion) {
        for (let index = 0; index < 3; index += 1) {
          if (leftVersion[index] !== rightVersion[index]) return rightVersion[index] - leftVersion[index];
        }
      } else if (leftVersion) {
        return -1;
      } else if (rightVersion) {
        return 1;
      }
      return Date.parse(right?.published_at || right?.created_at || 0)
        - Date.parse(left?.published_at || left?.created_at || 0);
    });
    const isAndroidAppRequest = event?.queryStringParameters?.source === 'android-app';
    const cacheControl = isAndroidAppRequest ? 'no-store' : 'public, max-age=0, must-revalidate';
    const headers = {
      ...responseHeaders(cacheControl),
      'Netlify-CDN-Cache-Control': isAndroidAppRequest
        ? 'no-store'
        : 'public, durable, max-age=60, stale-while-revalidate=30'
    };

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify(orderedReleases)
    };
  } catch {
    return {
      statusCode: 502,
      headers: responseHeaders(),
      body: JSON.stringify({ error: 'GitHub release information is temporarily unavailable.' })
    };
  }
};
