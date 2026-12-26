'use strict';

const {
  ITEMS,
  ITEM_BY_ID,
  PUBLIC_POINTS,
  MIN_POINTS_ASSESSED,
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
      reason: entry.reason || ''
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

function firstMove(rows) {
  const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
  for (const id of INVESTMENT_ORDER) {
    const row = byId[id];
    if (row && row.grade !== null && row.stillToGain > 0) {
      return row;
    }
  }
  return null;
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

function rankAgainstRivals(firmScore, rivalScores) {
  const scored = [
    { name: 'firm', score: firmScore.publicScore, showScore: firmScore.showScore },
    ...rivalScores.map((rival) => ({
      name: rival.name,
      score: rival.publicScore,
      showScore: rival.showScore
    }))
  ].filter((entry) => entry.showScore && entry.score !== null);

  if (!firmScore.showScore || firmScore.publicScore === null) {
    return { rank: null, of: scored.length, table: scored };
  }

  const ordered = [...scored].sort((a, b) => b.score - a.score);
  const rank = ordered.findIndex((entry) => entry.name === 'firm') + 1;
  return { rank, of: ordered.length, table: ordered };
}

function calculateAssessment({ firmGrades, rivals }) {
  const firm = calculateSubject(firmGrades);
  const rivalResults = (rivals || []).map((rival) => ({
    id: rival.id,
    name: rival.name,
    ...calculateSubject(rival.grades || {})
  }));

  const { strength, gap } = pickStrengthAndGap(firm.rows);
  const move = firstMove(firm.rows);
  const flags = flagItems(firm.rows, rivalResults);
  const ranking = rankAgainstRivals(firm, rivalResults);

  return {
    firm,
    rivals: rivalResults,
    strength,
    gap,
    firstMove: move,
    flags,
    ranking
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
  gradesFromList,
  ITEM_BY_ID
};
