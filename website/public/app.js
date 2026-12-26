'use strict';

const app = document.getElementById('app');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function api(path, options) {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'Something went wrong. Please try again.');
  }
  return data;
}

function showError(message) {
  const box = document.getElementById('error');
  if (box) box.innerHTML = `<p class="error">${escapeHtml(message)}</p>`;
}

function pathParts() {
  return location.pathname.split('/').filter(Boolean);
}

async function render() {
  const parts = pathParts();
  try {
    if (parts[0] === 'later') return await renderLater();
    if (parts[0] === 'review' && parts[1]) return await renderReviewDetail(parts[1]);
    if (parts[0] === 'review') return await renderReviewList();
    if (parts[0] === 'a' && parts[1]) return await renderAssessment(parts[1]);
    return await renderStart();
  } catch (error) {
    app.innerHTML = `<div class="card"><p class="error">${escapeHtml(error.message)}</p><p><a href="/">Back to start</a></p></div>`;
  }
}

async function renderStart() {
  const meta = await api('/api/meta');
  app.innerHTML = `
    <section class="hero">
      <div class="hero-copy">
        <h1>See how your firm looks in public</h1>
        <p>Enter the firm name, website and LinkedIn page. We check public evidence, compare you with three rivals, and give a free Public Brand Score.</p>
        <a class="button" href="#start-form">Get started</a>
      </div>
      <div class="hero-art" aria-hidden="true"></div>
    </section>
    <section class="split">
      <div class="panel dark">
        <h2>Start the check</h2>
        <p>A buyer will look you up before they call. This first step asks only for the public details they would use.</p>
        <p class="muted">We do not scrape LinkedIn. After you confirm the firm, we will ask you to paste the company page and leadership text, or you may skip and leave LinkedIn unchecked.</p>
      </div>
      <div class="panel light">
        <form id="start-form">
          <label for="name">Firm name</label>
          <input id="name" name="name" required autocomplete="organization">
          <label for="website">Website URL</label>
          <input id="website" name="website" required placeholder="https://">
          <label for="linkedin">LinkedIn URL</label>
          <input id="linkedin" name="linkedin" required placeholder="https://www.linkedin.com/company/...">
          <div id="error"></div>
          <button type="submit">Continue</button>
        </form>
      </div>
    </section>
    <section class="split">
      <div class="panel light">
        <h2>What will be checked</h2>
        <p>Eight public items, worth 40 points. The free result is a Public Brand Score, with one strength, one gap, and a rank against three rivals.</p>
        <p>If you enter a real website, the tool will try to read the public pages. Some sites block automated reading. If a source is blocked, that item is left out of the score.</p>
      </div>
      <div class="panel dark">
        <ul class="check-list">${meta.checks.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
      </div>
    </section>
    <section class="card">
      <h2>Try a sample firm</h2>
      <p>These sample firms use stored public evidence, so you can walk through every step without depending on a live website.</p>
      <div class="sample-grid">
        ${meta.demoFirms.map((firm) => `
          <div class="sample">
            <strong>${escapeHtml(firm.name)}</strong>
            <p class="muted">${escapeHtml(firm.summary)}</p>
            <button type="button" data-demo="${escapeHtml(firm.key)}">Start sample</button>
          </div>
        `).join('')}
      </div>
    </section>
  `;

  document.getElementById('start-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    try {
      const state = await api('/api/start', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name.value,
          website: form.website.value,
          linkedin: form.linkedin.value
        })
      });
      location.href = `/a/${state.assessment.id}`;
    } catch (error) {
      showError(error.message);
    }
  });

  app.querySelectorAll('[data-demo]').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        const state = await api('/api/start', {
          method: 'POST',
          body: JSON.stringify({ demoKey: button.getAttribute('data-demo') })
        });
        location.href = `/a/${state.assessment.id}`;
      } catch (error) {
        showError(error.message);
      }
    });
  });
}

function stepNav(status) {
  const steps = [
    ['started', '1 Start'],
    ['confirmed', '2 Confirm'],
    ['rivals_set', '3 Compare'],
    ['scored', '4 Score'],
    ['unlocked', '5 Unlock']
  ];
  const current = {
    started: 'confirmed',
    confirmed: 'rivals_set',
    rivals_set: 'scored',
    collecting: 'scored',
    grading: 'scored',
    calculating: 'scored',
    failed: 'scored',
    scored: 'scored',
    unlocked: 'unlocked'
  }[status] || status;
  return `<div class="steps">${steps.map(([key, label]) => `<span class="${current === key ? 'now' : ''}">${label}</span>`).join('')}</div>`;
}

async function renderAssessment(id) {
  const state = await api(`/api/assessments/${id}`);
  const status = state.assessment.status;
  if (status === 'started') return renderConfirm(state);
  if (status === 'confirmed') return renderCompare(state);
  if (['rivals_set', 'collecting', 'grading', 'calculating', 'failed'].includes(status)) {
    return renderProgress(state);
  }
  if (status === 'scored' && !state.assessment.unlocked) return renderScore(state);
  if (state.assessment.unlocked || status === 'unlocked') return renderReport(state);
  return renderConfirm(state);
}

function renderConfirm(state) {
  const firm = state.firm;
  app.innerHTML = `
    <div class="card">
      ${stepNav(state.assessment.status)}
      <h1>Confirm the firm</h1>
      <p>Please check that this is the right company, sector and business type.</p>
      <form id="confirm-form">
        <label for="name">Firm name</label>
        <input id="name" value="${escapeHtml(firm.name)}" required>
        <label for="sector">Sector</label>
        <input id="sector" value="${escapeHtml(firm.sector || '')}" placeholder="For example: industrial maintenance services" required>
        <label for="businessType">Business type</label>
        <select id="businessType">
          <option value="services" ${firm.business_type !== 'trading' ? 'selected' : ''}>Services (this first version)</option>
          <option value="trading" ${firm.business_type === 'trading' ? 'selected' : ''}>Trading (later type; scoring still uses the published public weights)</option>
        </select>
        <h2>LinkedIn text</h2>
        <p>We do not scrape LinkedIn, because automated reading may breach its terms. Please paste the company page text and a short note on leadership profiles. If you skip, LinkedIn stays unchecked and is left out of the score.</p>
        ${state.sampleLinkedin ? '<button type="button" class="secondary" id="fill-linkedin">Use sample LinkedIn text</button>' : ''}
        <label for="company">Company page text</label>
        <textarea id="company"></textarea>
        <label for="leaders">Leadership text</label>
        <textarea id="leaders"></textarea>
        <label class="check"><input type="checkbox" id="skip"> Skip LinkedIn and leave it unchecked</label>
        <div id="error"></div>
        <button type="submit">Confirm and suggest rivals</button>
      </form>
    </div>
  `;

  const fill = document.getElementById('fill-linkedin');
  if (fill) {
    fill.addEventListener('click', () => {
      document.getElementById('company').value = state.sampleLinkedin.company;
      document.getElementById('leaders').value = state.sampleLinkedin.leadership;
    });
  }

  document.getElementById('confirm-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await api(`/api/assessments/${state.assessment.id}/confirm`, {
        method: 'POST',
        body: JSON.stringify({
          name: document.getElementById('name').value,
          sector: document.getElementById('sector').value,
          businessType: document.getElementById('businessType').value,
          linkedinCompanyText: document.getElementById('company').value,
          linkedinLeadershipText: document.getElementById('leaders').value,
          skipLinkedin: document.getElementById('skip').checked
        })
      });
      render();
    } catch (error) {
      showError(error.message);
    }
  });
}

function renderCompare(state) {
  const rivals = state.rivals.length ? state.rivals : [{}, {}, {}];
  app.innerHTML = `
    <div class="card">
      ${stepNav(state.assessment.status)}
      <h1>Confirm three rivals</h1>
      <p>These names are starting suggestions. Please edit them if they are not the firms a buyer would compare you with. Scoring starts only after you accept the list.</p>
      <form id="rival-form">
        ${[0, 1, 2].map((index) => `
          <h2>Rival ${index + 1}</h2>
          <label>Name</label>
          <input name="name${index}" value="${escapeHtml(rivals[index] && rivals[index].name || '')}" required>
          <label>Website</label>
          <input name="site${index}" value="${escapeHtml(rivals[index] && rivals[index].website || '')}" placeholder="https://">
        `).join('')}
        <div id="error"></div>
        <button type="submit">Accept rivals and collect evidence</button>
      </form>
    </div>
  `;

  document.getElementById('rival-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    const rivalsPayload = [0, 1, 2].map((index) => ({
      name: form[`name${index}`].value,
      website: form[`site${index}`].value
    }));
    try {
      await api(`/api/assessments/${state.assessment.id}/rivals`, {
        method: 'POST',
        body: JSON.stringify({ rivals: rivalsPayload })
      });
      await api(`/api/assessments/${state.assessment.id}/score`, { method: 'POST', body: '{}' });
      render();
    } catch (error) {
      showError(error.message);
    }
  });
}

async function renderProgress(state) {
  app.innerHTML = `
    <div class="card">
      ${stepNav(state.assessment.status)}
      <h1>Checking public evidence</h1>
      <p>${escapeHtml(state.assessment.progressMessage || 'Working…')}</p>
      <div class="progress"><span style="width:${Number(state.assessment.progress) || 0}%"></span></div>
      <p class="muted">This can take a few minutes. You can leave this page open. We will not hold the browser request for the whole job.</p>
      ${state.assessment.status === 'failed' ? `<p class="error">${escapeHtml(state.assessment.error || 'The check failed.')}</p><button id="retry">Try again</button>` : ''}
    </div>
  `;
  const retry = document.getElementById('retry');
  if (retry) {
    retry.addEventListener('click', async () => {
      await api(`/api/assessments/${state.assessment.id}/score`, { method: 'POST', body: '{}' });
      render();
    });
  }
  if (state.assessment.status !== 'failed') {
    setTimeout(async () => {
      const next = await api(`/api/assessments/${state.assessment.id}`);
      if (['scored', 'unlocked', 'failed'].includes(next.assessment.status)) render();
      else renderProgress(next);
    }, 1200);
  }
}

function scoreTable(rows) {
  return `
    <table>
      <thead><tr><th>Item</th><th>Grade</th><th>Points</th><th>Still to gain</th></tr></thead>
      <tbody>
        ${rows.map((row) => `
          <tr>
            <td>${escapeHtml(row.name)}</td>
            <td>${row.grade === null ? escapeHtml(row.status) : `${row.grade} / 3`}</td>
            <td>${row.pointsEarned === null ? '—' : `${row.pointsEarned} / ${row.weight}`}</td>
            <td>${row.stillToGain === null ? '—' : row.stillToGain}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function renderScore(state) {
  const free = state.score && state.score.free;
  if (!free) {
    app.innerHTML = `<div class="card"><p class="error">The score is not ready yet.</p></div>`;
    return;
  }
  app.innerHTML = `
    <div class="card">
      ${stepNav(state.assessment.status)}
      <p class="pill">${escapeHtml(free.label)}</p>
      <h1>${escapeHtml(state.firm.name)}</h1>
      ${free.showScore
        ? `<p class="score">${free.publicScore}</p><p>Public Brand Score</p>`
        : `<p class="warn"><strong>Not enough public evidence for a score.</strong> Only ${free.pointsAssessed} of 40 public points could be assessed. Below 30, we show first steps instead of a score.</p>`}
      <p>Points earned / points assessed: <strong>${free.pointsEarned} / ${free.pointsAssessed}</strong></p>
      <p class="muted">${escapeHtml(free.coverageLabel)}. ${escapeHtml(free.gradeLabel || '')}</p>
      <p>${escapeHtml(free.strength)}</p>
      <p>${escapeHtml(free.gap)}</p>
      <p>${escapeHtml(free.firstMove)}</p>
      <p>Rank against rivals: <strong>${free.rank || '—'} of ${free.rankOf || '—'}</strong></p>
      ${free.flags.length ? `<h2>Where a rival is ahead</h2><ul>${free.flags.map((flag) => `<li>${escapeHtml(flag.itemName)}: you ${flag.firmGrade}, ${escapeHtml(flag.rivalName)} ${flag.rivalGrade}</li>`).join('')}</ul>` : ''}
      <h2>Public items</h2>
      ${scoreTable(free.rows)}
      <h2>Rivals</h2>
      <ul>${free.rivals.map((rival) => `<li>${escapeHtml(rival.name)}: ${rival.showScore ? rival.publicScore : 'not enough evidence'} (${rival.pointsEarned} / ${rival.pointsAssessed})</li>`).join('')}</ul>
    </div>
    <div class="card">
      <h2>Unlock the full public-evidence report</h2>
      <p>The free score shows where you stand. The report explains the gaps, why they matter, where to start, and a 90-day outline.</p>
      <form id="contact-form">
        <label for="contactName">Your name</label>
        <input id="contactName" required>
        <label for="email">Email</label>
        <input id="email" type="email" required>
        <label for="phone">Phone</label>
        <input id="phone">
        <div id="error"></div>
        <button type="submit">Save contact details</button>
      </form>
      <div id="pay-box"></div>
    </div>
  `;

  document.getElementById('contact-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await api(`/api/assessments/${state.assessment.id}/contact`, {
        method: 'POST',
        body: JSON.stringify({
          contactName: document.getElementById('contactName').value,
          email: document.getElementById('email').value,
          phone: document.getElementById('phone').value
        })
      });
      const meta = await api('/api/meta');
      document.getElementById('pay-box').innerHTML = `
        <h3>Payment</h3>
        <p>${escapeHtml(meta.payments.message)}</p>
        <button type="button" id="test-unlock">Test unlock (no live payment)</button>
      `;
      document.getElementById('test-unlock').addEventListener('click', async () => {
        try {
          await api(`/api/assessments/${state.assessment.id}/unlock-test`, { method: 'POST', body: '{}' });
          render();
        } catch (error) {
          showError(error.message);
        }
      });
    } catch (error) {
      showError(error.message);
    }
  });
}

function renderReport(state) {
  const report = state.score && state.score.report;
  const free = state.score && state.score.free;
  if (!report) {
    app.innerHTML = `<div class="card"><p>The report is being prepared.</p></div>`;
    setTimeout(render, 800);
    return;
  }
  const parts = report.parts;
  app.innerHTML = `
    <div class="card">
      ${stepNav('unlocked')}
      <p class="pill">${escapeHtml(report.label)}</p>
      <h1>Public-evidence report</h1>
      <p>${escapeHtml(state.firm.name)}</p>
      ${report.showScore ? `<p class="score">${report.publicScore}</p>` : '<p class="warn">Not enough public evidence for a score.</p>'}
      <p>Points earned / points assessed: <strong>${report.pointsEarned} / ${report.pointsAssessed}</strong></p>
      <p><a class="button" href="/api/assessments/${state.assessment.id}/report.pdf">Download PDF</a></p>
    </div>
    <div class="card">
      <h2>${escapeHtml(parts.whereYouStand.title)}</h2>
      <p>${escapeHtml(parts.whereYouStand.body)}</p>
      ${parts.whereYouStand.unchecked.length ? `<p>Could not check: ${parts.whereYouStand.unchecked.map(escapeHtml).join(', ')}</p>` : ''}
    </div>
    <div class="card">
      <h2>${escapeHtml(parts.gaps.title)}</h2>
      ${parts.gaps.items.length
        ? `<ul>${parts.gaps.items.map((item) => `<li><strong>${escapeHtml(item.name)}</strong> (${item.stillToGain} points still to gain). ${escapeHtml(item.why)}</li>`).join('')}</ul>`
        : '<p>The assessed public items have no points left to gain. Keep the evidence current.</p>'}
    </div>
    <div class="card">
      <h2>${escapeHtml(parts.whyInvest.title)}</h2>
      ${parts.whyInvest.items.length
        ? parts.whyInvest.items.map((item) => `<p><strong>${escapeHtml(item.name)}</strong>, grade ${item.grade}. ${escapeHtml(item.why)} Evidence: ${escapeHtml(item.evidence)}</p>`).join('')
        : '<p>There is no remaining public gap to explain from this check.</p>'}
    </div>
    <div class="card">
      <h2>${escapeHtml(parts.whereToStart.title)}</h2>
      <p>${escapeHtml(parts.whereToStart.firstMove)}</p>
      ${parts.whereToStart.plan.length
        ? `<ol>${parts.whereToStart.plan.map((step) => `<li><strong>${escapeHtml(step.place)}</strong>: ${escapeHtml(step.item)} — ${escapeHtml(step.firstStep)} (${escapeHtml(step.label)})</li>`).join('')}</ol>`
        : '<p>No 90-day actions are open on the items that could be assessed.</p>'}
    </div>
    <div class="card">
      <h2>${escapeHtml(parts.howToInvest.title)}</h2>
      <ul>${parts.howToInvest.items.map((item) => `<li>${escapeHtml(item.item)}: ${escapeHtml(item.label)}. ${escapeHtml(item.firstStep)}</li>`).join('')}</ul>
      <p>${escapeHtml(parts.howToInvest.note)}</p>
    </div>
    <div class="card later">
      <h2>Later stages</h2>
      <ul>${report.laterStages.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>
    </div>
  `;
}

function renderLater() {
  app.innerHTML = `
    <div class="card later">
      <h1>Later stages</h1>
      <p>This version covers stages 1 to 5 only.</p>
      <ul>
        <li><strong>Stage 6, Verify.</strong> Optional customer survey and a Verified Brand Score. Not built yet.</li>
        <li><strong>Stage 7, Act.</strong> Fuller 90-day plan with owners. A short outline already appears inside the paid public-evidence report.</li>
        <li><strong>Stage 8, Continue.</strong> Consultation booking, with the fee credited against services. Not built yet.</li>
      </ul>
      <p><a href="/">Back to start</a></p>
    </div>
  `;
}

async function renderReviewList() {
  const data = await api('/api/review');
  if (!data.assessments.length) {
    app.innerHTML = `<div class="card"><h1>Internal review</h1><p>No assessments yet.</p><p><a href="/">Back to start</a></p></div>`;
    return;
  }
  app.innerHTML = `
    <div class="card">
      <h1>Internal review</h1>
      <p>Provisional and disputed grades are listed here. A person can set the final grade.</p>
      <table>
        <thead><tr><th>Firm</th><th>Status</th><th>Score</th><th>Needs review</th></tr></thead>
        <tbody>
          ${data.assessments.map((row) => `
            <tr>
              <td><a href="/review/${escapeHtml(row.id)}">${escapeHtml(row.firm_name)}</a></td>
              <td>${escapeHtml(row.status)}</td>
              <td>${row.show_score ? row.public_score : '—'} (${row.points_earned ?? '—'} / ${row.points_assessed ?? '—'})</td>
              <td>${row.reviewCount}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

async function renderReviewDetail(id) {
  const state = await api(`/api/review/${id}`);
  const grades = state.grades || [];
  app.innerHTML = `
    <div class="card">
      <h1>Review: ${escapeHtml(state.firm.name)}</h1>
      <p><a href="/review">All assessments</a> · <a href="/a/${escapeHtml(id)}">Founder view</a></p>
      <table>
        <thead><tr><th>Subject</th><th>Item</th><th>Status</th><th>Grade</th><th>AI 1 / 2</th><th>Reason</th></tr></thead>
        <tbody>
          ${grades.map((row) => `
            <tr>
              <td>${escapeHtml(row.subject)}</td>
              <td>${escapeHtml(row.item)}</td>
              <td>${escapeHtml(row.status)}${row.needs_review ? ' · review' : ''}</td>
              <td>${row.final_grade ?? '—'}</td>
              <td>${row.ai_grade_1 ?? '—'} / ${row.ai_grade_2 ?? '—'}</td>
              <td>${escapeHtml(row.reason)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      <h2>Set a final grade</h2>
      <form id="review-form">
        <label>Subject</label>
        <input id="subject" value="firm">
        <label>Item id</label>
        <input id="item" placeholder="proposition">
        <label>Grade 0 to 3</label>
        <input id="grade" type="number" min="0" max="3">
        <label>Reason</label>
        <input id="reason">
        <div id="error"></div>
        <button type="submit">Save review and recalculate</button>
      </form>
      <h2>Evidence</h2>
      ${(state.evidence || []).map((row) => `<p><strong>${escapeHtml(row.subject)} / ${escapeHtml(row.item)}</strong> · ${row.reachable ? 'reachable' : 'unreachable'} · ${escapeHtml(row.source_link)}<br>${escapeHtml((row.extract || '').slice(0, 280))}</p>`).join('')}
    </div>
  `;
  document.getElementById('review-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await api(`/api/review/${id}/grades`, {
        method: 'POST',
        body: JSON.stringify({
          updates: [{
            subject: document.getElementById('subject').value,
            item: document.getElementById('item').value,
            grade: Number(document.getElementById('grade').value),
            reason: document.getElementById('reason').value,
            reviewer: 'internal'
          }]
        })
      });
      render();
    } catch (error) {
      showError(error.message);
    }
  });
}

render();
