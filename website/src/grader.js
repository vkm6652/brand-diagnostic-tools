'use strict';

const { ITEMS, ITEM_BY_ID, BUYER_QUESTIONS_FOR_GRADE_3 } = require('./model');
const { aiEnabled, chatJson, primaryModel, secondModel } = require('./ai');
const { normaliseName } = require('./search');
const s = require('./signals');

function evidenceFor(bundle, item) {
  return (bundle.evidence || []).find((entry) => entry.item === item) || null;
}

function result(grade, reason, quote) {
  return { grade, reason, quote: String(quote || '').slice(0, 300) };
}

const CUSTOMER_RELATION = s.CUSTOMER_RELATION;

function gradeProof(text, firmName) {
  if (!String(text).trim() || /found no clients, case studies or certificates/i.test(text)) {
    return result(0, 'We found no named clients, case studies or certifications on your website.');
  }
  const cases = s.caseStudiesWithResults(text);
  if (cases.length) {
    return result(3, 'You publish a case study with a measurable result, the strongest form of proof.', cases[0]);
  }
  const clients = s.namedClients(text, firmName);
  const certs = s.certificates(text);
  if (clients.length || certs.length) {
    const parts = [];
    if (clients.length) parts.push(`named clients (${clients.slice(0, 3).join(', ')})`);
    if (certs.length) parts.push('a named certificate or standard');
    return result(2, `You show ${parts.join(' and ')}, but no case study with a measurable result.`, certs[0] || s.firstMatch(text, /client|customer|worked with|supplied to/i));
  }
  const claim = s.firstMatch(text, /trusted by|our (valued |esteemed )?clients|reputed (companies|clients|brands)|leading (companies|brands)|certified|logos?|\bclients?\b|\bcustomers\b/i);
  if (claim) {
    return result(1, 'You mention clients or certification in general terms, without names or details a buyer can verify.', claim);
  }
  return result(0, 'We found no named clients, case studies or certifications on your website.');
}

function gradeProposition(text) {
  const meaningful = String(text).replace(/^(Title|Description|Main heading|Homepage opening|About page|LinkedIn description):/gim, '').replace(/\s+/g, ' ').trim();
  if (meaningful.length < 60) {
    return result(0, 'There is too little text on your website for a buyer to tell what you do.');
  }
  const customerQuote = s.firstMatch(text, CUSTOMER_RELATION);
  const offerQuote = s.firstMatch(text, s.OFFER_PATTERN);
  const distinctiveQuote = s.firstMatch(text, s.DISTINCTIVE_PATTERN);
  if (customerQuote && offerQuote && distinctiveQuote) {
    return result(3, 'Your message is clear about whom you serve and what you offer, with a specific claim buyers can repeat. This grade does not depend on the chosen rivals.', distinctiveQuote);
  }
  if (customerQuote && offerQuote) {
    return result(2, 'Your message says whom you serve and what you offer, but nothing specific sets you apart.', customerQuote);
  }
  if (offerQuote || s.GENERIC_ONLY_PATTERN.test(text)) {
    return result(1, 'Your message describes what you do in general terms, but not clearly for whom, and leans on words such as quality, service or trust.', offerQuote || s.firstMatch(text, s.GENERIC_ONLY_PATTERN));
  }
  return result(0, 'A buyer cannot tell from your website what you do.');
}

function gradeWebsite(bundle) {
  const facts = bundle.websiteFacts;
  const home = bundle.pages && bundle.pages.home;
  if (!facts || !home || String(home.text || '').trim().length < 40) {
    return result(0, 'We could not find a working website that shows what you do.');
  }
  const now = s.currentYear();
  const answeredIds = facts.coverage.filter((row) => row.answered).map((row) => row.id);
  const capabilities = facts.capabilityPage || answeredIds.includes('offer');
  const enquiry = facts.routes.length > 0;
  const outdated = (facts.copyrightYear && facts.copyrightYear < now - 1)
    || (facts.lastModified && Date.parse(facts.lastModified) < Date.now() - 1000 * 60 * 60 * 24 * 548);
  const answers = facts.answeredCount >= BUYER_QUESTIONS_FOR_GRADE_3;
  const missing = [
    !capabilities && 'a clear list of capabilities or products',
    !enquiry && 'an enquiry route',
    !facts.viewport && 'a mobile layout',
    outdated && `a current date (copyright shows ${facts.copyrightYear || 'an old year'})`
  ].filter(Boolean);
  if (!missing.length && answers) {
    return result(3, `Your website is complete and current, and answers ${facts.answeredCount} of ${facts.coverage.length} common buyer questions.`, `Buyer questions answered: ${facts.answeredCount} of ${facts.coverage.length}.`);
  }
  if (!missing.length) {
    return result(2, `Your website covers the essentials and looks current. It answers ${facts.answeredCount} of ${facts.coverage.length} common buyer questions; answering ${BUYER_QUESTIONS_FOR_GRADE_3} would lift it to the top grade.`, `Enquiry routes: ${facts.routes.join(', ')}.`);
  }
  return result(1, `Your website is missing some essentials: ${missing.join('; ')}.`, `Mobile viewport: ${facts.viewport ? 'yes' : 'no'}.`);
}

function gradeReputation(text) {
  if (!String(text).trim() || /found no testimonials, reviews or trade mentions/i.test(text)) {
    return result(0, 'We found no testimonials, reviews or press mentions.');
  }
  const lines = String(text).split('\n');
  const prefix = "On the firm's own website:";
  const onSite = lines.filter((line) => line.startsWith(prefix)).map((line) => line.slice(prefix.length).trim()).join(' ');
  const external = lines.filter((line) => !line.startsWith(prefix));
  const rated = external.filter((line) => /rating|rated/i.test(line));
  const goodRatings = rated.filter((line) => {
    const rating = Number((line.match(/(?:rating|rated)\s*(\d(?:\.\d)?)/i) || [])[1]);
    const reviews = Number((line.match(/from (\d[\d,]*) reviews/i) || [])[1]);
    return rating >= 4 && (!reviews || reviews >= 5);
  });
  const named = s.attributedTestimonials(onSite);
  const sourceKinds = new Set();
  if (onSite.trim()) sourceKinds.add('website');
  for (const line of external) sourceKinds.add(line.split(':')[0].split(' listing')[0]);
  const recent = s.recentYear(text, 2) || /\b(days?|weeks?|months?) ago\b/i.test(text);
  const hasExternal = external.length > 0;

  if ((named.length || goodRatings.length) && recent && sourceKinds.size >= 2 && hasExternal) {
    return result(3, `Recent, named endorsements appear across ${sourceKinds.size} sources, including independent ones.`, named[0] || goodRatings[0]);
  }
  if (recent && (named.length || goodRatings.length)) {
    return result(2, 'You have recent, positive endorsements, but only from one source.', named[0] || goodRatings[0]);
  }
  return result(1, 'Endorsements are few, dated or anonymous. Comments without a name, role and company carry little weight with buyers.', (onSite || external[0] || '').slice(0, 200));
}

function gradeVisibility(bundle) {
  const vis = bundle.visibility;
  if (!vis || !vis.checked) return null;
  const count = vis.foundCount || 0;
  const detail = `on the first page of ${count} of ${vis.total} buyer searches (top three in ${vis.topThree})`;
  const best = (vis.queries || []).find((row) => row.position);
  const quote = best ? `${best.query} → position ${best.position}` : '';
  if (count <= 0) return result(0, `You did not appear in any of the ${vis.total} buyer searches.`);
  if (count <= 3) return result(1, `You appeared ${detail}.`, quote);
  if (count <= 6) return result(2, `You appeared ${detail}.`, quote);
  return result(3, `You appeared ${detail}.`, quote);
}

function milestoneYears(text) {
  const now = s.currentYear();
  const years = new Set();
  for (const sentence of s.sentences(text)) {
    if (/©|copyright|valid (to|till|until)|expir/i.test(sentence)) continue;
    for (const match of sentence.matchAll(/(?<![:\d/-])\b(19[5-9]\d|20[0-4]\d)\b/g)) {
      const year = Number(match[1]);
      if (year <= now) years.add(year);
    }
  }
  return [...years].sort();
}

function gradeTrackRecord(text) {
  if (!String(text).trim() || /found none/i.test(text)) {
    return result(0, 'We found no founding date, milestones or delivery record.');
  }
  const founded = s.foundingYear(text);
  const experience = s.firstMatch(text, /\b\d+\+?\s*years\b/i);
  const years = milestoneYears(text).filter((year) => year !== founded);
  const milestones = years.length >= 2;
  const story = /\b(family|generation|founder|founded by|started by|our story|journey|promoters?)\b/i.test(text);
  const delivery = s.deliveryProof(text);
  const foundingQuote = s.firstMatch(text, /founded|established|since|estd|incorporated/i) || experience;
  if ((founded || experience) && milestones && delivery.length) {
    return result(3, `You show dated milestones (${years.slice(0, 4).join(', ')}) and evidence of delivery.`, delivery[0]);
  }
  if ((founded || experience) && (milestones || story)) {
    return result(2, milestones ? 'You show your founding date and milestones, but no delivery record such as projects completed.' : 'You tell your story and founding date, but show no dated milestones or delivery record.', foundingQuote);
  }
  if (founded || experience) {
    return result(1, 'Only your founding year or years of experience are visible.', foundingQuote);
  }
  return result(0, 'We found no founding date, milestones or delivery record.');
}

function gradeLinkedin(text) {
  const t = String(text || '');
  if (!t.trim() || /pasted no text|found nothing/i.test(t)) {
    return result(0, 'The LinkedIn information provided was empty.');
  }
  const fields = [/\b(overview|about us)\b/i, /\bindustry\b/i, /\b(company size|employees)\b/i, /\bheadquarters\b/i, /\bfounded\b/i, /\bspecialt(y|ies)\b/i, /\bwebsite\b/i, /\bfollowers\b/i]
    .filter((p) => p.test(t)).length;
  const complete = fields >= 3 || (t.length >= 400 && !/about section is short/i.test(t));
  const noPosts = /\bno (recent )?(company )?posts\b|no posts from/i.test(t);
  const active = !noPosts && /\b(\d+\s?(d|w|mo)\b|\d+ (days?|weeks?) ago|1 month ago|posted|reposted|monthly|weekly|each month|every week)\b/i.test(t);
  const leaders = /\b(founder|director|ceo|managing director|md|partner|head of|president)\b/i.test(t);
  const expertise = !noPosts && /\b(posts?|writes|shares|sharing|article|insights?|notes on|talks? about)\b/i.test(t) && leaders;
  if (complete && active && leaders && expertise) {
    return result(3, 'Your company page is complete and active, and your leaders share their expertise.', s.firstMatch(t, /posts?|writes|shares|article/i));
  }
  if (complete && active) {
    return result(2, 'Your company page is complete and active, but your leaders are not visibly sharing expertise.', s.firstMatch(t, /posted|weekly|monthly|ago|\d+\s?(d|w|mo)\b/i));
  }
  return result(1, `Your LinkedIn presence is incomplete${noPosts || !active ? ', with no recent posts' : ''}.`, t.replace(/\s+/g, ' ').slice(0, 160));
}

function nameMatchScore(candidate, firmName) {
  const firmTokens = normaliseName(firmName).split(' ').filter((token) => token.length > 2);
  if (!firmTokens.length) return 0;
  const words = normaliseName(candidate).split(' ');
  // Compare word stems so "Engineering" matches "Engineers" and "Transformer" matches "Transformers".
  const stem = (word) => word.slice(0, Math.max(4, Math.min(6, word.length - 1)));
  return firmTokens.filter((token) => words.some((word) => word === token || stem(word) === stem(token))).length / firmTokens.length;
}

function gradeNameLogo(bundle, firmName) {
  const list = bundle.nameSignals || [];
  if (!normaliseName(firmName)) return result(1, 'No firm name was available to compare.');
  if (!list.length) return result(0, 'Your firm name does not appear clearly on the pages we checked.');
  const scored = list.map((row) => ({ ...row, score: nameMatchScore(row.name, firmName) }));
  const exact = scored.filter((row) => row.score === 1);
  const minor = scored.filter((row) => row.score >= 0.5 && row.score < 1);
  const conflict = scored.filter((row) => row.score < 0.5);
  const logo = Boolean(bundle.pages && bundle.pages.home && bundle.pages.home.logo);
  const where = `${list.length} place${list.length === 1 ? '' : 's'} checked`;
  if (!exact.length && !minor.length) {
    return result(0, `The name buyers see differs from your registered name (${where}).`, conflict[0] && `${conflict[0].source}: ${conflict[0].name}`);
  }
  if (!conflict.length && !minor.length && list.length >= 2 && logo) {
    return result(3, `Your name and logo are consistent everywhere we checked (${where}).`, `${exact[0].source}: ${exact[0].name}`);
  }
  if (!conflict.length && minor.length <= 1) {
    const why = [minor.length && `a small difference in ${minor[0].source}`, !logo && 'no logo image detected', list.length < 2 && 'only one place could be checked'].filter(Boolean).join('; ');
    return result(2, `Your name is largely consistent (${where})${why ? `: ${why}` : ''}.`, `${(minor[0] || exact[0]).source}: ${(minor[0] || exact[0]).name}`);
  }
  return result(1, `Your name appears in several different forms across ${where}.`, conflict.concat(minor).map((row) => `${row.source}: ${row.name}`).join('; '));
}

function rulesGradeItem(itemId, bundle, firmName) {
  const evidence = evidenceFor(bundle, itemId);
  if (itemId === 'visibility') {
    const graded = evidence && evidence.reachable ? gradeVisibility(bundle) : null;
    if (!graded) return { status: 'unchecked', grade: null, reason: evidence ? evidence.extract : 'Visibility was not checked.' };
    return { status: 'provisional', ...graded };
  }
  if (!evidence) {
    return { status: 'unchecked', grade: null, reason: 'This item was not checked.' };
  }
  if (evidence.reachable === false) {
    const status = itemId === 'linkedin' ? 'unchecked' : 'blocked';
    return { status, grade: null, reason: evidence.extract || 'The source was blocked or unreachable, so this item is left out of the score.' };
  }

  const text = evidence.extract || '';
  let graded;
  if (itemId === 'proof') graded = gradeProof(text, firmName);
  else if (itemId === 'proposition') graded = gradeProposition(text);
  else if (itemId === 'website') graded = gradeWebsite(bundle);
  else if (itemId === 'reputation') graded = gradeReputation(text);
  else if (itemId === 'track_record') graded = gradeTrackRecord(text);
  else if (itemId === 'linkedin') graded = gradeLinkedin(text);
  else if (itemId === 'name_logo') graded = gradeNameLogo(bundle, firmName);
  else graded = result(0, 'No rule for this item.');

  return { status: 'provisional', ...graded };
}

function rulesGradeBundle(bundle, firmName) {
  const grades = {};
  for (const item of ITEMS) {
    grades[item.id] = rulesGradeItem(item.id, bundle, firmName);
  }
  return grades;
}

// ---------- AI grading: two independent passes, each must quote its evidence ----------

const AI_SYSTEM = [
  'You grade public brand evidence for an Indian B2B firm against fixed grade descriptions.',
  'Use only the supplied evidence extracts. Do not use outside knowledge and do not invent sources.',
  'Grade each item from 0 to 3. If you looked and found nothing, grade 0.',
  'For every grade above 0, "quote" must be an exact, verbatim span of 8 to 200 characters copied from that item\'s extract that best supports the grade. Grades whose quote is not in the extract are rejected.',
  'Distinct proposition grade 3 is absolute: a clear customer, a clear offer, and a specific claim a buyer can repeat. Do not compare with rivals.',
  'Generic words such as quality, service, trust, leading or customer satisfaction are not a proposition and are not proof.',
  'Testimonials on the firm\'s own website without a named person and role count as unnamed.',
  'The firm\'s own legal name (for example "Pvt Ltd") is not a named client.',
  'Return JSON: {"items":[{"id":"proof","grade":2,"reason":"...","quote":"..."}]}. Include only the item ids you are given.'
].join(' ');

function normaliseForQuote(text) {
  return String(text || '').toLowerCase().replace(/[“”"]/g, '"').replace(/[‘’']/g, "'").replace(/\s+/g, ' ').trim();
}

function quoteIsValid(quote, extract) {
  const q = normaliseForQuote(quote);
  return q.length >= 8 && normaliseForQuote(extract).includes(q);
}

async function callAiPass(bundle, firmName, model, temperature, gradeableIds) {
  const evidence = (bundle.evidence || [])
    .filter((row) => gradeableIds.includes(row.item))
    .map((row) => ({ item: row.item, source: row.sourceLink, extract: row.extract }));
  const descriptions = ITEMS.filter((item) => gradeableIds.includes(item.id)).map((item) => ({ id: item.id, name: item.name, grades: item.grades }));
  return chatJson({ model, temperature, system: AI_SYSTEM, user: { firmName, descriptions, evidence } });
}

function normaliseAiItems(payload, bundle) {
  const grades = {};
  for (const row of (payload && payload.items) || []) {
    if (!ITEM_BY_ID[row.id]) continue;
    const grade = Number(row.grade);
    if (!Number.isInteger(grade) || grade < 0 || grade > 3) continue;
    const evidence = evidenceFor(bundle, row.id);
    const valid = grade === 0 || quoteIsValid(row.quote, evidence && evidence.extract);
    grades[row.id] = { grade: valid ? grade : null, valid, reason: row.reason || '', quote: valid ? String(row.quote || '') : '' };
  }
  return grades;
}

function combinePasses(rules, a, b) {
  const grades = {};
  for (const item of ITEMS) {
    const rulesRow = rules[item.id];
    const left = a[item.id] || { grade: null, valid: false, reason: 'Pass 1 did not return this item.' };
    const right = b[item.id] || { grade: null, valid: false, reason: 'Pass 2 did not return this item.' };
    const base = { aiGrade1: left.grade, aiGrade2: right.grade, rulesGrade: rulesRow.grade };
    if (rulesRow.status === 'unchecked' || rulesRow.status === 'blocked') {
      grades[item.id] = { ...rulesRow, ...base, needsReview: false };
      continue;
    }
    const bothValid = left.valid && right.valid && left.grade !== null && right.grade !== null;
    if (bothValid && left.grade === right.grade) {
      const farFromRules = rulesRow.grade !== null && Math.abs(left.grade - rulesRow.grade) >= 2;
      grades[item.id] = {
        ...base,
        status: farFromRules ? 'disputed' : 'agreed',
        grade: left.grade,
        reason: farFromRules
          ? `Both AI passes gave ${left.grade}, but the rule check gave ${rulesRow.grade}. A person will confirm. ${left.reason}`
          : (left.reason || right.reason),
        quote: left.quote || right.quote,
        needsReview: farFromRules
      };
      continue;
    }
    const why = !left.valid || !right.valid
      ? 'An AI pass gave a grade without a quote that appears in the evidence.'
      : `The two AI passes disagreed (${left.grade} vs ${right.grade}).`;
    grades[item.id] = {
      ...base,
      status: 'disputed',
      grade: rulesRow.grade,
      reason: `${why} The rule-based grade is shown until a person decides. Pass 1: ${left.reason} Pass 2: ${right.reason}`,
      quote: rulesRow.quote || '',
      needsReview: true
    };
  }
  return grades;
}

async function gradeBundle(bundle, firmName) {
  const rules = rulesGradeBundle(bundle, firmName);
  if (!aiEnabled()) {
    return {
      method: 'rules',
      label: 'Grades are based on an automated review of public information and may be refined by a specialist.',
      grades: rules
    };
  }
  const gradeableIds = ITEMS.map((item) => item.id).filter((id) => !['unchecked', 'blocked'].includes(rules[id].status));
  if (!gradeableIds.length) {
    return { method: 'rules', label: 'There was not enough public information to grade.', grades: rules };
  }
  try {
    const [pass1, pass2] = await Promise.all([
      callAiPass(bundle, firmName, primaryModel(), 0, gradeableIds),
      callAiPass(bundle, firmName, secondModel(), secondModel() === primaryModel() ? 0.4 : 0, gradeableIds)
    ]);
    return {
      method: 'ai',
      label: 'Grades come from two independent automated reviews, each tied to quoted evidence. Any disagreement is settled by a specialist before release.',
      grades: combinePasses(rules, normaliseAiItems(pass1, bundle), normaliseAiItems(pass2, bundle))
    };
  } catch (error) {
    return {
      method: 'rules',
      label: 'Grades are based on an automated review of public information and may be refined by a specialist.',
      grades: rules
    };
  }
}

module.exports = {
  rulesGradeBundle,
  rulesGradeItem,
  gradeBundle,
  combinePasses,
  normaliseAiItems,
  quoteIsValid
};
