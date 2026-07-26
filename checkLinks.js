/**
 * checkLinks.js
   *
   * Zero-dependency broken-link-checker.
   *
   * Given a page URL, it:
 *   1. Fetches the page HTML (built-in https/http, no external libraries)
 *   2. Extracts every <a href> on the page, in document order
 *   3. Tracks the nearest preceding heading (h1-h6) and nearest ancestor
 *      id/section as it scans, so every link comes with a "where is this"
   *      location — e.g. "in section #footer, near heading 'Contact us'"
   *   4. Checks each link's HTTP status (concurrency-limited, with timeout)
   *   5. Flags every link that points to a DIFFERENT domain than the site
 *      being checked — e.g. a "refund policy" link that was copy-pasted
   *      from an old store and still points to that old store's domain
   *   6. Returns a structured report: total links, broken links, external
   *      (cross-domain) links, and full detail for each
 *
 * No npm packages required — works with plain Node.js.
   *
   * Usage (programmatic):
 *   const { checkPage } = require('./checkLinks');
 *   const report = await checkPage('https://shopifixagency.com');
 */

const https = require('https');
const http = require('http');
const { URL } = require('url');

const DEFAULT_TIMEOUT_MS = 8000;
const CONCURRENCY = 8;
const USER_AGENT =
  'Mozilla/5.0 (compatible; ShopifixLinkChecker/1.0; +https://shopifixagency.com)';

// ---- low-level fetch helpers (no node-fetch needed) -----------------------

function request(url, method = 'GET', timeoutMs = DEFAULT_TIMEOUT_MS, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
} catch (e) {
      return reject(new Error('invalid url'));
}

    const lib = parsed.protocol === 'http:' ? http : https;

    const req = lib.request(
      parsed,
{
        method,
        headers: { 'User-Agent': USER_AGENT },
},
      (res) => {
        if (
          [301, 302, 303, 307, 308].includes(res.statusCode) &&
          res.headers.location &&
          redirectsLeft > 0
        ) {
          res.resume();
          const nextUrl = new URL(res.headers.location, url).toString();
          resolve(request(nextUrl, method, timeoutMs, redirectsLeft - 1));
          return;
}

        if (method === 'HEAD') {
          res.resume();
          resolve({ status: res.statusCode, body: null });
          return;
}

        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => resolve({ status: res.statusCode, body: data }));
}
    );

    req.on('error', (err) => reject(err));
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('timeout'));
});
    req.end();
});
}

async function checkUrl(url) {
  try {
    let res;
    try {
      res = await request(url, 'HEAD');
      if ([403, 405, 501].includes(res.status)) {
        res = await request(url, 'GET');
}
} catch (headErr) {
      res = await request(url, 'GET');
}
    return { status: res.status, ok: res.status >= 200 && res.status < 400 };
} catch (err) {
    return { status: null, ok: false, error: err.message };
}
}

async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let idx = 0;

  async function worker() {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await fn(items[current], current);
}
}

  await Promise.all(Array.from({ length: limit }, worker));
  return results;
}

function resolveUrl(href, baseUrl) {
  try {
    return new URL(href, baseUrl).toString();
} catch (e) {
    return null;
}
}

function isCheckableUrl(href) {
  if (!href) return false;
  const skip = ['mailto:', 'tel:', 'javascript:', '#'];
  return !skip.some((s) => href.trim().toLowerCase().startsWith(s));
}

function normalizeHost(host) {
  return (host || '').toLowerCase().replace(/^www\./, '');
}

function getHostname(url) {
  try {
    return new URL(url).hostname;
} catch (e) {
    return null;
}
}

function stripTags(str) {
  return str.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

function decodeEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function extractLinksWithLocation(html, pageUrl, baseHost) {
  const scanRegex =
    /<([a-zA-Z0-9]+)\b([^>]*?)\bid=["']([^"']+)["']([^>]*)>|<h([1-6])\b[^>]*>([\s\S]*?)<\/h\5>|<a\b([^>]*?)href=["']([^"']*)["']([^>]*)>([\s\S]*?)<\/a>/gi;

  let currentSection = null;
  let currentHeading = null;
  const links = [];

  let match;
  while ((match = scanRegex.exec(html)) !== null) {
    if (match[3] !== undefined) {
      currentSection = match[3];
} else if (match[5] !== undefined) {
      currentHeading = decodeEntities(stripTags(match[6])).slice(0, 80);
} else if (match[8] !== undefined) {
      const rawHref = match[8];
      const innerHtml = match[10] || '';
      let linkText = decodeEntities(stripTags(innerHtml));
      if (!linkText) {
        const altMatch = innerHtml.match(/alt=["']([^"']+)["']/i);
        linkText = altMatch ? `[image: ${altMatch[1]}]` : '[no text / image link]';
}

      if (isCheckableUrl(rawHref)) {
        const absoluteUrl = resolveUrl(rawHref, pageUrl);
        if (absoluteUrl) {
          const linkHost = getHostname(absoluteUrl);
          const external = !!linkHost && normalizeHost(linkHost) !== baseHost;
          links.push({
                        href: rawHref,
                        absoluteUrl,
                        linkText: linkText.slice(0, 120),
                        domain: linkHost,
                        external,
                        location: {
                          section: currentSection,
                                          nearestHeading: currentHeading,
                            },
                            });
        }
        }
}
}

  return links;
}

async function checkPage(pageUrl, options = {}) {
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;

  const pageRes = await request(pageUrl, 'GET', timeoutMs);
  if (pageRes.status < 200 || pageRes.status >= 400) {
    throw new Error(`Could not load the page itself (status ${pageRes.status})`);
}

  const baseHost = normalizeHost(getHostname(pageUrl));
  const linkEntries = extractLinksWithLocation(pageRes.body, pageUrl, baseHost);

  const uniqueUrls = [...new Set(linkEntries.map((l) => l.absoluteUrl))];
  const statusByUrl = {};

  await mapWithConcurrency(uniqueUrls, CONCURRENCY, async (url) => {
    statusByUrl[url] = await checkUrl(url);
});

  const results = linkEntries.map((entry) => ({
    ...entry,
    ...statusByUrl[entry.absoluteUrl],
}));

  const broken = results.filter((r) => !r.ok);
  const external = results.filter((r) => r.external);

  return {
    pageChecked: pageUrl,
    checkedAt: new Date().toISOString(),
    baseDomain: baseHost,
    totalLinks: results.length,
    uniqueLinks: uniqueUrls.length,
    brokenCount: broken.length,
    broken,
    externalCount: external.length,
    external,
    all: results,
};
}

module.exports = { checkPage };
