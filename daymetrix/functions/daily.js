// DAILY_STUDY_V1: the morning verse study, built so it can't go out half done.
//  - Today's verse comes from YouVersion's own page, and only when that page carries today's date.
//  - The AI reads the whole chapter and the one before it (public-domain Berean text kept with the code).
//  - Displayed Scripture is copied by this file straight from the Bible page it was read from. The AI never types it.
//  - A second pass checks the setting against the chapter, then this file checks quotes, references and Strong's numbers.
//  - If any of that fails, nothing is posted. The caller tries again later.
const study = require('./study');
const VOTD = 'https://www.bible.com/verse-of-the-day';
const LABEL = { NLT: 'New Living Translation', NIV: 'New International Version', KJV: 'King James Bible' };
class NotReady extends Error {}

const slug = (book) => ({ 'song of songs': 'songs', psalms: 'psalms' }[book.toLowerCase()] || book.toLowerCase().replace(/ /g, '_'));
// "2 Chronicles 15:7" or "Philippians 3:13-14" -> its parts, or null when it isn't a real verse.
function parseRef(r) {
  const m = /^((?:[1-3] )?[A-Za-z ]+?) (\d+):(\d+)(?:\s*[–-]\s*(\d+))?$/.exec(String(r || '').trim()), B = m && study.findBook(m[1]); if (!B) return null;
  const from = +m[3], to = +(m[4] || m[3]), ref = `${B.name} ${+m[2]}:${from}${to > from ? `–${to}` : ''}`;
  return to - from > 5 || !study.verseText(ref) ? null : { ref, book: B.name, chapter: +m[2], from, to };
}
const urls = (p, kind = '') => Array.from({ length: p.to - p.from + 1 }, (_, i) => `https://biblehub.com/${kind}${slug(p.book)}/${p.chapter}-${p.from + i}.htm`);

// ---- reading pages ----
const plain = (t) => String(t || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)\s]*(?:\s+"[^"]*")?\)/g, '$1').replace(/\*/g, '').replace(/[ \t]+/g, ' ').trim();
// Drops a quotation mark that opens or closes outside this verse.
function trimQuotes(t) {
  let s = t.replace(/^["“”‘’'\s]+(?=["“])/, '').trim(); const open = (s.match(/“/g) || []).length, shut = (s.match(/”/g) || []).length;
  if (shut > open) s = s.replace(/”(?=[^”]*$)/, ''); else if (open > shut) s = s.replace(/“/, ''); if ((s.match(/"/g) || []).length % 2) s = /"$/.test(s) ? s.slice(0, -1) : s.replace('"', '');
  return s.trim();
}
// The verse as a Bible Hub page prints it under one translation's own heading.
function fromPage(page, version) {
  const m = new RegExp(`\\[${LABEL[version]}\\]\\([^)]*\\)[ \\t]*\\n+([^\\n]+)`).exec(page || ''); if (!m || /^\s*\[/.test(m[1])) return '';
  return trimQuotes(plain(m[1]).replace(/\s*\[[a-z]\]/g, ''));
}
function versions(p, pages) {
  const out = {};
  for (const v of Object.keys(LABEL)) { const parts = pages.map((x) => fromPage(x, v)); if (parts.every(Boolean)) { const t = parts.join(' '); if (!study.quoteProblem(p.ref, t, v)) out[v] = t; } }
  return out;
}
// Strong's numbers, definitions and grammar for the verse, as the page lists them.
function lexicon(pages) {
  const raw = pages.join('\n'), nums = new Set([...raw.matchAll(/\/(?:hebrew|greek)\/(?:strongs_)?(\d+)[a-z]?\.htm/g)].map((m) => +m[1]));
  const text = raw.replace(/\[([^\]]*)\]\([^)\s]*(?:\s+"([^"]*)")?\)/g, (_, a, b) => (b && /^\d+/.test(b) ? `${a} {${b}}` : a)).replace(/\*/g, '').replace(/-{4,}/g, '').replace(/[ \t]{2,}/g, ' ');
  const at = text.search(/Strong's/); return { nums, text: at < 0 ? '' : text.slice(at, at + 9000) };
}
const todayWords = (at) => new Date(at).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'long', day: 'numeric', year: 'numeric' });
function verseOfDay(page, at) {
  const i = String(page || '').indexOf(todayWords(at)); if (i < 0) return null;
  const m = /((?:[1-3] )?[A-Z][A-Za-z ]+? \d+:\d+(?:\s*[–-]\s*\d+)?)/.exec(plain(page.slice(i + todayWords(at).length, i + 500))); return m && parseRef(m[1].trim());
}

// ---- writing ----
const J = (t) => { const m = /\{[\s\S]*\}/.exec(String(t || '')); try { return JSON.parse(m[0]); } catch (_) { return null; } };
const chapterText = (book, c) => { const out = []; for (let v = 1; v < 200; v++) { const t = study.verseText(`${book} ${c}:${v}`); if (!t) break; out.push(`${v} ${t}`); } return out.join('\n'); };
const LIMITS = { setting: 95, before_after: 80, compare: 60, easy_to_miss: 60, god: 60, self: 65, caution: 50, team: 65, takeaway: 75, prayer: 65 };
const SHAPE = `{
 "setting": "who is speaking, to whom, and what has JUST happened, with verse numbers (up to 85 words)",
 "before_after": "how the verses around it lead in and what follows, with verse numbers (up to 70 words)",
 "compare": "what the difference between the translations shows (up to 50 words)",
 "words": [{"english": "the English word", "original": "the transliterated word from the word page", "strongs": "H2388 or G2537", "meaning": "what it means and why it matters here (up to 38 words)"}] (2 or 3 of these),
 "links": [{"ref": "exactly as listed", "why": "how it connects (up to 22 words)"}] (2 or 3 of the listed references),
 "easy_to_miss": "the one true thing in the text most readers miss (up to 50 words)",
 "god": "what this shows about God (up to 50 words)",
 "self": "what it shows about me, written as I (up to 55 words)",
 "caution": "what this verse does NOT promise or mean (up to 40 words)",
 "team": "only if the text itself speaks to a group, leaders or workers: how to take it to the people he leads, by name when known (up to 55 words). Otherwise an empty string",
 "takeaway": "one small, concrete thing to do today (up to 65 words)",
 "prayer": "a short prayer in the first person (up to 55 words)"
}`;
const NOTES = /\b(not (?:yet )?(?:been )?(?:checked|verified|confirmed)|un(?:confirmed|verified|checked)|(?:from|my) general knowledge|(?:did ?n[o']t|could ?n[o']t|have ?n[o']t|was ?n[o']t able to) (?:check|verify|confirm|find)|(?:is|are|as) my guess|i(?:'m| am) not sure|needs? (?:checking|verifying)|from memory)/i;
const squash = (t) => ` ${String(t).toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9']+/g, ' ').trim()} `;
const count = (t) => String(t || '').trim().split(/\s+/).filter(Boolean).length;

// Everything wrong with a draft, in words the writer can act on. Empty means it can go out.
function faults(d, src) {
  const bad = []; if (!d) return ['It was not valid JSON. Inside the text use curly quotes “ ”, never straight ones.'];
  for (const [k, max] of Object.entries(LIMITS)) { const t = d[k]; if (typeof t !== 'string') { bad.push(`"${k}" is missing.`); continue; } if (!t.trim() && k !== 'team') bad.push(`"${k}" is empty.`); if (count(t) > max * 1.2) bad.push(`"${k}" has ${count(t)} words; keep it under ${max}.`); }
  if (!Array.isArray(d.words) || d.words.length < 2 || d.words.length > 3) bad.push('Give 2 or 3 key words.');
  for (const w of Array.isArray(d.words) ? d.words : []) { const n = +String(w.strongs || '').replace(/\D/g, ''); if (!w.english || !w.original || !w.meaning) bad.push('Every key word needs english, original, strongs and meaning.'); else if (!src.lex.nums.has(n)) bad.push(`Strong's number ${w.strongs} is not on this verse's word page. Use one that is.`); else if (count(w.meaning) > 50) bad.push(`The meaning of "${w.english}" is too long.`); }
  const known = new Set(src.links.map((l) => l.ref)), links = Array.isArray(d.links) ? d.links : [];
  if (links.length < Math.min(2, src.links.length)) bad.push('Use at least 2 of the listed cross-references.'); for (const l of links) if (!known.has(l.ref)) bad.push(`"${l.ref}" is not one of the listed cross-references.`); if (new Set(links.map((l) => l.ref)).size !== links.length) bad.push('A cross-reference is used twice.');
  const prose = [...Object.keys(LIMITS).map((k) => d[k]), ...(d.words || []).map((w) => w && w.meaning), ...links.map((l) => l.why)].filter((t) => typeof t === 'string').join('\n');
  if (NOTES.test(prose)) bad.push(`Take out the research note ("${NOTES.exec(prose)[0]}"). Say only what the sources show, and drop what they don't.`);
  // Quoted words must really be there. The chapter is a different translation, so it is paraphrased, not quoted.
  const real = squash([...Object.values(src.key), ...src.links.map((l) => l.text), src.lex.text].join(' | '));
  for (const m of prose.matchAll(/[“"]([^”"\n]{3,300})[”"]/g)) if (count(m[1]) >= 3 && !m[1].split(/…|\.\.\./).every((p) => !p.trim() || real.includes(squash(p)))) bad.push(`The quoted words “${m[1].slice(0, 80)}” are not in the verse translations or cross-references given. Paraphrase without quotation marks.`);
  for (const m of prose.matchAll(/\b((?:[1-3] )?[A-Z][a-z]+(?: of [A-Z][a-z]+)?) (\d+):(\d+)/g)) if (study.findBook(m[1]) && !study.verseText(m[0])) bad.push(`"${m[0]}" is not a real verse.`);
  return [...new Set(bad)];
}

const nice = (ref) => ref.replace(/^Psalms /, 'Psalm ');
const day = (at) => new Date(at).toLocaleDateString('en-US', { timeZone: 'America/Chicago', weekday: 'long', month: 'long', day: 'numeric' });
function layout(d, src, at) {
  const main = ['NLT', 'NIV', 'KJV'].find((v) => src.key[v]), rest = ['NLT', 'NIV', 'KJV'].filter((v) => v !== main && src.key[v]);
  return [`# ${src.fromYouVersion ? 'Verse of the Day' : 'Verse study'}: ${nice(src.p.ref)}`, day(at), '',
    `## 1. The verse (${main})`, `**“${src.key[main]}”**`, '',
    '## 2. Side by side', ...rest.map((v) => `- **${v}:** “${src.key[v]}”`), ...(rest.length ? ['', d.compare.trim()] : []), '',
    '## 3. What was happening', d.setting.trim(), '', d.before_after.trim(), '', `**Easy to miss:** ${d.easy_to_miss.trim()}`, '',
    '## 4. Key words', ...d.words.map((w) => `- **${w.english}** (*${w.original}*, ${String(w.strongs).toUpperCase()}): ${w.meaning.trim()}`), '',
    ...(d.links.length ? [`## 5. Other verses (${src.linkVersion})`, ...d.links.map((l) => { const x = src.links.find((y) => y.ref === l.ref); return `- **${nice(l.ref)}:** “${x.text}” ${l.why.trim()}`; }), ''] : []),
    `## ${d.links.length ? 6 : 5}. Take it with you`, `- **About God:** ${d.god.trim()}`, `- **About me:** ${d.self.trim()}`, `- **What it doesn't promise:** ${d.caution.trim()}`, ...(d.team.trim() ? [`- **For your team:** ${d.team.trim()}`] : []), `- **Do this today:** ${d.takeaway.trim()}`, '',
    `**Prayer:** ${d.prayer.trim()}`].join('\n');
}

// deps: call(body) -> API reply, costOf, writer/reader model settings. Returns { text, ref, cost } or throws NotReady (cost on the error).
function make({ call, costOf, reader, now = () => Date.now(), budgetMs = 330000 }) {
  async function run({ who, date, ref, writer, about, instructions, recent }) {
    const at = date || now(), t0 = Date.now(); let cost = 0;
    const late = () => { if (Date.now() - t0 > budgetMs) throw new NotReady('it was taking too long'); };
    const ask = async (body) => { late(); const r = await call(body); cost += costOf(body.model, r.usage || {}); return r; };
    const words = (r) => r.content.filter((c) => c.type === 'text').map((c) => c.text).join('');
    // Claude's own page reader opens the page; this file reads what came back, not what the AI says about it.
    const open = async (url, max) => {
      for (let i = 0; i < 2; i++) {
        const r = await ask({ model: reader, max_tokens: 200, tools: [{ type: 'web_fetch_20260309', name: 'web_fetch', max_uses: 1, max_content_tokens: max, use_cache: i === 0 && url !== VOTD, allowed_callers: ['direct'] }], messages: [{ role: 'user', content: `Open this page, then reply with only the word done: ${url}` }] });
        const f = r.content.find((c) => c.type === 'web_fetch_tool_result'), t = f && f.content && f.content.content && f.content.content.source && f.content.content.source.data; if (t) return t;
      }
      return '';
    };
    const write = async (messages, system) => { const r = await ask({ model: writer.model, max_tokens: 12000, ...writer.extra, system, messages }); return words(r); };
    try {
      let p = ref ? parseRef(ref) : null; if (ref && !p) throw new NotReady(`${String(ref).slice(0, 40)} is not a verse reference`);
      const fromYouVersion = !ref; if (!p) { p = verseOfDay(await open(VOTD, 9000), at); if (!p) throw new NotReady('YouVersion has not posted today\'s verse yet'); }
      const [pages, wordPages] = await Promise.all([Promise.all(urls(p).map((u) => open(u, 6000))), Promise.all(urls(p, 'text/').slice(0, 2).map((u) => open(u, 7000)))]);
      const key = versions(p, pages), lex = lexicon(wordPages); if (!key.NLT && !key.NIV) throw new NotReady('the verse text could not be confirmed'); if (!lex.nums.size) throw new NotReady('the word study page did not open');
      const text = chapterText(p.book, p.chapter), before = p.chapter > 1 ? chapterText(p.book, p.chapter - 1) : '';
      const picks = J(words(await ask({ model: reader, max_tokens: 500, messages: [{ role: 'user', content: `Passage: ${p.ref}\n${study.verseText(p.ref)}\n\nName 5 single Bible verses from OTHER chapters that best explain or deepen this one, strongest first, from at least two different books. Reply with JSON only: {"refs":["Book 1:2"]}` }] })));
      const refs = [...new Map(((picks && picks.refs) || []).map(parseRef).filter((x) => x && x.from === x.to && !(x.book === p.book && x.chapter === p.chapter)).map((x) => [x.ref, x])).values()].slice(0, 5);
      const linkVersion = key.NLT ? 'NLT' : 'NIV', links = (await Promise.all(refs.map(async (x) => ({ ref: x.ref, text: versions(x, [await open(urls(x)[0], 6000)])[linkVersion] })))).filter((x) => x.text);
      if (links.length < 2) throw new NotReady('the cross-references could not be confirmed');
      const src = { p, key, lex, links, linkVersion, fromYouVersion };
      const sources = `THE VERSE: ${p.ref}\n${Object.entries(key).map(([v, t]) => `${v}: “${t}”`).join('\n')}\n\n${before ? `THE CHAPTER BEFORE (${p.book} ${p.chapter - 1})\n${before}\n\n` : ''}THE WHOLE CHAPTER (${p.book} ${p.chapter})\n${text}\n\nWORD PAGE FOR ${p.ref} (Strong's numbers, definitions, grammar)\n${lex.text}\n\nCROSS-REFERENCES (${linkVersion})\n${links.map((l) => `${l.ref}: “${l.text}”`).join('\n')}`;
      const system = `You write ${who}'s daily Bible study. It should teach like a good pastor and read easily on a phone in five minutes.\n\nHow to work:\n- Read the whole chapter and the one before it first. Say who is speaking, to whom, and what has just happened, from the text itself. If the chapter before ends in a victory, a defeat, a move or a death, that is the setting; don't guess at a mood.\n- The verse is about what the verse is about. Teach that first. ${who}'s own life (a job change, a deadline, money) belongs only in "team" and "takeaway", and only where it fits.\n- Look at the grammar on the word page. A plural command is spoken to a group; that is worth pointing out and is when "team" applies.\n- Every statement must come from the sources below or be settled fact about the Bible. If you can't support it, leave it out and say nothing about leaving it out. Never write notes about your research.\n- Paraphrase the chapter in your own words. Put quotation marks only around words copied from the verse translations or cross-references. The verses themselves are printed for you, so don't repeat them in full.\n- Plain, warm, specific sentences. No clichés, no church jargon left unexplained.\n- Don't guess what ${who} is struggling with, and leave out money, credit, health and family trouble.\n\nReply with JSON only, in this shape:\n${SHAPE}`;
      const task = `${sources}\n\nABOUT ${who.toUpperCase()} (for "team" and "takeaway" only)\n${about || '(nothing given)'}\n\n${instructions ? `${who.toUpperCase()}'S OWN WISHES FOR THIS STUDY (follow the spirit; the shape and rules above win)\n${instructions}\n\n` : ''}${recent ? `LATEST STUDIES (don't repeat their takeaways)\n${recent}\n\n` : ''}Today is ${day(at)}. Write the study.`;
      const talk = [{ role: 'user', content: task }]; let draft = null, wrong = ['not written yet'], reviewed = false;
      for (let round = 0; round < 5; round++) {
        const said = await write(talk, system); draft = J(said); wrong = faults(draft, src);
        if (!wrong.length && !reviewed) {
          reviewed = true;
          const r = J(await write([{ role: 'user', content: `${sources}\n\nTHE DRAFT\n${JSON.stringify(draft, null, 1)}\n\nCheck this draft against the sources as a careful Bible teacher would. Look for: a wrong or vague setting (who, to whom, what just happened); a claim the chapter, the word page or settled Bible fact doesn't support; a grammar claim the word page doesn't show; a promise the verse doesn't make; the reader's life events taking over the meaning; a cross-reference explained wrongly; a sentence that says nothing. List only real problems, each with the fix. Reply with JSON only: {"problems":["..."]}` }], 'You check Bible studies for accuracy before they are sent.'));
          if (!r || !Array.isArray(r.problems)) { reviewed = false; if (round < 4) { talk.push({ role: 'assistant', content: said }, { role: 'user', content: 'Send the same study again, improved wherever you can.' }); wrong = ['the accuracy check did not finish']; continue; } }
          else if (r.problems.length) wrong = r.problems.slice(0, 8).map(String);
        }
        if (!wrong.length) break;
        talk.push({ role: 'assistant', content: said || '{}' }, { role: 'user', content: `Fix these and send the whole JSON again:\n- ${wrong.join('\n- ')}` });
      }
      if (wrong.length) throw new NotReady(`the study did not pass its checks (${wrong[0].slice(0, 120)})`);
      return { text: layout(draft, src, at), ref: p.ref, takeaway: draft.takeaway, cost };
    } catch (e) { e.cost = cost; throw e; }
  }
  return { run };
}
const isDaily = (r) => !!r && r.agentId === 'bible-study' && /verse of the day|daily (bible |verse )?study|james method/i.test(`${r.name || ''} ${r.name ? '' : r.prompt || ''}`);
module.exports = { make, NotReady, isDaily, parseRef, fromPage, versions, lexicon, verseOfDay, faults, layout, NOTES, trimQuotes };
