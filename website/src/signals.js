'use strict';

const { BUYER_QUESTIONS, GENERIC_CLAIMS } = require('./model');
const { normaliseName } = require('./search');

function currentYear() {
  return new Date().getFullYear();
}

function sentences(text) {
  // Split after a sentence end that follows a lowercase letter, digit or closing quote, so that
  // initials ("S. Rao") and a quote followed by its attribution ("…early." — S. Rao) stay together.
  return String(text || '')
    .split(/\n+/)
    .flatMap((line) => line
      .replace(/\s+/g, ' ')
      .split(/(?<=[a-z0-9%)][.!?]["”’']?)\s+(?=[A-Z"“(\[])|\s+[•·|]\s+/))
    .map((part) => part.trim())
    .filter(Boolean);
}

function firstMatch(text, pattern) {
  const found = sentences(text).find((s) => pattern.test(s));
  return found || '';
}

// Industries, buyer roles and customer types a B2B firm might name.
const CUSTOMER_PATTERN = /\b(manufactur\w*|plants?|factor(y|ies)|hospitals?|pharma\w*|chemicals?|automotive|auto[- ]components?|refiner(y|ies)|oil and gas|power (plants?|utilities)|steel|cement|textiles?|food[- ]?(process\w*)?|fmcg|infrastructure|construction|epc|oems?|contractors?|builders?|developers?|retail(ers)?|hotels?|logistics|warehous\w*|exporters?|engineers?|procurement|purchase (teams?|heads?|managers?)|maintenance (heads?|managers?|teams?)|plant heads?|facilit(y|ies) managers?|cfos?|it teams?|hr teams?|b2b|industr(y|ies|ial)|government|psus?|utilit(y|ies)|telecom|banks?|insurers?|schools?|universit(y|ies)|agri\w*|dairy|packaging|electronics?|semiconductors?|aerospace|defen[cs]e|railways?|marine|mining|distributors?|dealers?|wholesalers?|smes?|msmes?|startups?|enterprises?)\b/i;

const OFFER_PATTERN = /\b(we|our team|our company|[A-Z][a-z]+ (helps?|provides?|offers?|supplies|makes|runs|builds))?\s*(provides?|offers?|suppl(y|ies)|manufactur(e|es|ers?)|makes?|designs?|builds?|install(s|ation)?|commission(s|ing)?|distribut(e|es|ors?)|deal(s)? in|trad(e|es|ers?)|exports?|imports?|repairs?|services?|servicing|maintain(s)?|maintenance|overhaul(s)?|consult(s|ing|ants?)?|audits?|fabricat(e|es|ion)|test(s|ing)?|calibrat(e|es|ion)|train(s|ing)?|develop(s)?|integrat(e|es|ion)|deliver(s)?|stock(s|ists?)?|source(s)?|runs?|plans?|helps?)\b/i;

// Specific, repeatable claims: exclusivity, specialisation, guarantees, measurable promises.
const DISTINCTIVE_PATTERN = /\b(unlike|only (firm|company|supplier|manufacturer|one)|first (in|to)|speciali[sz](e|es|ed|ing|ist)|dedicated \w+|exclusive|authori[sz]ed (dealer|distributor|partner|service)|patent(ed)?|proprietary|guarantee(d)?|within \d+ (hours|days|weeks)|\d+\s?(hours|days|weeks) (lead|turnaround|delivery|mobili[sz]ation)|in stock|ready stock|same[- ]day|from scope freeze|named (crew|engineer|planner|manager))\b/i;

const GENERIC_ONLY_PATTERN = /\b(quality|service|trust|excellence|customer satisfaction|leading|best|reliable|innovative|world[- ]class)\b/i;

// A customer named in relation to the offer: "for refinery EPC contractors", "helps chemical plants",
// "used in water treatment". A bare "to" is not enough ("commitment to quality").
const CUSTOMER_RELATION = new RegExp(
  `\\b(for|serv(e|es|ed|ing)|help(s|ing)?|used by|used in|trusted by|caters? to|catering to|suppl(y|ies|ying) to|exports? to|applications? in|clients in|customers in|industries( we serve| served)?:?|sectors( we serve| served)?:?)\\b(?![^.]{0,20}\\bquality\\b)[^.]{0,70}?${CUSTOMER_PATTERN.source}`,
  'i'
);

// An offer stated as an action, as opposed to the noun "services" in a firm name.
const OFFER_VERB_PATTERN = /\b(we (provide|offer|supply|manufacture|make|design|build|install|repair|maintain|distribute|deal in|run|plan|help|serve|export|fabricate|test|consult)|(helps|provides|offers|supplies|manufactures|makes|runs|builds|designs|installs|repairs|distributes|deals in|fabricates|exports|overhauls|maintains|plans))\b/i;

const RESULT_PATTERN = /(\d+(\.\d+)?\s?%|\b(from \d+ (days|weeks|hours|months) to \d+|reduced|saved|saving|cut|increased|improved|doubled|halved|ahead of (schedule|time)|under budget|\d+ (days|weeks) early|early|faster|lower cost|zero (incidents|defects|downtime)|roi|payback))/i;

const CASE_STUDY_PATTERN = /\b(case stud(y|ies)|success stor(y|ies)|project stor(y|ies)|client stor(y|ies)|how we helped|project highlights?)\b/i;

const CERT_PATTERN = /\b(iso[\s:-]?\d{4,5}(:\d{4})?|iatf[\s-]?16949|as[\s-]?9100|ohsas[\s-]?18001|nabl|nabh|asme|api[\s-]?\d+[a-z]?|gmp|who[- ]gmp|fssai|ce[- ]marked|ce certified|bis (licen[cs]e|certified)|ped|zed (certified|bronze|silver|gold)|ul (listed|certified)|cmmi|soc ?2|startup india)\b/i;

const CLIENT_INTRO_PATTERN = /\b(clients?|customers?)\s*(include|including|such as|like|are|:)|\b(trusted by|served|worked with|working with|supplied to|delivered (to|for)|projects? for)\b/i;

const ROLE_PATTERN = /\b(manager|head|director|ceo|cfo|coo|cto|gm|general manager|owner|purchase|procurement|engineer|founder|md|managing director|partner|vp|president|proprietor|plant head|superintendent)\b/i;

const STOP_PROPER = new Set([
  'our', 'the', 'we', 'india', 'indian', 'pvt', 'ltd', 'limited', 'private', 'clients', 'client', 'customers',
  'home', 'about', 'contact', 'services', 'products', 'case', 'study', 'iso', 'read', 'more', 'view', 'all',
  'call', 'email', 'phone', 'enquiry', 'request', 'get', 'quote', 'learn', 'named', 'and', 'a', 'an',
  'us', 'cart', 'skip', 'to', 'content', 'menu', 'search', 'login', 'spanning', 'entire', 'globe', 'trusted',
  'leaders', 'leading', 'industry', 'industries', 'global', 'trust', 'proven', 'expertise', 'why', 'choose', 'want'
]);

// Words that make a capitalised phrase look like an organisation rather than a heading.
const ORG_WORD = /\b(ltd|limited|pvt|private|llp|inc|plc|corp(oration)?|co|company|group|industries|industry|enterprises|steel|steels|power|energy|refiner(y|ies)|petroleum|chemicals?|pharma(ceuticals)?|motors|engineering|engineers|cements?|fertili[sz]ers?|textiles?|foods?|mills?|electricals?|electronics|infra(structure)?|projects|construction|systems|technologies|labs|laboratories|hospital|railways?|authority|board|ntpc|bhel|ongc|iocl|bpcl|hpcl|sail|l&t|tata|reliance|adani|jsw|mahindra|bajaj|godrej|siemens|abb|thermax)\b/i;

/** Proper-noun phrases such as "Saurashtra Organics" or "Tata Steel", minus the firm's own name. */
function properNames(text, firmName) {
  const own = normaliseName(firmName);
  const found = new Set();
  const regex = /\b([A-Z][A-Za-z&.-]+(?:\s+(?:[A-Z][A-Za-z&.-]+|&|and|of))*\s+[A-Z][A-Za-z&.-]+|[A-Z]{2,}(?:\s+[A-Z][A-Za-z&.-]+)+)\b/g;
  let match;
  while ((match = regex.exec(String(text || ''))) !== null) {
    const phrase = match[1].trim();
    const norm = normaliseName(phrase);
    if (!norm || norm.length < 3) continue;
    const words = norm.split(' ');
    if (words.every((word) => STOP_PROPER.has(word))) continue;
    if (own && (norm === own || own.includes(norm) || norm.includes(own))) continue;
    found.add(phrase);
  }
  return [...found];
}

function namedClients(text, firmName) {
  const names = new Set();
  for (const s of sentences(text)) {
    if (!CLIENT_INTRO_PATTERN.test(s)) continue;
    const found = properNames(s, firmName).filter((name) => {
      const words = normaliseName(name).split(' ');
      return words.filter((word) => !STOP_PROPER.has(word)).length >= 1 && name.length <= 60;
    });
    // Accept organisation-like names, or a list of two or more names after "clients include" / "clients:".
    const orgLike = found.filter((name) => ORG_WORD.test(name));
    const listed = /\b(clients?|customers?)\s*(include|including|such as|:)/i.test(s) && found.length >= 2 ? found : [];
    for (const name of [...orgLike, ...listed]) names.add(name);
  }
  return [...names];
}

function certificates(text) {
  return sentences(text).filter((s) => CERT_PATTERN.test(s));
}

function caseStudiesWithResults(text) {
  const all = sentences(text);
  const hits = [];
  all.forEach((s, index) => {
    const window = [s, all[index + 1] || ''].join(' ');
    if (CASE_STUDY_PATTERN.test(s) && RESULT_PATTERN.test(window)) hits.push(RESULT_PATTERN.test(s) ? s : window.trim());
    else if (/\b(at|for) [A-Z][A-Za-z]+/.test(s) && RESULT_PATTERN.test(s) && /\b(we|our)\b/i.test(s)) hits.push(s);
  });
  return hits;
}

/** Testimonials attributed to a named person with a role, e.g. "— R. Shah, Plant Head, XYZ". */
function attributedTestimonials(text) {
  return sentences(text).filter((s) => {
    const attributed = /[—–-]\s*[A-Z][a-z.]*\.?\s*[A-Z][a-z]+/.test(s) || /\b(said|says)\b/i.test(s);
    return attributed && ROLE_PATTERN.test(s);
  });
}

function yearsIn(text) {
  return [...String(text || '').matchAll(/\b(19[5-9]\d|20[0-4]\d)\b/g)].map((m) => Number(m[1]));
}

function recentYear(text, withinYears = 2) {
  const now = currentYear();
  return yearsIn(text).some((year) => year <= now && year >= now - withinYears);
}

function copyrightYear(text) {
  const match = String(text || '').match(/(?:©|&copy;|copyright)\s*(?:\d{4}\s*[-–]\s*)?(\d{4})/i);
  return match ? Number(match[1]) : null;
}

function foundingYear(text) {
  const match = String(text || '').match(/\b(founded|established|estd\.?|since|incorporated|started|began)\b[^.]{0,40}?\b(19\d{2}|20[0-4]\d)\b/i);
  return match ? Number(match[2]) : null;
}

function deliveryProof(text) {
  return sentences(text).filter((s) => (
    /\b\d[\d,]*\+?\s*(planned\s+)?(projects|installations|clients|customers|plants|shutdowns|units|tonnes|orders|sites|machines|buildings|deliveries|turnarounds)\b/i.test(s)
    && /\b(completed|delivered|executed|commissioned|served|installed|supplied|handed over|finished|built|since)\b/i.test(s)
  ) || /\b(completion (certificates?|notes?)|project list|reference list|delivery records?|start-up records?)\b/i.test(s));
}

function buyerQuestionCoverage(text) {
  return BUYER_QUESTIONS.map((q) => {
    const quote = firstMatch(text, q.pattern);
    return { id: q.id, question: q.question, answered: Boolean(quote), quote: quote.slice(0, 220) };
  });
}

function claimsUsed(text) {
  return GENERIC_CLAIMS
    .filter((claim) => claim.pattern.test(text || ''))
    .map((claim) => ({ id: claim.id, label: claim.label, quote: firstMatch(text, claim.pattern).slice(0, 200) }));
}

module.exports = {
  currentYear,
  sentences,
  firstMatch,
  CUSTOMER_PATTERN,
  CUSTOMER_RELATION,
  OFFER_PATTERN,
  OFFER_VERB_PATTERN,
  DISTINCTIVE_PATTERN,
  GENERIC_ONLY_PATTERN,
  RESULT_PATTERN,
  CERT_PATTERN,
  ROLE_PATTERN,
  properNames,
  namedClients,
  certificates,
  caseStudiesWithResults,
  attributedTestimonials,
  yearsIn,
  recentYear,
  copyrightYear,
  foundingYear,
  deliveryProof,
  buyerQuestionCoverage,
  claimsUsed
};
