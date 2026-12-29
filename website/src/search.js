'use strict';

function searchEnabled() {
  return Boolean(process.env.SERPAPI_KEY);
}

async function serpSearch(query, { engine = 'google', num = 10 } = {}) {
  const apiKey = process.env.SERPAPI_KEY;
  if (!apiKey) return null;
  const params = new URLSearchParams({
    engine,
    q: query,
    api_key: apiKey,
    num: String(num),
    gl: 'in',
    hl: 'en'
  });
  const response = await fetch(`https://serpapi.com/search.json?${params.toString()}`);
  if (!response.ok) throw new Error(`Search service returned ${response.status}`);
  return response.json();
}

function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function normaliseName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\b(pvt|private|ltd|limited|llp|inc|co|company|the|india|corp|corporation)\b\.?/g, ' ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function siteKey(url) {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/\/+$/, '').toLowerCase();
    return `${parsed.hostname.toLowerCase().replace(/^www\./, '')}${path}`;
  } catch {
    return '';
  }
}

/**
 * For each search result list, records the page-1 position of every subject.
 * A subject matches a result when the result link is on the subject's site (host, plus path when the
 * site lives under a path), or the result title carries the subject's normalised name.
 */
function matchSubjectsInResults(results, subjects) {
  const positions = {};
  for (const subject of subjects) {
    const site = siteKey(subject.website);
    const name = normaliseName(subject.name);
    let position = null;
    (results || []).forEach((row, index) => {
      if (position !== null) return;
      const link = siteKey(row.link);
      const title = normaliseName(row.title);
      const onSite = site && (link === site || link.startsWith(`${site}/`));
      const named = name.length >= 4 && title.includes(name);
      if (onSite || named) position = row.position || index + 1;
    });
    positions[subject.key] = position;
  }
  return positions;
}

module.exports = {
  searchEnabled,
  serpSearch,
  hostOf,
  normaliseName,
  matchSubjectsInResults
};
