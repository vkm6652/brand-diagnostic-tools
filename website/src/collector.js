'use strict';

const dns = require('dns').promises;
const { URL } = require('url');
const cheerio = require('cheerio');
const { DEMO_PAGES, demoKeyFromUrl } = require('./demo');

const FETCH_TIMEOUT_MS = 15000;
const MAX_BYTES = 1_500_000;
const USER_AGENT = 'BrandDiagnosticCollector/1.0 (public evidence check; founder-initiated)';

function nowIso() {
  return new Date().toISOString();
}

function isPrivateIp(ip) {
  if (!ip) return true;
  const value = ip.toLowerCase();
  if (value === '::1' || value === '0.0.0.0') return true;
  if (value.startsWith('127.') || value.startsWith('10.') || value.startsWith('192.168.') || value.startsWith('169.254.')) {
    return true;
  }
  const match = value.match(/^172\.(\d+)\./);
  if (match) {
    const second = Number(match[1]);
    if (second >= 16 && second <= 31) return true;
  }
  if (value.startsWith('fc') || value.startsWith('fd') || value.startsWith('fe80')) return true;
  return false;
}

async function assertPublicHttpUrl(raw) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    const error = new Error('Enter a full website address, starting with https://');
    error.code = 'BAD_URL';
    throw error;
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    const error = new Error('Only http and https website addresses can be checked.');
    error.code = 'BAD_URL';
    throw error;
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    if (host === 'demo.brand-diagnostic.local') return parsed;
    const error = new Error('That website address cannot be checked.');
    error.code = 'BLOCKED_HOST';
    throw error;
  }
  const lookup = await dns.lookup(host);
  if (isPrivateIp(lookup.address)) {
    const error = new Error('That website address cannot be checked.');
    error.code = 'BLOCKED_HOST';
    throw error;
  }
  return parsed;
}

async function fetchPage(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' }
    });
    const buffer = Buffer.from(await response.arrayBuffer());
    const sliced = buffer.subarray(0, MAX_BYTES).toString('utf8');
    return {
      ok: response.ok,
      status: response.status,
      url: response.url || url,
      html: sliced
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWithRetry(url, attempts = 2) {
  let lastError;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fetchPage(url);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

function extractPage(html, url) {
  const $ = cheerio.load(html || '');
  $('script, style, noscript').remove();
  const title = ($('title').first().text() || '').trim();
  const text = $('body').text().replace(/\s+/g, ' ').trim().slice(0, 8000);
  const links = [];
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href');
    if (href) links.push({ href, text: $(el).text().trim() });
  });
  const viewport = $('meta[name="viewport"]').attr('content') || '';
  const hasForm = $('form').length > 0 || /enquiry|inquiry|contact us|get in touch/i.test(text);
  return { url, title, text, links, viewport, hasForm, htmlLength: (html || '').length };
}

function absolutise(base, href) {
  try {
    return new URL(href, base).toString();
  } catch {
    return null;
  }
}

function pickInnerLinks(home, origin) {
  const wanted = [];
  for (const link of home.links) {
    const abs = absolutise(home.url || origin, link.href);
    if (!abs || !abs.startsWith(origin)) continue;
    const label = `${link.text} ${abs}`.toLowerCase();
    if (/about|who we|company|profile/.test(label) && !wanted.find((item) => item.kind === 'about')) {
      wanted.push({ kind: 'about', url: abs });
    }
    if (/contact|enquir|inquir/.test(label) && !wanted.find((item) => item.kind === 'contact')) {
      wanted.push({ kind: 'contact', url: abs });
    }
    if (/service|capabilit|what we/.test(label) && !wanted.find((item) => item.kind === 'services')) {
      wanted.push({ kind: 'services', url: abs });
    }
  }
  return wanted.slice(0, 3);
}

function evidenceRow(item, sourceLink, extract, reachable, notes) {
  return {
    item,
    sourceLink: sourceLink || '',
    extract: (extract || '').slice(0, 1500),
    collectedAt: nowIso(),
    reachable: Boolean(reachable),
    notes: notes || ''
  };
}

function bundleFromDemo(key, linkedin) {
  const demo = DEMO_PAGES[key];
  if (!demo) return null;
  const home = demo.pages.home;
  const about = demo.pages.about;
  const contact = demo.pages.contact;
  const combined = [home, about, contact].filter(Boolean).map((page) => page.text).join('\n');
  const rows = [];

  if (!demo.reachable) {
    for (const item of ['proof', 'proposition', 'website', 'reputation', 'track_record', 'name_logo']) {
      rows.push(evidenceRow(item, home && home.url, '', false, 'Sample source marked unreachable'));
    }
  } else {
    rows.push(evidenceRow('proof', home.url, combined, true, 'Sample website'));
    rows.push(evidenceRow('proposition', home.url, `${home.text}\n${about ? about.text : ''}\n${linkedin.company || ''}`, true, 'Sample website and pasted LinkedIn'));
    rows.push(evidenceRow('website', home.url, `${home.title}. ${combined} viewport=yes form=${Boolean(contact)}`, true, 'Sample website'));
    rows.push(evidenceRow(
      'reputation',
      (demo.reputation[0] && demo.reputation[0].source) || home.url,
      demo.reputation.map((entry) => entry.extract).join('\n') || 'No testimonials found on the sample pages.',
      true,
      demo.reputation.length ? 'Sample reputation sources' : 'Looked; none found'
    ));
    rows.push(evidenceRow('track_record', (about && about.url) || home.url, `${about ? about.text : ''} ${home.text}`, true, 'Sample website'));
    rows.push(evidenceRow('name_logo', home.url, `${demo.nameLogo.websiteName}. ${demo.nameLogo.notes}`, true, 'Sample name check'));
  }

  if (linkedin.skipped) {
    rows.push(evidenceRow('linkedin', '', '', false, 'Founder skipped LinkedIn paste; item left unchecked'));
  } else if (!(linkedin.company || linkedin.leadership)) {
    rows.push(evidenceRow('linkedin', linkedin.url || '', 'No LinkedIn text pasted.', true, 'Looked at pasted text; empty'));
  } else {
    rows.push(evidenceRow('linkedin', linkedin.url || '', `${linkedin.company}\n${linkedin.leadership}`, true, 'Founder-pasted LinkedIn text'));
  }

  rows.push(evidenceRow(
    'visibility',
    '',
    'Visibility needs buyer searches. No search API key is set, so this item is unchecked.',
    false,
    'Search API not configured'
  ));

  return {
    demo: true,
    reachable: demo.reachable,
    pages: demo.pages,
    combinedText: combined,
    reputation: demo.reputation,
    nameLogo: demo.nameLogo,
    evidence: rows
  };
}

async function collectWebsite(websiteUrl) {
  const demoKey = demoKeyFromUrl(websiteUrl);
  if (demoKey) {
    return { demoKey, blocked: false, pages: DEMO_PAGES[demoKey].pages, reachable: DEMO_PAGES[demoKey].reachable };
  }

  await assertPublicHttpUrl(websiteUrl);
  let homeFetch;
  try {
    homeFetch = await fetchWithRetry(websiteUrl, 2);
  } catch (error) {
    return {
      demoKey: null,
      blocked: true,
      reachable: false,
      reason: error.name === 'AbortError' ? 'The website did not respond in time.' : 'The website could not be reached.',
      pages: {}
    };
  }

  if (!homeFetch.ok) {
    return {
      demoKey: null,
      blocked: true,
      reachable: false,
      reason: `The website returned status ${homeFetch.status}.`,
      pages: {}
    };
  }

  const origin = new URL(homeFetch.url).origin;
  const home = extractPage(homeFetch.html, homeFetch.url);
  const pages = { home };
  const inner = pickInnerLinks(home, origin);
  for (const item of inner) {
    try {
      const fetched = await fetchWithRetry(item.url, 2);
      if (fetched.ok) pages[item.kind] = extractPage(fetched.html, fetched.url);
    } catch {
      // Inner pages can fail without blocking the homepage.
    }
  }

  return { demoKey: null, blocked: false, reachable: true, pages, homeHtmlHints: home };
}

async function collectVisibility({ firmName, sector, website }) {
  const apiKey = process.env.SERPAPI_KEY;
  if (!apiKey) {
    return {
      checked: false,
      evidence: evidenceRow(
        'visibility',
        '',
        'No search API key is set. Buyer-search visibility was left unchecked rather than guessed.',
        false,
        'SERPAPI_KEY missing'
      )
    };
  }

  const service = (sector || 'B2B services').trim();
  const queries = [
    `${service} company India`,
    `${service} supplier India`,
    `best ${service} for plants`,
    `${service} contractor India`,
    `${service} firm Maharashtra`,
    `${service} firm Gujarat`,
    `industrial ${service}`,
    `${service} shutdown support`,
    `${service} maintenance partner`,
    `hire ${service} company`
  ].map((query) => query.replace(/\s+/g, ' ').trim());

  const hits = [];
  const host = (() => {
    try { return new URL(website).hostname.replace(/^www\./, ''); } catch { return ''; }
  })();

  for (const query of queries) {
    const url = `https://serpapi.com/search.json?engine=google&q=${encodeURIComponent(query)}&api_key=${encodeURIComponent(apiKey)}&num=10`;
    try {
      const response = await fetch(url);
      const data = await response.json();
      const results = data.organic_results || [];
      const found = results.some((row) => {
        const link = String(row.link || '');
        const title = String(row.title || '');
        return (host && link.includes(host)) || (firmName && title.toLowerCase().includes(firmName.toLowerCase()));
      });
      hits.push({ query, found, source: `https://www.google.com/search?q=${encodeURIComponent(query)}` });
    } catch {
      hits.push({ query, found: false, error: true });
    }
  }

  const errors = hits.filter((hit) => hit.error).length;
  if (errors === hits.length) {
    return {
      checked: false,
      evidence: evidenceRow('visibility', '', 'Search API calls failed. Visibility left unchecked.', false, 'Search API unreachable')
    };
  }

  const foundCount = hits.filter((hit) => hit.found).length;
  return {
    checked: true,
    foundCount,
    queries: hits,
    evidence: evidenceRow(
      'visibility',
      hits[0] ? hits[0].source : '',
      `Buyer searches (service terms, not the firm name). Found in ${foundCount} of ${hits.length}: ${hits.map((hit) => `${hit.query} → ${hit.found ? 'yes' : 'no'}`).join('; ')}`,
      true,
      'Search API'
    )
  };
}

function collectLinkedinEvidence(linkedin) {
  if (linkedin.skipped) {
    return evidenceRow(
      'linkedin',
      linkedin.url || '',
      'LinkedIn was not checked. We do not scrape LinkedIn, because automated reading may breach its terms. The founder skipped pasting the company page and leadership text.',
      false,
      'Skipped by founder'
    );
  }
  const text = `${linkedin.company || ''}\n${linkedin.leadership || ''}`.trim();
  if (!text) {
    return evidenceRow(
      'linkedin',
      linkedin.url || '',
      'The founder opened the LinkedIn step but pasted no text. We looked and found nothing to grade.',
      true,
      'Empty paste'
    );
  }
  return evidenceRow('linkedin', linkedin.url || '', text, true, 'Founder-pasted LinkedIn text');
}

async function collectSubject({ name, website, sector, linkedin, isRival }) {
  if (!website) {
    const rows = ['proof', 'proposition', 'website', 'reputation', 'track_record', 'name_logo'].map((item) => (
      evidenceRow(item, '', 'No website was given for this firm.', false, 'Website missing')
    ));
    rows.push(collectLinkedinEvidence(linkedin));
    rows.push(evidenceRow('visibility', '', 'Visibility was not checked because no website was given.', false, 'Website missing'));
    return { demo: false, reachable: false, blocked: true, pages: {}, combinedText: '', evidence: rows };
  }
  const demoKey = demoKeyFromUrl(website);
  if (demoKey && DEMO_PAGES[demoKey]) {
    const linkedinPayload = isRival
      ? {
          skipped: !(DEMO_PAGES[demoKey].linkedin && (DEMO_PAGES[demoKey].linkedin.company || DEMO_PAGES[demoKey].linkedin.leadership)),
          company: DEMO_PAGES[demoKey].linkedin ? DEMO_PAGES[demoKey].linkedin.company : '',
          leadership: DEMO_PAGES[demoKey].linkedin ? DEMO_PAGES[demoKey].linkedin.leadership : '',
          url: ''
        }
      : linkedin;
    const bundle = bundleFromDemo(demoKey, linkedinPayload);
    return bundle;
  }

  const site = await collectWebsite(website);
  const rows = [];
  const pages = site.pages || {};
  const home = pages.home;
  const about = pages.about;
  const combined = Object.values(pages).map((page) => `${page.title || ''} ${page.text || ''}`).join('\n');

  if (site.blocked || !site.reachable) {
    for (const item of ['proof', 'proposition', 'website', 'reputation', 'track_record', 'name_logo']) {
      rows.push(evidenceRow(item, website, site.reason || 'Website unreachable', false, 'Source blocked or unreachable'));
    }
  } else {
    rows.push(evidenceRow('proof', home.url, combined, true, 'Live website collection'));
    rows.push(evidenceRow('proposition', home.url, `${combined}\n${linkedin.company || ''}`, true, 'Live website and pasted LinkedIn'));
    rows.push(evidenceRow(
      'website',
      home.url,
      `Title: ${home.title}. Viewport: ${home.viewport || 'none'}. Form or enquiry: ${home.hasForm ? 'yes' : 'no'}. ${combined.slice(0, 900)}`,
      true,
      'Live website collection'
    ));
    const reputationBits = [];
    if (/testimonial|review|what clients say|client speak/i.test(combined)) {
      reputationBits.push(combined.match(/.{0,80}(testimonial|review|what clients say|client speak).{0,160}/i)?.[0] || 'Reputation wording found on the website.');
    }
    rows.push(evidenceRow(
      'reputation',
      home.url,
      reputationBits.join('\n') || 'Looked on the collected website pages and found no testimonials, reviews or trade mentions.',
      true,
      reputationBits.length ? 'Website reputation wording' : 'Looked; none found'
    ));
    rows.push(evidenceRow('track_record', (about && about.url) || home.url, `${about ? about.text : ''} ${home.text}`.trim(), true, 'Live website collection'));
    rows.push(evidenceRow(
      'name_logo',
      home.url,
      `Page title: ${home.title}. Firm name entered: ${name}.`,
      true,
      'Live name check'
    ));
  }

  rows.push(collectLinkedinEvidence(linkedin));
  const visibility = await collectVisibility({ firmName: name, sector, website });
  rows.push(visibility.evidence);

  return {
    demo: false,
    reachable: site.reachable,
    blocked: site.blocked,
    pages,
    combinedText: combined,
    visibility,
    evidence: rows
  };
}

module.exports = {
  assertPublicHttpUrl,
  collectSubject,
  collectWebsite,
  collectVisibility
};
