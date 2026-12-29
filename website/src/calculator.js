'use strict';

const {
  ITEMS,
  ITEM_BY_ID,
  PUBLIC_POINTS,
  MIN_POINTS_ASSESSED,
  MIN_COMMON_POINTS_FOR_RANK,
  INVESTMENT_ORDER
} = require('./model');

/**
 * Rounding rule
 * -------------
 * Item points = weight × grade / 3, then rounded half-up to 1 decimal place.
 * Example: 5 × 1 / 3 = 1.666… → 1.7; 7 × 2 / 3 = 4.666… → 4.7.
 * Points earned and points assessed are the sums of those 1-decimal item figures.
 * Public Brand Score = points earned / points assessed × 100, rounded half-up
 * to the nearest whole number. Example: 20.7 / 40 × 100 = 51.75 → 52.
 * The calculator uses no AI.
 */

function roundHalfUp(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function round1(value) {
  return roundHalfUp(value, 1);
}

function itemPoints(weight, grade) {
  if (grade === null || grade === undefined) return null;
  return round1((weight * grade) / 3);
}

function stillToGain(weight, earned) {
  if (earned === null || earned === undefined) return null;
  return round1(weight - earned);
}

function isAssessed(entry) {
  if (!entry) return false;
  if (entry.status === 'unchecked' || entry.status === 'blocked') return false;
  return Number.isInteger(entry.grade) && entry.grade >= 0 && entry.grade <= 3;
}

function calculateSubject(gradesByItem) {
  const rows = ITEMS.map((item) => {
    const entry = gradesByItem[item.id] || { status: 'unchecked', grade: null };
    const assessed = isAssessed(entry);
    const earned = assessed ? itemPoints(item.weight, entry.grade) : null;
    return {
      id: item.id,
      name: item.name,
      weight: item.weight,
      grade: assessed ? entry.grade : null,
      status: assessed ? (entry.status || 'graded') : (entry.status || 'unchecked'),
      pointsEarned: earned,
      pointsAssessed: assessed ? item.weight : 0,
      stillToGain: assessed ? stillToGain(item.weight, earned) : null,
      reason: entry.reason || '',
      quote: entry.quote || ''
    };
  });

  const pointsEarned = round1(rows.reduce((sum, row) => sum + (row.pointsEarned || 0), 0));
  const pointsAssessed = rows.reduce((sum, row) => sum + row.pointsAssessed, 0);
  const showScore = pointsAssessed >= MIN_POINTS_ASSESSED;
  const publicScore = showScore && pointsAssessed > 0
    ? Math.round((pointsEarned / pointsAssessed) * 100)
    : null;

  return {
    rows,
    pointsEarned,
    pointsAssessed,
    publicPoints: PUBLIC_POINTS,
    showScore,
    publicScore,
    coverageLabel: `based on ${pointsAssessed} of ${PUBLIC_POINTS} public points`
  };
}

function pickStrengthAndGap(rows) {
  const assessed = rows.filter((row) => row.grade !== null);
  if (!assessed.length) {
    return { strength: null, gap: null };
  }

  const strength = [...assessed].sort((a, b) => {
    const aRate = a.weight ? a.pointsEarned / a.weight : 0;
    const bRate = b.weight ? b.pointsEarned / b.weight : 0;
    if (bRate !== aRate) return bRate - aRate;
    return b.pointsEarned - a.pointsEarned;
  })[0];

  const withGain = assessed.filter((row) => (row.stillToGain || 0) > 0);
  const gap = withGain.length
    ? [...withGain].sort((a, b) => {
      if ((b.stillToGain || 0) !== (a.stillToGain || 0)) {
        return (b.stillToGain || 0) - (a.stillToGain || 0);
      }
      return b.weight - a.weight;
    })[0]
    : null;

  return { strength, gap };
}

/**
 * Hybrid first move.
 * Default: the first item with points to gain in the investment order (foundations, then clarity, then growth).
 * Exception: when a rival is clearly ahead (firm 0–1, rival 2–3) on an item with more points still to gain,
 * start there instead, because a buyer comparing the firms will see that gap first.
 * Visibility is never chosen ahead of a weak proposition (grade 0–1): promotion magnifies confusion.
 */
function firstMove(rows, flags = []) {
  const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
  let byOrder = null;
  for (const id of INVESTMENT_ORDER) {
    const row = byId[id];
    if (row && row.grade !== null && row.stillToGain > 0) {
      byOrder = row;
      break;
    }
  }
  if (!byOrder) return null;

  const propositionWeak = byId.proposition && byId.proposition.grade !== null && byId.proposition.grade <= 1;
  const flaggedIds = [...new Set(flags.map((flag) => flag.itemId))]
    .filter((id) => !(id === 'visibility' && propositionWeak));
  const rivalAhead = flaggedIds
    .map((id) => byId[id])
    .filter((row) => row && row.grade !== null && row.stillToGain > 0)
    .sort((a, b) => (b.stillToGain - a.stillToGain) || (INVESTMENT_ORDER.indexOf(a.id) - INVESTMENT_ORDER.indexOf(b.id)))[0];

  if (rivalAhead && rivalAhead.id !== byOrder.id && rivalAhead.stillToGain > byOrder.stillToGain) {
    const rivals = flags.filter((flag) => flag.itemId === rivalAhead.id).map((flag) => flag.rivalName);
    return { ...rivalAhead, moveReason: 'rival_ahead', rivalsAhead: rivals };
  }
  return { ...byOrder, moveReason: 'investment_order', rivalsAhead: [] };
}

function flagItems(firmRows, rivalSubjects) {
  const flags = [];
  for (const firmRow of firmRows) {
    if (firmRow.grade === null || firmRow.grade > 1) continue;
    for (const rival of rivalSubjects) {
      const rivalRow = rival.rows.find((row) => row.id === firmRow.id);
      if (rivalRow && rivalRow.grade !== null && rivalRow.grade >= 2) {
        flags.push({
          itemId: firmRow.id,
          itemName: firmRow.name,
          firmGrade: firmRow.grade,
          rivalName: rival.name,
          rivalGrade: rivalRow.grade
        });
      }
    }
  }
  return flags;
}

/**
 * Ranks the firm against rivals on the items assessed for every firm, so that an item
 * checked for one firm but not another (for example LinkedIn) cannot tilt the rank.
 */
function rankAgainstRivals(firmScore, rivalScores) {
  const subjects = [
    { name: 'firm', rows: firmScore.rows, showScore: firmScore.showScore },
    ...rivalScores.map((rival) => ({ name: rival.name, rows: rival.rows, showScore: rival.showScore }))
  ].filter((subject) => subject.showScore);

  const commonIds = ITEMS.map((item) => item.id).filter((id) => subjects.every((subject) => {
    const row = subject.rows.find((entry) => entry.id === id);
    return row && row.grade !== null;
  }));
  const commonPoints = commonIds.reduce((sum, id) => sum + ITEM_BY_ID[id].weight, 0);
  const basis = {
    items: commonIds.map((id) => ITEM_BY_ID[id].name),
    points: commonPoints,
    label: `Compared on ${commonIds.length} areas assessed for every firm (${commonPoints} of ${PUBLIC_POINTS} points)`
  };

  const table = subjects.map((subject) => {
    const earned = round1(commonIds.reduce((sum, id) => sum + (subject.rows.find((row) => row.id === id).pointsEarned || 0), 0));
    return {
      name: subject.name,
      comparableScore: commonPoints ? Math.round((earned / commonPoints) * 100) : null,
      comparableEarned: earned
    };
  });

  if (!firmScore.showScore || firmScore.publicScore === null || commonPoints < MIN_COMMON_POINTS_FOR_RANK || subjects.length < 2) {
    return { rank: null, of: table.length, table, basis };
  }

  const ordered = [...table].sort((a, b) => b.comparableScore - a.comparableScore);
  const firmComparable = ordered.find((entry) => entry.name === 'firm').comparableScore;
  const rank = ordered.filter((entry) => entry.comparableScore > firmComparable).length + 1;
  return { rank, of: ordered.length, table: ordered, basis };
}

/** Item-by-item grid of grades for the firm and each rival. */
function rivalGrid(firmRows, rivalSubjects) {
  return ITEMS.map((item) => {
    const firmRow = firmRows.find((row) => row.id === item.id);
    return {
      id: item.id,
      name: item.name,
      weight: item.weight,
      firm: firmRow ? firmRow.grade : null,
      rivals: rivalSubjects.map((rival) => {
        const row = rival.rows.find((entry) => entry.id === item.id);
        return { name: rival.name, grade: row ? row.grade : null };
      })
    };
  });
}

function calculateAssessment({ firmGrades, rivals }) {
  const firm = calculateSubject(firmGrades);
  const rivalResults = (rivals || []).map((rival) => ({
    id: rival.id,
    name: rival.name,
    ...calculateSubject(rival.grades || {})
  }));

  const { strength, gap } = pickStrengthAndGap(firm.rows);
  const flags = flagItems(firm.rows, rivalResults);
  const move = firstMove(firm.rows, flags);
  const ranking = rankAgainstRivals(firm, rivalResults);

  return {
    firm,
    rivals: rivalResults,
    strength,
    gap,
    firstMove: move,
    flags,
    ranking,
    grid: rivalGrid(firm.rows, rivalResults)
  };
}

function gradesFromList(list) {
  const grades = {};
  for (const item of ITEMS) {
    grades[item.id] = { status: 'unchecked', grade: null };
  }
  for (const row of list) {
    grades[row.item] = row;
  }
  return grades;
}

module.exports = {
  round1,
  itemPoints,
  stillToGain,
  calculateSubject,
  calculateAssessment,
  pickStrengthAndGap,
  firstMove,
  flagItems,
  rankAgainstRivals,
  rivalGrid,
  gradesFromList,
  ITEM_BY_ID
};
