'use strict';

const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const SVGtoPDF = require('svg-to-pdfkit');
const { PDF_DIR } = require('./db');
const { ITEMS } = require('./model');
const chartsLib = require('./charts');

const PART_ORDER = ['whereYouStand', 'gaps', 'whyInvest', 'message', 'buyerQuestions', 'whereBuyersLook', 'whereToStart', 'howToInvest'];

const C = {
  ink: '#141414',
  muted: '#5c5c5c',
  faint: '#8a8a8a',
  line: '#e2e2e2',
  paper: '#f6f6f4',
  black: '#111111',
  pink: '#ff5b8a',
  orange: '#ff7a3d',
  lime: '#c8ea4a',
  goodBg: '#e3f4e9',
  good: '#1f6b3a',
  midBg: '#fff1dc',
  mid: '#9a4d00',
  lowBg: '#fde6ec',
  low: '#8f1d3f',
  naBg: '#f1f1f1'
};

const MARGIN = 54;
const HEADER_SPACE = 30;

// The built-in PDF fonts cover Latin-1 only, so typographic characters are mapped to plain ones.
function plain(text) {
  return String(text ?? '')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/→/g, '->')
    .replace(/®/g, '(R)')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');
}

function clip(text, max = 420) {
  const value = plain(text).replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max - 3)}...` : value;
}

function gradeColours(grade) {
  if (grade === null || grade === undefined) return { bg: C.naBg, fg: C.faint };
  if (grade >= 2) return { bg: C.goodBg, fg: C.good };
  if (grade === 1) return { bg: C.midBg, fg: C.mid };
  return { bg: C.lowBg, fg: C.low };
}

function gradeFromCell(cell) {
  const match = String(cell).match(/^([0-3]) of 3$/);
  if (match) return Number(match[1]);
  if (/^Answered$/.test(cell)) return 3;
  if (/^(Missing|Not answered)$/.test(cell)) return 0;
  return undefined;
}

function createLayout(doc) {
  const left = MARGIN;
  const width = doc.page.width - MARGIN * 2;
  const bottomLimit = () => doc.page.height - MARGIN - 10;

  function ensure(height) {
    if (doc.y + height > bottomLimit()) {
      doc.addPage();
      doc.y = MARGIN + HEADER_SPACE;
    }
  }

  function text(value, options = {}) {
    const { font = 'Helvetica', size = 10, color = C.ink, x = left, w = width, gap = 0, ...rest } = options;
    doc.font(font).fontSize(size).fillColor(color).text(plain(value), x, doc.y, { width: w, lineGap: 2, ...rest });
    if (gap) doc.y += gap;
  }

  function measure(value, { font = 'Helvetica', size = 10, w = width } = {}) {
    doc.font(font).fontSize(size);
    return doc.heightOfString(plain(value), { width: w, lineGap: 2 });
  }

  // "Label: text" lines render with a bold label.
  function labelledLine(line, { x = left, w = width, size = 9.5, bullet = false } = {}) {
    const value = clip(line);
    const match = value.match(/^([A-Z][A-Za-z0-9 ,'/()&-]{2,44}):\s+([\s\S]+)$/);
    const startX = bullet ? x + 10 : x;
    const innerW = bullet ? w - 10 : w;
    const height = match
      ? measure(`${match[1]}: ${match[2]}`, { size, w: innerW })
      : measure(value, { size, w: innerW });
    ensure(height + 4);
    const top = doc.y;
    if (bullet) {
      doc.circle(x + 3, top + size * 0.55, 1.6).fill(C.pink);
    }
    if (match) {
      doc.font('Helvetica-Bold').fontSize(size).fillColor(C.ink).text(`${match[1]}: `, startX, top, { width: innerW, lineGap: 2, continued: true });
      doc.font('Helvetica').fillColor(C.ink).text(match[2], { width: innerW, lineGap: 2 });
    } else {
      doc.font('Helvetica').fontSize(size).fillColor(C.ink).text(value, startX, top, { width: innerW, lineGap: 2 });
    }
    doc.y += 3;
    return doc.y - top;
  }

  function sectionHeader(number, title, intro) {
    ensure(190);
    doc.y += 6;
    const top = doc.y;
    const offset = number === '' ? 0 : 26;
    if (offset) doc.font('Helvetica-Bold').fontSize(9).fillColor(C.pink).text(String(number).padStart(2, '0'), left, top);
    doc.font('Helvetica-Bold').fontSize(18).fillColor(C.ink).text(plain(title), left + offset, top - 5, { width: width - offset });
    doc.rect(left, doc.y + 4, 36, 3).fill(C.pink);
    doc.rect(left + 36, doc.y + 4, 24, 3).fill(C.orange);
    doc.y += 16;
    if (intro) text(intro, { size: 10, color: C.muted, gap: 8 });
  }

  function card({ heading, lines, accent = C.pink, tint = C.paper }) {
    const pad = 12;
    const innerW = width - pad * 2 - 4;
    const shown = (lines || []).map((line) => clip(line));
    let height = pad * 2 + (heading ? measure(heading, { font: 'Helvetica-Bold', size: 10.5, w: innerW }) + 6 : 0);
    for (const line of shown) height += measure(line, { size: 9.5, w: innerW - 10 }) + 3;
    if (height > bottomLimit() - MARGIN - HEADER_SPACE) {
      // Too tall for one page: render without the box.
      if (heading) text(heading, { font: 'Helvetica-Bold', size: 10.5, gap: 4 });
      for (const line of shown) labelledLine(line, { bullet: true });
      doc.y += 8;
      return;
    }
    ensure(height + 8);
    const top = doc.y;
    doc.roundedRect(left, top, width, height, 6).fill(tint);
    doc.rect(left, top, 4, height).fill(accent);
    doc.y = top + pad;
    if (heading) {
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor(C.ink).text(plain(heading), left + pad + 4, doc.y, { width: innerW });
      doc.y += 6;
    }
    for (const line of shown) labelledLine(line, { x: left + pad + 4, w: innerW, bullet: shown.length > 1 });
    doc.y = top + height + 10;
  }

  function table({ columns, rows, widths, colourCells = false, size = 8.5 }) {
    const colWidths = widths || (() => {
      const first = Math.min(190, width * 0.34);
      const rest = (width - first) / Math.max(1, columns.length - 1);
      return columns.map((_, index) => (index === 0 ? first : rest));
    })();
    const padX = 5;
    const padY = 5;

    function rowHeight(cells, bold) {
      return Math.max(...cells.map((cell, index) => measure(cell, { font: bold ? 'Helvetica-Bold' : 'Helvetica', size, w: colWidths[index] - padX * 2 }))) + padY * 2;
    }

    function drawHeader() {
      const height = rowHeight(columns, true);
      const top = doc.y;
      doc.rect(left, top, width, height).fill(C.black);
      let x = left;
      columns.forEach((cell, index) => {
        doc.font('Helvetica-Bold').fontSize(size).fillColor('#ffffff').text(plain(cell), x + padX, top + padY, { width: colWidths[index] - padX * 2, lineGap: 2 });
        x += colWidths[index];
      });
      doc.y = top + height;
    }

    ensure(rowHeight(columns, true) + rowHeight(rows[0] || columns, false) + 4);
    drawHeader();
    rows.forEach((cells, rowIndex) => {
      const height = rowHeight(cells, false);
      if (doc.y + height > bottomLimit()) {
        doc.addPage();
        doc.y = MARGIN + HEADER_SPACE;
        drawHeader();
      }
      const top = doc.y;
      if (rowIndex % 2 === 1) doc.rect(left, top, width, height).fill('#fafafa');
      let x = left;
      cells.forEach((cell, index) => {
        const grade = colourCells && index > 0 ? gradeFromCell(cell) : undefined;
        let colour = C.ink;
        let font = index === 0 ? 'Helvetica-Bold' : 'Helvetica';
        if (grade !== undefined || (colourCells && /not (checked|assessed)/i.test(cell))) {
          const tone = gradeColours(grade === undefined ? null : grade);
          doc.rect(x + 1, top + 1, colWidths[index] - 2, height - 2).fill(tone.bg);
          colour = tone.fg;
          font = 'Helvetica-Bold';
        }
        doc.font(font).fontSize(size).fillColor(colour).text(plain(cell), x + padX, top + padY, { width: colWidths[index] - padX * 2, lineGap: 2 });
        x += colWidths[index];
      });
      doc.moveTo(left, top + height).lineTo(left + width, top + height).lineWidth(0.5).strokeColor(C.line).stroke();
      doc.y = top + height;
    });
    doc.y += 12;
  }

  return { left, width, ensure, text, measure, labelledLine, sectionHeader, card, table };
}

function drawCover(doc, report) {
  const width = doc.page.width;
  const bandHeight = 430;
  doc.rect(0, 0, width, bandHeight).fill(C.black);
  doc.rect(0, bandHeight, width * 0.62, 6).fill(C.pink);
  doc.rect(width * 0.62, bandHeight, width * 0.38, 6).fill(C.orange);

  doc.font('Helvetica-Bold').fontSize(9).fillColor(C.lime).text('BRAND HEALTH REPORT', MARGIN, MARGIN, { characterSpacing: 1.5 });
  doc.font('Helvetica-Bold').fontSize(30).fillColor('#ffffff').text(plain(report.firmName), MARGIN, MARGIN + 30, { width: width - MARGIN * 2 - 190 });
  const dateLine = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  doc.font('Helvetica').fontSize(10).fillColor('#bdbdbd').text(`${dateLine}  |  ${plain(report.label)}`, MARGIN, doc.y + 8, { width: width - MARGIN * 2 - 190 });

  SVGtoPDF(doc, chartsLib.gauge(report.showScore ? report.publicScore : null, { dark: true }).replace(/(<svg[^>]*?)\swidth="[\d.]+"\sheight="[\d.]+"/, '$1'), width - MARGIN - 175, MARGIN + 10, { width: 175, height: 175, preserveAspectRatio: 'xMinYMin meet' });

  // Key stats
  const stats = [
    ['Points earned', `${report.pointsEarned} of ${report.pointsAssessed}`],
    ['Assessed', `${report.pointsAssessed} of 40 points`],
    ['Competitive rank', report.rank ? `${report.rank} of ${report.rankOf}` : 'Not ranked']
  ];
  const statTop = 268;
  const statW = (width - MARGIN * 2 - 24) / 3;
  stats.forEach(([label, value], index) => {
    const x = MARGIN + index * (statW + 12);
    doc.roundedRect(x, statTop, statW, 64, 6).fill('#1f1f1f');
    doc.font('Helvetica').fontSize(8.5).fillColor('#bdbdbd').text(label.toUpperCase(), x + 12, statTop + 12, { width: statW - 24, characterSpacing: 0.8 });
    doc.font('Helvetica-Bold').fontSize(15).fillColor('#ffffff').text(plain(value), x + 12, statTop + 30, { width: statW - 24 });
  });
  doc.font('Helvetica').fontSize(8.5).fillColor('#9a9a9a').text(plain(report.gradeLabel || ''), MARGIN, 352, { width: width - MARGIN * 2 });
  if (!report.showScore) {
    doc.font('Helvetica-Bold').fontSize(10).fillColor(C.orange).text('Not enough public information for a reliable score. This report focuses on first steps.', MARGIN, 372, { width: width - MARGIN * 2 });
  }

  // Key findings
  let y = bandHeight + 34;
  doc.font('Helvetica-Bold').fontSize(16).fillColor(C.ink).text('Executive summary', MARGIN, y);
  y = doc.y + 10;
  const findings = [
    ['Competitive position', report.rankLine, C.orange],
    ['Greatest strength', report.strength, C.good],
    ['Biggest opportunity', report.gap, C.low],
    ['Recommended first move', report.firstMove, C.pink]
  ].filter(([, value]) => value);
  for (const [label, value, colour] of findings) {
    doc.rect(MARGIN, y + 2, 3, 12).fill(colour);
    doc.font('Helvetica-Bold').fontSize(9).fillColor(C.muted).text(label.toUpperCase(), MARGIN + 12, y, { characterSpacing: 0.8 });
    doc.font('Helvetica').fontSize(10.5).fillColor(C.ink).text(plain(value), MARGIN + 12, doc.y + 3, { width: width - MARGIN * 2 - 12, lineGap: 2 });
    y = doc.y + 12;
  }
  if (report.unchecked && report.unchecked.length) {
    doc.font('Helvetica').fontSize(9).fillColor(C.muted).text(`Not assessed in this report: ${report.unchecked.join(', ')}. These are excluded from the score rather than counted against you.`, MARGIN, y + 4, { width: width - MARGIN * 2 });
  }
}

function drawScorecard(doc, layout, report, charts) {
  layout.sectionHeader('', 'Your scorecard', 'We assess eight areas buyers check before they shortlist a supplier. Each is graded from 0 to 3 against a fixed standard and weighted by its importance to buyers.');
  drawSvg(doc, layout, charts.pointsDonut, { width: layout.width * 0.72, title: 'How your 40 points break down' });
  drawSvg(doc, layout, charts.itemBars, { title: 'Points earned and available, by area' });
}

function svgSize(svgString) {
  const match = String(svgString).match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  return match ? { w: Number(match[1]), h: Number(match[2]) } : { w: 1, h: 1 };
}

/** Draws an SVG chart at the current position, scaled to the given width, keeping a page break clean. */
function drawSvg(doc, layout, svgString, { width, x, title } = {}) {
  if (!svgString) return;
  const size = svgSize(svgString);
  const w = Math.min(width || layout.width, layout.width);
  const h = (size.h / size.w) * w;
  layout.ensure(h + (title ? 22 : 8));
  if (title) {
    doc.font('Helvetica-Bold').fontSize(9).fillColor(C.muted).text(plain(title).toUpperCase(), layout.left, doc.y, { characterSpacing: 0.8 });
    doc.y += 6;
  }
  const top = doc.y;
  // Drop the fixed pixel size so the chart scales to the width given here.
  const scalable = String(svgString).replace(/(<svg[^>]*?)\swidth="[\d.]+"\sheight="[\d.]+"/, '$1');
  SVGtoPDF(doc, scalable, x !== undefined ? x : layout.left, top, { width: w, height: h, preserveAspectRatio: 'xMinYMin meet' });
  doc.y = top + h + 10;
}

function drawHeadersAndFooters(doc, report) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    if (i > 0) {
      doc.font('Helvetica-Bold').fontSize(8).fillColor(C.ink).text(plain(report.firmName), MARGIN, 26, { width: 300, lineBreak: false });
      doc.font('Helvetica').fontSize(8).fillColor(C.faint).text('Brand health report', doc.page.width - MARGIN - 200, 26, { width: 200, align: 'right', lineBreak: false });
      doc.moveTo(MARGIN, 40).lineTo(doc.page.width - MARGIN, 40).lineWidth(0.5).strokeColor(C.line).stroke();
    }
    const footerY = doc.page.height - 34;
    doc.font('Helvetica').fontSize(7.5).fillColor(C.faint)
      .text(`Based on public information only. Method version ${plain(report.modelVersion || '')}.`, MARGIN, footerY, { width: 380, lineBreak: false });
    doc.text(`Page ${i + 1} of ${range.count}`, doc.page.width - MARGIN - 100, footerY, { width: 100, align: 'right', lineBreak: false });
    doc.page.margins.bottom = bottom;
  }
}

function drawPart(doc, layout, number, part, key, charts) {
  const hasContent = (part.blocks && part.blocks.length) || part.table || part.intro;
  if (!hasContent) return;

  if (key === 'whereToStart') {
    layout.sectionHeader(number, part.title);
    layout.card({ heading: 'Recommended first move', lines: [part.intro], accent: C.pink, tint: '#fff0f4' });
    if (part.plan && part.plan.length) {
      layout.table({
        columns: ['When', 'Action', 'Owner', 'Success looks like'],
        widths: [86, 170, 104, layout.width - 360],
        rows: part.plan.map((step) => [step.place, `${step.item}: ${step.firstStep}`, step.owner, step.doneWhen]),
        size: 8
      });
    }
    const closing = (part.blocks || []).filter((block) => /Day 90/.test(block.heading));
    for (const block of closing) layout.card({ heading: block.heading, lines: block.lines, accent: C.lime, tint: '#f6fbe3' });
    return;
  }

  layout.sectionHeader(number, part.title, part.intro);
  if (key === 'whereYouStand') {
    drawSvg(doc, layout, charts.rivalBars, { title: 'How you compare (score out of 100)' });
    drawSvg(doc, layout, charts.radar, { title: 'Strengths and gaps against competitors' });
  }
  if (key === 'buyerQuestions') {
    drawSvg(doc, layout, charts.questionBars, { title: 'Buyer questions answered, out of 12' });
  }
  if (part.table) {
    layout.table({ columns: part.table.columns, rows: part.table.rows, colourCells: key === 'whereYouStand' || key === 'buyerQuestions' });
  }
  for (const block of part.blocks || []) {
    if (!block.lines || !block.lines.length) continue;
    let accent = C.pink;
    let tint = C.paper;
    if (key === 'gaps') {
      const grade = Number(((block.lines[0] || '').match(/grade ([0-3]) of 3/i) || [])[1]);
      const tone = gradeColours(Number.isNaN(grade) ? null : grade);
      accent = tone.fg;
    }
    if (key === 'howToInvest') {
      accent = /yourself/i.test(block.heading) ? C.good : (/guidance/i.test(block.heading) ? C.orange : (/Expert/.test(block.heading) ? C.low : C.faint));
      tint = '#fbfbfb';
    }
    layout.card({ heading: block.heading, lines: block.lines, accent, tint });
  }
}

function drawMethod(doc, layout, report) {
  doc.addPage();
  doc.y = MARGIN + HEADER_SPACE;
  layout.sectionHeader('', 'About this assessment', 'Your score is calculated from graded public evidence using a fixed method, so the same evidence always produces the same result.');
  layout.table({
    columns: ['Area', 'Weight', 'Grade 0', 'Grade 1', 'Grade 2', 'Grade 3'],
    widths: [92, 44, ...Array(4).fill((layout.width - 136) / 4)],
    rows: ITEMS.map((item) => [item.name, String(item.weight), item.grades[0], item.grades[1], item.grades[2], item.grades[3]]),
    size: 7.5
  });
  const rules = [
    'Every grade is backed by evidence: we keep the source, the text assessed, the date and a supporting quote.',
    'If we looked and found nothing, the grade is 0. If a source could not be read, that area is excluded rather than counted against you.',
    'Score = points earned / points assessed x 100. If fewer than 30 of 40 points can be assessed, we give first steps instead of a score.',
    'Competitors are graded on the same areas, and the ranking uses only areas assessed for every firm.',
    'Any disputed grade is settled by a specialist before the report is released.',
    `How grades were produced for this report: ${report.gradeLabel || 'not recorded'}`
  ];
  layout.card({ heading: 'Our principles', lines: rules, accent: C.ink, tint: C.paper });
  layout.card({
    heading: 'Research referenced in this report',
    lines: [
      'Bain & Company (2026): about 90% of B2B buyers buy from the shortlist they start with, citing wider research.',
      'John Dawes, Ehrenberg-Bass Institute, for the LinkedIn B2B Institute: only about 5% of B2B buyers are in the market in a given quarter.',
      'Harvard Business Review (2011), "The Short Life of Online Sales Leads": contacting a lead within an hour made qualifying it nearly seven times as likely.',
      'PwC India Family Business Survey 2023, citing Edelman: family businesses score about 12 points higher on trust than business in general.',
      'Research figures illustrate general principles. They are not a forecast of returns for any individual business.'
    ],
    accent: C.orange,
    tint: '#fff6ef'
  });
}

function writeReportPdf(assessmentId, report, charts) {
  const chartSet = charts || chartsLib.reportCharts(report, null) || {};
  fs.mkdirSync(PDF_DIR, { recursive: true });
  const filePath = path.join(PDF_DIR, `${assessmentId}.pdf`);
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
    bufferPages: true,
    info: { Title: `${plain(report.firmName)} - Brand health report`, Author: 'Brand Diagnostic' }
  });
  const stream = fs.createWriteStream(filePath);
  doc.pipe(stream);
  const layout = createLayout(doc);

  drawCover(doc, report);

  doc.addPage();
  doc.y = MARGIN + HEADER_SPACE;
  drawScorecard(doc, layout, report, chartSet);

  let number = 1;
  for (const key of PART_ORDER) {
    const part = report.parts && report.parts[key];
    if (!part) continue;
    if (key === 'whereYouStand' || key === 'gaps' || key === 'whereToStart') {
      doc.addPage();
      doc.y = MARGIN + HEADER_SPACE;
    }
    drawPart(doc, layout, number, part, key, chartSet);
    number += 1;
  }

  drawMethod(doc, layout, report);
  drawHeadersAndFooters(doc, report);
  doc.end();

  return new Promise((resolve, reject) => {
    stream.on('finish', () => resolve(filePath));
    stream.on('error', reject);
  });
}

module.exports = { writeReportPdf, PART_ORDER };
