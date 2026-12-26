'use strict';

const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const { PDF_DIR } = require('./db');

function writeReportPdf(assessmentId, report) {
  fs.mkdirSync(PDF_DIR, { recursive: true });
  const filePath = path.join(PDF_DIR, `${assessmentId}.pdf`);
  const doc = new PDFDocument({ margin: 50, size: 'A4' });
  const stream = fs.createWriteStream(filePath);
  doc.pipe(stream);

  doc.fontSize(18).text('Public-evidence brand report');
  doc.moveDown(0.4);
  doc.fontSize(11).fillColor('#333').text(report.firmName || '');
  doc.moveDown();
  doc.fontSize(12).fillColor('#000').text(report.label);
  if (report.showScore) {
    doc.text(`Public Brand Score: ${report.publicScore}`);
  } else {
    doc.text('Not enough public evidence for a score. First steps are shown instead.');
  }
  doc.text(`Points earned / points assessed: ${report.pointsEarned} / ${report.pointsAssessed}`);
  doc.text(report.coverageLabel);
  doc.moveDown();

  const parts = report.parts;
  for (const key of ['whereYouStand', 'gaps', 'whyInvest', 'whereToStart', 'howToInvest']) {
    const part = parts[key];
    doc.fontSize(14).text(part.title);
    doc.moveDown(0.3);
    doc.fontSize(11);
    if (part.body) doc.text(part.body);
    if (part.firstMove) doc.text(part.firstMove);
    if (part.note) doc.text(part.note);
    const items = part.items || part.plan || [];
    for (const item of items) {
      const line = [item.name || item.item, item.why, item.firstStep, item.label, item.place]
        .filter(Boolean)
        .join(' — ');
      doc.text(`• ${line}`);
    }
    doc.moveDown();
  }

  doc.fontSize(10).fillColor('#555').text('This PDF is stored on the local data directory. Render hosting will need object storage or a database, because the filesystem there is ephemeral.');
  doc.end();

  return new Promise((resolve, reject) => {
    stream.on('finish', () => resolve(filePath));
    stream.on('error', reject);
  });
}

module.exports = { writeReportPdf };
