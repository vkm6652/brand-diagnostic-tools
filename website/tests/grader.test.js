'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { collectSubject, pageFromText, buildEvidence } = require('../src/collector');
const { rulesGradeBundle, combinePasses, normaliseAiItems } = require('../src/grader');
const { matchSubjectsInResults } = require('../src/search');
const { SAMPLE_LINKEDIN } = require('../src/demo');

function liveLikeBundle(name, url, text, facts = { viewport: true, logo: true }) {
  const bundle = {
    name,
    website: url,
    reachable: true,
    pages: { home: pageFromText({ url, title: name, text }, facts) },
    combinedText: text,
    external: { checked: false, listings: [], news: [] },
    linkedin: { skipped: true },
    visibility: { checked: false }
  };
  bundle.evidence = buildEvidence(bundle);
  return bundle;
}

const THIS_YEAR = new Date().getFullYear();
const GENERIC = `Welcome to Shree Ganesh Engineering Pvt Ltd. Established in 1998. We are a leading manufacturer, supplier and exporter of quality industrial valves. Quality, service and trust. Our clients include reputed companies. Contact us: +91 98200 00000. Enquiry form. Copyright ${THIS_YEAR} Shree Ganesh Engineering Pvt Ltd. Testimonials: Excellent service - Ramesh Kumar.`;
const SPECIFIC = `Valvetech Engineers makes API 6D ball valves for refinery and pipeline EPC contractors. Unlike importers, we hold 6 weeks of stock in Vadodara. Case study: Reliance Jamnagar turnaround - delivered 340 valves in 11 days, 18% under budget. ISO 9001:2015 certified. Since 1987; 2004 new plant; 2019 API licence. FAQ: lead times, testing, payment terms. Contact form. Call +91 265 000 0000. © ${THIS_YEAR} Valvetech Engineers.`;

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

  it('grades a specific firm above a generic one on proof and proposition', () => {
    const generic = rulesGradeBundle(liveLikeBundle('Shree Ganesh Engineering Pvt Ltd', 'https://sge.example', GENERIC), 'Shree Ganesh Engineering Pvt Ltd');
    const specific = rulesGradeBundle(liveLikeBundle('Valvetech Engineers Pvt Ltd', 'https://valvetech.example', SPECIFIC), 'Valvetech Engineers Pvt Ltd');
    assert.equal(specific.proof.grade, 3);
    assert.equal(specific.proposition.grade, 3);
    assert.ok(generic.proof.grade <= 1, 'the firm\'s own "Pvt Ltd" name must not count as a named client');
    assert.equal(generic.proposition.grade, 1);
  });

  it('treats an unattributed testimonial as weak, and a named one with a role and recent date as stronger', () => {
    const unnamed = rulesGradeBundle(liveLikeBundle('A Co', 'https://a.example', GENERIC), 'A Co');
    assert.equal(unnamed.reputation.grade, 1);
    const named = rulesGradeBundle(liveLikeBundle('B Co', 'https://b.example', `B Co repairs pumps. "They returned the plant two days early and briefed our team every evening." — S. Rao, Maintenance Head, Godavari Fertilisers, March ${THIS_YEAR}.`), 'B Co');
    assert.equal(named.reputation.grade, 2);
  });

  it('judges website currency against the current year, not a fixed list of years', () => {
    const old = rulesGradeBundle(liveLikeBundle('C Co', 'https://c.example', `C Co provides maintenance services for manufacturers. Call +91 22 0000 0000. © ${THIS_YEAR - 4} C Co.`), 'C Co');
    assert.equal(old.website.grade, 1);
    assert.match(old.website.reason, /current date/);
  });
});

describe('AI grade combination', () => {
  const bundle = { evidence: [{ item: 'proof', extract: 'Clients: Tata Steel and JSW. ISO 9001 certified.' }] };
  const rules = Object.fromEntries(['proof', 'proposition', 'website', 'reputation', 'visibility', 'track_record', 'linkedin', 'name_logo']
    .map((id) => [id, id === 'proof' ? { status: 'provisional', grade: 2, quote: '' } : { status: 'unchecked', grade: null }]));

  it('rejects an AI grade whose quote is not in the evidence and sends the item to review', () => {
    const good = normaliseAiItems({ items: [{ id: 'proof', grade: 2, quote: 'Clients: Tata Steel and JSW', reason: 'Named clients.' }] }, bundle);
    const invented = normaliseAiItems({ items: [{ id: 'proof', grade: 3, quote: 'Case study: cut downtime by 40%', reason: 'Case study.' }] }, bundle);
    const combined = combinePasses(rules, good, invented);
    assert.equal(combined.proof.status, 'disputed');
    assert.equal(combined.proof.needsReview, true);
    assert.equal(combined.proof.grade, 2);
  });

  it('accepts two passes that agree and quote the evidence', () => {
    const pass = normaliseAiItems({ items: [{ id: 'proof', grade: 2, quote: 'ISO 9001 certified', reason: 'Certificate.' }] }, bundle);
    const combined = combinePasses(rules, pass, pass);
    assert.equal(combined.proof.status, 'agreed');
    assert.equal(combined.proof.needsReview, false);
  });
});

describe('buyer search matching', () => {
  it('finds each firm by host or name and records its page-1 position', () => {
    const results = [
      { position: 1, link: 'https://www.indiamart.com/x', title: 'Valves - IndiaMART' },
      { position: 2, link: 'https://www.valvetech.example/products', title: 'Ball valves' },
      { position: 3, link: 'https://other.example', title: 'Deccan Turnaround Crew | Shutdowns' }
    ];
    const positions = matchSubjectsInResults(results, [
      { key: 'firm', name: 'Valvetech Engineers', website: 'https://valvetech.example' },
      { key: 'r1', name: 'Deccan Turnaround Crew Pvt Ltd', website: 'https://deccan.example' },
      { key: 'r2', name: 'Konkan Site Services', website: 'https://konkan.example' }
    ]);
    assert.deepEqual(positions, { firm: 2, r1: 3, r2: null });
  });

  it('tells apart firms whose sites share a host but live under different paths', () => {
    const results = [
      { position: 1, link: 'https://host.example/deccan/about', title: 'About' },
      { position: 4, link: 'https://host.example/narmada', title: 'Home' }
    ];
    const positions = matchSubjectsInResults(results, [
      { key: 'firm', name: 'Narmada Plant Services', website: 'https://host.example/narmada' },
      { key: 'r1', name: 'Deccan Turnaround Crew', website: 'https://host.example/deccan' }
    ]);
    assert.deepEqual(positions, { firm: 4, r1: 1 });
  });
});
