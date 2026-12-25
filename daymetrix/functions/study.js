// STUDY_V1: the owner's Bible study format, drawn exactly the same way every time.
//   Study binder: cover, five-page book breakdown, then four pages per chapter (cover, two of exposition, formation).
//   Monthly packet: reading plan, one pre-labeled fill-in sheet per day, monthly reflection.
// The AI writes only the words, as JSON in a fixed shape; this file checks the shape, fits it to its pages and draws it.
const PDFDocument = require('pdfkit'), fontkit = require('fontkit'), fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const FILES = { g: 'EBGaramond_400Regular.ttf', gi: 'EBGaramond_400Regular_Italic.ttf', gs: 'EBGaramond_600SemiBold.ttf', gsi: 'EBGaramond_600SemiBold_Italic.ttf', gb: 'EBGaramond_700Bold.ttf', lb: 'LibreBaskerville_400Regular.ttf', ci: 'CormorantGaramond_500Medium_Italic.ttf', r: 'Inter-Regular.otf', b: 'Inter-Bold.otf', i: 'Inter-Italic.otf', x: 'DejaVuSans.ttf' };
let faces = null; const load = () => faces || (faces = Object.fromEntries(Object.entries(FILES).map(([k, f]) => { const data = fs.readFileSync(path.join(__dirname, 'fonts', f)); return [k, { data, font: fontkit.create(data) }]; })));
const mix = (a, b, t) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
const GENRES = {
  law: ['Law', '#1f4a33', '#9a6f32', 'Forest Green & Bronze'], history: ['Old Testament History', '#1b365d', '#9a6f32', 'Navy & Gold'], wisdom: ['Wisdom Literature', '#7a3e1d', '#b07d3c', 'Terracotta & Sand'], prophecy: ['Prophecy', '#6b1f2e', '#a67c2d', 'Deep Burgundy & Antique Gold'],
  gospels: ['Gospels & Acts', '#1d3e6e', '#526478', 'Royal Blue & Slate'], paul: ["Paul’s Letters", '#4b2354', '#9a6f32', 'Deep Plum & Gold'], epistles: ['General Epistles', '#1d4e56', '#9a6f32', 'Deep Teal & Bronze'], revelation: ['Revelation', '#2f3437', '#a67c2d', 'Charcoal & Gold'],
};
const BOOKS = {}; for (const [g, list] of Object.entries({
  law: 'Genesis 50,Exodus 40,Leviticus 27,Numbers 36,Deuteronomy 34', history: 'Joshua 24,Judges 21,Ruth 4,1 Samuel 31,2 Samuel 24,1 Kings 22,2 Kings 25,1 Chronicles 29,2 Chronicles 36,Ezra 10,Nehemiah 13,Esther 10',
  wisdom: 'Job 42,Psalms 150,Proverbs 31,Ecclesiastes 12,Song of Songs 8', prophecy: 'Isaiah 66,Jeremiah 52,Lamentations 5,Ezekiel 48,Daniel 12,Hosea 14,Joel 3,Amos 9,Obadiah 1,Jonah 4,Micah 7,Nahum 3,Habakkuk 3,Zephaniah 3,Haggai 2,Zechariah 14,Malachi 4',
  gospels: 'Matthew 28,Mark 16,Luke 24,John 21,Acts 28', paul: 'Romans 16,1 Corinthians 16,2 Corinthians 13,Galatians 6,Ephesians 6,Philippians 4,Colossians 4,1 Thessalonians 5,2 Thessalonians 3,1 Timothy 6,2 Timothy 4,Titus 3,Philemon 1',
  epistles: 'Hebrews 13,James 5,1 Peter 5,2 Peter 3,1 John 5,2 John 1,3 John 1,Jude 1', revelation: 'Revelation 22' })) for (const e of list.split(',')) { const m = /^(.*) (\d+)$/.exec(e); BOOKS[m[1].toLowerCase()] = { name: m[1], chapters: +m[2], genre: g }; }
const findBook = (n) => { const k = String(n || '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/^(first|i) /, '1 ').replace(/^(second|ii) /, '2 ').replace(/^(third|iii) /, '3 '); return BOOKS[{ psalm: 'psalms', 'song of solomon': 'song of songs' }[k] || k] || null; };
const NOTICE = { NIV: 'Scripture quotations marked (NIV) are taken from The Holy Bible, New International Version®, NIV®. Copyright © 1973, 1978, 1984, 2011 by Biblica, Inc.® Used by permission. All rights reserved worldwide.', NLT: 'Scripture quotations marked (NLT) are taken from the Holy Bible, New Living Translation, copyright © 1996, 2004, 2015 by Tyndale House Foundation. Used by permission of Tyndale House Publishers. All rights reserved.' };
const SERIES = 'A Guided Journey Through All 66 Books of Scripture';
const SETS = { body: ['g', 'gb', 'gi', 'gsi'], ital: ['gi', 'gsi', 'gi', 'gsi'], semi: ['gs', 'gb', 'gsi', 'gsi'], head: ['gb', 'gb', 'gsi', 'gsi'], quote: ['gsi', 'gsi', 'gsi', 'gsi'], ui: ['r', 'b', 'i', 'b'], uib: ['b', 'b', 'b', 'b'], uii: ['i', 'b', 'i', 'b'], serif: ['lb', 'lb', 'lb', 'lb'], hand: ['ci', 'ci', 'ci', 'ci'] };

// ---- drawing kit: mirrored margins for a three-ring binder (wide on the hole side), text laid out by hand ----
function kit(info) {
  const doc = new PDFDocument({ size: 'LETTER', margin: 0, bufferPages: true, autoFirstPage: false, info });
  const chunks = []; doc.on('data', (c) => chunks.push(c)); const done = new Promise((ok, no) => { doc.on('end', () => ok(Buffer.concat(chunks))); doc.on('error', no); });
  const F = load(); for (const [k, v] of Object.entries(F)) doc.registerFont(k, v.data); doc.font('g'); require('./pdftext')(doc);
  const K = { doc, W: 496.8, L: 68.4, n: 0, dry: false };
  K.page = () => { K.n++; doc.addPage(); K.L = K.n % 2 ? 68.4 : 46.8; };
  const has = (f, ch) => F[f].font.hasGlyphForCodePoint(ch.codePointAt(0));
  const wide = (t, f, size, sp) => doc.font(f).fontSize(size).widthOfString(t, sp ? { characterSpacing: sp } : {});
  // text -> words made of same-style pieces, so punctuation never separates from its word
  K.lay = (text, set, size, width, sp = 0) => {
    const S = SETS[set], words = [[]]; let bold = false, it = false;
    for (const tok of String(text == null ? '' : text).replace(/[ \t\r\n]+/g, ' ').trim().replace(/([\u0590-\u05ff]) (?=[\u0590-\u05ff])/g, '$1\u00a0').split(/(\*\*|(?<![\w*])\*(?=\S)|(?<=\S)\*(?![\w*])|(?<=—))/)) {
      if (!tok) { continue; } if (tok === '**') { bold = !bold; continue; } if (tok === '*') { it = !it; continue; }
      const face = S[(bold ? 1 : 0) + (it ? 2 : 0)];
      for (const part of tok.split(/( )/)) {
        if (!part) continue; if (part === ' ') { words.push([]); continue; }
        for (const bit of part.split(/(?<=—)/)) {
          const w = words[words.length - 1]; if (w.length && /—$/.test(w[w.length - 1].t)) { const nw = []; nw.glue = true; words.push(nw); }
          const cur = words[words.length - 1];
          for (const ch of bit) { const f = ch === '\u00a0' && cur.length && cur[cur.length - 1].f === 'x' ? 'x' : has(face, ch) ? face : has('x', ch) ? 'x' : null; if (!f) continue; const e = cur[cur.length - 1]; if (e && e.f === f && e.bold === bold) e.t += ch; else cur.push({ t: ch, f, bold }); }
        }
      }
    }
    const space = wide(' ', S[0], size, sp) + (sp ? sp + size * 0.1 : 0), lines = [[]]; let at = 0;
    for (const w of words) {
      if (!w.length) continue; let ww = 0; for (const p of w) { p.w = wide(p.t, p.f, size, sp); ww += p.w; }
      const gap = at && !w.glue ? space : 0; if (at && at + gap + ww > width + 0.2) { lines.push([]); at = 0; } else at += gap;
      for (const p of w) { lines[lines.length - 1].push({ ...p, x: at }); at += p.w; } lines[lines.length - 1].w = at;
    }
    return lines.filter((l) => l.length);
  };
  K.line = (l, x, base, size, ink, o = {}) => { if (K.dry) return; const off = o.align === 'center' ? (o.width - l.w) / 2 : o.align === 'right' ? o.width - l.w : 0; for (const p of l) doc.font(p.f).fontSize(size).fillColor(p.bold && o.strong ? o.strong : ink).text(p.t, x + off + p.x, base, { lineBreak: false, baseline: 'alphabetic', ...(o.sp ? { characterSpacing: o.sp } : {}) }); };
  // one line that shrinks to fit its space; y is the baseline
  K.one = (text, set, size, x, y, ink, o = {}) => { let l = K.lay(text, set, size, 1e5, o.sp || 0)[0], s = size; if (!l) return 0; const max = o.width || 1e5; while (l.w > max && s > size * 0.66) { s -= 0.25; l = K.lay(text, set, s, 1e5, o.sp || 0)[0]; } K.line(l, x, y, s, ink, o); return l.w; };
  K.box = (x, y, w, h, fill, line, lw = 0.75) => { if (K.dry) return; if (fill) doc.rect(x, y, w, h).fill(fill); if (line) doc.rect(x + lw / 2, y + lw / 2, w - lw, h - lw).lineWidth(lw).stroke(line); };
  K.bar = (x, y, w, h, c) => { if (!K.dry) doc.rect(x, y, w, h).fill(c); };
  K.end = () => { doc.end(); return done.then((buffer) => ({ buffer, pages: K.n })); };
  return K;
}

// ---- study binder ----
const TOP = 62, FLOOR = 729;
function binderParts(K, c) {
  const { W } = K, line = '#d4c8b4', paper = '#f7f5f0', ink = '#1e242b';
  const tint = mix(c.main, '#ffffff', 0.93), tint2 = mix(c.main, '#ffffff', 0.965), edge = mix(c.main, '#ffffff', 0.7), dark = mix(c.main, '#000000', 0.2), warm = mix(c.gold, '#000000', 0.18);
  const text = (t, set, size, lh, o = {}) => { const x = o.x || 0, w = o.w || W - x, L = K.lay(t, set, size, w); return { sp: o.sp || 0, lines: L, lh, h: L.length * lh, keep: o.keep, draw(y, from = 0, to = L.length) { for (let k = from; k < to; k++) K.line(L[k], K.L + x, y + (k - from) * lh + lh * 0.74, size, o.ink || ink, { align: o.align, width: w, strong: o.strong }); } }; };
  const stack = (items, pad, box, o = {}) => { const h = items.reduce((a, b, k) => a + (k ? b.sp : 0) + b.h, 0) + pad * 2; return { sp: o.sp || 0, h, draw(y) { box(y, h); let at = y + pad; items.forEach((b, k) => { if (k) at += b.sp; b.draw(at); at += b.h; }); } }; };
  const P = {
    text, ink,
    section: (t, sp = 12, rule = false) => ({ sp: rule ? sp + 6 : sp, h: 19, keep: true, draw(y) { if (rule && y > TOP + 4) K.bar(K.L, y - 5, W, 0.6, line); K.bar(K.L, y + 5.6, 5.4, 5.4, c.main); K.one(t.toUpperCase(), 'head', 11.4, K.L + 11, y + 12, c.main, { sp: 0.45, width: W - 12 }); } }),
    head: (t, s, sp = 13) => { const L = K.lay(t, 'head', 12.6 * s, W - 12), lh = 15.5 * s; return { sp, h: L.length * lh + 5, keep: true, draw(y) { K.bar(K.L, y + 4.4 * s, 5.4, 5.4, c.main); L.forEach((l, k) => K.line(l, K.L + 11, y + 11 * s + k * lh, 12.6 * s, c.main)); } }; },
    h3: (t, s, sp = 7) => text(t, 'head', 10.4 * s, 15 * s, { ink: dark, keep: true, sp }),
    bullets: (list, s, o = {}) => list.map((t, k) => { const b = text(t, o.set || 'body', 10 * s, 13.4 * s, { x: 16 + (o.x || 0), w: W - 24 - (o.x || 0) * 2, sp: k ? 1.7 * s : 1, strong: c.main }); const d = b.draw; b.atom = true; b.draw = (y) => { K.one('•', 'body', 10 * s, K.L + 9 + (o.x || 0), y + 9.9 * s, ink); d(y); }; return b; }),
    title: (big, mid, small, s) => ({ sp: 0, h: 76, draw(y) { K.one(big.toUpperCase(), 'head', mid.big ? 31 : 27, K.L, y + 24, c.main, { align: 'center', width: W, sp: 1.8 }); K.one(mid.t, mid.big ? 'ital' : 'head', mid.big ? 10.8 : 13, K.L, y + 42, mid.big ? c.gold : dark, { align: 'center', width: W, sp: mid.big ? 0 : 0.4 }); K.one(small.t, small.caps ? 'semi' : 'ital', small.caps ? 9.2 : 12.2, K.L, y + 60, small.caps ? '#5a6572' : c.gold, { align: 'center', width: W, sp: small.caps ? 0.7 : 0 }); K.bar(K.L, y + 71, W, 1.3, c.gold); } }),
    verse: (v, tr, s, sp = 7) => stack([text(`${v.ref} (${tr})`, 'head', 10 * s, 14 * s, { x: 13, w: W - 26, ink: c.main }), text(quoted(v.text), 'ital', 10 * s, 13.2 * s, { x: 13, w: W - 26, sp: 1 })], 7 * s, (y, h) => { K.box(K.L, y, W, h, paper, line); K.bar(K.L, y, 2.6, h, c.gold); }, { sp }),
    misread: (m, k, tr, s) => stack([text(`${k + 1}. ${m.ref} — ${m.title}`, 'head', 10 * s, 13.6 * s, { x: 13, w: W - 26, ink: c.main }), text(`${quoted(m.text)} (${tr})`, 'quote', 9.5 * s, 12.6 * s, { x: 13, w: W - 26, ink: warm, sp: 1 }), text(`**Clarification:** ${m.clarify}`, 'body', 9.5 * s, 12.3 * s, { x: 13, w: W - 26, sp: 2, strong: c.main })], 7 * s, (y, h) => { K.box(K.L, y, W, h, paper, line); K.bar(K.L, y, 2.6, h, c.main); }, { sp: 6 }),
    notes: (t, s) => stack([{ sp: 0, h: 21, draw(y) { K.one('PASTORAL STUDY NOTES', 'head', 9.4, K.L, y + 9, c.gold, { align: 'center', width: W, sp: 1 }); K.bar(K.L + 14, y + 15, W - 28, 0.6, line); } }, text(t, 'body', 9.9 * s, 13.4 * s, { x: 14, w: W - 28, sp: 1 })], 9, (y, h) => { K.box(K.L, y, W, h, paper, c.gold); K.bar(K.L, y, W, 1.9, c.main); }, { sp: 4 }),
    reflect: (list, s) => stack(list.map((t, k) => text(t, 'body', 9.9 * s, 13.2 * s, { x: 14, w: W - 28, sp: k ? 3.5 : 0 })), 8, (y, h) => { K.box(K.L, y, W, h, tint, edge); K.bar(K.L, y, 2.6, h, c.main); }, { sp: 4 }),
    ask: (t, s) => stack([text(t, 'body', 10.1 * s, 13.8 * s, { x: 13, w: W - 26 })], 7, (y, h) => K.box(K.L, y, W, h, paper, c.gold), { sp: 7 }),
    pull: (q, s) => stack([text(q.ref ? `${quoted(q.text)} ${`— ${q.ref}`.replace(/ /g, '\u00a0')}` : q.text, 'quote', 10.5 * s, 14.4 * s, { x: 26, w: W - 52, align: 'center', ink: c.main })], 8.5 * s, (y, h) => { K.box(K.L + 8, y, W - 16, h, paper, line); K.bar(K.L + 8, y, 2, h, c.gold); K.bar(K.L + W - 10, y, 2, h, c.gold); }, { sp: 9 }),
    context: (x, s) => { const rows = [['Author', x.author], ['Written', x.written], ['Location', x.location], ['Audience', x.audience], ['Purpose', x.purpose]].map(([a, b]) => ({ a, t: text(b, 'body', 10 * s, 13 * s, { x: 98, w: W - 108 }) })), pad = 4.6 * s, H = rows.reduce((n, r) => n + r.t.h + pad * 2, 0); return { sp: 3, h: H, draw(y) { let at = y; for (const r of rows) { const h = r.t.h + pad * 2; K.box(K.L, at, 90, h, '#efebe1'); K.box(K.L + 90, at, W - 90, h, paper); K.bar(K.L, at, W, 0.6, '#cfc6b7'); K.one(r.a, 'head', 10 * s, K.L + 9, at + pad + 9.6 * s, c.main); r.t.draw(at + pad); at += h; } K.box(K.L, y, W, H, null, '#cfc6b7', 0.6); K.bar(K.L + 89.5, y, 1, H, c.gold); } }; },
    table: (t, s) => { const w1 = W * 0.345, pad = 5.4 * s, hd = [K.lay(t.left.toUpperCase(), 'semi', 9.1 * s, w1 - 18, 0.5), K.lay(t.right.toUpperCase(), 'semi', 9.1 * s, W - w1 - 18, 0.5)], hh = Math.max(hd[0].length, hd[1].length) * 12.4 * s + pad * 2; const rows = t.rows.map(([a, b]) => ({ a: text(a, 'head', 9.9 * s, 12.8 * s, { x: 9, w: w1 - 16, ink: c.main }), b: text(b, 'body', 9.9 * s, 12.8 * s, { x: w1 + 9, w: W - w1 - 18 }) })).map((r) => ({ ...r, h: Math.max(r.a.h, r.b.h) + pad * 2 })), H = hh + rows.reduce((n, r) => n + r.h, 0); return { sp: 10, h: H, draw(y) { K.box(K.L, y, W, hh, c.main); hd.forEach((ls, k) => ls.forEach((l, i) => K.line(l, K.L + 9 + k * w1, y + pad + 9 * s + i * 12.4 * s, 9.1 * s, '#ffffff', { sp: 0.5 }))); let at = y + hh; rows.forEach((r, k) => { K.box(K.L, at, W, r.h, k % 2 ? tint2 : tint); r.a.draw(at + pad); r.b.draw(at + pad); at += r.h; K.bar(K.L, at - 0.6, W, 0.6, edge); }); K.bar(K.L + w1, y + hh, 0.6, H - hh, edge); K.box(K.L, y, W, H, null, edge, 0.6); } }; },
    anchor: (a, tr, s) => [{ sp: 13, h: 15, keep: true, draw(y) { K.bar(K.L, y - 5, W, 0.6, line); K.one('CHAPTER ANCHOR & CANONICAL CONNECTION', 'head', 9, K.L, y + 9, c.gold, { sp: 0.9 }); } }, P.verse(a, tr, s, 1),
      stack([text(`Christ & the New Testament — ${a.christ_ref}`, 'head', 10 * s, 14 * s, { x: 13, w: W - 26, ink: c.main }), text(a.christ, 'body', 9.8 * s, 12.9 * s, { x: 13, w: W - 26, sp: 1 })], 7 * s, (y, h) => { K.box(K.L, y, W, h, tint, edge); K.bar(K.L, y, 2.6, h, c.main); }, { sp: 6 }),
      stack([text(a.term_title, 'head', 10 * s, 14 * s, { x: 13, w: W - 26, ink: warm }), text(a.term, 'body', 9.8 * s, 12.9 * s, { x: 13, w: W - 26, sp: 1 })], 7 * s, (y, h) => { K.box(K.L, y, W, h, paper, line); K.bar(K.L, y, W, 1.9, c.gold); }, { sp: 6 })],
    questions: (list, s) => stack(P.bullets(list, 1.05 * s, { set: 'ital', x: 14 }).map((b, k) => ({ ...b, sp: k ? 3 : 0 })), 9, (y, h) => { K.box(K.L, y, W, h, tint, edge); K.bar(K.L, y, 2.6, h, c.main); }, { sp: 4 }),
    diamonds: () => ({ sp: 10, h: 14, draw(y) { for (const k of [-20, 0, 20]) K.one('♦', 'body', 9, K.L + k, y + 9, c.gold, { align: 'center', width: W }); } }),
  };
  return P;
}
const quoted = (t) => { let s = String(t || '').trim().replace(/^"/, '“').replace(/"$/, '”').replace(/^“(.*”)”$/, '$1'); const o = (s.match(/“/g) || []).length, c = (s.match(/”/g) || []).length; if (/^“[^”]*“/.test(s) && s.endsWith('”')) return s.slice(1, -1); if (o && o === c) return s; if (c > o) return `“${s}`; if (o > c) return `${s}”`; return s.startsWith('“') || s.endsWith('”') ? s : `“${s}”`; }; // verses often start or stop inside someone's speech
// Puts blocks on pages: headings stay with what follows, paragraphs never leave one line alone. Returns pages used.
function flow(K, blocks, frame, cont) {
  let y = TOP, pages = 1, fresh = true; const turn = () => { pages++; y = TOP; fresh = true; if (!K.dry) { K.page(); frame(); } };
  blocks.forEach((b, i) => {
    const sp = fresh ? 0 : b.sp, soft = b.lines && !b.atom && !b.keep && b.lines.length > 3;
    let need = soft ? b.lh * 2 : b.h; if (b.keep) for (let k = i + 1; k < blocks.length; k++) { const n = blocks[k]; need += n.sp + (n.lines && !n.atom && !n.keep && n.lines.length > 3 ? n.lh * 2 : n.h); if (!n.keep) break; }
    if (!fresh && y + sp + need > FLOOR) { turn(); if (cont && b.group) { const h = cont(b.group); if (h) { h.draw(y); y += h.h; } } } else y += sp;
    if (soft) { let from = 0; const n = b.lines.length; while (from < n) { let k = Math.floor((FLOOR - y) / b.lh); if (from + k >= n) k = n - from; else if (n - from - k === 1) k--; b.draw(y, from, from + k); from += k; y += k * b.lh; if (from < n) turn(); } } else { b.draw(y); y += b.h; }
    fresh = false;
  });
  return { pages, y };
}
const SCALES = [1, 0.97, 0.94, 0.91, 0.88];
const fit = (K, build, max) => { const was = K.dry; K.dry = true; let got = null; for (const s of SCALES) { for (const v of [1, 0, 2]) { const r = flow(K, build(s, v), () => {}); if (r.pages <= max) { got = [s, v]; break; } } if (got) break; } K.dry = was; return got; };
const colors = (genre) => ({ main: GENRES[genre][1], gold: GENRES[genre][2] });

// The page plan for each kind of section: [blocks at a scale, how many pages they must fit]
function plans(P, j, kind, d) {
  const B = j.book, T = j.translation;
  if (kind === 'overview') return [[(s) => { const p = (t, o) => P.text(t, 'body', 10.2 * s, 13.8 * s, o); return [P.title(B, { big: true, t: j.series }, { caps: true, t: 'FULL BOOK BREAKDOWN' }), P.section('Book Overview', 6), P.h3('1. Who Wrote It', s, 1), p(d.who), P.h3('2. When the Book Was Written', s), p(d.when), P.h3('3. Why the Book Was Written', s), p(`${B} was written:`, { keep: true }), ...P.bullets(d.why, s), p(d.why_close, { sp: 5 }), P.section('Structure & History', 9, true), P.h3('4. History of the Book', s, 1), p(d.history), ...P.bullets(d.outline.map((o) => `**${o.label}:** ${o.text}`), s), P.h3('5. What Was Going On at the Time', s, 9), p(d.world), P.h3('6. The Author’s Intent', s), p(`The author wrote ${B} to:`, { keep: true }), ...P.bullets(d.intent, s), p(d.intent_close, { sp: 5 }), ...(d.verses ? [P.section(`Top 10 Verses in ${B}`, 9, true), ...d.verses.map((v, k) => ({ ...P.verse(v, T, s, k ? 7 : 2), group: 'verses' }))] : [])]; }, d.verses ? 3 : 2]];
  if (kind === 'study') return [[(s) => [P.section('Top 5 Most Misunderstood Verses', 0), ...d.misread.map((m, k) => P.misread(m, k, T, s))], 1], [(s) => [P.section('Pastoral Study Section', 0), P.notes(d.notes, s), P.section('Personal Discernment Reflection', 9), P.reflect(d.reflection, s), P.ask(d.ask, s), P.text(quoted(d.closing.text), 'quote', 9.9 * s, 13 * s, { align: 'center', x: 20, w: 456.8, sp: 7, ink: j.c.main }), P.text(`— ${d.closing.ref} (${T})`, 'quote', 9.9 * s, 13 * s, { align: 'center', ink: j.c.gold }), P.text(d.closing.question, 'quote', 9.9 * s, 13 * s, { align: 'center', x: 20, w: 456.8 }), P.diamonds()], 1]];
  return [[(s, v = 1) => { const out = [P.title(B, { t: `Chapter ${d.n}` }, { t: d.subtitle }), P.head('Historical Context', s, 8), P.context(d.context, s), ...d.opening.map((t, k) => P.text(t, 'ital', 10.5 * s, 14.4 * s, { sp: k ? 3 : 8, ink: mix(j.c.main, '#2a2a2a', 0.7) }))]; d.parts.forEach((p, k) => { out.push(P.head(`${p.title} (${p.verses})`, s)); p.paragraphs.forEach((t, i) => out.push(P.text(t, 'body', 10.7 * s, 15 * s, { sp: i ? 6 : 1 }))); if (p.quote && p.quote.text) out.push(P.pull({ text: p.quote.text, ref: p.quote.ref ? `${p.quote.ref} (${T})` : '' }, s)); if (k === Math.min(v, d.parts.length - 1)) out.push(P.table(d.table, s)); }); return [...out, ...P.anchor(d.anchor, T, s)]; }, 2],
    [(s) => { const p = (t, o) => P.text(t, 'body', 10.8 * s, 15.6 * s, { strong: j.c.main, ...o }); return [{ sp: 0, h: 19, draw(y) { j.K.one(`${B} — Chapter ${d.n}: ${d.subtitle}  •  Theology & Formation`.toUpperCase(), 'semi', 8, j.K.L, y + 8, j.c.gold, { sp: 0.3, width: j.K.W }); j.K.bar(j.K.L, y + 14, j.K.W, 0.6, '#d4c8b4'); } }, P.head('Theological Architecture', s, 4), p(`${d.architecture.intro} ${d.architecture.pillars.map((x) => `**${x.name}** — ${x.text}`).join(' ')}`), p(d.architecture.close, { sp: 7 }), P.head('Pastoral and Leadership Implications', s, 16), ...d.leadership.map((t, k) => p(t, { sp: k ? 7 : 1 })), P.head('Formation Reflection', s, 16), P.questions(d.questions, s), P.head('Concluding Synthesis', s, 16), P.text(d.synthesis.bold, 'semi', 10.8 * s, 15.6 * s, { ink: j.c.main }), p(d.synthesis.close, { sp: 6 }), P.diamonds()]; }, 1]];
}

// What each section's JSON must hold: 'text' (max words), [min, max items, shape], or an object
const w = (n, hint) => ({ words: n, ...(hint ? { hint } : {}) }), exact = (n) => ({ ...w(n, 'ONLY the words of the Bible verse itself, nothing of your own'), verse: true }), ref = { ref: w(8), text: exact(70) };
const SHAPES = {
  overview: { who: w(80), when: w(80), why: [5, 5, w(24, 'starts with "To ", finishing the sentence "The book was written:"')], why_close: w(60), history: w(60), outline: [1, 12, { label: w(6, 'like Chapter 1 or Chapters 1–2'), text: w(24) }], world: w(110), intent: [5, 5, w(22, 'starts with "To ", finishing "The author wrote it to:"')], intent_close: w(60), verses: [10, 10, ref] },
  study: { misread: [5, 5, { ref: w(8), title: w(12), text: exact(45), clarify: w(70) }], notes: w(150), reflection: [3, 4, w(55)], ask: w(40), closing: { ref: w(8), text: exact(45), question: w(25) } },
  // Sized to the owner's own binders: about 900 words a chapter, so a morning's reading stays short and prints at full size
  chapter: { subtitle: w(9), context: { author: w(13), written: w(13), location: w(12), audience: w(14), purpose: w(20) }, opening: [2, 2, w(24)], parts: [2, 3, { title: w(9), verses: w(4), paragraphs: [2, 2, w(46)], quote: { ref: w(8), text: exact(32), optional: true } }], table: { left: w(5), right: w(6), rows: [4, 5, { pair: w(13) }] }, anchor: { ref: w(8), text: exact(45), christ_ref: w(6), christ: w(40), term_title: w(12), term: w(28) }, architecture: { intro: w(14, 'one sentence naming this chapter\'s own big idea, ending with a colon; no counting'), pillars: [4, 4, { name: w(4), text: w(14) }], close: w(22) }, leadership: [2, 2, w(52, 'one concrete situation and what to do in it, never general advice')], questions: [4, 4, w(18)], synthesis: { bold: w(22), close: w(28) } },
};
const example = (s) => s.words ? `up to ${s.words} words${s.hint ? `: ${s.hint}` : ''}` : s.pair ? ['left cell', 'right cell'] : Array.isArray(s) ? [example(s[2]), `(${s[0] === s[1] ? `exactly ${s[0]}` : `${s[0]} to ${s[1]}`} of these)`] : Object.fromEntries(Object.entries(s).filter(([k]) => k !== 'optional').map(([k, v]) => [k, example(v)]));
// Every quoted verse is compared with a public-domain Bible (Berean Standard Bible) kept with the code. For a BSB
// binder it must match word for word; for another translation it must be recognizably that verse, which catches a
// wrong reference or the writer's own comments inside the quotation marks.
let bible = null; const loadBible = () => bible || (bible = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'bsb.json.gz')))));
function verseText(r) {
  const m = /^((?:[1-3] )?[A-Za-z ]+?) (\d+):(\d+)(?:\s*[–-]\s*(\d+)(?::(\d+))?)?[a-c]?(?:, ?(\d+))?$/.exec(String(r || '').trim().replace(/^(from|see|cf\.?) /i, '').replace(/\s*\([^)]*\)$/, '')), B = m && findBook(m[1]); if (!B) return null; const ch = loadBible()[B.name.toLowerCase()], c = +m[2], from = +m[3];
  if (!ch[c - 1] || from < 1 || from > ch[c - 1].length) return null; if (m[5]) return [...ch[c - 1].slice(from - 1), ...ch.slice(c, +m[4] - 1).flat(), ...(ch[+m[4] - 1] || []).slice(0, +m[5])].join(' ');
  const to = +(m[4] || m[6] || from); return to < from || to > ch[c - 1].length ? null : ch[c - 1].slice(from - 1, to).join(' ');
}
const wordsOf = (t) => String(t).toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z' ]+/g, ' ').replace(/'s\b/g, '').replace(/'/g, '').split(/\s+/).filter(Boolean), WEAK = new Set('the and that this with from have will shall your you they them their his him her she for not but are was were who whom what when then there which all has had into upon unto our out its does did been'.split(' '));
function quoteProblem(r, text, translation) {
  const real = verseText(r); if (!real) return `"${clean(r, 40)}" is not a verse I can find; write the reference like "James 1:5" or "James 1:2–4"`;
  const q = wordsOf(text), v = wordsOf(real), strong = (l) => l.filter((x) => x.length > 2 && !WEAK.has(x)).map((x) => x.slice(0, 4)); if (translation === 'BSB') { const flat = ` ${v.join(' ')} `; return String(text).split(/…|\.\.\./).map(wordsOf).filter((p) => p.length).every((p) => flat.includes(` ${p.join(' ')} `)) ? '' : `the quote from ${r} is not word for word. The verse reads: ${clean(real, 700)}`; }
  const have = new Set(strong(v)), mine = strong(q), hit = mine.filter((x) => have.has(x)).length / Math.max(1, mine.length); return q.length > v.length * 1.6 + 6 || mine.length > 3 && hit < MATCH ? `the text given for ${r} does not look like that verse. Put only the verse's own words there, and check the reference. For comparison, another translation reads: ${clean(real, 700)}` : '';
}
const MATCH = 0.22;
function quotes(v, s, out = []) { if (Array.isArray(s)) { if (Array.isArray(v)) v.forEach((x) => quotes(x, s[2], out)); } else if (s && !s.words && !s.pair && v && typeof v === 'object') { if (s.text && s.text.verse && v.text) out.push([v.ref, v.text]); for (const k of Object.keys(s)) if (k !== 'optional') quotes(v[k], s[k], out); } return out; }
function problem(v, s, at) {
  if (s.words) { if (typeof v !== 'string' || !v.trim()) return `${at} is missing`; const n = v.trim().split(/\s+/).length; return n > s.words * 1.35 ? `${at} has ${n} words; the limit is ${s.words}` : ''; }
  if (s.pair) return Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'string' && x.trim()) ? '' : `${at} must be two short pieces of text`;
  if (Array.isArray(s)) { if (!Array.isArray(v) || v.length < s[0] || v.length > s[1]) return `${at} needs ${s[0] === s[1] ? s[0] : `${s[0]} to ${s[1]}`} items`; for (const [k, x] of v.entries()) { const p = problem(x, s[2], `${at}[${k + 1}]`); if (p) return p; } return ''; }
  if (!v || typeof v !== 'object') return s.optional ? '' : `${at} is missing`; for (const [k, x] of Object.entries(s)) { if (k === 'optional') continue; const p = problem(v[k], x, at ? `${at}.${k}` : k); if (p && !(s.optional && !v.text)) return p; } return '';
}
const kindOf = (n) => n === 0 ? 'overview' : n === 1 ? 'study' : 'chapter';
// Turns what the AI wrote into data, or says what is wrong with it (shape, length, or won't fit its pages).
function read(st, n, text) {
  const m = /\{[\s\S]*\}/.exec(String(text || '')); let d; try { d = JSON.parse(m[0]); } catch (e) { return { problem: 'It was not valid JSON. Use curly quotes “ ” inside the text, never straight ones.' }; }
  const kind = kindOf(n), p = problem(d, SHAPES[kind], ''); if (p) return { problem: p }; if (kind === 'chapter') d.n = st.from + n - 2;
  const K = kit({}), j = { ...st, K, c: colors(st.genre) }, P = binderParts(K, j.c); K.page();
  for (const [build, max] of plans(P, j, kind, d)) if (!fit(K, build, max)) return { problem: 'It is too long for its pages. Shorten every paragraph by about a fifth.' };
  const wrong = quotes(d, SHAPES[kind]).map(([a, b]) => [a, quoteProblem(a, b, st.translation)]).filter((x) => x[1]);
  return wrong.length ? { data: d, problem: `Scripture check: ${wrong.map((x) => x[1]).join('; ')}.`, doubt: [...new Set(wrong.map((x) => clean(x[0], 40)))] } : { data: d };
}
// A Berean quote that is a few words off is put right from the Bible text itself, with no second trip to the AI.
function repair(st, n, got) {
  if (!got.doubt || st.translation !== 'BSB') return got; const d = JSON.parse(JSON.stringify(got.data));
  (function walk(v, s) { if (Array.isArray(s)) { if (Array.isArray(v)) v.forEach((x) => walk(x, s[2])); } else if (s && !s.words && !s.pair && v && typeof v === 'object') { if (s.text && s.text.verse && v.text && quoteProblem(v.ref, v.text, 'BSB')) { const real = verseText(v.ref); if (real && real.split(' ').length <= s.text.words) v.text = real; } for (const k of Object.keys(s)) if (k !== 'optional') walk(v[k], s[k]); } })(d, SHAPES[kindOf(n)]);
  const again = read(st, n, JSON.stringify(d)); return again.problem ? got : again;
}
function ask(st, n) {
  const kind = kindOf(n), what = kind === 'overview' ? `the full book breakdown of ${st.book}: who wrote it, when, why, its history and outline, the world it was written into, the author's intent, and its ten most important verses` : kind === 'study' ? `the second half of the ${st.book} breakdown: the five most misunderstood verses with a clarification of each, pastoral study notes for preaching and teaching the book, a personal reflection in the first person, in the voice of the reader described in the brief, touching his real work as well as his ministry, a question to ask before turning the page, and a closing verse` : `chapter ${st.from + n - 2} of ${st.book}, covering every verse of the chapter in order`;
  return `Write ${what}.\n\nReply with JSON only, in exactly this shape. The values show the word limits; use most of the room but never go over. The page is a fixed size, so length matters.\n${JSON.stringify(example(SHAPES[kind]), null, 1)}\n\nRules:\n- Scripture is quoted from the ${st.translation}. Quote only what you are certain of word for word, a verse or two at most in each place; otherwise put it in your own words and give the reference. No translation label in the text; it is added for you.\n- References look like "${st.book} 1:5"; inside a chapter write (1:5). ${kind === 'chapter' ? 'Each part\'s "verses" is just the range, like 1:1–11. Give two or three of the parts a quote. "term_title" looks like: Key Hebrew Term — Hesed (חֶסֶד), Key Greek Term — Sophia (σοφία), or Leadership Takeaway — a short name. For an Old Testament book, "christ" shows how the New Testament or Christ fulfills or echoes the anchor verse; for a New Testament book, how the rest of Scripture connects to it. The table compares or explains something from this chapter.' : ''}\n- Where faithful scholars differ on date, authorship or meaning, say so plainly.\n- Capitalize pronouns for God, Jesus and the Spirit (He, Him, His) in your own words; leave quoted Scripture as it is.\n- Other chapters are being written at the same time and cannot see this one, so avoid lines any chapter could open with. Never start a section with a count ("shows four marks", "four truths"), and skip stock lines like "no sea parts" or "God works in ordinary days". Name what is particular to this passage.\n- Titles and headings must be as accurate as the text: check who was where, and what happened first.\n- **bold** and *italic* are allowed inside text. No headings, lists or emoji inside a value. Curly quotes only.`;
}
const PRE = 'You are writing one section of a printed study binder. The design is fixed; you supply only the words.';

async function makeBinder(st, parts) {
  const G = GENRES[st.genre], K = kit({ Title: `${st.book} Study Binder`, Author: st.ministry || 'Jaxed' }), c = colors(st.genre), j = { ...st, K, c }, P = binderParts(K, c), { doc, W } = K;
  const range = st.from > 1 || st.to < BOOKS[st.book.toLowerCase()].chapters ? ` • CHAPTERS ${st.from}–${st.to}` : '';
  const top = () => { if (st.ministry) K.one(st.ministry.toUpperCase(), 'body', 7.9, K.L, 41, '#5a6572', { align: 'center', width: W, sp: 1.9 }); K.bar(K.L, 48.4, W, 1, c.gold); };
  const frame = (label) => () => { top(); K.bar(K.L, 740, W, 1, c.gold); K.one(`${label} | ${st.series}`, 'body', 8.3, K.L, 755, '#5a6572', { align: 'center', width: W }); };
  const cover = (d) => {
    K.page(); top(); const mid = K.L + W / 2, y = d ? 233 : 220; doc.rect(mid - 12, y, 24, 308.5).fill(mix(c.gold, '#ffffff', 0.84)); doc.rect(mid - 71.4, y + 73, 142.8, 24).fill(mix(c.gold, '#ffffff', 0.84));
    K.one(st.book.toUpperCase(), 'head', d ? 48 : 62, K.L + 24, d ? 367 : 396, c.main, { align: 'center', width: W - 48, sp: d ? 3 : 4.5 });
    if (d) { K.one(`CHAPTER ${d.n}`, 'semi', 15.5, K.L, 400, c.main, { align: 'center', width: W, sp: 2.4 }); K.lay(d.subtitle, 'quote', 20, W - 90).forEach((l, k) => K.line(l, K.L + 45, 434 + k * 25, 20, c.gold, { align: 'center', width: W - 90 })); }
    const r = d ? 647 : 622; K.bar(K.L + 54.6, r, W - 109.2, 0.9, c.gold); K.lay(st.series, 'ital', 12.4, 142).forEach((l, k) => K.line(l, K.L, r + 26 + k * 18, 12.4, c.main, { align: 'center', width: W }));
    if (!d) { K.one(`${G[0]} • ${G[3]} Study Edition`.toUpperCase() + range, 'semi', 8.7, K.L, r + 73, c.gold, { align: 'center', width: W, sp: 1 }); if (NOTICE[st.translation]) K.lay(NOTICE[st.translation], 'body', 7.4, W - 60).forEach((l, k) => K.line(l, K.L + 30, 738 + k * 9.4, 7.4, '#7b8794', { align: 'center', width: W - 60 })); }
  };
  cover();
  parts.forEach((d, n) => {
    const kind = kindOf(n), label = kind === 'chapter' ? `${st.book.toUpperCase()} — CHAPTER ${d.n}` : st.book.toUpperCase(), f = frame(label); if (kind === 'chapter') cover(d);
    for (const [build, max] of plans(P, j, kind, d)) { const s = fit(K, build, max); if (!s) throw new Error(`${label} is too long for its pages.`); K.page(); f(); const r = flow(K, build(...s), f, () => P.section(`Top 10 Verses in ${st.book} (cont.)`, 0)); for (let k = r.pages; k < max; k++) { K.page(); f(); } }
  });
  return K.end();
}

// ---- monthly packet ----
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHEETS = { summary: 'Chapter Summary', verse: 'Verse Mapping', word: 'Word Study', character: 'Character Study' };
const clean = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
// Checks the bot's plan and fills in everything that can be worked out (weekdays, book start days, the wrap-up).
function planMonth(input) {
  const year = +input.year, month = +input.month; if (!(year >= 2024 && year <= 2100 && month >= 1 && month <= 12)) return { problem: 'Give the year and the month (1 to 12).' };
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate(), list = Array.isArray(input.days) ? input.days : [], days = [], books = []; if (!list.length) return { problem: 'List the days.' };
  for (const x of list) {
    const day = +x.day, B = findBook(x.book), ch = +x.chapter, sheet = SHEETS[x.sheet] ? x.sheet : null, at = `Day ${x.day}`;
    if (!(Number.isInteger(day) && day >= 1 && day <= last)) return { problem: `${at}: ${MONTHS[month - 1]} has ${last} days.` }; if (days.some((d) => d.day === day)) return { problem: `${at} is listed twice.` };
    if (!B) return { problem: `${at}: "${x.book}" is not a book of the Bible I recognize.` }; if (!(Number.isInteger(ch) && ch >= 1 && ch <= B.chapters)) return { problem: `${at}: ${B.name} has ${B.chapters} chapter${B.chapters === 1 ? '' : 's'}.` };
    if (days.some((d) => d.book === B.name && d.chapter === ch)) return { problem: `${B.name} ${ch} is listed twice.` };
    if (!sheet) return { problem: `${at}: sheet must be summary, verse, word or character.` }; const detail = clean(x.detail, 60); if (sheet !== 'summary' && !detail) return { problem: `${at}: a ${SHEETS[sheet]} needs its detail (the verse, the word and meaning, or the person).` };
    const focus = clean(x.focus, 60); if (!focus) return { problem: `${at} needs a Business Bible focus.` };
    days.push({ day, book: B.name, genre: B.genre, chapter: ch, sheet, detail, focus, dow: DAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] });
  }
  days.sort((a, b) => a.day - b.day);
  for (const d of days) { let b = books.find((x) => x.name === d.book); if (!b) { books.push(b = { name: d.book, genre: d.genre, n: 0, from: d.day }); d.first = true; } b.n++; b.to = d.day; }
  if (books.length > 5) return { problem: 'Five books at most in one month.' };
  const lastRead = days[days.length - 1].day, missing = []; for (let k = 1; k < lastRead; k++) if (!days.some((d) => d.day === k)) missing.push(k);
  return { plan: { year, month, name: MONTHS[month - 1], next: MONTHS[month % 12], last, days, books, wrap: last, wrapRow: lastRead < last, missing } };
}
async function makePacket(plan, o = {}) {
  const K = kit({ Title: `${plan.name} ${plan.year} Bible Study Packet`, Author: o.ministry || 'Jaxed' }), { doc, W } = K, bible = o.bible || 'Your Bible · gold highlighter', M = plan.name.slice(0, 3);
  const grey = '#94a3b8', rule = '#c9d2dc', lab = '#4a5568', navy = GENRES.history[1], gold0 = GENRES.history[2]; let c = { main: navy, gold: gold0 };
  const total = 2 + plan.days.length + plan.books.length, short = { law: 'Law', history: 'OT History', wisdom: 'Wisdom', prophecy: 'Prophecy', gospels: 'Gospels & Acts', paul: 'Paul’s Letters', epistles: 'General Epistles', revelation: 'Revelation' };
  const label = (t, x, y, w2 = 230) => K.one(t.toUpperCase(), 'uib', 7, K.L + x, y, lab, { sp: 1.05, width: w2 }), hint = (t, x, y, w2) => K.one(t, 'uii', 7.5, K.L + x, y, grey, { align: 'right', width: w2 });
  const box = (x, y, w2, h, col = grey, lw = 0.75) => K.box(K.L + x, y, w2, h, null, col, lw), rules = (x, y, w2, to) => { for (let k = y; k < to - 3; k += 23.76) K.bar(K.L + x, k, w2, 0.6, rule); };
  const lined = (t, x, y, w2, h, first = 36.8) => { box(x, y, w2, h); label(t, x + 9.4, y + 13.5, w2 - 18); rules(x + 9.4, y + first, w2 - 18.8, y + h); };
  const hand = (t, size, x, y, w2) => K.one(t, 'hand', size, K.L + x, y, '#76859a', { width: w2 });
  const dots = (x, y, w2, h) => { doc.fillColor('#dbe2ea'); for (let a = x + 9; a < x + w2 - 3; a += 14.4) for (let b = y + 9; b < y + h - 3; b += 14.4) doc.circle(K.L + a, b, 0.6); doc.fill(); };
  const field = (t, x, y, w2) => { const n = K.one(t, 'uii', 8, K.L + x, y, '#64748b'); K.bar(K.L + x + n + 4, y + 1, w2 - n - 4, 0.6, grey); };
  const foot = () => { const t = `${plan.name.toUpperCase()} ${plan.year} · 3-METHOD BIBLE STUDY PACKET`; K.one(t, 'ui', 6.6, K.L, 761, '#7b8794', { sp: 0.8 }); K.one('PRINT DOUBLE-SIDED · FLIP ON LONG EDGE', 'ui', 6.6, K.L + 60, 761, '#7b8794', { sp: 0.8, align: 'center', width: W }); K.one(`PAGE ${K.n} OF ${total}`, 'ui', 6.6, K.L, 761, c.main, { sp: 0.8, align: 'right', width: W }); };
  const band = (date, title, kind, right) => { K.page(); K.bar(K.L, 28.8, W, 21.6, c.main); K.bar(K.L, 50.4, W, 2.2, c.gold); let x = 8.6 + K.one(date, 'uib', 7.6, K.L + 8.6, 42.5, '#ffffff', { sp: 0.7 }) + 7; K.bar(K.L + x, 35, 0.6, 9.4, '#ffffff'); x += 7; x += K.one(title, 'uib', 7.6, K.L + x, 42.5, '#ffffff', { width: 170 }) + 7; K.one(kind.toUpperCase(), 'ui', 6.9, K.L + x, 42.5, '#e6eaf0', { sp: 0.7 }); K.one(right.toUpperCase(), 'uib', 6.6, K.L, 42.5, '#f4e3c1', { sp: 0.7, align: 'right', width: W - 9 }); };
  const sheet = (d, kind, step, guide) => { c = colors(d.genre); band(`${d.dow} · ${M} ${d.day}, ${plan.year}`.toUpperCase(), d.first ? `${d.book} Intro + ${d.book} ${d.chapter}` : `${d.book} ${d.chapter}`, kind, `${d.book} · ${GENRES[d.genre][0]}`); let x = K.one('BINDER GUIDE', 'uib', 6.5, K.L, 67, c.gold, { sp: 0.8 }) + 6; x += K.one(guide, 'ui', 7.3, K.L + x, 67, '#475569') + 14; x += K.one('BIBLE', 'uib', 6.5, K.L + x, 67, c.gold, { sp: 0.8 }) + 6; K.one(bible, 'ui', 7.3, K.L + x, 67, '#475569'); K.one(kind, 'serif', 13.5, K.L, 90, c.main); K.one(step.toUpperCase(), 'uib', 7, K.L, 90, lab, { sp: 1.3, align: 'right', width: W }); K.bar(K.L, 96, W, 0.6, '#d6dde6'); };
  const takeaway = (d, prompt) => { K.box(K.L, 676.8, W, 66.2, '#fffdf8', c.gold, 1); K.bar(K.L, 676.8, 2.9, 66.2, c.gold); const n = K.one('BUSINESS BIBLE / LEADERSHIP TAKEAWAY', 'uib', 7.2, K.L + 11.8, 689.5, c.main, { sp: 0.6 }); K.one(d.focus, 'hand', 11.5, K.L + 11.8 + n + 9, 690, '#3f3a33', { width: W - n - 34 }); K.one(prompt, 'uii', 7.4, K.L + 11.8, 703, '#7b8794', { width: W - 24 }); K.bar(K.L + 11.8, 721, W - 23.6, 0.6, rule); K.bar(K.L + 11.8, 738, W - 23.6, 0.6, rule); foot(); };
  const up = (t, x, y, h) => { doc.save(); const n = K.lay(t, 'uib', 7.4, 999, 1.6)[0]; doc.rotate(-90, { origin: [K.L + x, y + h / 2] }); K.line(n, K.L + x - n.w / 2, y + h / 2 + 2.6, 7.4, lab, { sp: 1.6 }); doc.restore(); };

  // Page 1: the reading plan
  c = { main: navy, gold: gold0 }; K.page(); K.bar(K.L, 28.8, W, 7.2, navy); K.one(`${o.ministry ? `${o.ministry} · ` : ''}3-Method Bible Study`.toUpperCase(), 'uib', 7.2, K.L, 72, gold0, { sp: 1.2, width: 370 }); K.one(`${plan.name} ${plan.year} Master Plan`, 'serif', 22, K.L, 95, navy, { width: 370 });
  K.one(`${plan.books.map((b) => `${b.name} (${b.n})`).join(' → ')} = ${plan.days.length} chapters · ${M} ${plan.wrap} ${plan.wrapRow ? 'Wrap-Up' : 'Reflection'}`, 'hand', 11.8, K.L, 114, lab, { width: 385 });
  ['Book & Chapter Guide', 'The James Method', 'The Business Bible'].forEach((t, k) => { const y = 58 + k * 22; doc.circle(K.L + 400, y, 6.2).fill(navy); K.one(String(k + 1), 'uib', 6.6, K.L + 394, y + 2.4, '#ffffff', { align: 'center', width: 12 }); K.one(t, 'ui', 7.6, K.L + 411, y + 2.6, '#334155', { width: 86 }); });
  K.bar(K.L, 123.5, W, 1.4, navy); let x = 0; const keys = [...plan.books.map((b) => [colors(b.genre), `${b.name} · ${short[b.genre]} · ${M} ${b.from}${b.to > b.from ? `–${b.to}` : ''}`]), [{ main: navy, gold: gold0 }, `Wrap-Up · ${M} ${plan.wrap}`]], ks = Math.min(6.9, 6.9 * (W - keys.length * 28 + 12) / keys.reduce((n, [, t]) => n + K.lay(t, 'ui', 6.9, 999)[0].w, 0));
  for (const [q, t] of keys) { K.bar(K.L + x, 131.5, 5, 7, q.main); K.bar(K.L + x + 6.5, 131.5, 5, 7, q.gold); x += 15 + K.one(t, 'ui', ks, K.L + x + 15, 137.6, '#334155') + 13; }
  const col = [21, 63, 172, 266, 396], rh = Math.min(15.7, 486 / (plan.days.length + (plan.wrapRow ? 1 : 0))); K.bar(K.L, 145, W, 15.6, navy); ['Date', 'Passage', 'Binder guide', 'James Method sheet(s)', 'Business Bible focus'].forEach((t, k) => K.one(t.toUpperCase(), 'uib', 6.4, K.L + col[k], 155.2, '#ffffff', { sp: 0.8, width: 104 }));
  let y = 160.6; const row = (d, cells, q, line) => { K.box(K.L + 4.5, y + rh / 2 - 3.6, 7.2, 7.2, null, '#64748b', 0.7); const by = y + rh / 2 + 2.4, n = K.one(`${M} ${d.day}`, 'uib', 6.8, K.L + col[0], by, '#1f2933'); K.one(d.dow, 'ui', 6.5, K.L + col[0] + n + 2.5, by, '#64748b'); K.bar(K.L + col[1], y + rh / 2 - 3.6, 7.2, 7.2, q.main); K.one(cells[0], 'uib', 6.7, K.L + col[1] + 11, by, '#1f2933', { width: 95 }); K.one(cells[1], 'ui', 6.7, K.L + col[2], by, '#1f2933', { width: 90 }); K.one(cells[2], 'ui', 6.7, K.L + col[3], by, '#1f2933', { width: 127 }); K.one(cells[3], 'ui', 6.7, K.L + col[4], by, '#3f3a33', { width: 99 }); y += rh; K.bar(K.L, y - 0.6, W, line ? 1 : 0.6, line ? gold0 : '#cfd6de'); };
  plan.days.forEach((d, k) => { const nx = plan.days[k + 1]; row(d, d.first ? [`${d.book} Intro + Ch. ${d.chapter}`, `Book Breakdown & Ch. ${d.chapter}`, `Book Context + ${d.sheet === 'summary' ? 'Ch. Summary' : SHEETS[d.sheet]}`, d.focus] : [`${d.book} ${d.chapter}`, `${d.book} Ch ${d.chapter}`, d.sheet === 'summary' ? 'Ch. Summary' : `${SHEETS[d.sheet]} · ${d.detail.split(' · ')[0]}`, d.focus], colors(d.genre), !nx || nx.book !== d.book); });
  const wd = { day: plan.wrap, dow: DAYS[new Date(Date.UTC(plan.year, plan.month - 1, plan.wrap)).getUTCDay()] }; if (plan.wrapRow) row(wd, [`${plan.name} Wrap-Up`, `Review all ${plan.books.length} book guides`, 'Monthly Reflection', 'Review & commit to action'], { main: navy });
  const hy = Math.max(y + 9, 655), how = [`**Read** today’s chapter in your ${bible.split(' · ')[0].replace(/^Your /, '')}${/bible$/i.test(bible.split(' · ')[0]) ? '' : ' Bible'}, using a gold highlighter for verses about work, leadership, money, and stewardship.`, '**Read** the matching Book Breakdown or Chapter Guide in your study binder.', '**Fill out** today’s James Method sheet by hand, then write your Business Bible / Leadership Takeaway in the box at the bottom.'].map((t) => K.lay(t, 'ui', 7.8, W - 48)), hh = 22 + how.reduce((n, l) => n + l.length * 10.4 + 3, 0);
  K.box(K.L, hy, W, hh, '#fffdf8', gold0, 1); K.bar(K.L, hy, 2.9, hh, navy); K.one('HOW TO RUN EACH MORNING (20–25 MIN)', 'uib', 7.4, K.L + 11.8, hy + 13, navy, { sp: 1 }); let by = hy + 26; how.forEach((ls, k) => { doc.circle(K.L + 19, by - 2.6, 5.4).lineWidth(0.8).stroke(gold0); K.one(String(k + 1), 'uib', 6.6, K.L + 13, by - 0.2, gold0, { align: 'center', width: 12 }); ls.forEach((l) => { K.line(l, K.L + 32, by, 7.8, '#334155', { strong: navy }); by += 10.4; }); by += 3; }); foot();

  // The daily sheets
  for (const d of plan.days) {
    const guide = d.first ? `${d.book} Full Book Breakdown & Ch ${d.chapter}` : `${d.book} Ch ${d.chapter}`;
    if (d.first) {
      sheet(d, 'Book Context', 'Step 1 · The whole book', guide); box(0, 101.6, W, 43.2, c.main, 1.1); label('Book', 11, 117); hand(d.book, 21, 57, 130, 420); box(0, 151.2, W, 30.2); K.bar(K.L + 248, 152, 0.75, 28.7, grey); label('Date written:', 11, 169); label('Author:', 259, 169);
      for (const [t, yy, h] of [['AUDIENCE', 188, 140.4], ['PURPOSE', 334.8, 176.4]]) { box(0, yy, W, h); K.bar(K.L + 26, yy, 0.75, h, grey); up(t, 13.4, yy, h); rules(35, yy + 29.5, W - 44.6, yy + h); } lined('Key themes & verses', 0, 517.7, 244.1, 152); lined('Book outline', 252.7, 517.7, 244.1, 152); takeaway(d, 'From the Full Book Breakdown: what does this whole book teach about work, stewardship, or leadership?');
    }
    if (d.sheet === 'summary') {
      sheet(d, 'Chapter Summary', 'Step 2 · The chapter', guide); box(0, 101.6, 68.4, 38.9); label('Ch.', 8, 123); hand(String(d.chapter), 18, 32, 125, 34); box(77, 101.6, 419.8, 38.9, c.main, 1.1); label('Book', 88, 116); hand(d.book, 21, 126, 128, 350);
      box(0, 146.9, W, 237.6); dots(0, 160, 184, 126); dots(0, 300, 184, 84); dots(185, 186, 127, 198); dots(312, 160, 184, 224); K.bar(K.L + 185, 147, 0.75, 237, grey); K.bar(K.L + 312, 147, 0.75, 237, grey); K.bar(K.L, 287.7, 185, 0.75, grey); label('Summary', 9.4, 161); label('People & places', 9.4, 301); label('Keywords & definitions', 321, 161, 170); doc.roundedRect(K.L + 191.2, 154.9, 114.5, 28.8, 14.4).lineWidth(0.9).fillAndStroke('#ffffff', '#8a97a8'); K.one('Key Verses', 'hand', 13, K.L + 191.2, 173.5, '#475569', { align: 'center', width: 114.5 });
      lined('What I learned about God', 0, 391, 244.1, 108); lined('Meaning to the original audience', 252.7, 391, 244.1, 108); lined('Application to my life', 0, 505.5, 244.1, 108); lined('Prayer', 252.7, 505.5, 244.1, 108); box(0, 620, W, 28.8); const n = label('Digging deeper: verses to map or memorize', 9.4, 637, 300); K.bar(K.L + n + 16, 638.4, W - n - 26, 0.6, grey); takeaway(d, 'Gold-highlighted verse from today & what it means for my work, leadership, or stewardship:');
    } else if (d.sheet === 'verse') {
      sheet(d, 'Verse Mapping', 'Step 3 · The verse', guide); box(0, 101.6, W, 38.9, c.main, 1.1); const n = label('Verse reference', 11, 115.5); hand(d.detail, 16, n + 22, 126, 330); box(0, 146.9, W, 360); dots(0, 146.9, W, 360); for (const cx of [67.7, 249.2, 430.6]) for (const cy of [203, 452]) doc.circle(K.L + cx - 0.2, cy, 45).lineWidth(0.8).fillAndStroke('#ffffff', '#a8b4c2'); doc.circle(K.L + 249, 328, 73.8).lineWidth(1).fillAndStroke('#ffffff', '#8a97a8'); K.one('WRITE THE VERSE HERE', 'uib', 6, K.L + 175, 278, '#a0aab6', { sp: 1, align: 'center', width: 147.6 });
      box(0, 513.4, 244.1, 156.4); label('Context', 9.4, 527); field('Who wrote it:', 9.4, 556, 225.3); field('When:', 9.4, 582, 225.3); field('To whom:', 9.4, 608, 225.3); field('Why / Surrounding context:', 9.4, 634, 225.3); K.bar(K.L + 9.4, 656, 225.3, 0.6, rule); lined('Translations', 252.7, 513.4, 244.1, 156.4, 45.4); hint('compare 2–3 translations · underline differences', 252.7, 539, 234.7); takeaway(d, 'How does this verse speak to work, leadership, money, or stewardship? Write the principle in one sentence.');
    } else if (d.sheet === 'word') {
      sheet(d, 'Word Study', 'Step 4 · The word', guide); box(0, 101.6, 351.4, 43.2, c.main, 1.1); const n = label('Keyword / phrase', 11, 116); hand(d.detail, 16, n + 22, 129, 320 - n); box(360, 101.6, 136.8, 43.2); const m = label('Date:', 369, 117); hand(`${M} ${d.day}, ${plan.year}`, 12.5, 369 + m + 6, 118, 90); doc.roundedRect(K.L, 153.4, 210.6, 100.8, 50.4).lineWidth(0.9).stroke('#64748b'); K.one('SCRIPTURE PASSAGE', 'uib', 7, K.L, 174, lab, { sp: 1.05, align: 'center', width: 210.6 }); K.one(`${d.book} ${d.chapter}`, 'hand', 16.5, K.L, 206, '#76859a', { align: 'center', width: 210.6 }); label('Root words or derivatives', 222, 163); [185, 207.4, 229.7, 253].forEach((q) => K.bar(K.L + 222, q, 274.8, 0.6, rule));
      const a = label('Transliteration:', 0, 286); K.bar(K.L + a + 6, 287, 244 - a - 6, 0.6, grey); const b = label('Strong’s #:', 253, 286); K.bar(K.L + 253 + b + 6, 287, W - 259 - b, 0.6, grey); lined('Definition', 0, 297.4, 274.7, 169.2); lined('Parsing', 283.4, 297.4, 213.4, 169.2, 52.6); K.one('part of speech · tense · voice · mood', 'uii', 7.5, K.L + 292.8, 325, grey); lined('Usage & concordance', 0, 473.1, W, 190, 38); hint('other verses where this word appears', 0, 487, W - 9); takeaway(d, 'How does the original meaning of this word sharpen the way I work, lead, or steward what God gave me?');
    } else {
      sheet(d, 'Character Study', 'Bonus · The person', guide); box(0, 101.6, W, 40.3, c.main, 1.1); const n = label('Character name', 11, 115.5); hand(d.detail, 16, n + 22, 127, 340); box(0, 148.4, 240, 144); label('Stats & background', 9.4, 162); ['Meaning of name:', 'Era / Location:', 'Role / Calling:', 'Key Relationships:'].forEach((t, k) => field(t, 9.4, 192 + k * 28.8, 221.2)); lined('Key verses', 248.6, 148.4, 248.2, 144); lined('Story summary & timeline', 0, 298.8, W, 147.6); lined('Accomplishments / strengths', 0, 452.9, 244.1, 111.6); lined('Mistakes / weaknesses', 252.7, 452.9, 244.1, 111.6); lined('Lessons to be applied', 0, 571, 244.1, 100); box(252.7, 571, 244.1, 100); dots(252.7, 584, 244.1, 87); label('Family tree & connections', 262, 584.5); takeaway(d, 'Leadership lesson from this person: one strength to imitate and one weakness to avoid in my work or ministry.');
    }
  }
  // Last page: the monthly reflection
  c = { main: navy, gold: gold0 }; const names = plan.books.map((b) => b.name), said = names.length > 1 ? `${names.slice(0, -1).join(', ')} & ${names.at(-1)}` : names[0], N = plan.books.length;
  band(`${wd.dow} · ${M} ${wd.day}, ${plan.year}`.toUpperCase(), `${plan.name} Wrap-Up`, 'Monthly Reflection', `${plan.name} Wrap-Up`); K.one(`${plan.name} Monthly Reflection`, 'serif', 13.5, K.L, 71, navy); K.one('WRAP-UP · PASTORAL INTEGRATION', 'uib', 7, K.L, 71, lab, { sp: 1.3, align: 'right', width: W }); K.bar(K.L, 77, W, 0.6, '#d6dde6'); box(0, 82.1, W, 36, navy, 1.1); const mb = label('Month / books', 11.8, 103); hand(`${plan.name} ${plan.year} · ${said}`, 14, mb + 24, 105, W - mb - 40);
  const each = (324 - (N - 1) * 6) / N; plan.books.forEach((b, k) => { const yy = 123.9 + k * (each + 6), q = colors(b.genre); box(0, yy, W, each); K.box(K.L + 0.7, yy + 0.7, 106.6, each - 1.4, mix(q.main, '#ffffff', 0.945)); K.bar(K.L + 105.6, yy, 2, each, q.main); K.one(b.name, 'serif', 12, K.L + 8, yy + 17, q.main, { width: 92 }); K.one(`${b.n} CHAPTER${b.n === 1 ? '' : 'S'}`, 'uib', 6.3, K.L + 8, yy + 31, lab, { sp: 1 }); K.lay(GENRES[b.genre][0].toUpperCase(), 'uib', 6.3, 92, 0.6).forEach((l, i) => K.line(l, K.L + 8, yy + 43 + i * 8.5, 6.3, q.gold, { sp: 0.6 })); K.bar(K.L + 302, yy, 0.75, each, grey); label('Key verse & what it taught me', 116, yy + 13.5, 178); label('Business Bible principle', 310.6, yy + 13.5, 178); rules(116, yy + 36.7, 176.8, yy + each); rules(310.6, yy + 36.7, 176.8, yy + each); });
  lined('What God showed me this month', 0, 453.9, 244.1, 105.6); lined(N > 1 ? `Patterns across ${N === 2 ? 'both' : `all ${N}`} books` : 'Patterns across the book', 252.7, 453.9, 244.1, 105.6); box(0, 565.2, W, 100.8); label(`Action commitments for ${plan.next} · Business & ministry`, 9.4, 579, 440); [1, 2, 3].forEach((n) => { K.one(`${n}.`, 'uib', 8, K.L + 9.4, 583 + n * 25.5, '#64748b'); K.bar(K.L + 21, 584 + n * 25.5, W - 30.6, 0.6, grey); }); lined('Prayer', 0, 671.8, W, 75.6); foot();
  return K.end();
}

const STUDY_TOOLS = [
  { name: 'start_study_binder', description: 'Write a printable study binder for one book of the Bible in the user\'s standard study format: cover, five-page book breakdown (who, when, why, structure, top 10 verses, 5 most misunderstood verses, pastoral notes, personal reflection), then four pages for every chapter (cover, two pages of verse-by-verse exposition, one of theology, leadership and reflection questions). Colors follow the kind of book. The design and page order are fixed, so use this, not start_document, for a Bible book study binder. Written in the background; the PDF arrives in this chat.', input_schema: { type: 'object', properties: {
    book: { type: 'string' }, from_chapter: { type: 'integer', description: 'Only for part of a book' }, to_chapter: { type: 'integer' }, translation: { type: 'string', description: 'Bible translation to quote, as an abbreviation such as NIV' },
    ministry: { type: 'string', description: 'Name printed at the top of every page, as the user has given it. Leave out if you do not know it.' }, series: { type: 'string', description: `Series line. Leave out for "${SERIES}"` },
    voice: { type: 'string', description: 'Who it is for and what the leadership applications should speak to (their work, ministry, church background), from what you know about the user' },
  }, required: ['book', 'translation', 'voice'] } },
  { name: 'make_study_packet', description: 'Make the monthly fill-in packet that goes with the study binders, right now: a one-page reading plan, a pre-labeled sheet for every day in date order (a Book Context sheet is added by itself on each book\'s first day), and a Monthly Reflection. You choose the readings, sheet types and focus. One chapter a day; rotate the sheets: mostly summary, with verse, word and character studies where the chapter suits them, and usually a character study near the end of a book. Leave the last day of the month free for the reflection when the chapters allow.', input_schema: { type: 'object', properties: {
    year: { type: 'integer' }, month: { type: 'integer' }, ministry: { type: 'string' }, bible: { type: 'string', description: 'The Bible they read from, as printed on each sheet, for example "NIV Outdoorsman · gold highlighter"' },
    days: { type: 'array', items: { type: 'object', properties: { day: { type: 'integer' }, book: { type: 'string' }, chapter: { type: 'integer' }, sheet: { type: 'string', enum: Object.keys(SHEETS) }, detail: { type: 'string', description: 'verse: the reference. word: the word and its meaning, like "Hevel · vapor". character: the person. Not needed for summary.' }, focus: { type: 'string', description: 'Business Bible focus in 2 to 5 words, like "Courage under opposition"' } }, required: ['day', 'book', 'chapter', 'sheet', 'focus'] } },
  }, required: ['year', 'month', 'days'] } },
];
// The tool's input -> a job, or what is wrong with it
function planBinder(input) {
  const B = findBook(input.book); if (!B) return { problem: `"${input.book}" is not a book of the Bible I recognize.` };
  const from = input.from_chapter ? +input.from_chapter : 1, to = input.to_chapter ? +input.to_chapter : B.chapters; if (!(Number.isInteger(from) && Number.isInteger(to) && from >= 1 && to <= B.chapters && from <= to)) return { problem: `${B.name} has ${B.chapters} chapters.` };
  if (to - from + 1 > 52) return { problem: `${B.name} is too long for one binder (52 chapters at most). Offer to make it in volumes and ask before starting more than one.` };
  const translation = clean(input.translation, 12).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'NIV', st = { book: B.name, genre: B.genre, from, to, translation, ministry: clean(input.ministry, 60), series: clean(input.series, 70) || SERIES };
  const sections = [{ title: 'Book breakdown', instructions: 'The book overview and top 10 verses.' }, { title: 'Misunderstood verses and pastoral notes', instructions: 'The second half of the breakdown.' }]; for (let k = from; k <= to; k++) sections.push({ title: `Chapter ${k}`, instructions: `Every verse of ${B.name} ${k}.` });
  return { study: st, sections, title: `${B.name} Study Binder${from > 1 || to < B.chapters ? ` ${from === to ? from : `${from}-${to}`}` : ''}`, brief: `${PRE}\nBook: ${B.name}${from > 1 || to < B.chapters ? `, chapters ${from} to ${to}` : ''}. Translation: ${translation}.\nReader and voice: ${clean(input.voice, 3000)}\nWarm, direct pastoral teaching with real theological depth. Plain words, vivid pictures, no filler. Pages 2-3 of a chapter teach the text; page 4 applies it to leadership, work and ministry. Keep authorship, dates and audience the same in every section.`, pages: 6 + (to - from + 1) * 4 };
}
module.exports = { STUDY_TOOLS, planBinder, planMonth, quoteProblem, verseText, quoted, makePacket, makeBinder, read, repair, ask, findBook, GENRES };
