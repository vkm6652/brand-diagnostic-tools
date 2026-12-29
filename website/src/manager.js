'use strict';

const crypto = require('crypto');
const path = require('path');
const { PDF_DIR } = require('./db');
const { MODEL_VERSION } = require('./model');
const {
  collectSubject,
  collectVisibilityForAssessment,
  applyVisibility,
  suggestRivalsLive
} = require('./collector');
const { gradeBundle } = require('./grader');
const { calculateAssessment, gradesFromList } = require('./calculator');
const { buildFreeScoreView, buildPaidReport } = require('./report');
const { buyerView, aiRecommendationCheck, claimOverlap, buyerQuestions, propositionDrafts } = require('./insights');
const { writeReportPdf } = require('./pdf');
const { freeCharts, reportCharts } = require('./charts');
const { suggestRivals, getDemoFirm, SAMPLE_LINKEDIN } = require('./demo');

function id() {
  return crypto.randomUUID();
}

function nowIso() {
  return new Date().toISOString();
}

function createManager(db) {
  const jobs = new Map();

  function getAssessment(assessmentId) {
    return db.prepare('SELECT * FROM assessments WHERE id = ?').get(assessmentId);
  }

  function getFirm(firmId) {
    return db.prepare('SELECT * FROM firms WHERE id = ?').get(firmId);
  }

  function getRivals(assessmentId) {
    return db.prepare('SELECT * FROM rivals WHERE assessment_id = ? ORDER BY sort_order').all(assessmentId);
  }

  function setProgress(assessmentId, status, progress, message, error) {
    db.prepare(`
      UPDATE assessments
      SET status = ?, progress = ?, progress_message = ?, error = ?
      WHERE id = ?
    `).run(status, progress, message || '', error || null, assessmentId);
  }

  function pendingReviewCount(assessmentId) {
    return db.prepare('SELECT COUNT(*) AS n FROM grades WHERE assessment_id = ? AND needs_review = 1').get(assessmentId).n;
  }

  function publicState(assessmentId) {
    const assessment = getAssessment(assessmentId);
    if (!assessment) return null;
    const firm = getFirm(assessment.firm_id);
    const rivals = getRivals(assessmentId);
    const score = db.prepare('SELECT * FROM scores WHERE assessment_id = ?').get(assessmentId);
    const grades = db.prepare('SELECT * FROM grades WHERE assessment_id = ?').all(assessmentId);
    const evidence = db.prepare('SELECT * FROM evidence WHERE assessment_id = ?').all(assessmentId);
    const payload = score ? JSON.parse(score.payload) : null;
    const unlocked = Boolean(assessment.unlocked);
    let charts = null;
    if (payload) {
      charts = unlocked && payload.report
        ? reportCharts(payload.report, payload.paidInsights)
        : freeCharts(payload.free, firm.name);
    }
    if (payload && !unlocked) {
      // Paid-report material stays on the server until the report is unlocked.
      delete payload.paidInsights;
      delete payload.report;
    }
    return {
      assessment: {
        id: assessment.id,
        status: assessment.status,
        progress: assessment.progress,
        progressMessage: assessment.progress_message,
        error: assessment.error,
        unlocked,
        isDemo: Boolean(assessment.is_demo),
        demoKey: assessment.demo_key,
        linkedinSkipped: Boolean(assessment.linkedin_skipped),
        modelVersion: assessment.model_version,
        scoreType: assessment.score_type,
        pendingReview: pendingReviewCount(assessmentId)
      },
      firm,
      rivals,
      grades: unlocked ? grades : grades.map((row) => ({ subject: row.subject, item: row.item, final_grade: row.final_grade, status: row.status, needs_review: row.needs_review })),
      evidence: unlocked ? evidence : evidence.map((row) => ({
        item: row.item,
        subject: row.subject,
        reachable: row.reachable,
        collected_at: row.collected_at
      })),
      score: payload,
      charts,
      sampleLinkedin: assessment.is_demo ? SAMPLE_LINKEDIN : null
    };
  }

  function start({ name, website, linkedin, demoKey }) {
    const firmId = id();
    const assessmentId = id();
    const created = nowIso();
    const demo = demoKey ? getDemoFirm(demoKey) : null;
    db.prepare(`
      INSERT INTO firms (id, name, website, linkedin_url, sector, business_type, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      firmId,
      (demo && demo.name) || name,
      (demo && demo.website) || website,
      (demo && demo.linkedin) || linkedin,
      demo ? demo.sector : null,
      'services',
      created
    );
    db.prepare(`
      INSERT INTO assessments (id, firm_id, created_at, score_type, model_version, status, progress, progress_message, is_demo, demo_key)
      VALUES (?, ?, ?, 'public', ?, 'started', 10, 'Firm details saved. Please confirm the company.', ?, ?)
    `).run(assessmentId, firmId, created, MODEL_VERSION, demo ? 1 : 0, demo ? demo.key : null);
    return publicState(assessmentId);
  }

  async function confirm(assessmentId, body) {
    const assessment = getAssessment(assessmentId);
    if (!assessment) return null;
    const firm = getFirm(assessment.firm_id);
    const businessType = body.businessType === 'trading' ? 'trading' : 'services';
    db.prepare(`
      UPDATE firms SET name = ?, sector = ?, business_type = ? WHERE id = ?
    `).run(body.name || firm.name, body.sector || '', businessType, firm.id);

    const skipped = Boolean(body.skipLinkedin);
    db.prepare(`
      UPDATE assessments
      SET linkedin_company_text = ?, linkedin_leadership_text = ?, linkedin_skipped = ?,
          status = 'confirmed', progress = 25, progress_message = 'Firm confirmed. Please review the three rivals.'
      WHERE id = ?
    `).run(body.linkedinCompanyText || '', body.linkedinLeadershipText || '', skipped ? 1 : 0, assessmentId);

    db.prepare('DELETE FROM rivals WHERE assessment_id = ?').run(assessmentId);
    let suggested;
    if (assessment.is_demo) {
      suggested = (getDemoFirm(assessment.demo_key) || {}).rivals || suggestRivals(body.sector, businessType);
    } else {
      // Live firms: suggest rivals from a buyer search when a search key is set; otherwise the founder names them.
      suggested = await suggestRivalsLive({ sector: body.sector, businessType, website: firm.website });
    }
    suggested.forEach((rival, index) => {
      db.prepare(`
        INSERT INTO rivals (id, assessment_id, name, website, source, sort_order)
        VALUES (?, ?, ?, ?, 'suggested', ?)
      `).run(id(), assessmentId, rival.name, rival.website, index + 1);
    });
    return publicState(assessmentId);
  }

  function saveRivals(assessmentId, rivals) {
    const assessment = getAssessment(assessmentId);
    if (!assessment) return null;
    db.prepare('DELETE FROM rivals WHERE assessment_id = ?').run(assessmentId);
    (rivals || []).slice(0, 3).forEach((rival, index) => {
      db.prepare(`
        INSERT INTO rivals (id, assessment_id, name, website, source, sort_order)
        VALUES (?, ?, ?, ?, 'chosen', ?)
      `).run(id(), assessmentId, rival.name, rival.website || '', index + 1);
    });
    setProgress(assessmentId, 'rivals_set', 35, 'Rivals saved. Public evidence collection can start.');
    return publicState(assessmentId);
  }

  function saveEvidence(assessmentId, subject, rows) {
    db.prepare('DELETE FROM evidence WHERE assessment_id = ? AND subject = ?').run(assessmentId, subject);
    for (const row of rows) {
      db.prepare(`
        INSERT INTO evidence (id, assessment_id, subject, item, source_link, extract, collected_at, reachable, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id(), assessmentId, subject, row.item, row.sourceLink, row.extract, row.collectedAt, row.reachable ? 1 : 0, row.notes);
    }
  }

  function saveGrades(assessmentId, subject, gradeResult) {
    db.prepare('DELETE FROM grades WHERE assessment_id = ? AND subject = ?').run(assessmentId, subject);
    for (const [item, row] of Object.entries(gradeResult.grades)) {
      db.prepare(`
        INSERT INTO grades (id, assessment_id, subject, item, ai_grade_1, ai_grade_2, rules_grade, final_grade, reason, reviewer, status, needs_review, quote)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id(),
        assessmentId,
        subject,
        item,
        row.aiGrade1 ?? null,
        row.aiGrade2 ?? null,
        row.rulesGrade ?? (gradeResult.method === 'rules' ? row.grade : null),
        row.grade,
        row.reason || '',
        null,
        row.status,
        row.needsReview ? 1 : 0,
        row.quote || ''
      );
    }
  }

  function gradesForCalc(assessmentId, subject) {
    const rows = db.prepare('SELECT * FROM grades WHERE assessment_id = ? AND subject = ?').all(assessmentId, subject);
    return gradesFromList(rows.map((row) => ({
      item: row.item,
      grade: row.final_grade,
      status: ['agreed', 'provisional', 'disputed', 'reviewed'].includes(row.status) ? 'graded' : row.status,
      reason: row.reason,
      quote: row.quote || ''
    })));
  }

  async function collectWithRetry(payload, tries = 2) {
    let lastError;
    for (let i = 0; i < tries; i += 1) {
      try {
        return await collectSubject(payload);
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  }

  function calcFromDb(assessmentId) {
    return calculateAssessment({
      firmGrades: gradesForCalc(assessmentId, 'firm'),
      rivals: getRivals(assessmentId).map((rival) => ({
        id: rival.id,
        name: rival.name,
        grades: gradesForCalc(assessmentId, `rival:${rival.id}`)
      }))
    });
  }

  function writeScore(assessmentId, calc, payload) {
    db.prepare('DELETE FROM scores WHERE assessment_id = ?').run(assessmentId);
    db.prepare(`
      INSERT INTO scores (assessment_id, points_earned, points_assessed, coverage_label, public_score, show_score, rank, rival_count, strength_item, gap_item, first_move_item, payload)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      assessmentId,
      calc.firm.pointsEarned,
      calc.firm.pointsAssessed,
      calc.firm.coverageLabel,
      calc.firm.publicScore,
      calc.firm.showScore ? 1 : 0,
      calc.ranking.rank,
      calc.rivals.length,
      calc.strength ? calc.strength.id : null,
      calc.gap ? calc.gap.id : null,
      calc.firstMove ? calc.firstMove.id : null,
      JSON.stringify(payload)
    );
  }

  async function runScoring(assessmentId) {
    const assessment = getAssessment(assessmentId);
    const firm = getFirm(assessment.firm_id);
    const rivals = getRivals(assessmentId);

    try {
      setProgress(assessmentId, 'collecting', 45, 'Collecting public evidence from the website, directories and reviews. This can take a few minutes.');
      const firmBundle = await collectWithRetry({
        name: firm.name,
        website: firm.website,
        linkedin: {
          skipped: Boolean(assessment.linkedin_skipped),
          company: assessment.linkedin_company_text,
          leadership: assessment.linkedin_leadership_text,
          url: firm.linkedin_url
        },
        isRival: false
      });

      const rivalBundles = [];
      for (let i = 0; i < rivals.length; i += 1) {
        const rival = rivals[i];
        setProgress(assessmentId, 'collecting', 50 + i * 7, `Collecting public evidence for rival ${i + 1} of ${rivals.length}: ${rival.name}.`);
        const bundle = await collectWithRetry({
          name: rival.name,
          website: rival.website,
          linkedin: { skipped: true, company: '', leadership: '', url: '' },
          isRival: true
        });
        rivalBundles.push({ rival, bundle });
      }

      setProgress(assessmentId, 'collecting', 72, 'Running buyer searches for your firm and the three rivals.');
      const visibility = await collectVisibilityForAssessment({
        subjects: [
          { key: 'firm', name: firm.name, website: firm.website },
          ...rivals.map((rival) => ({ key: rival.id, name: rival.name, website: rival.website }))
        ],
        sector: firm.sector,
        businessType: firm.business_type,
        place: firmBundle.place
      });
      applyVisibility(firmBundle, visibility, 'firm');
      saveEvidence(assessmentId, 'firm', firmBundle.evidence);
      for (const entry of rivalBundles) {
        applyVisibility(entry.bundle, visibility, entry.rival.id);
        saveEvidence(assessmentId, `rival:${entry.rival.id}`, entry.bundle.evidence);
      }

      setProgress(assessmentId, 'grading', 78, 'Grading the eight public items for every firm.');
      const firmGrades = await gradeBundle(firmBundle, firm.name);
      saveGrades(assessmentId, 'firm', firmGrades);
      for (const entry of rivalBundles) {
        saveGrades(assessmentId, `rival:${entry.rival.id}`, await gradeBundle(entry.bundle, entry.rival.name));
      }

      setProgress(assessmentId, 'calculating', 88, 'Calculating the Public Brand Score and preparing insights. The calculator uses no AI.');
      const calc = calcFromDb(assessmentId);
      const subjects = [
        { name: firm.name, isFirm: true, reachable: firmBundle.reachable, text: firmBundle.combinedText },
        ...rivalBundles.map((entry) => ({ name: entry.rival.name, isFirm: false, reachable: entry.bundle.reachable, text: entry.bundle.combinedText }))
      ];
      const insights = {
        buyerView: await buyerView(firmBundle, firm.name),
        aiCheck: await aiRecommendationCheck({ queries: visibility.queries, firmName: firm.name, rivals })
      };
      const propositionRow = calc.firm.rows.find((row) => row.id === 'proposition');
      const paidInsights = {
        claimOverlap: claimOverlap(subjects),
        buyerQuestions: buyerQuestions(subjects),
        propositionDrafts: await propositionDrafts(firmBundle, firm.name, propositionRow ? propositionRow.grade : null),
        visibility,
        external: firmBundle.external,
        subjectNames: Object.fromEntries([['firm', firm.name], ...rivals.map((rival) => [rival.id, rival.name])])
      };
      const free = buildFreeScoreView(calc, firmGrades.label, insights, pendingReviewCount(assessmentId));
      writeScore(assessmentId, calc, { calc, free, insights, paidInsights, gradeLabel: firmGrades.label, method: firmGrades.method });

      setProgress(assessmentId, 'scored', 100, 'Public score ready.');
    } catch (error) {
      setProgress(assessmentId, 'failed', 0, 'Collection or grading failed.', error.message);
    } finally {
      jobs.delete(assessmentId);
    }
  }

  function startScoring(assessmentId) {
    const assessment = getAssessment(assessmentId);
    if (!assessment) return null;
    if (jobs.has(assessmentId)) return publicState(assessmentId);
    setProgress(assessmentId, 'collecting', 40, 'Starting public evidence collection.');
    const job = runScoring(assessmentId);
    jobs.set(assessmentId, job);
    return publicState(assessmentId);
  }

  function saveContact(assessmentId, body) {
    const assessment = getAssessment(assessmentId);
    if (!assessment) return null;
    db.prepare(`
      UPDATE firms SET contact_name = ?, contact_email = ?, contact_phone = ? WHERE id = ?
    `).run(body.contactName || '', body.email || '', body.phone || '', assessment.firm_id);
    setProgress(assessmentId, assessment.status === 'scored' ? 'scored' : assessment.status, assessment.progress, 'Contact details saved.');
    return publicState(assessmentId);
  }

  async function buildAndStoreReport(assessmentId) {
    const state = publicState(assessmentId);
    const scoreRow = db.prepare('SELECT payload FROM scores WHERE assessment_id = ?').get(assessmentId);
    if (!scoreRow) return;
    const payload = JSON.parse(scoreRow.payload);
    const report = buildPaidReport({
      firmName: state.firm.name,
      calc: payload.calc,
      gradeLabel: payload.gradeLabel,
      insights: payload.insights,
      paidInsights: payload.paidInsights,
      modelVersion: state.assessment.modelVersion
    });
    payload.report = report;
    db.prepare('UPDATE scores SET payload = ? WHERE assessment_id = ?').run(JSON.stringify(payload), assessmentId);
    db.prepare('DELETE FROM actions WHERE assessment_id = ?').run(assessmentId);
    for (const step of report.parts.whereToStart.plan) {
      db.prepare(`
        INSERT INTO actions (id, assessment_id, gap, first_step, label, plan_place, owner, done_when)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id(), assessmentId, step.item, step.firstStep, step.label, step.place, step.owner, step.doneWhen);
    }
    try {
      await writeReportPdf(assessmentId, report, reportCharts(report, payload.paidInsights));
    } catch {
      // HTML report still works if PDF writing fails.
    }
  }

  /**
   * Unlocks the paid report. Disputed grades must be settled by a person first, so the founder never
   * pays for a report whose grades are still in question.
   */
  async function unlock(assessmentId, paymentRef) {
    const assessment = getAssessment(assessmentId);
    if (!assessment) return null;
    const pending = pendingReviewCount(assessmentId);
    if (pending > 0) {
      return { blocked: true, pendingReview: pending };
    }
    db.prepare('UPDATE assessments SET unlocked = 1, payment_ref = ?, status = ?, progress_message = ? WHERE id = ?')
      .run(paymentRef, 'unlocked', 'Full public-evidence report unlocked.', assessmentId);
    await buildAndStoreReport(assessmentId);
    return publicState(assessmentId);
  }

  /** Rebuilds the report and PDF from the stored grades, so downloads always use the current wording and layout. */
  async function refreshPdf(assessmentId) {
    const scoreRow = db.prepare('SELECT payload FROM scores WHERE assessment_id = ?').get(assessmentId);
    if (!scoreRow) return null;
    await buildAndStoreReport(assessmentId);
    return path.join(PDF_DIR, `${assessmentId}.pdf`);
  }

  function reviewList() {
    return db.prepare(`
      SELECT a.id, a.status, a.created_at, a.unlocked, a.is_demo, f.name AS firm_name,
             s.public_score, s.points_earned, s.points_assessed, s.show_score
      FROM assessments a
      JOIN firms f ON f.id = a.firm_id
      LEFT JOIN scores s ON s.assessment_id = a.id
      ORDER BY a.created_at DESC
    `).all().map((row) => {
      const counts = db.prepare(`
        SELECT SUM(CASE WHEN needs_review = 1 THEN 1 ELSE 0 END) AS blocking,
               SUM(CASE WHEN status = 'provisional' THEN 1 ELSE 0 END) AS provisional
        FROM grades WHERE assessment_id = ?
      `).get(row.id);
      return { ...row, reviewCount: counts.blocking || 0, provisionalCount: counts.provisional || 0 };
    });
  }

  function reviewDetail(assessmentId) {
    const assessment = getAssessment(assessmentId);
    if (!assessment) return null;
    return {
      ...publicState(assessmentId),
      grades: db.prepare('SELECT * FROM grades WHERE assessment_id = ? ORDER BY subject, item').all(assessmentId),
      evidence: db.prepare('SELECT * FROM evidence WHERE assessment_id = ?').all(assessmentId)
    };
  }

  async function applyReview(assessmentId, updates) {
    const assessment = getAssessment(assessmentId);
    if (!assessment) return null;
    for (const update of updates || []) {
      const grade = Number(update.grade);
      if (!Number.isInteger(grade) || grade < 0 || grade > 3) continue;
      db.prepare(`
        UPDATE grades
        SET final_grade = ?, status = 'reviewed', needs_review = 0, reviewer = ?, reason = ?
        WHERE assessment_id = ? AND subject = ? AND item = ?
      `).run(grade, update.reviewer || 'internal', update.reason || 'Reviewed by a person.', assessmentId, update.subject, update.item);
    }

    const calc = calcFromDb(assessmentId);
    const existing = db.prepare('SELECT payload FROM scores WHERE assessment_id = ?').get(assessmentId);
    const previous = existing ? JSON.parse(existing.payload) : {};
    const pending = pendingReviewCount(assessmentId);
    const gradeLabel = pending ? previous.gradeLabel : 'Grades confirmed by a specialist reviewer.';
    const free = buildFreeScoreView(calc, gradeLabel, previous.insights, pending);
    writeScore(assessmentId, calc, { ...previous, calc, free, gradeLabel });
    if (assessment.unlocked) await buildAndStoreReport(assessmentId);
    return reviewDetail(assessmentId);
  }

  return {
    start,
    confirm,
    saveRivals,
    startScoring,
    publicState,
    saveContact,
    unlock,
    refreshPdf,
    reviewList,
    reviewDetail,
    applyReview
  };
}

module.exports = { createManager };
