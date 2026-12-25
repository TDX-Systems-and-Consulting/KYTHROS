// PDF_V1: turns a bot's writing into a real, printable PDF. Same light formatting as chat, plus
// [ ] checkboxes and ___ writing lines for workbooks. Text only goes in as text, so nothing can run.
const PDFDocument = require('pdfkit'), fontkit = require('fontkit'), path = require('path'), fs = require('fs');
const F = (n) => path.join(__dirname, 'fonts', n);
const FILES = { r: 'Inter-Regular.otf', b: 'Inter-Bold.otf', i: 'Inter-Italic.otf', bi: 'Inter-BoldItalic.otf', x: 'DejaVuSans.ttf' };
const COLORS = { navy: '#1f3a6e', purple: '#4c2a85', maroon: '#7a1f3d', orange: '#b4541a', green: '#1f6b4a', black: '#1a1a1a' };
let faces = null;
const load = () => faces || (faces = Object.fromEntries(Object.entries(FILES).map(([k, f]) => { const data = fs.readFileSync(F(f)); return [k, { data, font: fontkit.create(data) }]; })));
const PAGE_LIMIT = 400;

// Split text by which font can draw it: Inter first, DejaVu for Hebrew and other scripts, drop what neither has (emoji).
function byFont(text, face) {
  const out = []; const fs_ = load();
  for (const ch of String(text)) {
    const cp = ch.codePointAt(0);
    const f = cp < 0x250 && cp >= 0x20 || cp === 10 || cp === 9 || fs_[face].font.hasGlyphForCodePoint(cp) ? face : fs_.x.font.hasGlyphForCodePoint(cp) ? 'x' : null;
    if (!f) continue;
    if (out.length && out[out.length - 1].f === f) out[out.length - 1].t += ch; else out.push({ f, t: ch });
  }
  return out;
}
// **bold**, *italic*, `code`, [label](https://...) -> styled runs
function runs(text, base = '') {
  const out = [], re = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\((https:\/\/[^\s)]+)\)|(?<![\w*])\*([^*\s][^*]*?)\*(?![\w*])/g;
  let at = 0, m; const s = String(text);
  const push = (t, st, link) => { if (t) for (const r of byFont(t, (st.includes('b') ? 'b' : '') + (st.includes('i') ? 'i' : '') || 'r')) out.push({ ...r, link }); };
  while ((m = re.exec(s))) {
    push(s.slice(at, m.index), base);
    if (m[1] != null) out.push(...runs(m[1], base + 'b')); else if (m[2] != null) push(m[2], base); else if (m[3] != null) push(m[3], base, m[4]); else out.push(...runs(m[5], base + 'i'));
    at = m.index + m[0].length;
  }
  push(s.slice(at), base); return out;
}
const plain = (t) => runs(t).map((r) => r.t).join('');

// doc: { title, subtitle, author, color, binder, newPages, contents, sections: [{ title, body }] } -> { buffer, pages }
function makePdf(d) {
  const color = COLORS[d.color] || COLORS.navy, side = d.binder ? 68 : 60, top = 60, bottom = 64;
  const doc = new PDFDocument({ size: 'LETTER', margins: { top, bottom, left: side, right: side }, bufferPages: true, autoFirstPage: false, info: { Title: d.title, Author: d.author || 'Jaxed' } });
  const chunks = []; doc.on('data', (c) => chunks.push(c)); const done = new Promise((r, j) => { doc.on('end', () => r(Buffer.concat(chunks))); doc.on('error', j); });
  for (const [k, v] of Object.entries(load())) doc.registerFont(k, v.data); doc.font('r'); require('./pdftext')(doc);
  const W = 612 - side * 2, floor = 792 - bottom; let pages = 0;
  const page = () => { if (++pages > PAGE_LIMIT) throw new Error(`That came out longer than ${PAGE_LIMIT} pages. Split it into two documents.`); doc.addPage(); };
  doc.on('pageAdded', () => { doc.x = side; });
  const room = (h) => { if (doc.y + h > floor) page(); };
  // Own line breaking, so words never split from their punctuation where the style changes, and no single line is
  // left alone at the top or bottom of a page.
  function lay(text, size, width, base) {
    const words = [[]]; // a word is a list of styled pieces with no space inside
    for (const r of runs(text, base)) r.t.split(/( +|\n|\t)/).forEach((t) => { if (!t) return; if (/^\s/.test(t)) { if (words[words.length - 1].length) words.push([]); if (t === '\n') { words[words.length - 1].nl = true; } } else words[words.length - 1].push({ ...r, t }); });
    const lines = [[]]; let at = 0; doc.fontSize(size); const space = doc.font('r').fontSize(size).widthOfString(' ');
    for (const w of words) {
      if (w.nl && lines[lines.length - 1].length) { lines.push([]); at = 0; } if (!w.length) continue;
      let ww = 0; for (const p of w) { p.w = doc.font(p.f).fontSize(size).widthOfString(p.t); ww += p.w; }
      if (ww > width) { // a very long web address: break it by letters
        for (const p of w) for (const ch of p.t) { const cw = doc.font(p.f).fontSize(size).widthOfString(ch); if (at + cw > width) { lines.push([]); at = 0; } const L = lines[lines.length - 1], e = L[L.length - 1]; if (e && e.src === p) { e.t += ch; e.w += cw; } else L.push({ ...p, src: p, t: ch, w: cw, x: at }); at += cw; } at += space; continue;
      }
      if (at + ww > width && lines[lines.length - 1].length) { lines.push([]); at = 0; }
      for (const p of w) { lines[lines.length - 1].push({ ...p, x: at }); at += p.w; } at += space;
    }
    return lines.filter((l) => l.length);
  }
  const lineH = (size, gap) => size * 1.21 + gap;
  const write = (text, { size = 11, x = side, width = W, gap = 3.2, base = '', ink = '#1a1a1a', align = 'left' } = {}) => {
    const lines = lay(text, size, width, base), h = lineH(size, gap);
    lines.forEach((l, n) => {
      const left = lines.length - n, fits = Math.floor((floor - doc.y + 0.5) / h);
      if (fits < 1 || (n > 0 && left === 2 && fits === 1) || (n === 0 && left > 2 && fits === 1)) page();
      const wide = l[l.length - 1].x + l[l.length - 1].w, off = align === 'center' ? (width - wide) / 2 : 0, y = doc.y;
      // Neighbouring pieces in the same style are drawn together so copied text keeps its spaces.
      const segs = []; for (const p of l) { const e = segs[segs.length - 1]; if (e && e.f === p.f && e.link === p.link) { e.t += (p.x - (e.x + e.w) > 0.01 ? ' ' : '') + p.t; e.w = p.x + p.w - e.x; } else segs.push({ ...p }); }
      segs.forEach((p, k) => { doc.font(p.f).fontSize(size).fillColor(p.link ? '#1f4fb4' : ink).text(p.t + (segs[k + 1] && segs[k + 1].x - (p.x + p.w) > 0.01 ? ' ' : ''), x + off + p.x, y, { lineBreak: false }); if (p.link) { doc.link(x + off + p.x, y, p.w, h, p.link); doc.moveTo(x + off + p.x, y + size * 1.12).lineTo(x + off + p.x + p.w, y + size * 1.12).lineWidth(0.5).strokeColor('#1f4fb4').stroke(); } });
      doc.x = side; doc.y = y + h;
    });
  };
  const heightOf = (text, size, width, bold, gap = 2) => Math.max(1, lay(text, size, width, bold ? 'b' : '').length) * lineH(size, gap);

  function table(head, rows) {
    const n = head.length, len = head.map((h, i) => Math.min(46, Math.max(plain(h).length, ...rows.map((r) => Math.min(60, plain(r[i] || '').length)), 5))), sum = len.reduce((a, b) => a + b, 0);
    const w = len.map((l) => (l / sum) * W), x = w.map((_, i) => side + w.slice(0, i).reduce((a, b) => a + b, 0)), size = n > 5 ? 8.5 : 9.5;
    const row = (cells, bold) => {
      const h = Math.min(Math.max(...cells.map((c, i) => heightOf(c || '', size, w[i] - 12, bold))) + 10, floor - top);
      if (doc.y + h > floor) { page(); if (!bold) row(head, true); }
      const y = doc.y; if (bold) doc.rect(side, y, W, h).fill('#eceff5');
      cells.forEach((c, i) => { doc.y = y + 5; write(c || '', { size, x: x[i] + 6, width: w[i] - 12, gap: 2, base: bold ? 'b' : '' }); });
      doc.moveTo(side, y + h).lineTo(side + W, y + h).lineWidth(0.5).strokeColor('#c4c9d4').stroke(); doc.x = side; doc.y = y + h;
    };
    room(60); row(head, true); rows.forEach((r) => row(head.map((_, i) => r[i] || ''), false)); doc.y += 10;
  }
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

  const LINE = /^\s*_{3,}\s*$/, HEAD = /^\s*#{1,6}\s/, LABEL = /^\s*\*\*[^*]{1,70}\*\*:?\s*$/, SHORT = /^\s*\*\*[^*]{1,30}\*\*:?\s.{1,60}$/;
  // How much must stay together starting at line i: headings and labels with the start of what they introduce,
  // and a question with the lines to answer it on.
  function together(L, i, depth = 0) {
    while (i < L.length && !L[i].trim()) i++; if (i >= L.length || depth > 4) return 0; const l = L[i];
    if (HEAD.test(l)) { let k = i + 1; while (k < L.length && !L[k].trim()) k++; const own = /^\s*#{1,2}\s/.test(l) ? 36 : 26;
      return own + (k < L.length && SHORT.test(L[k]) ? 24 + together(L, k + 1, depth + 1) : together(L, i + 1, depth + 1)); } // "Read: James 1:5-11" under a heading is not enough on its own
    if (LABEL.test(l)) return 24 + together(L, i + 1, depth + 1);
    if (LINE.test(l)) { let n = 0; while (i < L.length && (LINE.test(L[i]) || !L[i].trim())) if (LINE.test(L[i++])) n++; return Math.min(n, 4) * 26; }
    if (/^\s*\|/.test(l)) return 70;
    let k = i + 1; while (k < L.length && !L[k].trim()) k++;
    const h = heightOf(l.replace(/^\s*(>|[-*•]|\d+[.)])\s*(\[[ xX]\]\s*)?/, ''), 11, W - 30, false, 3.2) + 8;
    return k < L.length && LINE.test(L[k]) && h < 120 ? h + together(L, k, 5 > depth ? depth + 1 : depth) : Math.min(h, 58);
  }
  function body(text) {
    const L = String(text || '').replace(/\r/g, '').split('\n'); let i = 0, m;
    while (i < L.length) {
      const l = L[i];
      if (!l.trim()) { i++; continue; }
      if (HEAD.test(l) || LABEL.test(l) || /^\s*([-*•]|\d+[.)])\s/.test(l) || !/^\s*(_{3,}|\||>|-{3,}|\*{3,})/.test(l)) room(Math.min(together(L, i), 300));
      if (/^\s*_{3,}\s*$/.test(l)) { room(26); doc.y += 22; doc.moveTo(side, doc.y).lineTo(side + W, doc.y).lineWidth(0.6).strokeColor('#9aa1b0').stroke(); doc.y += LINE.test(L[i + 1] || '') || !(L[i + 1] || '').trim() && LINE.test(L[i + 2] || '') ? 4 : 12; i++; continue; }
      if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { room(20); doc.y += 6; doc.moveTo(side, doc.y).lineTo(side + W, doc.y).lineWidth(0.5).strokeColor('#d3d7e0').stroke(); doc.y += 12; i++; continue; }
      if ((m = /^\s*(#{1,6})\s+(.*)/.exec(l))) { const big = m[1].length <= 2; if (doc.y > top + 4) doc.y += big ? 10 : 6; write(m[2], { size: big ? 14.5 : 12, base: 'b', ink: color, gap: 2 }); doc.y += 4; i++; continue; }
      if (/^\s*\|.*\|/.test(l) && /^[\s|:-]+$/.test(L[i + 1] || 'x') && /-/.test(L[i + 1])) { const head = cells(l), rows = []; i += 2; while (i < L.length && /^\s*\|/.test(L[i])) rows.push(cells(L[i++])); table(head, rows); continue; }
      if (/^\s*>\s?/.test(l)) {
        const q = []; while (i < L.length && /^\s*>\s?/.test(L[i])) q.push(L[i++].replace(/^\s*>\s?/, ''));
        const t = q.join('\n').trim(), h = heightOf(t, 11, W - 30, false) + 14; room(Math.min(h, 200)); const y = doc.y, pg = pages;
        doc.y += 5; write(t, { x: side + 18, width: W - 30, base: 'i', ink: '#333a49' }); if (pg === pages) doc.rect(side, y, 3, doc.y - y + 3).fill(color); doc.y += 9; continue;
      }
      if ((m = /^(\s*)(?:([-*•])|(\d+)[.)])\s+(.*)/.exec(l))) {
        const deep = Math.min(2, Math.floor(m[1].length / 2)), x = side + 4 + deep * 16; let t = m[4]; const box = /^\[( |x|X)\]\s+/.exec(t); if (box) t = t.slice(box[0].length);
        const y = doc.y;
        if (box) { doc.rect(x, y + 1.5, 9.5, 9.5).lineWidth(0.9).strokeColor('#5a6376').stroke(); if (box[1] !== ' ') doc.moveTo(x + 2, y + 6).lineTo(x + 4.2, y + 8.6).lineTo(x + 8, y + 3.4).lineWidth(1.3).stroke(); }
        else if (m[3]) doc.font('b').fontSize(10.5).fillColor(color).text(`${m[3]}.`, x - 2, y, { width: 22, lineBreak: false }); else doc.circle(x + 4, y + 6.4, 1.9).fill(color);
        doc.y = y; write(t, { x: x + (m[3] ? 20 : 16), width: W - (x - side) - 20 }); doc.y += 3; doc.x = side; i++; continue;
      }
      const p = []; while (i < L.length && L[i].trim() && !/^\s*(#{1,6}\s|[-*•]\s|\d+[.)]\s|\||>|_{3,}\s*$|-{3,}\s*$)/.test(L[i])) p.push(L[i++].trim()); if (!p.length) p.push(L[i++]);
      write(p.join(' ')); doc.y += 7; doc.x = side;
    }
  }

  // Cover
  const S = d.sections, cover = d.cover !== false && (S.length > 2 || d.cover === true), toc = d.contents !== false && S.length > 3, start = [];
  if (cover) {
    page(); doc.rect(0, 0, 612, 14).fill(color); doc.y = 250;
    write(d.title, { size: d.title.length > 60 ? 28 : 36, base: 'b', ink: color, align: 'center', gap: 4 }); doc.y += 14;
    if (d.subtitle) write(d.subtitle, { size: 14, ink: '#4a5265', align: 'center' });
    doc.rect(276, doc.y + 24, 60, 3).fill(color);
    if (d.author) { doc.y = 690; write(d.author, { size: 11, ink: '#4a5265', align: 'center' }); }
  }
  const perPage = 28, tocPages = toc ? Math.ceil(S.length / perPage) : 0, tocAt = pages; for (let k = 0; k < tocPages; k++) page();
  S.forEach((s, k) => {
    if (!pages || cover && k === 0 || tocPages && k === 0 || d.newPages !== false && k > 0) page(); else if (k) { doc.y += 14; room(90); }
    if (!cover && k === 0) { write(d.title, { size: 22, base: 'b', ink: color }); if (d.subtitle) { doc.y += 2; write(d.subtitle, { size: 11.5, ink: '#4a5265' }); } doc.y += 12; }
    start.push(pages);
    if (s.title && !(S.length === 1 && s.title === d.title)) { write(s.title, { size: 19, base: 'b', ink: color, gap: 2 }); doc.y += 5; doc.moveTo(side, doc.y).lineTo(side + 46, doc.y).lineWidth(2.4).strokeColor(color).stroke(); doc.y += 13; }
    body(s.body);
  });
  // The contents page is filled in last, when page numbers are known.
  for (let k = 0; k < tocPages; k++) {
    doc.switchToPage(tocAt + k); doc.x = side; doc.y = top; if (!k) write('Contents', { size: 19, base: 'b', ink: color }); doc.y = top + 42;
    S.slice(k * perPage, (k + 1) * perPage).forEach((s, j) => {
      const pg = start[k * perPage + j], y = doc.y, one = plain(s.title).slice(0, 74);
      doc.font('r').fontSize(11).fillColor('#1a1a1a').text(one, side, y, { width: W - 44, height: 14, ellipsis: true, lineBreak: false, goTo: `s${pg}` });
      doc.font('b').text(String(pg), side + W - 40, y, { width: 40, align: 'right', lineBreak: false }); doc.y = y + 22;
    });
  }
  const range = doc.bufferedPageRange();
  for (let k = 0; k < range.count; k++) {
    doc.switchToPage(k); if (start.includes(k + 1)) doc.addNamedDestination(`s${k + 1}`); if (cover && k === 0) continue;
    const keep = doc.page.margins.bottom; doc.page.margins.bottom = 0; // footer sits below the text area
    doc.font('r').fontSize(8.5).fillColor('#6b7385').text(plain(d.title).slice(0, 70), side, 792 - 40, { width: W - 60, lineBreak: false }); doc.text(String(k + 1), side + W - 50, 792 - 40, { width: 50, align: 'right', lineBreak: false });
    doc.page.margins.bottom = keep;
  }
  doc.end();
  return done.then((buffer) => ({ buffer, pages: range.count }));
}
module.exports = { makePdf, plain, COLORS: Object.keys(COLORS) };
