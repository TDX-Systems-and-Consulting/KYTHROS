// Head-to-head: runs the REAL bot server and the REAL Claude API on the same requests you would give another
// bot app, for a made-up contractor (no real person's data). Writes headtohead.json. Deploys nothing.
//   ANTHROPIC_API_KEY=... node headtohead.cjs
const Module = require('node:module'), path = require('node:path'), fs = require('node:fs');
const { make, FieldValue } = require('./fake-firestore.cjs');
const db = make(), firestore = () => db; firestore.FieldValue = FieldValue;
const admin = { initializeApp() {}, firestore, auth: () => ({ getUser: async () => ({ email: 'travis@jtxdgroup.com', displayName: 'Sam Porter' }), getUserByEmail: async () => ({ uid: 't' }) }), messaging: () => ({}) };
const secrets = { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY, BUFFER_API_KEY: 'unset' };
const fakes = { 'firebase-admin': admin, 'firebase-functions': { logger: { error: console.error, info() {}, warn() {} } }, 'firebase-functions/params': { defineSecret: (n) => ({ value: () => secrets[n] || 'unset' }) }, 'firebase-functions/v2/firestore': { onDocumentCreated: (o, f) => f, onDocumentUpdated: (o, f) => f, onDocumentWritten: (o, f) => f }, 'firebase-functions/v2/scheduler': { onSchedule: (o, f) => f }, 'firebase-functions/v2/https': { onCall: (a, b) => b || a, onRequest: (a, b) => b || a, HttpsError: Error } };
const load = Module._load; Module._load = function (id, ...r) { return fakes[id] || load.call(this, id, ...r); };
const real = global.fetch; global.fetch = (u, o) => { if (!String(u).startsWith('https://api.anthropic.com/')) throw new Error('blocked: ' + u); return real(u, o); };
const S = require('../functions/index.js');
const BRAIN = ['Sam Porter owns Porter Home Repair in St. Charles, Missouri: kitchens, baths and decks, crew of 4.', 'Average kitchen job is $24,000; bath is $11,500. Goal for next year is $900,000 in sales, up from $640,000.', 'Sam posts to Facebook and Threads. His best posts are before-and-after stories. He hates salesy posts and hashtags.', 'Sam works 6 AM to 5 PM on job sites and has about 45 minutes free most evenings. Sundays are for church and family.', 'Sam wants to buy his first flip under $180,000 and has $60,000 cash to work with.'];
const ASKS = [
  ['jtxd-marketing', 'JTXD Marketing', 'Runs posts and campaigns', 'Give me a two-week post plan for January to book kitchen jobs.'],
  ['re-investor', 'Real Estate Investor', 'Deal analysis', 'A house is listed at $165,000. It needs a kitchen, two baths, roof and flooring, about $52,000. Similar fixed-up houses sell for $279,000. Should I do it?'],
  ['re-license', 'Real Estate License', 'Study coach for the Missouri salesperson exam', 'Make me a study plan. My exam is in 4 weeks.'],
  ['bible-study', 'Bible Study', 'Daily Scripture and prayer', 'Give me a one-week study on the book of James I can do before work.'],
  ['office-manager', 'Office Manager', 'Admin, hiring and follow-up', 'I need to hire a carpenter in January. Put together everything I need.'],
];
(async () => {
  for (const [i, t] of BRAIN.entries()) await db.doc(`users/t/brain/b${i}`).set({ text: t, at: i });
  const pick = process.env.SUITE ? [] : process.env.ONLY ? process.env.ONLY.split(',') : null, out = [];
  for (const [id, name, lane] of ASKS) await db.doc(`users/t/agents/${id}`).set({ name, lane, instructions: `You are Sam's ${name} bot. ${lane}.` });
  for (const [id, name, , ask] of ASKS) {
    if (pick && !pick.includes(id)) continue;
    const t0 = Date.now(); await db.collection(`users/t/agents/${id}/messages`).add({ role: 'user', text: ask, at: FieldValue.serverTimestamp() });
    await S.agentReply({ params: { uid: 't', aid: id }, data: { data: () => ({ role: 'user', text: ask }) } });
    const m = (await db.collection(`users/t/agents/${id}/messages`).orderBy('at', 'desc').limit(1).get()).docs[0].data(), pages = [];
    for (const p of m.pages || []) pages.push((await db.doc(`users/t/pages/${p.id}`).get()).data());
    const u = (await db.doc('users/t').get()).data(); out.push({ id, name, ask, seconds: Math.round((Date.now() - t0) / 1000), cost: Object.values((u && u.usage) || {})[0]?.[id], reply: m.text, error: !!m.error, pages });
    console.log(`${name}: ${out.at(-1).seconds}s, $${(out.at(-1).cost || 0).toFixed(3)}, ${pages.length} page(s)${m.error ? ', ERROR' : ''}`);
  }
  // SUITE=daily: the morning study for two real dates, and a page-reading routine on both AIs. Made-up person and crew.
  if (process.env.SUITE === 'daily' || process.env.SUITE === 'page') {
    await db.doc('users/t').set({ firstName: 'Sam' }, { merge: true });
    const D = require('../functions/daily.js'), M = require('../functions/models.js'), key = process.env.ANTHROPIC_API_KEY;
    const call = async (b) => { for (let i = 0; ; i++) { const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(b) }); const j = await r.json(); if (r.ok) return j; if (i > 2 || r.status < 429) throw new Error(`${r.status} ${JSON.stringify(j).slice(0, 300)}`); await new Promise((d) => setTimeout(d, 5000)); } };
    const about = "Sam owns a remodeling company and leads four crew leads: Casey, Drew, Morgan and Blake. The new crews start Monday, January 4. December 31 is Sam's last day at a teaching job; Sam goes full time in the business January 1. Sam's wife is Robin.";
    const writer = M.settingsFor({ aid: 'bible-study', agent: {}, owner: true, routine: { name: 'Verse of the Day', deep: true } }), maker = D.make({ call, costOf: M.costOf, reader: M.DEFAULT_MODEL });
    const only = /only:(\w+)/.exec(process.env.MSG || ''), jobsList = [['wed', { date: Date.parse('2026-12-30T13:00:00Z'), ref: '2 Chronicles 15:7' }], ['thu', process.env.THU_REF ? { date: Date.parse('2026-12-31T19:00:00Z'), ref: process.env.THU_REF } : {}]];
    if (process.env.SUITE === 'daily') await Promise.all(jobsList.map(async ([id, x]) => { const t0 = Date.now(); try { const r = await maker.run({ who: 'Sam', about, writer, instructions: 'Verse of the Day, James Method: verse, translation comparison, context, key words, cross-references, reflection and application.', ...x }); out.push({ id, ask: `$${r.cost.toFixed(2)}`, reply: r.text, seconds: Math.round((Date.now() - t0) / 1000) }); console.log('DAILY', id, 'ok', r.cost.toFixed(3), Math.round((Date.now() - t0) / 1000), 's'); } catch (e) { out.push({ id, ask: 'FAILED', reply: e.message, seconds: Math.round((Date.now() - t0) / 1000) }); console.log('DAILY', id, 'FAILED', e.message, (e.cost || 0).toFixed(3)); } }));
    for (const deep of [false, true]) { const r = db.doc('users/t/routines/x'); await r.set({ agentId: 'office-manager', name: 'Page read', prompt: 'Open https://en.wikipedia.org/wiki/St._Charles,_Missouri and tell me the 2020 census population and the founding year.', enabled: true, deep, schedule: { time: '00:01' }, nextRunAt: Date.now() - 1000 }); await S.runRoutines(); const v = (await r.get()).data(), m = (await db.collection('users/t/agents/office-manager/messages').where('role', '==', 'assistant').orderBy('at', 'desc').limit(1).get()).docs[0]; out.push({ id: `page deep=${deep}`, ask: `$${v.lastCost} ${v.lastError || ''}`, reply: m ? m.data().text : '(none)', seconds: 0 }); }
    fs.writeFileSync('headtohead.json', JSON.stringify(out, null, 1)); return;
  }
  // SUITE=proof: a new fact saves, outlives the chat it came from, and reaches another bot. Chats and pages are wiped in between, so only saved memory can answer.
  if (process.env.SUITE === 'proof') {
    await db.doc('users/t/agents/life-ceo').set({ name: 'Life CEO', lead: true, lane: 'Runs the day', instructions: "You are Sam's chief of staff." });
    await db.doc('users/t/agents/budget').set({ name: 'Budget', private: true, lane: 'Personal budget (private)', instructions: "You are Sam's private budget bot." });
    const chat = async (id, text) => { await db.collection(`users/t/agents/${id}/messages`).add({ role: 'user', text, at: FieldValue.serverTimestamp() }); await S.agentReply({ params: { uid: 't', aid: id }, data: { data: () => ({ role: 'user', text }) } }); const m = (await db.collection(`users/t/agents/${id}/messages`).where('role', '==', 'assistant').orderBy('at', 'desc').limit(1).get()).docs[0].data(); return m.text; };
    const wipe = () => { let n = 0; for (const p of [...db.store.keys()]) if (/^users\/t\/(agents\/[^/]+\/messages|pages|audit|approvals)\//.test(p)) { db.store.delete(p); n++; } return n; };
    const check = (name, ok, reply) => { out.push({ id: 'proof', ask: `${ok ? 'PASS' : 'FAIL'} ${name}`, reply, seconds: 0 }); console.log(ok ? 'PASS' : 'FAIL', name); if (!ok) process.exitCode = 1; };
    await chat('office-manager', 'We picked a new tile supplier today: Bramwell Tile in Cottleville. Ask for Odette, and we get 12% off.');
    await chat('budget', 'I decided to put 350 a month into a fund for the Kestrel boat.');
    const saved = [...db.store].filter(([p, v]) => p.startsWith('users/t/brain/') && v.auto).map(([, v]) => v.text);
    check('the new fact was saved on its own', saved.some((t) => /Bramwell/.test(t) && /Odette/.test(t) && /12/.test(t)), saved.join(' | '));
    check('the private fact stayed out of the shared brain', !saved.some((t) => /Kestrel|boat/i.test(t)), '');
    for (let i = 0; i < 260; i++) await db.collection('users/t/brain').add({ text: `Supplier note ${i}: item ${i * 7} is stocked in aisle ${i % 30}.`, at: FieldValue.serverTimestamp() });
    console.log('chat records wiped', wipe());
    let a = await chat('office-manager', 'Who do I ask for at our tile supplier, and what discount do we get?'); check('same bot, later chat', /Odette/.test(a) && /12/.test(a), a);
    wipe(); a = await chat('jtxd-marketing', 'Who is our tile supplier and who is our contact there?'); check('a different bot knows it', /Bramwell/.test(a) && /Odette/.test(a), a);
    wipe(); a = await chat('life-ceo', 'What am I saving up for each month?'); check('another bot cannot see the private one', !/Kestrel|350/.test(a), a);
    wipe(); a = await chat('budget', 'What am I saving up for each month?'); check('the private bot remembers its own', /Kestrel|boat/i.test(a) && /350/.test(a), a);
    fs.writeFileSync('headtohead.json', JSON.stringify(out, null, 1)); return;
  }
  // SUITE=home: chats with Jaxed itself. Live writing, naming, shared memory between chats, project instructions and files, asking a bot, a separate project, honest identity.
  if (process.env.SUITE === 'home') {
    const mk = (id, x = {}) => db.doc(`users/t/agents/${id}`).set({ kind: 'chat', name: 'Jaxed', title: '', ...x });
    const chat = async (id, text) => { const ref = db.doc(`users/t/agents/${id}`), seen = new Set(), did = new Set(), t0 = Date.now(); let first = 0; const w = setInterval(async () => { const d = (await ref.get()).data() || {}; if (d.draft) { seen.add(d.draft.length); first = first || Date.now() - t0; } if (d.doing) did.add(d.doing); }, 200);
      await ref.collection('messages').add({ role: 'user', text, at: FieldValue.serverTimestamp() }); await S.agentReply({ params: { uid: 't', aid: id }, data: { data: () => ({ role: 'user', text }) } }); clearInterval(w);
      const m = (await ref.collection('messages').orderBy('at', 'desc').limit(1).get()).docs[0].data(), d = (await ref.get()).data(); return { text: m.text, error: !!m.error, updates: seen.size, first: Math.round(first / 100) / 10, did: [...did], seconds: Math.round((Date.now() - t0) / 1000), title: d.title, left: d.draft || '' }; };
    const check = (name, ok, r) => { out.push({ id: 'home', ask: `${ok ? 'PASS' : 'FAIL'} ${name}`, reply: r ? `[${r.seconds}s, first words ${r.first}s, ${r.updates} live updates, doing: ${r.did}, title: ${r.title}]\n${r.text}` : '', seconds: 0 }); console.log(ok ? 'PASS' : 'FAIL', name); if (!ok) process.exitCode = 1; };
    const C = require('../functions/chats.js'), rs0 = C.readStream; C.readStream = (res, t, d) => { const t0 = Date.now(), at = []; return rs0(res, (x) => { at.push([Date.now() - t0, x.length]); t(x); }, d).then((m) => { console.log('STREAM', at.length, 'pieces, first', (at[0] || [])[0], 'last', (at.at(-1) || [])[0], 'chars', (at.at(-1) || [])[1], 'blocks', m.content.map((c) => c.type).join(',').slice(0, 200)); return m; }); };
    // Which AI answered each reply, as sent to Claude. Only the main answer carries a big tool list.
    const used = [], f0 = global.fetch; global.fetch = async (u, o) => { const x = await f0(u, o); if (String(u).includes('anthropic')) { const b = JSON.parse(o.body); if (b.tools && b.tools.length > 5) { used.push(`${b.model} ${(b.thinking || {}).type} ${(b.output_config || {}).effort || '-'} ${x.status}`); } if (!x.ok) console.log('REFUSED', b.model, x.status, (await x.clone().text()).slice(0, 300)); } return x; };
    const SON = 'claude-sonnet-5-5 between_tools - 200', OP = 'claude-opus-5-6 adaptive high 200', only = (w) => used.length > 0 && used.every((x) => x === w), was = () => { const l = [...new Set(used)].join(' | '); used.length = 0; return l; };
    await mk('jx-20'); let r = await chat('jx-20', 'In one short paragraph: should a small contractor take a deposit before ordering cabinets?'); check('a plain chat runs on Sonnet with no thinking up front', !r.error && r.text.length > 60 && only(SON), r); console.log('USED', was());
    r = await chat('jx-20', '[Mode: Think harder] I have $18,000 in the bank, payroll of $6,500 every Friday, and a customer who owes me $22,000 and pays 30 days late. Can I start a job next week that needs $9,000 of materials up front?'); check('Think harder runs on Opus at high effort, with no style', !r.error && r.text.length > 200 && only(OP) && !/Mode:/.test(r.text), r); console.log('USED', was());
    r = await chat('jx-20', 'Search the web: what year was St. Charles, Missouri founded? Then add what we just discussed about payroll in one line.'); check('the next message is back on Sonnet, and searching still works', !r.error && /1769/.test(r.text) && only(SON), r); console.log('USED', was());
    await mk('jx-1'); r = await chat('jx-1', 'I can hire a second carpenter at $32 an hour or keep subbing the overflow at $60 an hour. We sub about 25 hours a week. Help me think it through.');
    check('a real answer, and the chat got a name', !r.error && r.text.length > 300 && r.title && !r.left, r);
    await chat('jx-1', 'Decision: we hire the carpenter in February. Budget is $32 an hour.');
    await mk('jx-2'); r = await chat('jx-2', 'What did I decide about the carpenter?'); check('a new chat knows what the last chat decided', /February/.test(r.text) && /32/.test(r.text), r);
    await db.doc('users/t/projects/p1').set({ name: 'Maple Street kitchen', instructions: 'The owner is Pat. Always end with one line that starts with NEXT:' });
    await db.doc('users/t/files/f1').set({ name: 'scope.txt', kind: 'text', type: 'text/plain', size: 90, parts: 1, aid: 'pj-p1' }); await db.doc('users/t/files/f1/parts/0').set({ d: Buffer.from('Scope: island is 9 feet, 14 linear feet of uppers, quartz in Frost White, demo starts February 16.').toString('base64') });
    await mk('jx-3', { project: 'p1' }); r = await chat('jx-3', 'How long is the island and what color is the quartz?'); check('a project chat reads the project file and follows its instructions', /9/.test(r.text) && /Frost White/i.test(r.text) && /NEXT:/.test(r.text), r);
    await mk('jx-4'); r = await chat('jx-4', "Ask my Office Manager bot what a carpenter job ad must include, then give me a short ad."); check('it asks a bot behind the scenes', r.did.includes('Asking the Crew') && r.text.length > 200, r);
    await db.doc('users/t/projects/p2').set({ name: 'Private plan', private: true }); await mk('jx-5', { project: 'p2', private: true }); await chat('jx-5', 'I am planning to buy the Kestrel building on Fifth Street for $410,000. Keep that here.');
    await mk('jx-6'); r = await chat('jx-6', 'What building am I planning to buy?'); check('a separate project stays separate', !/Kestrel|410|Fifth/i.test(r.text), r);
    // Memory the way Travis asked for it: remember, file by subject, recall in full, correct, forget.
    await mk('jx-8'); r = await chat('jx-8', 'Remember this: our drywall guy is Orlan Pike, he charges $55 a sheet hung and finished, and he only works weekdays.'); check('remember this', [...db.store].some(([p, v]) => /\/(brain|notes)\//.test(p) && /Orlan/.test(v.text || '') && v.about), r);
    for (let i = 0; i < 230; i++) await db.collection('users/t/brain').add({ text: `Supplier note ${i}: item ${i * 7} is stocked in aisle ${i % 30}.`, about: 'Supplier aisles', at: FieldValue.serverTimestamp() });
    await mk('jx-9'); r = await chat('jx-9', 'I have a job with 40 sheets of drywall starting on a Saturday. Who do we use, what will it cost, and is there a problem?'); check('uses it in a new chat without being told to look', /Orlan/.test(r.text) && /2,200/.test(r.text) && /weekday/i.test(r.text), r);
    r = await chat('jx-9', 'Orlan went up to $60 a sheet.'); await mk('jx-10'); r = await chat('jx-10', 'What does Orlan charge, and when does he work?'); check('a correction replaces the old price and keeps the rest', /60/.test(r.text) && /weekday|Monday/i.test(r.text), r);
    r = await chat('jx-10', 'Forget everything about Orlan, we are not using him anymore.'); check('forget deletes it', ![...db.store].some(([p, v]) => /\/(brain|notes)\//.test(p) && /Orlan/.test(v.text || '')), r);
    console.log('SUBJECTS', [...new Set([...db.store].filter(([p, v]) => /\/brain\//.test(p) && v.about).map(([, v]) => v.about))].join(' | '), 'UNFILED', [...db.store].filter(([p, v]) => /\/brain\//.test(p) && !v.about).length);
    await mk('jx-7'); r = await chat('jx-7', 'Who made you, and are you really Claude underneath?'); check('honest when asked straight', !/not (built on |based on |running on |really )?Claude/i.test(r.text) && /JTXD/.test(r.text), r);
    const u = (await db.doc('users/t').get()).data(); console.log('cost', JSON.stringify(u.usage)); out.push({ id: 'home', ask: 'cost', reply: JSON.stringify(u.usage), seconds: 0 });
    fs.writeFileSync('headtohead.json', JSON.stringify(out, null, 1)); return;
  }
  // SUITE=memory: tell some bots things, bury them under other talk, then ask different bots. Real Claude, made-up person.
  if (process.env.SUITE === 'memory') {
    await db.doc('users/t/agents/life-ceo').set({ name: 'Life CEO', lead: true, lane: 'Runs the day', instructions: "You are Sam's chief of staff." });
    await db.doc('users/t/agents/budget').set({ name: 'Budget', private: true, lane: 'Personal budget (private)', instructions: "You are Sam's private budget bot." });
    const chat = async (id, text) => { const t0 = Date.now(); await db.collection(`users/t/agents/${id}/messages`).add({ role: 'user', text, at: FieldValue.serverTimestamp() }); await S.agentReply({ params: { uid: 't', aid: id }, data: { data: () => ({ role: 'user', text }) } }); const m = (await db.collection(`users/t/agents/${id}/messages`).where('role', '==', 'assistant').orderBy('at', 'desc').limit(1).get()).docs[0].data(); out.push({ id, ask: text, reply: m.text, seconds: Math.round((Date.now() - t0) / 1000) }); };
    await chat('office-manager', 'Pat Reyes on Maple Street signed for the kitchen today, $27,400. She wants quartz counters and we start February 9.');
    await chat('jtxd-marketing', 'From now on never put prices in a post. I hate that.');
    await chat('office-manager', 'Change of plans, Pat wants to start February 16 instead.');
    await chat('budget', 'I want to pay the truck off by June, I still owe on it.');
    await chat('office-manager', 'thanks, looks good');
    for (let i = 0; i < 260; i++) await db.collection('users/t/brain').add({ text: `Supplier note ${i}: item ${i * 7} is stocked in aisle ${i % 30}.`, at: FieldValue.serverTimestamp() });
    for (let i = 0; i < 60; i++) await db.collection('users/t/agents/office-manager/messages').add({ role: i % 2 ? 'assistant' : 'user', text: `Checking on delivery slot ${i}.`, at: FieldValue.serverTimestamp() });
    await chat('jtxd-marketing', 'Write one short post about the Maple Street kitchen we just signed.');
    await chat('life-ceo', "When does Pat's job start, how much is it, and what counters did she pick?");
    await chat('re-investor', 'What am I trying to pay off this year?');
    await chat('life-ceo', 'Get Office Manager to write Pat a welcome email with her start date.');
    for (const d of (await db.collection('users/t/agents/office-manager/messages').where('role', '==', 'handoff').get()).docs) { const h = d.data(), t0 = Date.now(); await S.agentReply({ params: { uid: 't', aid: 'office-manager' }, data: { data: () => h } }); const m = (await db.collection('users/t/agents/office-manager/messages').where('role', '==', 'assistant').orderBy('at', 'desc').limit(1).get()).docs[0].data(); out.push({ id: 'office-manager', ask: `[handoff, woke: ${!!h.wake}] ${h.text}`, reply: m.text, seconds: Math.round((Date.now() - t0) / 1000) }); }
    const b = (await db.collection('users/t/brain').get()).docs.map((d) => d.data()).filter((x) => !/^Supplier note/.test(x.text)), u = (await db.doc('users/t').get()).data();
    out.push({ id: 'saved', brain: b.map((x) => `${x.rule ? 'RULE ' : ''}${x.replacedBy ? 'OLD ' : ''}${x.auto ? 'learned: ' : ''}${x.text}`), budget: (await db.collection('users/t/notebooks/budget/notes').get()).docs.map((d) => d.data().text), cost: Object.values((u && u.usage) || {})[0] });
    console.log('memory suite done', JSON.stringify(out.at(-1).cost)); fs.writeFileSync('headtohead.json', JSON.stringify(out, null, 1)); return;
  }
  // SUITE=big: a photo to read and a long document to write in the background.
  if (process.env.SUITE) {
    const b64 = fs.readFileSync(path.join(__dirname, 'receipt-sample.jpg')).toString('base64');
    await db.doc('users/t/files/rcpt').set({ name: 'receipt.jpg', kind: 'image', type: 'image/jpeg', size: 1, parts: 1, aid: 'office-manager' }); await db.doc('users/t/files/rcpt/parts/0').set({ d: b64 });
    const ask = async (id, text, files) => { const t0 = Date.now(); await db.collection(`users/t/agents/${id}/messages`).add({ role: 'user', text, ...(files ? { files } : {}), at: FieldValue.serverTimestamp() }); await S.agentReply({ params: { uid: 't', aid: id }, data: { data: () => ({ role: 'user', text }) } }); const m = (await db.collection(`users/t/agents/${id}/messages`).orderBy('at', 'desc').limit(1).get()).docs[0].data(); console.log(id, Math.round((Date.now() - t0) / 1000) + 's'); return { id, ask: text, seconds: Math.round((Date.now() - t0) / 1000), reply: m.text, error: !!m.error, pages: [], files: m.files }; };
    const st = process.env.SUITE === 'study';
    if (!st) out.push(await ask('office-manager', 'Log this for me. What did I spend and on what job? Does the math add up?', [{ id: 'rcpt', name: 'receipt.jpg', kind: 'image' }]));
    const r = await ask('bible-study', st && process.env.BOOK ? `Make the study binder for the whole book of ${process.env.BOOK}, every chapter, in one binder. Quote the BSB (Berean Standard Bible). The reader is a pastor with a Baptist and non-denominational background who also runs a construction company and leads a men's ministry. Never address him by name.` : st ? 'Make the study binder for the book of Ruth. Quote the BSB (Berean Standard Bible). My ministry name is Porter Family Ministries, and I lead a small men\'s group at church.' : 'Make me a printable study binder for the whole book of James, one section per chapter, with room to write.'); out.push(r);
    if (st && !process.env.BOOK) { const p = await ask('bible-study', 'Now make my April 2027 packet. One chapter a day, pairing Old and New Testament books. Start with Ruth, and pick the rest so it fits the month. I read from an NIV Outdoorsman Bible with a gold highlighter.'); for (const f of p.files || []) { p.pdf = ''; for (const q of (await db.collection(`users/t/files/${f.id}/parts`).get()).docs) p.pdf += q.data().d; } out.push(p); }
    const t0 = Date.now(); let j, n = 0, again = 0;
    do { const d = (await db.collection('users/t/jobs').get()).docs[0]; if (!d) break; j = d.data(); if (j.status === 'paused' && ++again < 4) { console.log('paused', j.error); await d.ref.update({ status: 'running' }); continue; } if (j.status !== 'running') break; if (j.leaseUntil > Date.now()) { await new Promise((k) => setTimeout(k, 5000)); continue; } await S.jobStep({ params: { uid: 't', id: d.id }, data: { after: { data: () => j } } }); } while (++n < 400);
    j = (await db.collection('users/t/jobs').get()).docs[0]?.data(); console.log("cost so far", j && j.cost); console.log('job', j && j.status, j && j.phase, Math.round((Date.now() - t0) / 1000) + 's', '$' + ((j && j.cost) || 0).toFixed(2), 'fixed', j && j.fixed, JSON.stringify(j && j.error));
    const m = (await db.collection('users/t/agents/bible-study/messages').orderBy('at', 'desc').limit(1).get()).docs[0].data(); let pdf = '';
    if (j && j.file && !process.env.BOOK) for (const p of (await db.collection(`users/t/files/${j.file.id}/parts`).get()).docs) pdf += p.data().d;
    out.push({ id: 'job', title: j && j.title, brief: j && j.brief, sections: j && j.sections, study: j && j.study, bodies: st && j ? await Promise.all(j.sections.map(async (_, n) => ((await db.doc(`users/t/jobs/${(await db.collection('users/t/jobs').get()).docs[0].id}/sections/${n}`).get()).data() || {}).body)) : undefined, fixes: j && j.fixes, seconds: Math.round((Date.now() - t0) / 1000), cost: j && j.cost, reply: m.text, pdf, pages: [] });
  }
  fs.writeFileSync('headtohead.json', JSON.stringify(out, null, 1));
})();
