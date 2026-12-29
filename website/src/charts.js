'use strict';

// Server-side SVG charts. The same SVG is inlined on the web page and drawn into the PDF
// (through svg-to-pdfkit), so both always match. Text is kept to Latin-1 for the PDF fonts.

const { PUBLIC_POINTS } = require('./model');

const COLOURS = {
  ink: '#141414',
  muted: '#5c5c5c',
  faint: '#9a9a9a',
  grid: '#e4e4e4',
  firm: '#ff5b8a',
  firmDark: '#e23a6d',
  orange: '#ff7a3d',
  toGain: '#ffd3df',
  unchecked: '#ececec',
  good: '#1f6b3a',
  mid: '#c77700',
  low: '#b3264f'
};
const RIVAL_COLOURS = ['#3ec6e0', '#8f6bd8', '#5ed48a', '#f2b233'];
const FONT = 'Helvetica, Arial, sans-serif';

function esc(value) {
  return String(value ?? '')
    .replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function short(name, max = 22) {
  const clean = String(name || '').replace(/\s+(Pvt\.?\s*)?(Ltd\.?|Limited|Private Limited)$/i, '').replace(/\s*\(India\)/i, '');
  return clean.length > max ? `${clean.slice(0, max - 1)}.` : clean;
}

function svg(width, height, body, title) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(title)}" font-family="${FONT}">${body}</svg>`;
}

function text(x, y, value, { size = 11, weight = 'normal', fill = COLOURS.ink, anchor = 'start' } = {}) {
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(value)}</text>`;
}

function arcPath(cx, cy, r, startAngle, endAngle) {
  const x1 = cx + r * Math.cos(startAngle);
  const y1 = cy + r * Math.sin(startAngle);
  const x2 = cx + r * Math.cos(endAngle);
  const y2 = cy + r * Math.sin(endAngle);
  const large = endAngle - startAngle > Math.PI ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

/** Score gauge: a ring filled to the score, with the number in the middle. */
function gauge(score, { label = 'Public Brand Score', dark = false } = {}) {
  const size = 220;
  const cx = size / 2;
  const cy = size / 2;
  const r = 84;
  const track = dark ? '#2b2b2b' : '#efefef';
  const textFill = dark ? '#ffffff' : COLOURS.ink;
  const subFill = dark ? '#bdbdbd' : COLOURS.muted;
  let body = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${track}" stroke-width="18"/>`;
  const has = score !== null && score !== undefined;
  if (has && score > 0) {
    const fraction = Math.min(score, 99.9) / 100;
    const start = -Math.PI / 2;
    body += `<path d="${arcPath(cx, cy, r, start, start + fraction * 2 * Math.PI)}" fill="none" stroke="${COLOURS.firm}" stroke-width="18" stroke-linecap="round"/>`;
  }
  body += text(cx, cy + 14, has ? String(score) : '-', { size: 52, weight: 'bold', fill: textFill, anchor: 'middle' });
  body += text(cx, cy + 36, has ? 'out of 100' : 'not enough data', { size: 11, fill: subFill, anchor: 'middle' });
  body += text(cx, size - 4, label.toUpperCase(), { size: 10, weight: 'bold', fill: subFill, anchor: 'middle' });
  return svg(size, size, body, `${label}: ${has ? score : 'not scored'}`);
}

/** Donut of the 40 public points: earned, still to gain, not checked. */
function pointsDonut(rows) {
  const earned = rows.reduce((sum, row) => sum + (row.pointsEarned || 0), 0);
  const assessed = rows.reduce((sum, row) => sum + (row.grade !== null ? row.weight : 0), 0);
  const toGain = Math.max(0, assessed - earned);
  const unchecked = PUBLIC_POINTS - assessed;
  const parts = [
    { label: 'Points earned', value: earned, colour: COLOURS.firm },
    { label: 'Points available', value: toGain, colour: COLOURS.toGain },
    { label: 'Not assessed', value: unchecked, colour: COLOURS.unchecked }
  ].filter((part) => part.value > 0.05);
  const width = 420;
  const height = 220;
  const cx = 110;
  const cy = 110;
  const r = 78;
  let angle = -Math.PI / 2;
  let body = '';
  for (const part of parts) {
    const sweep = (part.value / PUBLIC_POINTS) * 2 * Math.PI;
    const end = angle + Math.min(sweep, 2 * Math.PI - 0.0001);
    body += `<path d="${arcPath(cx, cy, r, angle, end)}" fill="none" stroke="${part.colour}" stroke-width="30"/>`;
    angle += sweep;
  }
  body += text(cx, cy + 4, `${Math.round(earned * 10) / 10}`, { size: 30, weight: 'bold', anchor: 'middle' });
  body += text(cx, cy + 24, `of ${PUBLIC_POINTS} points`, { size: 11, fill: COLOURS.muted, anchor: 'middle' });
  parts.forEach((part, index) => {
    const y = 70 + index * 40;
    body += `<rect x="232" y="${y - 12}" width="14" height="14" rx="3" fill="${part.colour}"/>`;
    body += text(254, y, part.label, { size: 12, weight: 'bold' });
    body += text(254, y + 16, `${Math.round(part.value * 10) / 10} points (${Math.round((part.value / PUBLIC_POINTS) * 100)}%)`, { size: 11, fill: COLOURS.muted });
  });
  return svg(width, height, body, 'Where the 40 public points stand');
}

/** Per-item stacked bars: earned and still to gain, out of each item's weight. */
function itemBars(rows) {
  const width = 640;
  const rowH = 34;
  const labelW = 150;
  const scale = (width - labelW - 110) / 7;
  const height = rows.length * rowH + 40;
  let body = '';
  for (let w = 0; w <= 7; w += 1) {
    const x = labelW + w * scale;
    body += `<line x1="${x}" y1="18" x2="${x}" y2="${height - 18}" stroke="${COLOURS.grid}" stroke-width="1"/>`;
    body += text(x, height - 4, String(w), { size: 9, fill: COLOURS.faint, anchor: 'middle' });
  }
  rows.forEach((row, index) => {
    const y = 24 + index * rowH;
    body += text(0, y + 13, row.name, { size: 11, weight: 'bold' });
    if (row.grade === null) {
      body += `<rect x="${labelW}" y="${y}" width="${row.weight * scale}" height="18" rx="4" fill="${COLOURS.unchecked}"/>`;
      body += text(labelW + row.weight * scale + 8, y + 13, 'not assessed', { size: 10, fill: COLOURS.faint });
      return;
    }
    const earnedW = (row.pointsEarned || 0) * scale;
    body += `<rect x="${labelW}" y="${y}" width="${row.weight * scale}" height="18" rx="4" fill="${COLOURS.toGain}"/>`;
    if (earnedW > 0) body += `<rect x="${labelW}" y="${y}" width="${earnedW}" height="18" rx="4" fill="${COLOURS.firm}"/>`;
    body += text(labelW + row.weight * scale + 8, y + 13, `${row.pointsEarned} / ${row.weight}`, { size: 10.5, weight: 'bold' });
  });
  const legendY = 10;
  body += `<rect x="${width - 205}" y="${legendY - 9}" width="10" height="10" rx="2" fill="${COLOURS.firm}"/>`;
  body += text(width - 190, legendY, 'Earned', { size: 10, fill: COLOURS.muted });
  body += `<rect x="${width - 130}" y="${legendY - 9}" width="10" height="10" rx="2" fill="${COLOURS.toGain}"/>`;
  body += text(width - 115, legendY, 'Available', { size: 10, fill: COLOURS.muted });
  return svg(width, height, body, 'Points earned and still to gain by item');
}

/** Radar of grades (0-3) for the firm and each rival, on items graded for every firm. */
function radar(grid, firmName) {
  const width = 700;
  const height = 440;
  const cx = 250;
  const cy = 222;
  const r = 138;
  const axes = grid.filter((row) => row.firm !== null && row.rivals.every((rival) => rival.grade !== null));
  if (axes.length < 3) {
    return svg(width, 80, text(0, 40, 'Too few areas could be assessed for every firm to draw this comparison.', { size: 12, fill: COLOURS.muted }), 'Comparison chart not available');
  }
  const angle = (index) => -Math.PI / 2 + (index / axes.length) * 2 * Math.PI;
  const point = (index, grade) => {
    const radius = (grade / 3) * r;
    return [cx + radius * Math.cos(angle(index)), cy + radius * Math.sin(angle(index))];
  };
  let body = '';
  for (let level = 1; level <= 3; level += 1) {
    const ring = axes.map((_, index) => point(index, level).map((v) => v.toFixed(1)).join(',')).join(' ');
    body += `<polygon points="${ring}" fill="${level === 3 ? '#fafafa' : 'none'}" stroke="${COLOURS.grid}" stroke-width="1"/>`;
    body += text(cx + 4, cy - (level / 3) * r + 12, String(level), { size: 9, fill: COLOURS.faint });
  }
  axes.forEach((row, index) => {
    const [x, y] = point(index, 3);
    body += `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${COLOURS.grid}" stroke-width="1"/>`;
    const [lx, ly] = point(index, 3.4);
    const anchor = Math.abs(lx - cx) < 10 ? 'middle' : (lx > cx ? 'start' : 'end');
    body += text(lx, ly + (ly > cy + 10 ? 12 : 4), row.name, { size: 10.5, weight: 'bold', fill: COLOURS.muted, anchor });
  });
  const series = [
    ...axes[0].rivals.map((rival, rivalIndex) => ({
      name: rival.name,
      colour: RIVAL_COLOURS[rivalIndex % RIVAL_COLOURS.length],
      grades: axes.map((row) => row.rivals[rivalIndex].grade),
      firm: false
    })),
    { name: firmName, colour: COLOURS.firm, grades: axes.map((row) => row.firm), firm: true }
  ];
  for (const s of series) {
    const pts = s.grades.map((grade, index) => point(index, grade).map((v) => v.toFixed(1)).join(',')).join(' ');
    body += s.firm
      ? `<polygon points="${pts}" fill="${COLOURS.firm}" fill-opacity="0.22" stroke="${COLOURS.firmDark}" stroke-width="2.5"/>`
      : `<polygon points="${pts}" fill="none" stroke="${s.colour}" stroke-width="1.8" stroke-dasharray="5 3"/>`;
    if (s.firm) {
      s.grades.forEach((grade, index) => {
        const [x, y] = point(index, grade);
        body += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="${COLOURS.firmDark}"/>`;
      });
    }
  }
  const legendX = 500;
  [...series].reverse().forEach((s, index) => {
    const y = 120 + index * 28;
    body += s.firm
      ? `<rect x="${legendX}" y="${y - 10}" width="18" height="12" rx="2" fill="${COLOURS.firm}" fill-opacity="0.5" stroke="${COLOURS.firmDark}" stroke-width="1.5"/>`
      : `<line x1="${legendX}" y1="${y - 4}" x2="${legendX + 18}" y2="${y - 4}" stroke="${s.colour}" stroke-width="2.5" stroke-dasharray="5 3"/>`;
    body += text(legendX + 26, y, short(s.name, 24), { size: 11, weight: s.firm ? 'bold' : 'normal' });
  });
  body += text(legendX, 100, 'Grade 0 (centre) to 3 (edge)', { size: 9.5, fill: COLOURS.faint });
  return svg(width, height, body, 'Item grades compared with rivals');
}

/** Horizontal bars of the comparable score (items checked for every firm). */
function rivalBars(comparison, firmName) {
  const rows = [...(comparison || [])].filter((row) => row.comparableScore !== null).sort((a, b) => b.comparableScore - a.comparableScore);
  const width = 640;
  const rowH = 36;
  const labelW = 190;
  const barW = width - labelW - 60;
  const height = rows.length * rowH + 34;
  let body = '';
  for (let v = 0; v <= 100; v += 25) {
    const x = labelW + (v / 100) * barW;
    body += `<line x1="${x}" y1="8" x2="${x}" y2="${height - 20}" stroke="${COLOURS.grid}" stroke-width="1"/>`;
    body += text(x, height - 6, String(v), { size: 9, fill: COLOURS.faint, anchor: 'middle' });
  }
  rows.forEach((row, index) => {
    const y = 12 + index * rowH;
    const isFirm = row.name === 'firm';
    const name = isFirm ? firmName : row.name;
    body += text(0, y + 15, short(name, 28), { size: 11, weight: isFirm ? 'bold' : 'normal' });
    const w = Math.max(2, (row.comparableScore / 100) * barW);
    body += `<rect x="${labelW}" y="${y}" width="${w.toFixed(1)}" height="22" rx="5" fill="${isFirm ? COLOURS.firm : '#cfd6dc'}"/>`;
    body += text(labelW + w + 8, y + 15, String(row.comparableScore), { size: 11, weight: 'bold', fill: isFirm ? COLOURS.firmDark : COLOURS.muted });
  });
  return svg(width, height, body, 'Comparable score against rivals');
}

/** Bars of buyer questions answered (of 12) for the firm and each rival. */
function questionBars(subjects) {
  const rows = (subjects || []).filter((subject) => subject.reachable).map((subject) => ({
    name: subject.name,
    isFirm: subject.isFirm,
    answered: subject.coverage.filter((row) => row.answered).length,
    total: subject.coverage.length
  }));
  if (!rows.length) return '';
  const width = 640;
  const rowH = 34;
  const labelW = 190;
  const total = rows[0].total || 12;
  const cell = (width - labelW - 70) / total;
  const height = rows.length * rowH + 16;
  let body = '';
  rows.forEach((row, index) => {
    const y = 8 + index * rowH;
    body += text(0, y + 14, short(row.name, 28), { size: 11, weight: row.isFirm ? 'bold' : 'normal' });
    for (let i = 0; i < total; i += 1) {
      const fill = i < row.answered ? (row.isFirm ? COLOURS.firm : '#9fb3c2') : COLOURS.unchecked;
      body += `<rect x="${(labelW + i * cell).toFixed(1)}" y="${y}" width="${(cell - 3).toFixed(1)}" height="20" rx="3" fill="${fill}"/>`;
    }
    body += text(labelW + total * cell + 6, y + 14, `${row.answered}/${total}`, { size: 11, weight: 'bold', fill: row.isFirm ? COLOURS.firmDark : COLOURS.muted });
  });
  return svg(width, height, body, 'Buyer questions answered');
}

function freeCharts(free, firmName) {
  if (!free) return null;
  return {
    gauge: gauge(free.showScore ? free.publicScore : null),
    pointsDonut: pointsDonut(free.rows || []),
    itemBars: itemBars(free.rows || []),
    radar: free.grid ? radar(free.grid, firmName) : '',
    rivalBars: free.comparison ? rivalBars(free.comparison, firmName) : ''
  };
}

function reportCharts(report, paidInsights) {
  if (!report) return null;
  return {
    ...freeCharts(report, report.firmName),
    questionBars: paidInsights && paidInsights.buyerQuestions ? questionBars(paidInsights.buyerQuestions) : ''
  };
}

module.exports = {
  gauge,
  pointsDonut,
  itemBars,
  radar,
  rivalBars,
  questionBars,
  freeCharts,
  reportCharts
};
