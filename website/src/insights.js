'use strict';

const { aiEnabled, chatJson, primaryModel } = require('./ai');
const { normaliseName } = require('./search');
const s = require('./signals');

function homeSummaryText(bundle) {
  const home = (bundle.pages && bundle.pages.home) || {};
  return [home.title, home.metaDescription, home.h1, String(home.text || '').slice(0, 1200)].filter(Boolean).join('\n');
}

/**
 * What a buyer can tell in about ten seconds from the top of the homepage.
 * With an AI key, a model summarises only the homepage text. Without it, rules pick the clearest sentences.
 */
async function buyerView(bundle, firmName) {
  if (!bundle.reachable) {
    return { checked: false, summary: 'The website could not be read, so a buyer\'s first impression could not be checked.' };
  }
  const text = homeSummaryText(bundle);
  if (aiEnabled()) {
    try {
      const out = await chatJson({
        system: 'You are a busy industrial buyer in India looking at a supplier homepage for ten seconds. Using ONLY the supplied text, answer in JSON: {"whatTheyDo":"one sentence, or Unclear","forWhom":"one phrase, or Unclear","whyThem":"one phrase, or Nothing specific","verdict":"clear|partly clear|unclear"}. Do not add facts that are not in the text.',
        user: { firmName, homepageText: text }
      });
      return {
        checked: true,
        method: 'ai',
        whatTheyDo: out.whatTheyDo || 'Unclear',
        forWhom: out.forWhom || 'Unclear',
        whyThem: out.whyThem || 'Nothing specific',
        verdict: ['clear', 'partly clear', 'unclear'].includes(out.verdict) ? out.verdict : 'unclear'
      };
    } catch {
      // Fall back to rules below.
    }
  }
  const body = String(((bundle.pages && bundle.pages.home) || {}).text || '').slice(0, 1500);
  const offer = s.firstMatch(body, s.OFFER_VERB_PATTERN) || s.firstMatch(text, s.OFFER_VERB_PATTERN);
  const relation = (text.match(s.CUSTOMER_RELATION) || [])[0] || '';
  const distinctive = s.firstMatch(text, s.DISTINCTIVE_PATTERN);
  const verdict = offer && relation && distinctive ? 'clear' : (offer && relation ? 'partly clear' : 'unclear');
  return {
    checked: true,
    method: 'rules',
    whatTheyDo: offer ? offer.slice(0, 220) : 'Unclear from the top of the homepage',
    forWhom: relation ? relation.replace(/^(for|to|serves?|served|serving|helps?|helping|used by|trusted by)\s+/i, '').slice(0, 120) : 'Unclear',
    whyThem: distinctive ? distinctive.slice(0, 200) : 'Nothing specific',
    verdict
  };
}

function mentions(list, name) {
  const wanted = normaliseName(name);
  if (!wanted) return false;
  return list.some((entry) => {
    const got = normaliseName(entry);
    return got && (got.includes(wanted) || wanted.includes(got));
  });
}

/**
 * Asks an AI model which firms it would suggest for a few buyer questions, and records whether the
 * firm and each rival are named. This uses the model's own knowledge, not a live web search.
 */
async function aiRecommendationCheck({ queries, firmName, rivals }) {
  if (!aiEnabled()) {
    return { checked: false, reason: 'No AI key is set, so we could not ask an AI assistant which firms it recommends.' };
  }
  const asked = (queries || []).slice(0, 3);
  const rows = [];
  for (const query of asked) {
    try {
      const out = await chatJson({
        system: 'A business buyer in India asks you for supplier suggestions. Reply in JSON: {"firms":["Firm name", ...]} with up to 8 specific firm names you would suggest. If you do not know specific firms, return {"firms":[]}.',
        user: `Which firms would you suggest for: ${query}?`,
        temperature: 0
      });
      const firms = Array.isArray(out.firms) ? out.firms.map(String).slice(0, 8) : [];
      rows.push({
        query,
        firms,
        firm: mentions(firms, firmName),
        rivals: rivals.map((rival) => ({ name: rival.name, named: mentions(firms, rival.name) }))
      });
    } catch {
      rows.push({ query, error: true, firms: [], firm: false, rivals: [] });
    }
  }
  const usable = rows.filter((row) => !row.error);
  if (!usable.length) return { checked: false, reason: 'The AI service could not be reached.' };
  return {
    checked: true,
    model: primaryModel(),
    note: 'Answers come from the AI model\'s own knowledge, not a live web search. They show how AI assistants may describe your market today.',
    firmNamedIn: usable.filter((row) => row.firm).length,
    asked: usable.length,
    rivalsNamedIn: rivals.map((rival) => ({
      name: rival.name,
      count: usable.filter((row) => row.rivals.some((entry) => entry.name === rival.name && entry.named)).length
    })),
    rows: usable
  };
}

/** Generic claims each firm makes, and which ones every firm shares. */
function claimOverlap(subjects) {
  const used = subjects.map((subject) => ({
    name: subject.name,
    isFirm: subject.isFirm,
    claims: subject.reachable ? s.claimsUsed(subject.text) : null
  }));
  const firm = used.find((row) => row.isFirm);
  const rivals = used.filter((row) => !row.isFirm && row.claims);
  if (!firm || !firm.claims) return { checked: false, subjects: used };
  const shared = firm.claims
    .map((claim) => ({
      ...claim,
      rivalsUsing: rivals.filter((rival) => rival.claims.some((c) => c.id === claim.id)).map((rival) => rival.name)
    }))
    .filter((claim) => claim.rivalsUsing.length >= Math.min(2, rivals.length) && rivals.length > 0);
  return { checked: true, firmClaims: firm.claims, shared, subjects: used };
}

/** Which common buyer questions each firm's website answers. */
function buyerQuestions(subjects) {
  return subjects.map((subject) => ({
    name: subject.name,
    isFirm: subject.isFirm,
    reachable: subject.reachable,
    coverage: subject.reachable ? s.buyerQuestionCoverage(subject.text) : []
  }));
}

/** Two or three draft one-line propositions for the founder to react to. */
async function propositionDrafts(bundle, firmName, grade) {
  const text = homeSummaryText(bundle);
  const about = bundle.pages && bundle.pages.about ? String(bundle.pages.about.text || '').slice(0, 800) : '';
  if (aiEnabled() && bundle.reachable) {
    try {
      const out = await chatJson({
        system: 'You help an Indian B2B family firm write a one-sentence proposition: whom they serve, what they solve, and their proof. Use ONLY facts in the supplied text. If a fact is missing, write a placeholder in square brackets, for example [named client]. Return JSON {"drafts":["...","...","..."]}. Plain English, no slogans, no superlatives.',
        user: { firmName, homepage: text, about }
      });
      const drafts = Array.isArray(out.drafts) ? out.drafts.map(String).slice(0, 3) : [];
      if (drafts.length) return { method: 'ai', drafts };
    } catch {
      // Fall back to the template.
    }
  }
  const all = `${text}\n${about}`;
  const relation = (all.match(s.CUSTOMER_RELATION) || [])[0] || '';
  const offer = s.firstMatch(all, s.OFFER_VERB_PATTERN);
  const proofLine = s.caseStudiesWithResults(bundle.combinedText || '')[0] || '';
  return {
    method: 'template',
    drafts: [
      `${firmName} [does what] for [which buyers], so that [measurable outcome], proven by [one named result].`
    ],
    buildingBlocks: [
      relation && `Whom you serve, in your words: “${relation.slice(0, 140)}”`,
      offer && `What you do, in your words: “${offer.slice(0, 160)}”`,
      proofLine && `Proof you already publish: “${proofLine.slice(0, 160)}”`,
      grade !== null && grade >= 2 ? 'Your current wording already names a customer and an offer; add the one result buyers should remember.' : null
    ].filter(Boolean)
  };
}

module.exports = {
  buyerView,
  aiRecommendationCheck,
  claimOverlap,
  buyerQuestions,
  propositionDrafts
};
