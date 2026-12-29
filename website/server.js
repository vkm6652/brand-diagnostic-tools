'use strict';

const path = require('path');
const fs = require('fs');
const express = require('express');
const { openDb, PDF_DIR } = require('./src/db');
const { createManager } = require('./src/manager');
const { CHECK_STATEMENT, ITEMS, MODEL_VERSION } = require('./src/model');
const { DEMO_FIRMS } = require('./src/demo');
const { paymentStatus, createTestUnlock } = require('./src/payments');
const { assertPublicHttpUrl } = require('./src/collector');

const db = openDb();
const manager = createManager(db);
const app = express();

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function sendError(res, status, message) {
  res.status(status).json({ error: message });
}

function requireReview(req, res, next) {
  const token = process.env.REVIEW_TOKEN;
  if (!token) return next();
  const given = req.get('x-review-token') || req.query.token;
  if (given === token) return next();
  return sendError(res, 401, 'Review token required.');
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, modelVersion: MODEL_VERSION });
});

app.get('/api/meta', (_req, res) => {
  res.json({
    modelVersion: MODEL_VERSION,
    checks: CHECK_STATEMENT,
    items: ITEMS,
    demoFirms: DEMO_FIRMS.map((firm) => ({
      key: firm.key,
      name: firm.name,
      summary: firm.summary,
      sector: firm.sector
    })),
    payments: paymentStatus(),
    ai: Boolean(process.env.OPENAI_API_KEY),
    search: Boolean(process.env.SERPAPI_KEY),
    places: Boolean(process.env.GOOGLE_PLACES_KEY)
  });
});

app.post('/api/start', async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const website = String(req.body.website || '').trim();
    const linkedin = String(req.body.linkedin || '').trim();
    const demoKey = req.body.demoKey ? String(req.body.demoKey) : null;
    if (!demoKey) {
      if (!name || !website || !linkedin) {
        return sendError(res, 400, 'Enter the firm name, website URL and LinkedIn URL.');
      }
      await assertPublicHttpUrl(website);
    }
    const state = manager.start({ name, website, linkedin, demoKey });
    res.json(state);
  } catch (error) {
    sendError(res, 400, error.message || 'Could not start the assessment.');
  }
});

app.get('/api/assessments/:id', (req, res) => {
  const state = manager.publicState(req.params.id);
  if (!state) return sendError(res, 404, 'Assessment not found.');
  res.json(state);
});

app.get('/api/assessments/:id/status', (req, res) => {
  const state = manager.publicState(req.params.id);
  if (!state) return sendError(res, 404, 'Assessment not found.');
  res.json({
    status: state.assessment.status,
    progress: state.assessment.progress,
    progressMessage: state.assessment.progressMessage,
    error: state.assessment.error
  });
});

app.post('/api/assessments/:id/confirm', async (req, res) => {
  const state = await manager.confirm(req.params.id, req.body || {});
  if (!state) return sendError(res, 404, 'Assessment not found.');
  res.json(state);
});

app.post('/api/assessments/:id/rivals', (req, res) => {
  const rivals = Array.isArray(req.body.rivals) ? req.body.rivals : [];
  if (rivals.length !== 3 || rivals.some((rival) => !String(rival.name || '').trim())) {
    return sendError(res, 400, 'Please confirm three rivals, each with a name.');
  }
  const state = manager.saveRivals(req.params.id, rivals);
  if (!state) return sendError(res, 404, 'Assessment not found.');
  res.json(state);
});

app.post('/api/assessments/:id/score', (req, res) => {
  const state = manager.startScoring(req.params.id);
  if (!state) return sendError(res, 404, 'Assessment not found.');
  res.json(state);
});

app.post('/api/assessments/:id/contact', (req, res) => {
  const email = String(req.body.email || '').trim();
  const contactName = String(req.body.contactName || '').trim();
  if (!contactName || !email) {
    return sendError(res, 400, 'Enter a contact name and email.');
  }
  const state = manager.saveContact(req.params.id, req.body || {});
  if (!state) return sendError(res, 404, 'Assessment not found.');
  res.json(state);
});

app.post('/api/assessments/:id/unlock-test', async (req, res) => {
  const current = manager.publicState(req.params.id);
  if (!current) return sendError(res, 404, 'Assessment not found.');
  if (!current.firm.contact_email) {
    return sendError(res, 400, 'Save contact details before unlocking.');
  }
  const payment = createTestUnlock();
  const state = await manager.unlock(req.params.id, payment.paymentRef);
  if (state && state.blocked) {
    return sendError(res, 409, `${state.pendingReview} grade${state.pendingReview === 1 ? ' is' : 's are'} waiting for a person to review. The full report can be unlocked once the review is done, so you never pay for grades still in question.`);
  }
  res.json({ ...state, payment });
});

app.get('/api/assessments/:id/report.pdf', async (req, res) => {
  const state = manager.publicState(req.params.id);
  if (!state) return sendError(res, 404, 'Assessment not found.');
  if (!state.assessment.unlocked) return sendError(res, 403, 'Unlock the report first.');
  try {
    await manager.refreshPdf(req.params.id);
  } catch {
    // Fall back to the PDF written at unlock, if any.
  }
  const filePath = path.join(PDF_DIR, `${req.params.id}.pdf`);
  if (!fs.existsSync(filePath)) return sendError(res, 404, 'PDF is not ready.');
  res.download(filePath, `${state.firm.name.replace(/[^\w]+/g, '-')}-public-report.pdf`);
});

app.get('/api/review', requireReview, (_req, res) => {
  res.json({ assessments: manager.reviewList() });
});

app.get('/api/review/:id', requireReview, (req, res) => {
  const detail = manager.reviewDetail(req.params.id);
  if (!detail) return sendError(res, 404, 'Assessment not found.');
  res.json(detail);
});

app.post('/api/review/:id/grades', requireReview, async (req, res) => {
  const detail = await manager.applyReview(req.params.id, req.body.updates || []);
  if (!detail) return sendError(res, 404, 'Assessment not found.');
  res.json(detail);
});

app.get(['/a/:id', '/later', '/review', '/review/:id'], (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const port = Number(process.env.PORT) || 4520;
app.listen(port, '0.0.0.0', () => {
  console.log(`Brand diagnostic site listening on http://0.0.0.0:${port}`);
});
