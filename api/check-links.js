/**
 * Vercel serverless function.
 * Deploy this file at:  /api/check-links.js
 * Call it from your site:  POST /api/check-links   body: { "url": "https://klant-site.com" }
 *
 * Vercel automatically turns any file in /api into a live endpoint —
 * no extra server setup needed.
 */

const { checkPage } = require('../checkLinks');

module.exports = async (req, res) => {
    // Allow the frontend (Claude Design site) to call this from the browser.
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
          res.status(200).end();
          return;
    }

    if (req.method !== 'POST') {
          res.status(405).json({ error: 'Use POST with a JSON body: { "url": "https://..." }' });
          return;
    }

    const { url } = req.body || {};

    if (!url || typeof url !== 'string') {
          res.status(400).json({ error: 'Missing "url" in request body.' });
          return;
    }

    let normalizedUrl = url.trim();
    if (!/^https?:\/\//i.test(normalizedUrl)) {
          normalizedUrl = 'https://' + normalizedUrl;
    }

    try {
          const report = await checkPage(normalizedUrl, { timeoutMs: 8000 });
          res.status(200).json(report);
    } catch (err) {
          res.status(200).json({
                  error: true,
                  message: err.message || 'Could not check this page.',
                  pageChecked: normalizedUrl,
          });
    }
};
