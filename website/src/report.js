'use strict';

const { ITEM_BY_ID, INVESTMENT_ORDER, TIER_BY_ITEM, PUBLIC_POINTS } = require('./model');
const {
  ITEM_WHY,
  FIRST_STEPS,
  ACTION_LABELS,
  PLAN_PLACE,
  OWNERS,
  DONE_WHEN,
  RISK,
  RESEARCH,
  strengthSentence,
  gapSentence,
  firstMoveSentence
} = require('./wording');

function itemName(id) {
  return (ITEM_BY_ID[id] && ITEM_BY_ID[id].name) || id;
}

function gradeText(grade) {
  return grade === null || grade === undefined ? 'not assessed' : `${grade} of 3`;
}

function ordinal(n) {
  const suffix = { 1: 'st', 2: 'nd', 3: 'rd' }[n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th';
  return `${n}${suffix}`;
}

function listNames(names) {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function rankLine(ranking) {
  if (!ranking || !ranking.rank) {
    return 'No ranking is shown, because too few items could be compared across all firms.';
  }
  return `You rank ${ordinal(ranking.rank)} of ${ranking.of} against your chosen competitors, compared on the ${ranking.basis.items.length} areas we could assess for every firm.`;
}

/** Removes internal labels and site-menu leftovers from a quote shown to the customer. */
function cleanQuote(text, length = 240) {
  let value = String(text || '')
    .replace(/\[[a-z]+ page: [^\]]*\]/gi, ' ')
    .replace(/\b(Title|Description|Main heading|Homepage opening|About page|LinkedIn description):\s*/g, ' ')
    .replace(/On the firm's own website:\s*/g, ' ')
    .replace(/\b(Skip to content|Read more|Contact us|Enquire now)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (value.length > length) {
    const cut = value.slice(0, length);
    const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('; '));
    value = stop > length * 0.5 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
  }
  return value;
}

function friendlyNotChecked(reason, fallback) {
  if (!reason) return fallback;
  if (/key is set|API|service could not be reached|failed/i.test(reason)) return fallback;
  return reason;
}

function cleanBuyerView(view) {
  if (!view || !view.checked) return view || { checked: false };
  return {
    ...view,
    whatTheyDo: cleanQuote(view.whatTheyDo, 200),
    forWhom: cleanQuote(view.forWhom, 140),
    whyThem: cleanQuote(view.whyThem, 200)
  };
}

function buildFreeScoreView(calc, gradeLabel, insights = {}, pendingReview = 0) {
  const firm = calc.firm;
  const assessedCount = firm.rows.filter((row) => row.grade !== null).length;
  const aiCheck = insights.aiCheck || { checked: false };
  return {
    scoreType: 'Public Brand Score',
    label: `Public Brand Score, based on ${PUBLIC_POINTS} public points`,
    coverageLabel: `Based on ${firm.pointsAssessed} of ${PUBLIC_POINTS} points we could assess`,
    pointsEarned: firm.pointsEarned,
    pointsAssessed: firm.pointsAssessed,
    publicScore: firm.publicScore,
    showScore: firm.showScore,
    gradeLabel,
    strength: strengthSentence(calc.strength),
    gap: gapSentence(calc.gap, assessedCount),
    firstMove: firstMoveSentence(calc.firstMove, assessedCount, calc.gap),
    firstMoveItem: calc.firstMove ? calc.firstMove.id : null,
    moveReason: calc.firstMove ? calc.firstMove.moveReason : null,
    rank: calc.ranking.rank,
    rankOf: calc.ranking.of,
    rankLine: rankLine(calc.ranking),
    rankBasis: calc.ranking.basis,
    comparison: calc.ranking.table,
    flags: calc.flags,
    rows: firm.rows,
    grid: calc.grid,
    rivals: calc.rivals.map((rival) => ({
      name: rival.name,
      publicScore: rival.publicScore,
      showScore: rival.showScore,
      pointsEarned: rival.pointsEarned,
      pointsAssessed: rival.pointsAssessed,
      coverageLabel: rival.coverageLabel
    })),
    unchecked: firm.rows.filter((row) => row.grade === null).map((row) => row.name),
    firstStepsOnly: !firm.showScore,
    buyerView: cleanBuyerView(insights.buyerView),
    aiCheck: aiCheck.checked ? aiCheck : { checked: false, reason: 'AI assistant recommendations were not assessed in this report.' },
    pendingReview
  };
}

/** Gaps ordered the same way as the first move: a rival clearly ahead raises an item's priority. */
function prioritisedGaps(calc) {
  const flagged = new Set(calc.flags.map((flag) => flag.itemId));
  return calc.firm.rows
    .filter((row) => row.grade !== null && row.stillToGain > 0)
    .map((row) => ({ ...row, priority: row.stillToGain * (flagged.has(row.id) ? 1.5 : 1) }))
    .sort((a, b) => (b.priority - a.priority) || (INVESTMENT_ORDER.indexOf(a.id) - INVESTMENT_ORDER.indexOf(b.id)));
}

function bestRivalOn(calc, itemId) {
  const candidates = calc.rivals
    .map((rival) => ({ name: rival.name, row: rival.rows.find((row) => row.id === itemId) }))
    .filter((entry) => entry.row && entry.row.grade !== null)
    .sort((a, b) => b.row.grade - a.row.grade);
  return candidates[0] || null;
}

const VERDICT = { clear: 'Clear message', 'partly clear': 'Partly clear message', unclear: 'Unclear message' };

function whereYouStand(firmName, free, calc) {
  const rivalNames = calc.rivals.map((rival) => rival.name);
  const view = free.buyerView;
  return {
    title: 'Where you stand',
    intro: free.showScore
      ? `${firmName} scores ${free.publicScore} out of 100 on public evidence, earning ${free.pointsEarned} of the ${free.pointsAssessed} points we could assess. ${free.rankLine}`
      : `There is not yet enough public information about ${firmName} to give a reliable score: only ${free.pointsAssessed} of ${PUBLIC_POINTS} points could be assessed. This report focuses on first steps instead.`,
    blocks: [
      free.unchecked.length
        ? { heading: 'Not assessed in this report', lines: [`${listNames(free.unchecked)} could not be assessed, so ${free.unchecked.length > 1 ? 'they are' : 'it is'} excluded from your score rather than counted against you.`] }
        : null,
      view && view.checked
        ? {
            heading: 'First impression: what a buyer sees in ten seconds',
            lines: [
              `What you do: ${cleanQuote(view.whatTheyDo, 200)}`,
              `Who it is for: ${cleanQuote(view.forWhom, 140)}`,
              `Why choose you: ${cleanQuote(view.whyThem, 200)}`,
              `Overall: ${VERDICT[view.verdict] || view.verdict}.`
            ]
          }
        : null
    ].filter(Boolean),
    table: {
      columns: ['Area', 'Weight', firmName, ...rivalNames],
      rows: calc.grid.map((row) => [row.name, String(row.weight), gradeText(row.firm), ...row.rivals.map((rival) => gradeText(rival.grade))])
    }
  };
}

function gapsPart(gaps, calc) {
  return {
    title: 'What this may be costing you',
    intro: gaps.length
      ? 'Your largest opportunities, ranked by the points available and by where competitors are clearly ahead.'
      : 'Every item we could assess is already at full marks. Keep the evidence current.',
    blocks: gaps.map((row) => {
      const rival = bestRivalOn(calc, row.id);
      const lines = [
        `What we found: Grade ${row.grade} of 3. ${row.reason}`,
        row.quote ? `On your website: “${cleanQuote(row.quote)}”` : null,
        rival && rival.row.grade > row.grade
          ? `How ${rival.name} compares: Grade ${rival.row.grade} of 3.${rival.row.quote ? ` “${cleanQuote(rival.row.quote, 200)}”` : ''}`
          : null,
        `Business impact: ${RISK[row.id]}`
      ].filter(Boolean);
      return { heading: `${row.name}: ${row.stillToGain} points available`, lines };
    })
  };
}

function whyInvestPart(gaps) {
  return {
    title: 'Why it is worth investing',
    intro: 'The principle behind each opportunity. Research figures illustrate the principle; they are not a forecast of returns for your business.',
    blocks: gaps.map((row) => ({
      heading: row.name,
      lines: [`Why buyers care: ${ITEM_WHY[row.id]}`, `The evidence: ${RESEARCH[row.id]}`]
    }))
  };
}

function messagePart(firmName, paid) {
  const overlap = paid.claimOverlap || { checked: false };
  const drafts = paid.propositionDrafts || { drafts: [] };
  const blocks = [];
  if (overlap.checked) {
    blocks.push({
      heading: 'Claims you share with competitors',
      lines: overlap.shared.length
        ? overlap.shared.map((claim) => `“${claim.label}”, also used by ${listNames(claim.rivalsUsing)}. You say: “${cleanQuote(claim.quote, 160)}”`)
        : ['None of your general claims are shared by most of your competitors.']
    });
    const own = overlap.firmClaims.filter((claim) => !overlap.shared.some((sharedClaim) => sharedClaim.id === claim.id));
    if (own.length) {
      blocks.push({ heading: 'Other general claims on your website', lines: own.map((claim) => `“${claim.label}”: “${cleanQuote(claim.quote, 160)}”`) });
    }
  }
  if (drafts.drafts.length) {
    blocks.push({
      heading: drafts.method === 'ai' ? `Draft propositions for ${firmName}` : 'Building your one-line proposition',
      lines: [
        ...drafts.drafts.map((draft) => (drafts.method === 'ai' ? `Option: ${draft}` : `Template: ${draft}`)),
        ...(drafts.buildingBlocks || []).map((line) => cleanQuote(line, 220)),
        'These are starting points for discussion, drawn only from your public website. Replace any text in square brackets with your own facts.'
      ]
    });
  }
  return {
    title: 'How you sound next to your competitors',
    intro: 'Claims every competitor makes do not help a buyer choose. A specific claim you can prove does.',
    blocks
  };
}

function buyerQuestionsPart(paid) {
  const subjects = paid.buyerQuestions || [];
  const firm = subjects.find((subject) => subject.isFirm);
  const rivals = subjects.filter((subject) => !subject.isFirm && subject.reachable);
  if (!firm || !firm.reachable) {
    return { title: 'What buyers need to know', intro: 'Your website could not be read, so this section could not be completed.', blocks: [] };
  }
  const answered = firm.coverage.filter((row) => row.answered).length;
  const missing = firm.coverage.filter((row) => !row.answered).map((row) => row.question.replace(/\?$/, '').toLowerCase());
  return {
    title: 'What buyers need to know',
    intro: `Your website answers ${answered} of the ${firm.coverage.length} questions buyers typically need answered before shortlisting a supplier.`,
    blocks: missing.length
      ? [{ heading: 'Questions your website leaves unanswered', lines: missing.map((question) => `${question.charAt(0).toUpperCase()}${question.slice(1)}?`) }]
      : [],
    table: {
      columns: ['Buyer question', 'Your website', ...rivals.map((rival) => rival.name)],
      rows: firm.coverage.map((row, index) => [
        row.question,
        row.answered ? 'Answered' : 'Not answered',
        ...rivals.map((rival) => (rival.coverage[index] && rival.coverage[index].answered ? 'Answered' : 'Not answered'))
      ])
    }
  };
}

function whereBuyersCheckPart(firmName, paid, free) {
  const blocks = [];
  const vis = paid.visibility;
  if (vis && vis.checked) {
    blocks.push({
      heading: 'Google search: first-page positions',
      lines: vis.rows.filter((row) => !row.error).map((row) => {
        const others = Object.entries(row.positions)
          .filter(([key, position]) => key !== 'firm' && position)
          .map(([key, position]) => `${paid.subjectNames[key] || key} #${position}`);
        return `“${row.query}”: you ${row.positions.firm ? `#${row.positions.firm}` : 'not on page one'}${others.length ? `; ${others.join(', ')}` : ''}`;
      })
    });
  } else {
    blocks.push({
      heading: 'Google search',
      lines: [
        'Search visibility was not assessed in this report.',
        `Searches we recommend testing: ${((vis && vis.queries) || []).slice(0, 6).map((query) => `“${query}”`).join(', ')}.`
      ]
    });
  }
  const ext = paid.external || {};
  if (ext.checked) {
    const lines = [];
    if (ext.place) lines.push(ext.place.found ? `Google Business Profile: rated ${ext.place.rating ?? 'n/a'} from ${ext.place.reviews} reviews.` : 'Google Business Profile: no profile found under this name.');
    for (const listing of ext.listings || []) lines.push(`${listing.source}: ${listing.title}${listing.rating ? `, rated ${listing.rating}${listing.reviews ? ` from ${listing.reviews} reviews` : ''}` : ''}.`);
    if (!(ext.listings || []).length) lines.push('Directories: no listing found on IndiaMART, Justdial, TradeIndia or ExportersIndia under this name.');
    lines.push((ext.news || []).length ? `Press coverage: ${ext.news.map((row) => row.title).slice(0, 3).join('; ')}.` : 'Press coverage: none found.');
    blocks.push({ heading: 'Directories, reviews and press', lines });
  }
  const ai = free.aiCheck || {};
  blocks.push(ai.checked
    ? {
        heading: 'AI assistant recommendations',
        lines: [
          `You were named in ${ai.firmNamedIn} of ${ai.asked} answers. ${ai.rivalsNamedIn.map((rival) => `${rival.name}: ${rival.count}`).join('; ')}.`,
          ai.note
        ]
      }
    : { heading: 'AI assistant recommendations', lines: [friendlyNotChecked(ai.reason, 'AI assistant recommendations were not assessed in this report.')] });
  return {
    title: 'Where buyers find you',
    intro: 'Buyers search online, check directories and reviews, and increasingly ask AI assistants. This shows where you and your competitors appear.',
    blocks
  };
}

function wherePlan(calc) {
  const gaps = prioritisedGaps(calc);
  const first = calc.firstMove ? calc.firstMove.id : null;
  const tierOrder = { foundations: 0, clarity: 1, growth: 2 };
  return gaps
    .sort((a, b) => {
      if (a.id === first) return -1;
      if (b.id === first) return 1;
      return (tierOrder[TIER_BY_ITEM[a.id]] - tierOrder[TIER_BY_ITEM[b.id]]) || (b.priority - a.priority);
    })
    .map((row) => ({
      item: row.name,
      itemId: row.id,
      stillToGain: row.stillToGain,
      firstStep: FIRST_STEPS[row.id],
      label: ACTION_LABELS[row.id],
      place: row.id === first ? 'Days 1–30 (first move)' : PLAN_PLACE[row.id],
      owner: OWNERS[row.id],
      doneWhen: DONE_WHEN[row.id]
    }));
}

function buildPaidReport({ firmName, calc, gradeLabel, insights = {}, paidInsights = {}, modelVersion = '' }) {
  const free = buildFreeScoreView(calc, gradeLabel, insights);
  const gaps = prioritisedGaps(calc).slice(0, 3);
  const plan = wherePlan(calc);
  const byLabel = (label) => plan.filter((step) => step.label === label).map((step) => `${step.item}: ${step.firstStep}`);

  return {
    ...free,
    firmName,
    modelVersion,
    parts: {
      whereYouStand: whereYouStand(firmName, free, calc),
      gaps: gapsPart(gaps, calc),
      whyInvest: whyInvestPart(gaps),
      message: messagePart(firmName, paidInsights),
      buyerQuestions: buyerQuestionsPart(paidInsights),
      whereBuyersLook: whereBuyersCheckPart(firmName, paidInsights, free),
      whereToStart: {
        title: 'Your 90-day plan',
        intro: free.firstMove,
        blocks: [
          ...plan.map((step) => ({
            heading: `${step.place}: ${step.item}`,
            lines: [`First step: ${step.firstStep}`, `Owner: ${step.owner}`, `Success looks like: ${step.doneWhen}`, `Approach: ${step.label}`]
          })),
          { heading: 'Day 90: Measure progress', lines: ['Re-run the assessment to measure progress. Because the scoring method is versioned, any change in your score reflects your improvements, not a change in our method.'] }
        ],
        plan
      },
      howToInvest: {
        title: 'How to resource the work',
        intro: 'Each action falls into one of three approaches, depending on the risk involved and the expertise it needs.',
        blocks: [
          { heading: 'Do it yourself: low risk and easy to reverse', lines: byLabel('Do it yourself') },
          { heading: 'Do it with guidance: you hold the knowledge, an adviser provides the method', lines: byLabel('Do it with guidance') },
          { heading: 'Expert-led: costly to get wrong, or needs an independent view', lines: byLabel('Expert-led') },
          { heading: 'About this report', lines: ['This report is based on public information only. If you later add customer feedback, a separate Verified Brand Score will be shown alongside this one, never blended with it.'] }
        ].filter((block) => block.lines.length)
      }
    },
    laterStages: [
      'Verified Brand Score: an optional customer survey that adds what your customers think.',
      'Consultation: discuss this report with a specialist. The report fee is credited against any services.'
    ]
  };
}

module.exports = {
  buildFreeScoreView,
  buildPaidReport,
  prioritisedGaps,
  cleanQuote,
  itemName
};
