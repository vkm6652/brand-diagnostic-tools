'use strict';

const { ITEM_BY_ID, INVESTMENT_ORDER } = require('./model');
const {
  ITEM_WHY,
  FIRST_STEPS,
  ACTION_LABELS,
  PLAN_PLACE,
  strengthSentence,
  gapSentence,
  firstMoveSentence
} = require('./wording');

function itemName(id) {
  return (ITEM_BY_ID[id] && ITEM_BY_ID[id].name) || id;
}

function buildFreeScoreView(calc, gradeLabel) {
  const firm = calc.firm;
  return {
    scoreType: 'Public Brand Score',
    label: 'Public Brand Score based on 40 public points',
    coverageLabel: firm.coverageLabel,
    pointsEarned: firm.pointsEarned,
    pointsAssessed: firm.pointsAssessed,
    publicScore: firm.publicScore,
    showScore: firm.showScore,
    gradeLabel,
    strength: strengthSentence(calc.strength),
    gap: gapSentence(calc.gap, firm.rows.filter((row) => row.grade !== null).length),
    firstMove: firstMoveSentence(calc.firstMove, firm.rows.filter((row) => row.grade !== null).length),
    rank: calc.ranking.rank,
    rankOf: calc.ranking.of,
    flags: calc.flags,
    rows: firm.rows,
    rivals: calc.rivals.map((rival) => ({
      name: rival.name,
      publicScore: rival.publicScore,
      showScore: rival.showScore,
      pointsEarned: rival.pointsEarned,
      pointsAssessed: rival.pointsAssessed,
      coverageLabel: rival.coverageLabel
    })),
    unchecked: firm.rows.filter((row) => row.grade === null).map((row) => row.name),
    firstStepsOnly: !firm.showScore
  };
}

function gapsMostLikely(rows) {
  return rows
    .filter((row) => row.grade !== null && row.stillToGain > 0)
    .sort((a, b) => b.stillToGain - a.stillToGain)
    .slice(0, 3);
}

function buildPaidReport({ firmName, calc, evidenceByItem, gradeLabel }) {
  const free = buildFreeScoreView(calc, gradeLabel);
  const gaps = gapsMostLikely(calc.firm.rows);
  const plan = [...calc.firm.rows]
    .filter((row) => row.grade !== null && row.stillToGain > 0)
    .sort((a, b) => INVESTMENT_ORDER.indexOf(a.id) - INVESTMENT_ORDER.indexOf(b.id))
    .map((row) => ({
      item: row.name,
      itemId: row.id,
      stillToGain: row.stillToGain,
      firstStep: FIRST_STEPS[row.id],
      label: ACTION_LABELS[row.id],
      place: PLAN_PLACE[row.id]
    }));

  return {
    ...free,
    firmName,
    parts: {
      whereYouStand: {
        title: 'Where you stand',
        body: free.showScore
          ? `${firmName} has a Public Brand Score of ${free.publicScore}. This is based on public evidence only: ${free.pointsEarned} points earned of ${free.pointsAssessed} assessed, out of 40 public points. Rank against the confirmed rivals: ${free.rank || '—'} of ${free.rankOf || '—'}.`
          : `${firmName} does not yet have enough public evidence for a score. Only ${free.pointsAssessed} of 40 public points could be assessed. Below 30, we show first steps instead of a score.`,
        unchecked: free.unchecked,
        rivals: free.rivals
      },
      gaps: {
        title: 'What it may be costing you',
        items: gaps.map((row) => ({
          name: row.name,
          stillToGain: row.stillToGain,
          why: ITEM_WHY[row.id]
        }))
      },
      whyInvest: {
        title: 'Why invest',
        items: gaps.map((row) => ({
          name: row.name,
          why: ITEM_WHY[row.id],
          evidence: evidenceByItem[row.id] || 'See the saved extract for this item.',
          grade: row.grade,
          reason: row.reason
        }))
      },
      whereToStart: {
        title: 'Where to start',
        firstMove: free.firstMove,
        plan
      },
      howToInvest: {
        title: 'How to invest',
        items: plan.map((row) => ({
          item: row.item,
          label: row.label,
          firstStep: row.firstStep
        })),
        note: 'Do it yourself: low risk and easy to reverse. Do it with guidance: the family holds the knowledge but needs a method. Expert-led: costly to get wrong, or needs a neutral person. This report uses public evidence only. A later verified score, if you choose it, will sit beside this one and will not be blended with it.'
      }
    },
    laterStages: [
      'Stage 6, Verify, is later work: an optional customer survey and a Verified Brand Score.',
      'Stage 7, Act, is later work: a fuller 90-day plan with owners.',
      'Stage 8, Continue, is later work: consultation booking, with the fee credited against services.'
    ]
  };
}

module.exports = {
  buildFreeScoreView,
  buildPaidReport,
  itemName
};
