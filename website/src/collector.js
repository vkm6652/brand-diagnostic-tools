'use strict';

const dns = require('dns').promises;
const { URL } = require('url');
const cheerio = require('cheerio');
const { DEMO_PAGES, demoKeyFromUrl } = require('./demo');
const { searchEnabled, serpSearch, hostOf, normaliseName, matchSubjectsInResults } = require('./search');
const signals = require('./signals');

const FETCH_TIMEOUT_MS = 15000;
const MAX_BYTES = 1_500_000;
const MAX_PAGE_TEXT = 12000;
const MAX_EXTRACT = 4000;
const USER_AGENT = 'BrandDiagnosticCollector/2.0 (public evidence check; founder-initiated)';
// Some servers reject unknown crawlers (403/406/429). Pages are public and the check is founder-initiated,
// so one retry with a common browser user-agent is allowed unless BROWSER_UA_FALLBACK=0.
const BROWSER_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const RETRY_WITH_BROWSER_UA = new Set([403, 406, 429]);
const SITE_ITEMS = ['proof', 'proposition', 'website', 'reputation', 'track_record', 'name_logo'];

const INNER_PAGE_KINDS = [
  { kind: 'milestones', pattern: /milestone|journey|history|legacy|our-story|our story/ },
  { kind: 'about', pattern: /about|who-we|who we|profile|company/ },
  { kind: 'contact', pattern: /contact|enquir|inquir|reach-us|get-in-touch|get in touch/ },
  { kind: 'services', pattern: /service|capabilit|what-we-do|what we do|solutions/ },
  { kind: 'products', pattern: /product|range|catalog/ },
  { kind: 'clients', pattern: /client|customer/ },
  { kind: 'projects', pattern: /project|case-stud|case stud|portfolio|success|references/ },
  { kind: 'certifications', pattern: /certif|quality|accreditation|approval/ },
  { kind: 'industries', pattern: /industr|sectors|markets-we/ },
  { kind: 'testimonials', pattern: /testimonial|review|feedback/ },
  { kind: 'faq', pattern: /faq|questions/ }
];

const INDIAN_PLACES = [
  'Mumbai', 'Pune', 'Delhi', 'New Delhi', 'Gurugram', 'Gurgaon', 'Noida', 'Bengaluru', 'Bangalore', 'Chennai',
  'Hyderabad', 'Kolkata', 'Ahmedabad', 'Vadodara', 'Surat', 'Rajkot', 'Jaipur', 'Indore', 'Nagpur', 'Nashik',
  'Aurangabad', 'Coimbatore', 'Ludhiana', 'Chandigarh', 'Kanpur', 'Lucknow', 'Bhopal', 'Visakhapatnam', 'Kochi',
  'Thane', 'Navi Mumbai', 'Faridabad', 'Bhiwandi', 'Vapi', 'Ankleshwar', 'Jamnagar', 'Hosur', 'Sriperumbudur',
  'Gujarat', 'Maharashtra', 'Tamil Nadu', 'Karnataka', 'Telangana', 'Haryana', 'Punjab', 'Rajasthan',
  'Uttar Pradesh', 'Madhya Pradesh', 'West Bengal', 'Kerala', 'Andhra Pradesh', 'Odisha'
];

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

async function fetchPage(url, accept = 'text/html,application/xhtml+xml', userAgent = USER_AGENT) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': userAgent, Accept: accept }
    });
    const buffer = Buffer.from(await response.arrayBuffer());
    return {
      ok: response.ok,
      status: response.status,
      url: response.url || url,
      html: buffer.subarray(0, MAX_BYTES).toString('utf8'),
      lastModified: response.headers.get('last-modified') || ''
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWithRetry(url, attempts = 2, accept, userAgent) {
  let lastError;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const fetched = await fetchPage(url, accept, userAgent);
      if (!fetched.ok && RETRY_WITH_BROWSER_UA.has(fetched.status) && !userAgent && process.env.BROWSER_UA_FALLBACK !== '0') {
        const retried = await fetchPage(url, accept, BROWSER_USER_AGENT);
        return { ...retried, userAgent: BROWSER_USER_AGENT };
      }
      return { ...fetched, userAgent: userAgent || USER_AGENT };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

/** Derives page facts from plain text. Used for sample pages and as a fallback for live pages. */
function pageFromText({ kind, url, title, text, metaDescription, h1 }, overrides = {}) {
  const body = String(text || '');
  return {
    kind: kind || 'home',
    url: url || '',
    title: title || '',
    metaDescription: metaDescription || '',
    h1: h1 || '',
    text: body.slice(0, MAX_PAGE_TEXT),
    viewport: /mobile-friendly|responsive/i.test(body),
    hasForm: /enquiry form|inquiry form|contact form|request a (quote|call)/i.test(body),
    phone: /(\+91[\s-]?\d|\bcall\b|\bphone\b)/i.test(body),
    email: /@[a-z0-9-]+\.[a-z]{2,}|\bemail\b/i.test(body),
    whatsapp: /whatsapp/i.test(body),
    logo: false,
    siteName: '',
    documents: (body.match(/\b(brochure|catalogue|catalog|datasheet|company profile)\b/gi) || []).length,
    scriptBuilt: false,
    lastModified: '',
    https: /^https:/i.test(url || ''),
    ...overrides
  };
}

function extractPage(html, url, kind, lastModified) {
  const $ = cheerio.load(html || '');
  const generator = $('meta[name="generator"]').attr('content') || '';
  const logo = $('img').toArray().some((el) => {
    const attrs = `${$(el).attr('src') || ''} ${$(el).attr('alt') || ''} ${$(el).attr('class') || ''} ${$(el).attr('id') || ''}`;
    return /logo/i.test(attrs);
  });
  const links = [];
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href');
    if (href) links.push({ href, text: $(el).text().replace(/\s+/g, ' ').trim() });
  });
  const hrefs = links.map((link) => link.href.toLowerCase());
  $('script, style, noscript, svg, nav, [role="navigation"], .breadcrumb, .breadcrumbs').remove();
  // Menu lists (many short linked items) are navigation, not content. Two passes catch nested sub-menus.
  for (let pass = 0; pass < 2; pass += 1) {
    $('ul, ol').each((_, el) => {
      const items = $(el).children('li').toArray();
      const menuLike = items.length >= 5 && items.every((li) => $(li).find('a').length > 0 && $(li).text().trim().split(/\s+/).length <= 5);
      if (menuLike) $(el).remove();
    });
  }
  const title = ($('title').first().text() || '').trim();
  const text = $('body').text().replace(/\s+/g, ' ').trim();
  const scriptBuilt = text.length < 300 && /wix|__NEXT_DATA__|id="root"|id="app"|ng-app|data-reactroot|squarespace|webflow/i.test(`${html} ${generator}`);
  return {
    ...pageFromText({
      kind,
      url,
      title,
      text,
      metaDescription: $('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content') || '',
      h1: $('h1').first().text().replace(/\s+/g, ' ').trim()
    }),
    viewport: Boolean($('meta[name="viewport"]').attr('content')),
    hasForm: $('form').length > 0 || /enquiry|inquiry|get in touch|request a quote/i.test(text),
    phone: hrefs.some((href) => href.startsWith('tel:')) || /\+91[\s-]?\d{2}/.test(text),
    email: hrefs.some((href) => href.startsWith('mailto:')) || /[a-z0-9._-]+@[a-z0-9-]+\.[a-z.]{2,}/i.test(text),
    whatsapp: hrefs.some((href) => /wa\.me|whatsapp/.test(href)),
    logo,
    siteName: $('meta[property="og:site_name"]').attr('content') || '',
    documents: hrefs.filter((href) => href.endsWith('.pdf')).length,
    scriptBuilt,
    lastModified: lastModified || '',
    links
  };
}

/** Optional: render a script-built site in a headless browser, when Playwright is installed. */
async function renderWithBrowser(url) {
  if (process.env.RENDER_SCRIPT_SITES === '0') return null;
  let playwright;
  try {
    playwright = require('playwright');
  } catch {
    return null;
  }
  let browser;
  try {
    browser = await playwright.chromium.launch({ headless: true });
  } catch {
    // No bundled Chromium: fall back to an installed Chrome.
    browser = await playwright.chromium.launch({ headless: true, channel: 'chrome' });
  }
  try {
    const page = await browser.newPage({ userAgent: BROWSER_USER_AGENT });
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    return await page.content();
  } finally {
    await browser.close();
  }
}

function sameSite(a, b) {
  return hostOf(a) && hostOf(a) === hostOf(b);
}

function pickInnerLinks(home, origin) {
  const wanted = new Map();
  for (const link of home.links || []) {
    let abs;
    try {
      abs = new URL(link.href, home.url || origin).toString().split('#')[0];
    } catch {
      continue;
    }
    if (!sameSite(abs, origin) || /\.(pdf|jpg|jpeg|png|zip|docx?)$/i.test(abs)) continue;
    const path = new URL(abs).pathname;
    if (path === '/' || path === '' || /^\/(index\.(html?|php))?$/i.test(path) || abs.replace(/\/$/, '') === String(home.url || '').replace(/\/$/, '')) continue;
    const label = `${link.text} ${path}`.toLowerCase();
    for (const { kind, pattern } of INNER_PAGE_KINDS) {
      if (!wanted.has(kind) && pattern.test(label)) {
        wanted.set(kind, abs);
        break;
      }
    }
  }
  return wanted;
}

async function linksFromSitemap(origin) {
  try {
    const fetched = await fetchWithRetry(`${origin}/sitemap.xml`, 1, 'application/xml,text/xml');
    if (!fetched.ok) return [];
    let locs = [...fetched.html.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
    if (/<sitemapindex/i.test(fetched.html) && locs[0]) {
      const child = await fetchWithRetry(locs[0], 1, 'application/xml,text/xml');
      locs = child.ok ? [...child.html.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]) : [];
    }
    return locs.slice(0, 500).map((loc) => ({ href: loc, text: '' }));
  } catch {
    return [];
  }
}

async function collectWebsite(websiteUrl) {
  await assertPublicHttpUrl(websiteUrl);
  let homeFetch;
  try {
    homeFetch = await fetchWithRetry(websiteUrl, 2);
  } catch (error) {
    return {
      blocked: true,
      reachable: false,
      reason: error.name === 'AbortError' ? 'The website did not respond in time.' : 'The website could not be reached.',
      pages: {}
    };
  }
  if (!homeFetch.ok) {
    return { blocked: true, reachable: false, reason: `The website returned status ${homeFetch.status}.`, pages: {} };
  }

  const origin = new URL(homeFetch.url).origin;
  let home = extractPage(homeFetch.html, homeFetch.url, 'home', homeFetch.lastModified);
  if (home.scriptBuilt) {
    try {
      const rendered = await renderWithBrowser(homeFetch.url);
      if (rendered) home = { ...extractPage(rendered, homeFetch.url, 'home', homeFetch.lastModified), scriptBuilt: false, rendered: true };
    } catch {
      // Fall through: the site stays marked as script-built.
    }
  }
  // A bot-check or challenge page is not the firm's content; we do not try to get past it.
  if (home.text.length < 400 && /checking your browser|verify you are (a )?human|just a moment|attention required|are you a robot|captcha|access denied|ddos protection/i.test(`${home.title} ${home.text}`)) {
    return {
      blocked: true,
      reachable: false,
      reason: 'The website shows a bot check to automated readers, so its pages could not be read. These items are left out of the score rather than graded 0.',
      pages: {}
    };
  }
  if (home.scriptBuilt) {
    return {
      blocked: true,
      reachable: false,
      reason: 'The website is built by scripts, so its text could not be read automatically. These items are left out of the score rather than graded 0.',
      pages: { home }
    };
  }

  let inner = pickInnerLinks(home, origin);
  const keyKinds = ['about', 'milestones', 'clients', 'projects', 'services', 'products'];
  if (inner.size < 3 || keyKinds.some((kind) => !inner.has(kind))) {
    const fromSitemap = pickInnerLinks({ url: origin, links: await linksFromSitemap(origin) }, origin);
    for (const [kind, url] of fromSitemap) if (!inner.has(kind)) inner.set(kind, url);
  }

  const pages = { home };
  const innerUserAgent = homeFetch.userAgent === BROWSER_USER_AGENT ? BROWSER_USER_AGENT : undefined;
  for (const [kind, url] of inner) {
    try {
      await assertPublicHttpUrl(url);
      const fetched = await fetchWithRetry(url, 2, undefined, innerUserAgent);
      if (!fetched.ok) continue;
      let page = extractPage(fetched.html, fetched.url, kind, fetched.lastModified);
      if (home.rendered && page.scriptBuilt) {
        const rendered = await renderWithBrowser(fetched.url);
        if (rendered) page = { ...extractPage(rendered, fetched.url, kind, fetched.lastModified), scriptBuilt: false, rendered: true };
      }
      pages[kind] = page;
    } catch {
      // Inner pages can fail without blocking the homepage.
    }
  }
  for (const page of Object.values(pages)) delete page.links;
  return { blocked: false, reachable: true, pages };
}

function detectPlace(text) {
  for (const place of INDIAN_PLACES) {
    if (new RegExp(`\\b${place}\\b`, 'i').test(text || '')) return place;
  }
  return '';
}

function ratingFromResult(row) {
  const ext = row.rich_snippet && row.rich_snippet.top && row.rich_snippet.top.detected_extensions;
  if (ext && ext.rating) return { rating: Number(ext.rating), reviews: Number(ext.reviews || 0) || null };
  const match = String(row.snippet || '').match(/(\d\.\d)\s*(?:\/\s*5|stars?|rating)[^\d]{0,20}(\d[\d,]*)?\s*(reviews|ratings)?/i);
  return match ? { rating: Number(match[1]), reviews: match[2] ? Number(match[2].replace(/,/g, '')) : null } : null;
}

async function lookupGooglePlace(name, place, website) {
  const key = process.env.GOOGLE_PLACES_KEY;
  if (!key) return null;
  try {
    const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': 'places.displayName,places.rating,places.userRatingCount,places.websiteUri,places.formattedAddress,places.googleMapsUri'
      },
      body: JSON.stringify({ textQuery: `${name} ${place}`.trim(), regionCode: 'IN' })
    });
    if (!response.ok) return null;
    const data = await response.json();
    const wanted = normaliseName(name);
    const match = (data.places || []).find((row) => (
      (website && row.websiteUri && sameSite(row.websiteUri, website))
      || normaliseName(row.displayName && row.displayName.text) === wanted
    ));
    if (!match) return { checked: true, found: false };
    return {
      checked: true,
      found: true,
      name: match.displayName && match.displayName.text,
      rating: match.rating || null,
      reviews: match.userRatingCount || 0,
      address: match.formattedAddress || '',
      link: match.googleMapsUri || ''
    };
  } catch {
    return null;
  }
}

/** Directory listings, news mentions and the Google Business Profile, where keys are set. */
async function collectExternal(name, website, place) {
  const external = { checked: false, listings: [], news: [], place: null };
  const wanted = normaliseName(name);
  if (searchEnabled() && wanted) {
    try {
      const data = await serpSearch(`"${name}" (site:indiamart.com OR site:justdial.com OR site:tradeindia.com OR site:exportersindia.com)`);
      external.checked = true;
      external.listings = (data.organic_results || [])
        .filter((row) => normaliseName(row.title).includes(wanted))
        .slice(0, 5)
        .map((row) => ({
          source: hostOf(row.link),
          title: row.title,
          link: row.link,
          snippet: String(row.snippet || '').slice(0, 240),
          ...(ratingFromResult(row) || {})
        }));
    } catch {
      // Listings stay empty if the search fails.
    }
    try {
      const news = await serpSearch(`"${name}"`, { engine: 'google_news' });
      external.checked = true;
      external.news = (news.news_results || [])
        .filter((row) => normaliseName(`${row.title} ${row.snippet || ''}`).includes(wanted))
        .filter((row) => !website || !sameSite(row.link, website))
        .slice(0, 5)
        .map((row) => ({ title: row.title, link: row.link, source: row.source && row.source.name, date: row.date || '' }));
    } catch {
      // News stays empty if the search fails.
    }
  }
  const placeResult = await lookupGooglePlace(name, place, website);
  if (placeResult) {
    external.checked = true;
    external.place = placeResult;
  }
  return external;
}

function emptyBundle(reason) {
  return {
    demo: false,
    reachable: false,
    blocked: true,
    blockReason: reason,
    pages: {},
    combinedText: '',
    external: { checked: false, listings: [], news: [], place: null },
    visibility: { checked: false, reason: 'Visibility was not checked.' }
  };
}

function bundleFromDemo(key, linkedin) {
  const demo = DEMO_PAGES[key];
  const pages = {};
  for (const [kind, page] of Object.entries(demo.pages)) {
    pages[kind] = pageFromText({ kind, ...page }, page.facts || {});
  }
  return {
    demo: true,
    reachable: demo.reachable,
    blocked: !demo.reachable,
    blockReason: demo.reachable ? '' : 'Sample source marked unreachable.',
    pages: demo.reachable ? pages : {},
    combinedText: demo.reachable ? Object.values(pages).map((page) => `${page.title}. ${page.text}`).join('\n') : '',
    external: demo.external || { checked: false, listings: [], news: [], place: null },
    linkedin,
    visibility: { checked: false, reason: 'Visibility needs buyer searches. No search API key is set, so this item is unchecked.' }
  };
}

async function collectSubject({ name, website, linkedin, isRival }) {
  if (!website) {
    return { ...emptyBundle('No website was given for this firm.'), name, linkedin, evidence: [] };
  }
  const demoKey = demoKeyFromUrl(website);
  let bundle;
  if (demoKey && DEMO_PAGES[demoKey]) {
    const demoLinkedin = DEMO_PAGES[demoKey].linkedin;
    const linkedinPayload = isRival
      ? {
          skipped: !(demoLinkedin && (demoLinkedin.company || demoLinkedin.leadership)),
          company: demoLinkedin ? demoLinkedin.company : '',
          leadership: demoLinkedin ? demoLinkedin.leadership : '',
          url: ''
        }
      : linkedin;
    bundle = bundleFromDemo(demoKey, linkedinPayload);
  } else {
    const site = await collectWebsite(website);
    const pages = site.pages || {};
    const combinedText = site.reachable
      ? Object.values(pages).map((page) => `${page.title}. ${page.metaDescription} ${page.text}`).join('\n')
      : '';
    const place = detectPlace(`${pages.contact ? pages.contact.text : ''} ${pages.home ? pages.home.text : ''}`);
    bundle = {
      demo: false,
      reachable: site.reachable,
      blocked: site.blocked,
      blockReason: site.reason || '',
      pages: site.reachable ? pages : {},
      combinedText,
      place,
      external: await collectExternal(name, website, place),
      linkedin,
      visibility: { checked: false, reason: 'Visibility was not checked yet.' }
    };
  }
  bundle.name = name;
  bundle.website = website;
  bundle.linkedin = bundle.linkedin || linkedin;
  if (!bundle.place) bundle.place = detectPlace(bundle.combinedText);
  bundle.evidence = buildEvidence(bundle);
  return bundle;
}

// ---------- Visibility: one set of buyer searches per assessment, checked for every firm ----------

function buildVisibilityQueries({ sector, businessType, place }) {
  const s = String(sector || 'B2B services').replace(/\b(services?|company|firm)\b/gi, '').replace(/\s+/g, ' ').trim() || 'industrial';
  const where = place || 'India';
  const templates = businessType === 'trading'
    ? [
        `${s} supplier ${where}`,
        `${s} dealer India`,
        `${s} distributor ${where}`,
        `${s} wholesaler ${where}`,
        `${s} manufacturers and suppliers India`,
        `authorised ${s} dealer ${where}`,
        `${s} stockist India`,
        `${s} price list India`,
        `buy ${s} in bulk India`,
        `${s} trader ${where}`
      ]
    : [
        `${s} services ${where}`,
        `${s} company in ${where}`,
        `best ${s} companies in India`,
        `${s} contractor ${where}`,
        `${s} service provider India`,
        `top ${s} firms India`,
        `${s} consultants ${where}`,
        `${s} for manufacturers India`,
        `${s} vendor India`,
        `hire ${s} company ${where}`
      ];
  return [...new Set(templates.map((query) => query.replace(/\s+/g, ' ').trim().toLowerCase()))];
}

/**
 * Runs each buyer search once and records the page-1 position of the firm and every rival.
 * subjects: [{ key, name, website }]
 */
async function collectVisibilityForAssessment({ subjects, sector, businessType, place }) {
  const queries = buildVisibilityQueries({ sector, businessType, place });
  if (!searchEnabled()) {
    return {
      checked: false,
      queries,
      reason: 'No search API key is set. Buyer-search visibility was left unchecked rather than guessed.'
    };
  }
  const rows = [];
  for (const query of queries) {
    try {
      const data = await serpSearch(query);
      rows.push({ query, positions: matchSubjectsInResults(data.organic_results || [], subjects), source: `https://www.google.com/search?q=${encodeURIComponent(query)}` });
    } catch {
      rows.push({ query, error: true, positions: {} });
    }
  }
  if (rows.every((row) => row.error)) {
    return { checked: false, queries, reason: 'Search API calls failed. Visibility left unchecked.' };
  }
  return { checked: true, queries, rows };
}

function visibilityForSubject(assessmentVisibility, key) {
  if (!assessmentVisibility || !assessmentVisibility.checked) {
    return { checked: false, reason: (assessmentVisibility && assessmentVisibility.reason) || 'Visibility was not checked.' };
  }
  const usable = assessmentVisibility.rows.filter((row) => !row.error);
  const queries = usable.map((row) => ({ query: row.query, position: row.positions[key] || null, source: row.source }));
  return {
    checked: true,
    foundCount: queries.filter((row) => row.position).length,
    topThree: queries.filter((row) => row.position && row.position <= 3).length,
    total: queries.length,
    queries
  };
}

// ---------- Evidence: the saved extract is exactly what is graded ----------

function evidenceRow(item, sourceLink, extract, reachable, notes) {
  return {
    item,
    sourceLink: sourceLink || '',
    extract: String(extract || '').slice(0, MAX_EXTRACT),
    collectedAt: nowIso(),
    reachable: Boolean(reachable),
    notes: notes || ''
  };
}

function pageText(bundle, kinds) {
  return kinds
    .map((kind) => bundle.pages[kind])
    .filter(Boolean)
    .map((page) => `[${page.kind} page: ${page.url}] ${page.title}. ${page.metaDescription || ''} ${page.text}`)
    .join('\n');
}

function relevantSentences(text, patterns, limit = 25) {
  return signals.sentences(text).filter((s) => patterns.some((p) => p.test(s))).slice(0, limit).join(' ');
}

function websiteFacts(bundle) {
  const pages = Object.values(bundle.pages);
  const home = bundle.pages.home || {};
  const all = bundle.combinedText;
  const coverage = signals.buyerQuestionCoverage(all);
  const answered = coverage.filter((row) => row.answered);
  const routes = [
    pages.some((p) => p.hasForm) && 'enquiry form',
    pages.some((p) => p.phone) && 'phone',
    pages.some((p) => p.email) && 'email',
    pages.some((p) => p.whatsapp) && 'WhatsApp'
  ].filter(Boolean);
  return {
    pagesRead: pages.map((p) => p.kind),
    viewport: Boolean(home.viewport),
    https: Boolean(home.https),
    routes,
    copyrightYear: signals.copyrightYear(all),
    lastModified: home.lastModified || '',
    capabilityPage: Boolean(bundle.pages.services || bundle.pages.products),
    documents: pages.reduce((sum, p) => sum + (p.documents || 0), 0),
    coverage,
    answeredCount: answered.length
  };
}

function nameSignals(bundle) {
  const home = bundle.pages.home || {};
  const list = [];
  if (home.title) list.push({ source: 'Website title', name: home.title });
  if (home.siteName) list.push({ source: 'Website site name', name: home.siteName });
  const copyright = String(bundle.combinedText).match(/(?:©|copyright)\s*(?:\d{4}\s*[-–]?\s*)*(?:\d{4})?\s*([A-Z][A-Za-z&.,' -]{3,60}?)(?:\.|\||All rights|$)/i);
  if (copyright && copyright[1]) list.push({ source: 'Website footer', name: copyright[1].trim() });
  const linkedinFirstLine = bundle.linkedin && !bundle.linkedin.skipped && String(bundle.linkedin.company || '').split('\n')[0].trim();
  if (linkedinFirstLine) list.push({ source: 'LinkedIn (pasted)', name: linkedinFirstLine.slice(0, 80) });
  const ext = bundle.external || {};
  if (ext.place && ext.place.found) list.push({ source: 'Google Business Profile', name: ext.place.name });
  for (const listing of (ext.listings || []).slice(0, 2)) {
    list.push({ source: listing.source, name: String(listing.title).split(/\s[-|–]\s/)[0] });
  }
  return list;
}

function buildEvidence(bundle) {
  const rows = [];
  const homeUrl = (bundle.pages.home && bundle.pages.home.url) || bundle.website || '';
  const linkedin = bundle.linkedin || { skipped: true };

  if (!bundle.reachable) {
    for (const item of SITE_ITEMS) {
      rows.push(evidenceRow(item, bundle.website, bundle.blockReason || 'Website unreachable.', false, 'Source blocked or unreachable'));
    }
  } else {
    const all = bundle.combinedText;
    const proofText = [
      pageText(bundle, ['clients', 'projects', 'certifications']),
      relevantSentences(pageText(bundle, ['home', 'about', 'services', 'products', 'industries', 'testimonials']), [
        /client|customer|case stud|success stor|project|certif|iso|trusted by|worked with|supplied to/i,
        signals.RESULT_PATTERN
      ])
    ].filter(Boolean).join('\n');
    rows.push(evidenceRow('proof', (bundle.pages.clients || bundle.pages.projects || bundle.pages.home || {}).url || homeUrl, proofText || 'Looked on the collected pages and found no clients, case studies or certificates.', true, `Pages read: ${Object.keys(bundle.pages).join(', ')}`));

    const home = bundle.pages.home || {};
    const about = bundle.pages.about || {};
    const propositionText = [
      `Title: ${home.title || ''}`,
      home.metaDescription && `Description: ${home.metaDescription}`,
      home.h1 && `Main heading: ${home.h1}`,
      `Homepage opening: ${String(home.text || '').slice(0, 900)}`,
      about.text && `About page: ${String(about.text).slice(0, 700)}`,
      !linkedin.skipped && linkedin.company && `LinkedIn description: ${String(linkedin.company).slice(0, 600)}`
    ].filter(Boolean).join('\n');
    rows.push(evidenceRow('proposition', homeUrl, propositionText, true, 'Homepage, About page and pasted LinkedIn text'));

    const facts = websiteFacts(bundle);
    bundle.websiteFacts = facts;
    const websiteText = [
      `Pages read: ${facts.pagesRead.join(', ')}.`,
      `Mobile viewport: ${facts.viewport ? 'yes' : 'no'}. HTTPS: ${facts.https ? 'yes' : 'no'}.`,
      `Enquiry routes: ${facts.routes.join(', ') || 'none found'}.`,
      `Capabilities or products page: ${facts.capabilityPage ? 'yes' : 'no'}. Downloadable documents: ${facts.documents}.`,
      `Copyright year: ${facts.copyrightYear || 'not shown'}. Last-Modified header: ${facts.lastModified || 'not sent'}.`,
      `Buyer questions answered: ${facts.answeredCount} of ${facts.coverage.length}.`,
      ...facts.coverage.filter((row) => row.answered).map((row) => `- ${row.question} "${row.quote}"`),
      `Homepage opening: ${String(home.text || '').slice(0, 500)}`
    ].join('\n');
    rows.push(evidenceRow('website', homeUrl, websiteText, true, 'Live website collection'));

    // Testimonials: explicit wording, or a quoted passage long enough to be a comment (not a quoted brand name).
    const onSite = relevantSentences(`${pageText(bundle, ['testimonials', 'clients', 'projects', 'home', 'about'])}`, [/testimonial|what (our )?(clients|customers) say|client speak|feedback|recommend(ed)? (them|us)|[“"][^”"]{40,}[”"]/i], 10);
    const demoReputation = bundle.demo ? (DEMO_PAGES[demoKeyFromUrl(bundle.website)] || {}).reputation || [] : [];
    const ext = bundle.external || {};
    const reputationLines = [
      onSite && `On the firm's own website: ${onSite}`,
      ...demoReputation.map((entry) => `On the firm's own website: ${entry.extract}`),
      ...(ext.place && ext.place.found ? [`Google Business Profile: ${ext.place.rating ?? 'no'} rating from ${ext.place.reviews} reviews.`] : []),
      ...(ext.listings || []).map((row) => `${row.source} listing: ${row.title}.${row.rating ? ` Rating ${row.rating}${row.reviews ? ` from ${row.reviews} reviews` : ''}.` : ''} ${row.snippet || ''}`),
      ...(ext.news || []).map((row) => `News or trade mention: ${row.title} (${row.source || 'source'}, ${row.date || 'undated'}).`)
    ].filter(Boolean);
    rows.push(evidenceRow(
      'reputation',
      (ext.place && ext.place.link) || (ext.listings && ext.listings[0] && ext.listings[0].link) || homeUrl,
      reputationLines.join('\n') || 'Looked on the website and outside sources and found no testimonials, reviews or trade mentions.',
      true,
      `Website${ext.checked ? ', directories, news and Google' : ' only (no search key set)'}`
    ));

    const trackText = relevantSentences(pageText(bundle, ['milestones', 'about', 'home', 'projects', 'clients']), [
      /\b(19|20)\d{2}\b/, /founded|established|since|estd|incorporated|generation|family|founder|milestone/i,
      /completed|delivered|executed|commissioned|installed|records?/i
    ], 30);
    rows.push(evidenceRow('track_record', (bundle.pages.milestones || bundle.pages.about || bundle.pages.home || {}).url || homeUrl, trackText || 'Looked for years, projects and delivery evidence and found none.', true, 'Milestones, about, home and project pages'));

    const names = nameSignals(bundle);
    bundle.nameSignals = names;
    rows.push(evidenceRow(
      'name_logo',
      homeUrl,
      [`Firm name entered: ${bundle.name}.`, ...names.map((row) => `${row.source}: ${row.name}`), `Logo image on website: ${(bundle.pages.home || {}).logo ? 'yes' : 'not detected'}.`].join('\n'),
      true,
      'Name check across the places a buyer looks'
    ));
  }

  if (linkedin.skipped) {
    rows.push(evidenceRow('linkedin', linkedin.url || '', 'LinkedIn was not checked. We do not scrape LinkedIn. No company page or leadership text was pasted for this firm.', false, 'Skipped'));
  } else {
    const text = `${linkedin.company || ''}\n${linkedin.leadership || ''}`.trim();
    rows.push(text
      ? evidenceRow('linkedin', linkedin.url || '', text, true, 'Founder-pasted LinkedIn text')
      : evidenceRow('linkedin', linkedin.url || '', 'The founder opened the LinkedIn step but pasted no text. We looked and found nothing to grade.', true, 'Empty paste'));
  }

  const vis = bundle.visibility || {};
  if (vis.checked) {
    rows.push(evidenceRow(
      'visibility',
      vis.queries[0] ? vis.queries[0].source : '',
      `Buyer searches (service terms, not the firm name). Found on page 1 in ${vis.foundCount} of ${vis.total}, top 3 in ${vis.topThree}.\n${vis.queries.map((row) => `${row.query} → ${row.position ? `position ${row.position}` : 'not on page 1'}`).join('\n')}`,
      true,
      'Search API'
    ));
  } else {
    rows.push(evidenceRow('visibility', '', vis.reason || 'Visibility was not checked.', false, 'Not checked'));
  }
  return rows;
}

function applyVisibility(bundle, assessmentVisibility, key) {
  bundle.visibility = visibilityForSubject(assessmentVisibility, key);
  bundle.evidence = buildEvidence(bundle);
  return bundle;
}

/** Suggests rivals from a buyer search when a search key is set. */
async function suggestRivalsLive({ sector, businessType, website }) {
  if (!searchEnabled() || !sector) return [];
  const directories = /indiamart|justdial|tradeindia|exportersindia|linkedin|facebook|youtube|wikipedia|quora|naukri|glassdoor|ambitionbox|zaubacorp|tofler|amazon|flipkart|clutch|goodfirms/;
  try {
    const [query] = buildVisibilityQueries({ sector, businessType, place: '' });
    const data = await serpSearch(query);
    const seen = new Set([hostOf(website)]);
    const rivals = [];
    for (const row of data.organic_results || []) {
      const host = hostOf(row.link);
      if (!host || seen.has(host) || directories.test(host)) continue;
      seen.add(host);
      rivals.push({ name: String(row.title || host).split(/\s[-|–:]\s/)[0].slice(0, 80), website: `https://${host}` });
      if (rivals.length === 3) break;
    }
    return rivals;
  } catch {
    return [];
  }
}

module.exports = {
  assertPublicHttpUrl,
  collectSubject,
  collectWebsite,
  extractPage,
  pageFromText,
  buildVisibilityQueries,
  collectVisibilityForAssessment,
  visibilityForSubject,
  applyVisibility,
  buildEvidence,
  suggestRivalsLive,
  detectPlace
};
