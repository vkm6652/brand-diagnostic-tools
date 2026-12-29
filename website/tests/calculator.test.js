'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateSubject,
  calculateAssessment,
  firstMove,
  itemPoints,
  pickStrengthAndGap
} = require('../src/calculator');

function graded(map) {
  const grades = {};
  for (const [item, grade] of Object.entries(map)) {
    grades[item] = { grade, status: 'graded' };
  }
  return grades;
}

describe('calculator', () => {
  it('matches the docket worked example: 20.7 of 40 and a public score of 52', () => {
    const result = calculateSubject(graded({
      proposition: 1,
      reputation: 1,
      visibility: 1,
      linkedin: 1,
      proof: 2,
      website: 2,
      track_record: 2,
      name_logo: 3
    }));

    assert.equal(result.pointsEarned, 20.7);
    assert.equal(result.pointsAssessed, 40);
    assert.equal(result.publicScore, 52);
    assert.equal(result.showScore, true);

    const byId = Object.fromEntries(result.rows.map((row) => [row.id, row]));
    assert.equal(byId.proposition.pointsEarned, 2.0);
    assert.equal(byId.reputation.pointsEarned, 1.7);
    assert.equal(byId.visibility.pointsEarned, 1.7);
    assert.equal(byId.linkedin.pointsEarned, 1.3);
    assert.equal(byId.proof.pointsEarned, 4.7);
    assert.equal(byId.website.pointsEarned, 4.0);
    assert.equal(byId.track_record.pointsEarned, 3.3);
    assert.equal(byId.name_logo.pointsEarned, 2.0);
  });

  it('rounds item points half-up to 1 decimal', () => {
    assert.equal(itemPoints(5, 1), 1.7);
    assert.equal(itemPoints(4, 1), 1.3);
    assert.equal(itemPoints(7, 2), 4.7);
    assert.equal(itemPoints(5, 2), 3.3);
  });

  it('leaves blocked or unchecked items out of the calculation', () => {
    const result = calculateSubject({
      ...graded({
        proposition: 1,
        reputation: 1,
        linkedin: 1,
        proof: 2,
        website: 2,
        track_record: 2,
        name_logo: 3
      }),
      visibility: { status: 'unchecked', grade: null }
    });

    assert.equal(result.pointsAssessed, 35);
    assert.equal(result.pointsEarned, 19.0);
    assert.equal(result.showScore, true);
    assert.equal(result.publicScore, 54);
  });

  it('shows first steps instead of a score below 30 of 40 points assessed', () => {
    const result = calculateSubject({
      proof: { grade: 2, status: 'graded' },
      website: { grade: 2, status: 'graded' },
      proposition: { grade: 1, status: 'graded' },
      reputation: { status: 'unchecked', grade: null },
      visibility: { status: 'unchecked', grade: null },
      track_record: { status: 'blocked', grade: null },
      linkedin: { status: 'unchecked', grade: null },
      name_logo: { status: 'unchecked', grade: null }
    });

    assert.equal(result.pointsAssessed, 19);
    assert.equal(result.showScore, false);
    assert.equal(result.publicScore, null);
  });

  it('treats absent evidence as grade 0, which stays in the calculation', () => {
    const result = calculateSubject(graded({
      proposition: 0,
      reputation: 0,
      visibility: 0,
      linkedin: 0,
      proof: 0,
      website: 0,
      track_record: 0,
      name_logo: 0
    }));

    assert.equal(result.pointsAssessed, 40);
    assert.equal(result.pointsEarned, 0);
    assert.equal(result.publicScore, 0);
    assert.equal(result.showScore, true);
  });

  it('does not call a full-marks item a gap', () => {
    const result = calculateSubject(graded({
      proposition: 3,
      reputation: 3,
      visibility: 3,
      linkedin: 3,
      proof: 3,
      website: 3,
      track_record: 3,
      name_logo: 3
    }));
    const { gap } = pickStrengthAndGap(result.rows);
    assert.equal(gap, null);
    assert.equal(firstMove(result.rows), null);
  });

  it('uses investment order for the first move, and still reports points to gain', () => {
    const result = calculateSubject(graded({
      proposition: 1,
      reputation: 1,
      visibility: 1,
      linkedin: 1,
      proof: 2,
      website: 2,
      track_record: 2,
      name_logo: 3
    }));

    const move = firstMove(result.rows);
    assert.equal(move.id, 'website');
    assert.equal(move.stillToGain, 2.0);
    const proposition = result.rows.find((row) => row.id === 'proposition');
    assert.equal(proposition.stillToGain, 4.0);
  });

  it('flags an item when the firm scores 0-1 and a rival scores 2-3', () => {
    const firmGrades = graded({
      proposition: 1,
      reputation: 1,
      visibility: 1,
      linkedin: 1,
      proof: 2,
      website: 2,
      track_record: 2,
      name_logo: 3
    });
    const rivalGrades = graded({
      proposition: 3,
      reputation: 2,
      visibility: 2,
      linkedin: 2,
      proof: 2,
      website: 2,
      track_record: 2,
      name_logo: 3
    });

    const result = calculateAssessment({
      firmGrades,
      rivals: [{ id: 'r1', name: 'Rival A', grades: rivalGrades }]
    });

    const flagged = result.flags.map((flag) => flag.itemId).sort();
    assert.deepEqual(flagged, ['linkedin', 'proposition', 'reputation', 'visibility']);
    assert.equal(result.ranking.rank, 2);
  });

  it('starts where a rival is clearly ahead when that gap is bigger than the foundation gap', () => {
    const firmGrades = graded({
      proposition: 2, reputation: 2, visibility: 2, linkedin: 2,
      proof: 0, website: 2, track_record: 2, name_logo: 3
    });
    const rivalGrades = graded({
      proposition: 2, reputation: 2, visibility: 2, linkedin: 2,
      proof: 3, website: 2, track_record: 2, name_logo: 3
    });
    const result = calculateAssessment({ firmGrades, rivals: [{ id: 'r1', name: 'Rival A', grades: rivalGrades }] });
    assert.equal(result.firstMove.id, 'proof');
    assert.equal(result.firstMove.moveReason, 'rival_ahead');
    assert.deepEqual(result.firstMove.rivalsAhead, ['Rival A']);
  });

  it('never starts with visibility while the proposition is weak, even if a rival is ahead on it', () => {
    const firmGrades = graded({
      proposition: 1, reputation: 2, visibility: 0, linkedin: 3,
      proof: 2, website: 3, track_record: 2, name_logo: 3
    });
    const rivalGrades = graded({
      proposition: 1, reputation: 2, visibility: 3, linkedin: 3,
      proof: 2, website: 3, track_record: 2, name_logo: 3
    });
    const result = calculateAssessment({ firmGrades, rivals: [{ id: 'r1', name: 'Rival A', grades: rivalGrades }] });
    assert.equal(result.firstMove.id, 'proposition');
    assert.equal(result.firstMove.moveReason, 'investment_order');
  });

  it('ranks only on items checked for every firm, so an unchecked rival LinkedIn cannot tilt the rank', () => {
    const firmGrades = graded({
      proposition: 2, reputation: 2, visibility: 2, linkedin: 0,
      proof: 2, website: 2, track_record: 2, name_logo: 2
    });
    const rivalGrades = {
      ...graded({ proposition: 2, reputation: 2, visibility: 2, proof: 2, website: 2, track_record: 2, name_logo: 2 }),
      linkedin: { status: 'unchecked', grade: null }
    };
    const result = calculateAssessment({ firmGrades, rivals: [{ id: 'r1', name: 'Rival A', grades: rivalGrades }] });
    assert.ok(result.firm.publicScore < result.rivals[0].publicScore);
    assert.equal(result.ranking.rank, 1);
    assert.equal(result.ranking.basis.points, 36);
    assert.equal(result.ranking.basis.items.includes('LinkedIn'), false);
  });
});
