'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { collectSubject } = require('../src/collector');
const { rulesGradeBundle } = require('../src/grader');
const { SAMPLE_LINKEDIN } = require('../src/demo');

describe('rules grader', () => {
  it('grades the sample services firm from collected evidence', async () => {
    const bundle = await collectSubject({
      name: 'Narmada Plant Services',
      website: 'https://demo.brand-diagnostic.local/narmada-plant-services',
      sector: 'Industrial maintenance services',
      linkedin: {
        skipped: false,
        company: SAMPLE_LINKEDIN.company,
        leadership: SAMPLE_LINKEDIN.leadership,
        url: 'https://www.linkedin.com/company/narmada-plant-services-sample'
      },
      isRival: false
    });
    const grades = rulesGradeBundle(bundle, 'Narmada Plant Services');
    assert.equal(grades.visibility.status, 'unchecked');
    assert.ok(grades.proof.grade >= 2);
    assert.ok(grades.proposition.grade >= 2);
    assert.ok(grades.website.grade >= 2);
    assert.equal(grades.proposition.reason.includes('does not depend on the chosen rivals'), true);
  });

  it('marks LinkedIn unchecked when the founder skips the paste', async () => {
    const bundle = await collectSubject({
      name: 'Narmada Plant Services',
      website: 'https://demo.brand-diagnostic.local/narmada-plant-services',
      sector: 'Industrial maintenance services',
      linkedin: { skipped: true, company: '', leadership: '', url: '' },
      isRival: false
    });
    const grades = rulesGradeBundle(bundle, 'Narmada Plant Services');
    assert.equal(grades.linkedin.status, 'unchecked');
    assert.equal(grades.linkedin.grade, null);
  });
});
