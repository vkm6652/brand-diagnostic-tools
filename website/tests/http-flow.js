'use strict';

const base = 'http://127.0.0.1:3000';

async function j(path, opt) {
  const response = await fetch(base + path, {
    headers: { 'Content-Type': 'application/json' },
    ...opt
  });
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: response.status, data };
}

async function waitFor(id) {
  let state;
  for (let i = 0; i < 40; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    state = (await j(`/api/assessments/${id}`)).data;
    if (['scored', 'failed', 'unlocked'].includes(state.assessment.status)) break;
  }
  return state;
}

(async () => {
  const health = await j('/api/health');
  const meta = await j('/api/meta');
  const home = await fetch(`${base}/`);
  const later = await fetch(`${base}/later`);
  const reviewPage = await fetch(`${base}/review`);
  const missing = await j('/api/assessments/does-not-exist');
  const badStart = await j('/api/start', { method: 'POST', body: JSON.stringify({ name: 'X' }) });
  console.log(JSON.stringify({
    health: health.data,
    demoCount: meta.data.demoFirms.length,
    home: home.status,
    later: later.status,
    review: reviewPage.status,
    missing: missing.status,
    badStart: badStart.status,
    payments: meta.data.payments.mode,
    ai: meta.data.ai,
    search: meta.data.search
  }, null, 2));

  const start = await j('/api/start', { method: 'POST', body: JSON.stringify({ demoKey: 'narmada' }) });
  const id = start.data.assessment.id;
  const confirm = await j(`/api/assessments/${id}/confirm`, {
    method: 'POST',
    body: JSON.stringify({
      name: 'Narmada Plant Services',
      sector: 'Industrial maintenance services',
      businessType: 'services',
      linkedinCompanyText: start.data.sampleLinkedin.company,
      linkedinLeadershipText: start.data.sampleLinkedin.leadership,
      skipLinkedin: false
    })
  });
  const rivals = confirm.data.rivals.map((rival) => ({ name: rival.name, website: rival.website }));
  await j(`/api/assessments/${id}/rivals`, { method: 'POST', body: JSON.stringify({ rivals }) });
  await j(`/api/assessments/${id}/score`, { method: 'POST', body: '{}' });
  const state = await waitFor(id);
  console.log('NARMADA', JSON.stringify({
    status: state.assessment.status,
    error: state.assessment.error,
    score: state.score && state.score.free && {
      show: state.score.free.showScore,
      publicScore: state.score.free.publicScore,
      earned: state.score.free.pointsEarned,
      assessed: state.score.free.pointsAssessed,
      rank: state.score.free.rank,
      flags: state.score.free.flags.length,
      label: state.score.free.label,
      firstMove: state.score.free.firstMove,
      gradeLabel: state.score.free.gradeLabel,
      rows: state.score.free.rows.map((row) => ({ id: row.id, grade: row.grade, status: row.status, pts: row.pointsEarned }))
    }
  }, null, 2));

  const noContact = await j(`/api/assessments/${id}/unlock-test`, { method: 'POST', body: '{}' });
  await j(`/api/assessments/${id}/contact`, {
    method: 'POST',
    body: JSON.stringify({ contactName: 'Test Promoter', email: 'promoter@example.com', phone: '9999999999' })
  });
  const unlocked = await j(`/api/assessments/${id}/unlock-test`, { method: 'POST', body: '{}' });
  const pdf = await fetch(`${base}/api/assessments/${id}/report.pdf`);
  console.log('UNLOCK', JSON.stringify({
    noContact: noContact.status,
    unlocked: unlocked.data.assessment.unlocked,
    report: Boolean(unlocked.data.score && unlocked.data.score.report),
    parts: unlocked.data.score && unlocked.data.score.report && Object.keys(unlocked.data.score.report.parts),
    pdf: pdf.status,
    pdfType: pdf.headers.get('content-type')
  }, null, 2));

  const thin = await j('/api/start', { method: 'POST', body: JSON.stringify({ demoKey: 'thin' }) });
  const tid = thin.data.assessment.id;
  await j(`/api/assessments/${tid}/confirm`, {
    method: 'POST',
    body: JSON.stringify({ name: 'Sample Thin Presence Co', sector: 'B2B services', businessType: 'services', skipLinkedin: true })
  });
  const tstate1 = (await j(`/api/assessments/${tid}`)).data;
  await j(`/api/assessments/${tid}/rivals`, {
    method: 'POST',
    body: JSON.stringify({ rivals: tstate1.rivals.map((rival) => ({ name: rival.name, website: rival.website })) })
  });
  await j(`/api/assessments/${tid}/score`, { method: 'POST', body: '{}' });
  const tstate = await waitFor(tid);
  console.log('THIN', JSON.stringify({
    status: tstate.assessment.status,
    show: tstate.score.free.showScore,
    assessed: tstate.score.free.pointsAssessed,
    publicScore: tstate.score.free.publicScore
  }, null, 2));

  const live = await j('/api/start', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Example Domain',
      website: 'https://example.com',
      linkedin: 'https://www.linkedin.com/company/example'
    })
  });
  const lid = live.data.assessment.id;
  await j(`/api/assessments/${lid}/confirm`, {
    method: 'POST',
    body: JSON.stringify({ name: 'Example Domain', sector: 'B2B services', businessType: 'services', skipLinkedin: true })
  });
  const l1 = (await j(`/api/assessments/${lid}`)).data;
  await j(`/api/assessments/${lid}/rivals`, {
    method: 'POST',
    body: JSON.stringify({ rivals: l1.rivals.map((rival) => ({ name: rival.name, website: rival.website })) })
  });
  await j(`/api/assessments/${lid}/score`, { method: 'POST', body: '{}' });
  const lstate = await waitFor(lid);
  console.log('LIVE', JSON.stringify({
    status: lstate.assessment.status,
    error: lstate.assessment.error,
    show: lstate.score && lstate.score.free.showScore,
    assessed: lstate.score && lstate.score.free.pointsAssessed,
    rows: lstate.score && lstate.score.free.rows.map((row) => ({ id: row.id, grade: row.grade, status: row.status }))
  }, null, 2));

  const reviewApi = await j('/api/review');
  console.log('REVIEW', reviewApi.status, reviewApi.data.assessments.length);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
