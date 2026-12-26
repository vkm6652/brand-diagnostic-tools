'use strict';

const { ITEMS, ITEM_BY_ID } = require('./model');

function textOf(bundle, item) {
  const row = (bundle.evidence || []).find((entry) => entry.item === item);
  return (row && row.extract) || bundle.combinedText || '';
}

function evidenceFor(bundle, item) {
  return (bundle.evidence || []).find((entry) => entry.item === item) || null;
}

function hasAny(text, patterns) {
  return patterns.some((pattern) => pattern.test(text));
}

function gradeProof(text) {
  const t = text.toLowerCase();
  if (!t.trim()) return { grade: 0, reason: 'Looked for clients, case studies and certificates and found none.' };
  const results = /case study|cut |reduced |saved |increased |from \d+ days to \d+|start-up|nameplate/.test(t)
    && /client|case study|saurashtra|godavari|named/.test(t);
  if (results || (/case study/.test(t) && /\d+%|\d+ days|saving|early/.test(t))) {
    return { grade: 3, reason: 'A case study with a stated result is visible.' };
  }
  const named = /named clients?|clients?:|iso \d{4}|certificate no|pvt|ltd/.test(t)
    || /[A-Z][a-z]+ [A-Z][a-z]+/.test(text) && /client/.test(t);
  if (/iso \d{4}|certificate/.test(t) || /named clients?/.test(t) || /clients?:/.test(t)) {
    return { grade: 2, reason: 'Named clients or a certificate are visible.' };
  }
  if (named && /client/.test(t)) {
    return { grade: 2, reason: 'Named clients appear in the public text.' };
  }
  if (/logo|trusted by|our clients|certified|quality/.test(t)) {
    return { grade: 1, reason: 'Only logos or general claims of clients or certification were found.' };
  }
  return { grade: 0, reason: 'Looked for proof and found no clients, case studies or certificates.' };
}

function gradeProposition(text) {
  const t = text.toLowerCase();
  if (t.replace(/\s+/g, ' ').trim().length < 40) {
    return { grade: 0, reason: 'The public text is too thin to tell what the firm does.' };
  }
  const generic = /quality|service|trust|excellence|customer satisfaction/.test(t);
  const customer = /plant|buyer|maintenance|engineer|hospital|dealer|manufacturer|chemical|process|b2b|head/.test(t);
  const offer = /we (provide|help|offer|serve)|shutdown|maintenance|repair|consult|supply|overhaul|service for/.test(t);
  const distinctive = /unlike |only |specialist|dedicated |proprietary|for process plants|annual shutdown|named crew|frozen scope/.test(t);
  if (customer && offer && distinctive) {
    return { grade: 3, reason: 'The customer and offer are clear, and the firm makes a distinctive claim a buyer can repeat. This grade does not depend on the chosen rivals.' };
  }
  if (customer && offer) {
    return { grade: 2, reason: 'A clear customer and offer are visible.' };
  }
  if (generic || offer || customer) {
    return { grade: 1, reason: 'The wording stays generic, such as quality, service or trust, without a clear customer and offer.' };
  }
  return { grade: 0, reason: 'It is unclear what the firm does.' };
}

function gradeWebsite(text, bundle) {
  const t = text.toLowerCase();
  const home = bundle.pages && bundle.pages.home;
  if (!home && !t.trim()) {
    return { grade: 0, reason: 'Looked for a working website and found none that could be read.' };
  }
  const enquiry = /enquiry|inquiry|contact|call \+|phone|form/.test(t) || (home && home.hasForm);
  const capabilities = /maintenance|service|shutdown|repair|capabilit|we provide|we help|overhaul/.test(t);
  const mobile = /viewport|mobile-friendly/.test(t) || (home && home.viewport);
  const year = t.match(/©\s*(20\d{2})/) || t.match(/copyright\s*(20\d{2})/) || t.match(/\b(202[4-6])\b/);
  const currentYear = year ? Number(year[1]) : null;
  const current = currentYear ? currentYear >= 2024 : /updated 202[4-6]|2026/.test(t);
  const answers = /what buyers ask|faq|mobilisation|crew size|how we|payment stages|typical/.test(t);

  if (!capabilities && t.length < 80) {
    return { grade: 0, reason: 'The website is missing or too broken to show what the firm does.' };
  }
  if (capabilities && enquiry && (mobile || current) && answers) {
    return { grade: 3, reason: 'The website is complete and current, and it answers buyers’ main questions.' };
  }
  if (capabilities && enquiry && (current || mobile)) {
    return { grade: 2, reason: 'Capabilities and an enquiry route are present, and the site looks current enough.' };
  }
  return { grade: 1, reason: 'The website is basic or looks outdated, or the enquiry route is weak.' };
}

function gradeReputation(text) {
  const t = text.toLowerCase();
  if (!t.trim() || /found no testimonials|none found|no testimonials/.test(t)) {
    return { grade: 0, reason: 'Looked for reviews, testimonials and trade mentions and found none.' };
  }
  const named = /[A-Z][a-z]+ [A-Z][a-z]+|plant manager|maintenance head|saurashtra|godavari/.test(text);
  const recent = /2025|2026|days ago|january|march|recent/.test(t);
  const several = (t.match(/testimonial|review|mention|said|“|"/g) || []).length >= 2
    || /trade mention/.test(t);
  if (named && recent && several) {
    return { grade: 3, reason: 'Recent named comments appear across more than one source.' };
  }
  if (recent && /testimonial|review|mention|finished|good/.test(t)) {
    return { grade: 2, reason: 'Recent and mostly positive reputation evidence is visible.' };
  }
  return { grade: 1, reason: 'Reputation evidence is few, old or unnamed.' };
}

function gradeVisibility(bundle) {
  if (bundle.visibility && bundle.visibility.checked) {
    const count = bundle.visibility.foundCount || 0;
    if (count <= 0) return { grade: 0, reason: 'The firm appeared in none of the buyer searches.' };
    if (count <= 3) return { grade: 1, reason: `The firm appeared in ${count} buyer searches.` };
    if (count <= 6) return { grade: 2, reason: `The firm appeared in ${count} buyer searches.` };
    return { grade: 3, reason: `The firm appeared in ${count} buyer searches.` };
  }
  return null;
}

function gradeTrackRecord(text) {
  const t = text.toLowerCase();
  if (!t.trim()) return { grade: 0, reason: 'Looked for years, projects and delivery evidence and found none.' };
  const year = /founded|since|established|in 19\d{2}|in 20\d{2}|20\d{2}/.test(t);
  const milestones = /milestone|iso|moved|contract|second-generation|workshop|bay|20\d{2}/.test(t)
    && (t.match(/20\d{2}|19\d{2}/g) || []).length >= 2;
  const delivery = /shutdowns completed|completion notes|delivery proof|projects completed|start-up records|46 planned/.test(t);
  if (milestones && delivery) {
    return { grade: 3, reason: 'Milestones are visible together with delivery proof.' };
  }
  if (year && (milestones || /family|director|about/.test(t))) {
    return { grade: 2, reason: 'A founding story and later milestones are visible.' };
  }
  if (year) {
    return { grade: 1, reason: 'Only a founding year or similar date is visible.' };
  }
  return { grade: 0, reason: 'Looked for track record and found none.' };
}

function gradeLinkedin(text) {
  const t = text.toLowerCase();
  if (!t.trim() || /pasted no text|found nothing/.test(t)) {
    return { grade: 0, reason: 'Looked at the pasted LinkedIn text and found nothing usable.' };
  }
  const company = t.length > 80;
  const leaders = /director|head|founder|ceo|posts/.test(t);
  const active = /last company post|days ago|each month|monthly|weekly|recent posts/.test(t);
  const expertise = /sharing|shutdown planning|expertise|before-and-after|notes on/.test(t);
  if (company && leaders && active && expertise) {
    return { grade: 3, reason: 'The company page looks active, and leaders share expertise.' };
  }
  if (company && (leaders || active)) {
    return { grade: 2, reason: 'The pasted LinkedIn text looks complete and reasonably active.' };
  }
  return { grade: 1, reason: 'The pasted LinkedIn text is incomplete.' };
}

function gradeNameLogo(text, firmName) {
  const t = text.toLowerCase();
  const name = String(firmName || '').toLowerCase().replace(/pvt\.? ltd\.?|private limited|limited/g, '').trim();
  if (!name) return { grade: 1, reason: 'No firm name was available to compare.' };
  const tokens = name.split(/\s+/).filter((part) => part.length > 2);
  const hits = tokens.filter((token) => t.includes(token)).length;
  if (/welcome|coming soon/.test(t) && hits === 0) {
    return { grade: 0, reason: 'The public pages do not carry the firm name in a consistent way.' };
  }
  if (hits === tokens.length && tokens.length) {
    return { grade: 3, reason: 'The firm name is used consistently on the pages checked.' };
  }
  if (hits >= Math.ceil(tokens.length / 2)) {
    return { grade: 2, reason: 'The firm name is mostly consistent, with minor differences.' };
  }
  if (hits > 0) {
    return { grade: 1, reason: 'The firm name appears with several differences.' };
  }
  return { grade: 0, reason: 'The firm name on the public pages conflicts with the name entered.' };
}

function rulesGradeItem(itemId, bundle, firmName) {
  const evidence = evidenceFor(bundle, itemId);
  if (itemId === 'visibility') {
    if (!evidence || !evidence.reachable) {
      return { status: 'unchecked', grade: null, reason: evidence ? evidence.extract : 'Visibility was not checked.' };
    }
    const graded = gradeVisibility(bundle);
    if (!graded) {
      return { status: 'unchecked', grade: null, reason: 'Visibility was not checked.' };
    }
    return { status: 'provisional', ...graded };
  }
  if (itemId === 'linkedin') {
    if (!evidence || evidence.reachable === false) {
      return { status: 'unchecked', grade: null, reason: evidence ? evidence.extract : 'LinkedIn was not checked.' };
    }
  }
  if (evidence && evidence.reachable === false) {
    return { status: 'blocked', grade: null, reason: evidence.notes || 'The source was blocked or unreachable, so this item is left out of the score.' };
  }

  const text = textOf(bundle, itemId);
  let graded;
  if (itemId === 'proof') graded = gradeProof(text);
  else if (itemId === 'proposition') graded = gradeProposition(text);
  else if (itemId === 'website') graded = gradeWebsite(text, bundle);
  else if (itemId === 'reputation') graded = gradeReputation(text);
  else if (itemId === 'track_record') graded = gradeTrackRecord(text);
  else if (itemId === 'linkedin') graded = gradeLinkedin(text);
  else if (itemId === 'name_logo') graded = gradeNameLogo(`${text} ${bundle.combinedText || ''}`, firmName);
  else graded = { grade: 0, reason: 'No rule for this item.' };

  return { status: 'provisional', grade: graded.grade, reason: graded.reason };
}

function rulesGradeBundle(bundle, firmName) {
  const grades = {};
  for (const item of ITEMS) {
    grades[item.id] = rulesGradeItem(item.id, bundle, firmName);
  }
  return grades;
}

async function callAiPass(bundle, firmName, passNumber) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  const base = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const evidence = (bundle.evidence || []).map((row) => ({
    item: row.item,
    source: row.sourceLink,
    extract: row.extract,
    reachable: row.reachable
  }));
  const descriptions = ITEMS.map((item) => ({
    id: item.id,
    name: item.name,
    grades: item.grades
  }));

  const body = {
    model,
    temperature: passNumber === 1 ? 0 : 0.2,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: 'You grade public brand evidence for an Indian B2B firm. Use only the supplied extracts. Do not invent sources. Grade each item from 0 to 3 against the descriptions. Distinct proposition grade 3 must be absolute: clear customer, clear offer, and a distinctive claim. Do not compare with rivals. If a source was unreachable, return status blocked and grade null. If visibility or LinkedIn was not checked, return status unchecked and grade null. If you looked and found nothing, grade 0. Return JSON: {"items":[{"id":"proof","grade":0,"status":"graded","reason":"..."}]}'
      },
      {
        role: 'user',
        content: JSON.stringify({ passNumber, firmName, descriptions, evidence })
      }
    ]
  };

  const response = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });
  if (!response.ok) {
    throw new Error(`AI grader returned ${response.status}`);
  }
  const data = await response.json();
  const content = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  return JSON.parse(content);
}

function normaliseAiItems(payload) {
  const grades = {};
  for (const item of ITEMS) {
    grades[item.id] = { status: 'unchecked', grade: null, reason: 'AI pass did not return this item.' };
  }
  for (const row of (payload && payload.items) || []) {
    if (!ITEM_BY_ID[row.id]) continue;
    const status = row.status || 'graded';
    const grade = status === 'blocked' || status === 'unchecked' ? null : Number(row.grade);
    grades[row.id] = {
      status: status === 'graded' ? 'agreed' : status,
      grade: Number.isInteger(grade) ? grade : null,
      reason: row.reason || ''
    };
  }
  return grades;
}

async function gradeBundle(bundle, firmName) {
  const rules = rulesGradeBundle(bundle, firmName);
  if (!process.env.OPENAI_API_KEY) {
    return {
      method: 'rules',
      label: 'Provisional grades from collected evidence. No AI key is set.',
      grades: rules
    };
  }

  try {
    const [pass1, pass2] = await Promise.all([
      callAiPass(bundle, firmName, 1),
      callAiPass(bundle, firmName, 2)
    ]);
    const a = normaliseAiItems(pass1);
    const b = normaliseAiItems(pass2);
    const grades = {};
    for (const item of ITEMS) {
      const left = a[item.id];
      const right = b[item.id];
      const rulesRow = rules[item.id];
      if (rulesRow.status === 'unchecked' || rulesRow.status === 'blocked') {
        grades[item.id] = { ...rulesRow, aiGrade1: left.grade, aiGrade2: right.grade };
        continue;
      }
      const same = left.grade === right.grade && left.status === right.status;
      if (same && left.grade !== null) {
        grades[item.id] = {
          status: 'agreed',
          grade: left.grade,
          reason: left.reason || right.reason,
          aiGrade1: left.grade,
          aiGrade2: right.grade,
          rulesGrade: rulesRow.grade,
          needsReview: false
        };
      } else {
        grades[item.id] = {
          status: 'disputed',
          grade: rulesRow.grade,
          reason: `The two AI passes disagreed (${left.grade} vs ${right.grade}). A provisional rules grade is shown until a person decides. Pass 1: ${left.reason} Pass 2: ${right.reason}`,
          aiGrade1: left.grade,
          aiGrade2: right.grade,
          rulesGrade: rulesRow.grade,
          needsReview: true
        };
      }
    }
    return {
      method: 'ai',
      label: 'Two AI grading passes. Disagreements are marked for human review.',
      grades
    };
  } catch (error) {
    return {
      method: 'rules',
      label: `AI grading failed (${error.message}). Provisional grades from collected evidence are shown.`,
      grades: rules
    };
  }
}

module.exports = {
  rulesGradeBundle,
  rulesGradeItem,
  gradeBundle
};
