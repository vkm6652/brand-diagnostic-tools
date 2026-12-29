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
        <h1>How does your brand look to buyers?</h1>
        <p>In a few minutes, see how your firm presents to buyers online, how you compare with three competitors, and where to focus first. Free, and based only on public information.</p>
        <a class="button" href="#start-form">Get started</a>
      </div>
      <div class="hero-art" aria-hidden="true"></div>
    </section>
    <section class="split">
      <div class="panel dark">
        <h2>Start your free assessment</h2>
        <p>Buyers research you before they call. We look at what they see: your website, your LinkedIn presence and your reputation online.</p>
        <p class="muted">We never read LinkedIn automatically. In the next step you can paste your company page text, or skip it.</p>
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
        <h2>What we assess</h2>
        <p>Eight areas buyers check before they shortlist a supplier, worth 40 points in total. Your free result includes your score, a side-by-side comparison with three competitors, a buyer's first impression of your homepage, and whether AI assistants recommend you.</p>
        <p>We read your public website and, where available, directories, reviews and search results. If a source cannot be read, it is excluded from your score rather than counted against you.</p>
      </div>
      <div class="panel dark">
        <ul class="check-list">${meta.checks.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
      </div>
    </section>
    <section class="card">
      <h2>See a sample report</h2>
      <p>Explore the assessment with a sample firm. No live website is needed.</p>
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
    ['rivals_set', '3 Competitors'],
    ['scored', '4 Results'],
    ['unlocked', '5 Full report']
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
      <h1>Confirm your firm</h1>
      <p>Check that we have the right company, sector and business type.</p>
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
        <h2>LinkedIn (optional)</h2>
        <p>To respect LinkedIn's terms, we do not read it automatically. Paste your company page text and a short note on your leaders' profiles, or skip this step and LinkedIn will be excluded from your score.</p>
        ${state.sampleLinkedin ? '<button type="button" class="secondary" id="fill-linkedin">Use sample LinkedIn text</button>' : ''}
        <label for="company">Company page text</label>
        <textarea id="company"></textarea>
        <label for="leaders">Leadership text</label>
        <textarea id="leaders"></textarea>
        <label class="check"><input type="checkbox" id="skip"> Skip LinkedIn for now</label>
        <div id="error"></div>
        <button type="submit">Confirm and choose competitors</button>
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
  const suggested = state.rivals.length > 0;
  const rivals = suggested ? state.rivals : [{}, {}, {}];
  app.innerHTML = `
    <div class="card">
      ${stepNav(state.assessment.status)}
      <h1>Choose three competitors</h1>
      <p>${suggested
        ? 'We have suggested competitors from a buyer search. Change any that buyers would not compare you with.'
        : 'Name the three firms buyers most often compare you with, and add their websites so we can assess them in the same way.'} The assessment starts once you confirm the list.</p>
      <form id="rival-form">
        ${[0, 1, 2].map((index) => `
          <h2>Competitor ${index + 1}</h2>
          <label>Name</label>
          <input name="name${index}" value="${escapeHtml(rivals[index] && rivals[index].name || '')}" required>
          <label>Website</label>
          <input name="site${index}" value="${escapeHtml(rivals[index] && rivals[index].website || '')}" placeholder="https://">
        `).join('')}
        <div id="error"></div>
        <button type="submit">Start the assessment</button>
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
      <h1>Analysing public evidence</h1>
      <p>${escapeHtml(state.assessment.progressMessage || 'Working…')}</p>
      <div class="progress"><span style="width:${Number(state.assessment.progress) || 0}%"></span></div>
      <p class="muted">This usually takes one to three minutes. Keep this page open; it updates automatically.</p>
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
    <div class="table-wrap">
    <table>
      <thead><tr><th>Area</th><th>Grade</th><th>Points</th><th>Available</th></tr></thead>
      <tbody>
        ${rows.map((row) => `
          <tr>
            <td>${escapeHtml(row.name)}</td>
            ${gradeCell(row.grade)}
            <td>${row.pointsEarned === null ? '—' : `${row.pointsEarned} / ${row.weight}`}</td>
            <td>${row.stillToGain === null ? '—' : row.stillToGain}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
    </div>
  `;
}

function gradeCell(grade) {
  if (grade === null || grade === undefined) return '<td class="grade-na">not assessed</td>';
  const tone = grade >= 2 ? 'grade-good' : (grade === 1 ? 'grade-mid' : 'grade-low');
  return `<td class="${tone}">${grade} of 3</td>`;
}

function gridTable(free, firmName) {
  if (!free.grid || !free.grid.length) return '';
  const rivalNames = free.grid[0].rivals.map((rival) => rival.name);
  return `
    <div class="table-wrap">
    <table class="grid">
      <thead><tr><th>Area</th><th>Weight</th><th>${escapeHtml(firmName)}</th>${rivalNames.map((name) => `<th>${escapeHtml(name)}</th>`).join('')}</tr></thead>
      <tbody>
        ${free.grid.map((row) => `
          <tr>
            <td>${escapeHtml(row.name)}</td>
            <td>${row.weight}</td>
            ${gradeCell(row.firm)}
            ${row.rivals.map((rival) => gradeCell(rival.grade)).join('')}
          </tr>
        `).join('')}
      </tbody>
    </table>
    </div>
  `;
}

const VERDICT = { clear: 'Clear message', 'partly clear': 'Partly clear message', unclear: 'Unclear message' };

function buyerViewHtml(view) {
  if (!view || !view.checked) {
    return `<p class="muted">${escapeHtml((view && view.summary) || 'Your website could not be read, so this could not be assessed.')}</p>`;
  }
  return `
    <dl class="buyer-view">
      <dt>What you do</dt><dd>${escapeHtml(view.whatTheyDo)}</dd>
      <dt>Who it is for</dt><dd>${escapeHtml(view.forWhom)}</dd>
      <dt>Why choose you</dt><dd>${escapeHtml(view.whyThem)}</dd>
    </dl>
    <p class="verdict verdict-${escapeHtml(String(view.verdict).replace(/\s+/g, '-'))}">${escapeHtml(VERDICT[view.verdict] || view.verdict)}</p>
  `;
}

function aiCheckHtml(ai, firmName) {
  if (!ai || !ai.checked) return `<p class="muted">${escapeHtml((ai && ai.reason) || 'Not assessed in this report.')}</p>`;
  return `
    <p><strong>${escapeHtml(firmName)}</strong> was named in <strong>${ai.firmNamedIn} of ${ai.asked}</strong> AI answers to buyer questions.</p>
    <p>${ai.rivalsNamedIn.map((rival) => `${escapeHtml(rival.name)}: ${rival.count}`).join(' · ')}</p>
    <p class="muted">${escapeHtml(ai.note)}</p>
  `;
}

// Charts are SVG built on the server from the same data as the PDF.
function chart(svg, caption) {
  if (!svg) return '';
  return `<figure class="chart">${svg}${caption ? `<figcaption>${escapeHtml(caption)}</figcaption>` : ''}</figure>`;
}

function headlineCard(state, data, { title, showDownload = false } = {}) {
  const charts = state.charts || {};
  return `
    <div class="card headline">
      ${stepNav(state.assessment.unlocked ? 'unlocked' : state.assessment.status)}
      <div class="headline-grid">
        <div>
          <p class="pill">${escapeHtml(data.label)}</p>
          <h1>${escapeHtml(title || state.firm.name)}</h1>
          ${title ? `<p class="lead">${escapeHtml(state.firm.name)}</p>` : ''}
          ${data.showScore
            ? `<p class="lead">${escapeHtml(data.rankLine || '')}</p>`
            : '<p class="warn"><strong>There is not yet enough public information for a reliable score.</strong> We show first steps instead.</p>'}
          <div class="stats">
            <div><span>Points earned</span><strong>${data.pointsEarned} of ${data.pointsAssessed}</strong></div>
            <div><span>Assessed</span><strong>${data.pointsAssessed} of 40 points</strong></div>
            <div><span>Competitive rank</span><strong>${data.rank ? `${data.rank} of ${data.rankOf}` : 'Not ranked'}</strong></div>
          </div>
          <p class="muted small">${escapeHtml(data.gradeLabel || '')}</p>
          ${showDownload ? `<p><a class="button" href="/api/assessments/${state.assessment.id}/report.pdf">Download PDF report</a></p>` : ''}
        </div>
        <div class="gauge">${charts.gauge || ''}</div>
      </div>
    </div>
  `;
}

function summaryCard(data) {
  return `
    <div class="card">
      <h2>Executive summary</h2>
      <div class="summary">
        <div class="summary-item tone-good"><span>Greatest strength</span><p>${escapeHtml(data.strength)}</p></div>
        <div class="summary-item tone-low"><span>Biggest opportunity</span><p>${escapeHtml(data.gap)}</p></div>
        <div class="summary-item tone-pink wide"><span>Recommended first move</span><p>${escapeHtml(data.firstMove)}</p></div>
      </div>
    </div>
  `;
}

function compareCard(state, data) {
  const charts = state.charts || {};
  return `
    <div class="card">
      <h2>How you compare with competitors</h2>
      <p class="muted">Every firm is graded from 0 to 3 in each area against the same standard. ${escapeHtml((data.rankBasis && data.rankBasis.label) || '')}.</p>
      <div class="chart-grid">
        ${chart(charts.rivalBars, 'Score out of 100, on areas assessed for every firm')}
        ${chart(charts.radar, 'Strengths and gaps by area (0 at the centre, 3 at the edge)')}
      </div>
      ${gridTable(data, state.firm.name)}
      ${data.flags.length ? `<h3>Where a competitor is clearly ahead</h3><ul>${data.flags.map((flag) => `<li>${escapeHtml(flag.itemName)}: you scored ${flag.firmGrade} of 3; ${escapeHtml(flag.rivalName)} scored ${flag.rivalGrade} of 3.</li>`).join('')}</ul>` : ''}
    </div>
  `;
}

function scorecardCard(state, data) {
  const charts = state.charts || {};
  return `
    <div class="card">
      <h2>Your scorecard</h2>
      <p class="muted">Eight areas buyers check before shortlisting a supplier, weighted by their importance to buyers.</p>
      <div class="chart-grid">
        ${chart(charts.pointsDonut, 'How your 40 points break down')}
        ${chart(charts.itemBars, 'Points earned and available, by area')}
      </div>
      ${scoreTable(data.rows)}
    </div>
  `;
}

function renderScore(state) {
  const free = state.score && state.score.free;
  if (!free) {
    app.innerHTML = `<div class="card"><p class="error">Your results are not ready yet.</p></div>`;
    return;
  }
  const pending = state.assessment.pendingReview || 0;
  app.innerHTML = `
    ${headlineCard(state, free)}
    ${pending ? `<div class="card notice"><p>${pending} grade${pending === 1 ? ' is' : 's are'} being checked by a specialist. Your score may change slightly, and the full report will be available once the review is complete.</p></div>` : ''}
    ${summaryCard(free)}
    ${compareCard(state, free)}
    <div class="split">
      <div class="card">
        <h2>First impression</h2>
        <p class="muted">What a buyer understands from the top of your homepage in ten seconds.</p>
        ${buyerViewHtml(free.buyerView)}
      </div>
      <div class="card">
        <h2>Do AI assistants recommend you?</h2>
        ${aiCheckHtml(free.aiCheck, state.firm.name)}
      </div>
    </div>
    ${scorecardCard(state, free)}
    <div class="card">
      <h2>Get your full report</h2>
      <p>Your full report explains each opportunity with evidence, shows exactly how competitors compare, lists the questions your website leaves unanswered and sets out a 90-day plan with clear owners. It includes a downloadable PDF.</p>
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

const PART_ORDER = ['whereYouStand', 'gaps', 'whyInvest', 'message', 'buyerQuestions', 'whereBuyersLook', 'whereToStart', 'howToInvest'];

function labelledLine(line) {
  const match = String(line).match(/^([A-Z][A-Za-z0-9 ,'/()&-]{2,44}):\s+([\s\S]+)$/);
  return match ? `<strong>${escapeHtml(match[1])}:</strong> ${escapeHtml(match[2])}` : escapeHtml(line);
}

function partHtml(part, key, index, charts) {
  if (!part) return '';
  const gradeOf = (block) => {
    const match = String((block.lines || [])[0] || '').match(/grade ([0-3]) of 3/i);
    return match ? Number(match[1]) : null;
  };
  const tone = (grade) => (grade === null ? '' : (grade >= 2 ? 'tone-good' : (grade === 1 ? 'tone-mid' : 'tone-low')));
  const extra = key === 'whereYouStand'
    ? `<div class="chart-grid">${chart(charts.rivalBars, 'Score out of 100, on areas assessed for every firm')}${chart(charts.radar, 'Strengths and gaps by area')}</div>`
    : (key === 'buyerQuestions' ? chart(charts.questionBars, 'Buyer questions answered, out of 12') : '');
  const planTable = key === 'whereToStart' && part.plan && part.plan.length ? `
    <div class="table-wrap">
    <table class="plan">
      <thead><tr><th>When</th><th>Action</th><th>Owner</th><th>Success looks like</th></tr></thead>
      <tbody>${part.plan.map((step) => `<tr><td><strong>${escapeHtml(step.place)}</strong><br><span class="muted small">${escapeHtml(step.label)}</span></td><td><strong>${escapeHtml(step.item)}.</strong> ${escapeHtml(step.firstStep)}</td><td>${escapeHtml(step.owner)}</td><td>${escapeHtml(step.doneWhen)}</td></tr>`).join('')}</tbody>
    </table>
    </div>` : '';
  const blocks = key === 'whereToStart' ? (part.blocks || []).filter((block) => /Day 90/.test(block.heading)) : (part.blocks || []);
  return `
    <div class="card">
      <p class="section-number">${String(index).padStart(2, '0')}</p>
      <h2>${escapeHtml(part.title)}</h2>
      ${part.intro ? `<p class="${key === 'whereToStart' ? 'callout' : 'lead'}">${key === 'whereToStart' ? '<strong>Recommended first move.</strong> ' : ''}${escapeHtml(part.intro)}</p>` : ''}
      ${extra}
      ${part.table ? `
        <div class="table-wrap">
        <table class="grid">
          <thead><tr>${part.table.columns.map((column) => `<th>${escapeHtml(column)}</th>`).join('')}</tr></thead>
          <tbody>${part.table.rows.map((cells) => `<tr>${cells.map((cell, i) => `<td class="${i === 0 ? '' : (/^(Not answered|0 of 3)$/.test(cell) ? 'grade-low' : (/^1 of 3$/.test(cell) ? 'grade-mid' : (/^(Answered|[23] of 3)$/.test(cell) ? 'grade-good' : (/not (checked|assessed)/.test(cell) ? 'grade-na' : ''))))}">${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>
        </div>` : ''}
      ${planTable}
      ${blocks.map((block) => `
        <div class="block ${key === 'gaps' ? tone(gradeOf(block)) : ''}">
          <h3>${escapeHtml(block.heading)}</h3>
          <ul>${(block.lines || []).map((line) => `<li>${labelledLine(line)}</li>`).join('')}</ul>
        </div>
      `).join('')}
    </div>
  `;
}

function renderReport(state) {
  const report = state.score && state.score.report;
  if (!report) {
    app.innerHTML = `<div class="card"><p>Your report is being prepared.</p></div>`;
    setTimeout(render, 800);
    return;
  }
  const charts = state.charts || {};
  app.innerHTML = `
    ${headlineCard(state, report, { title: 'Brand health report', showDownload: true })}
    ${summaryCard(report)}
    ${scorecardCard(state, report)}
    ${PART_ORDER.map((key, index) => partHtml(report.parts[key], key, index + 1, charts)).join('')}
    <div class="card later">
      <h2>What comes next</h2>
      <ul>${report.laterStages.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>
    </div>
  `;
}

function renderLater() {
  app.innerHTML = `
    <div class="card later">
      <h1>What comes next</h1>
      <p>Two further steps are on the way.</p>
      <ul>
        <li><strong>Verified Brand Score.</strong> An optional, short customer survey that adds what your customers think, shown alongside your public score.</li>
        <li><strong>Consultation.</strong> Discuss your report with a specialist. The report fee is credited against any services.</li>
      </ul>
      <p><a href="/">Back to the start</a></p>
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
      <p>Grades marked for review block the paid report until a person sets the final grade. Provisional grades come from fixed rules and are shown for checking.</p>
      <table>
        <thead><tr><th>Firm</th><th>Status</th><th>Score</th><th>Blocking review</th><th>Provisional</th></tr></thead>
        <tbody>
          ${data.assessments.map((row) => `
            <tr>
              <td><a href="/review/${escapeHtml(row.id)}">${escapeHtml(row.firm_name)}</a></td>
              <td>${escapeHtml(row.status)}</td>
              <td>${row.show_score ? row.public_score : '—'} (${row.points_earned ?? '—'} / ${row.points_assessed ?? '—'})</td>
              <td>${row.reviewCount}</td>
              <td>${row.provisionalCount}</td>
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
        <thead><tr><th>Subject</th><th>Item</th><th>Status</th><th>Grade</th><th>AI 1 / 2 / rules</th><th>Reason</th><th>Supporting quote</th></tr></thead>
        <tbody>
          ${grades.map((row) => `
            <tr>
              <td>${escapeHtml(row.subject)}</td>
              <td>${escapeHtml(row.item)}</td>
              <td>${escapeHtml(row.status)}${row.needs_review ? ' · review' : ''}</td>
              <td>${row.final_grade ?? '—'}</td>
              <td>${row.ai_grade_1 ?? '—'} / ${row.ai_grade_2 ?? '—'} / ${row.rules_grade ?? '—'}</td>
              <td>${escapeHtml(row.reason)}</td>
              <td>${escapeHtml(row.quote || '')}</td>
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
