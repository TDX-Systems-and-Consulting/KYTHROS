// DAILY_STUDY_V1 + ROUTINE_FINISH_V1 + ROUTINE_DEEP_V1: one finished message or one short line, never half a study.
const test = require('node:test'), assert = require('node:assert/strict'), Module = require('node:module'), path = require('node:path');
const { make, FieldValue } = require('./fake-firestore.cjs'); process.env.DM_RETRY_MS = '1';
const db = make(), firestore = () => db; firestore.FieldValue = FieldValue; const users = { t: 'travis@jtxdgroup.com', m: 'member@x.com' };
const admin = { initializeApp() {}, firestore, auth: () => ({ getUser: async (u) => ({ email: users[u], displayName: 'Sam P' }), getUserByEmail: async () => ({ uid: 't' }) }), messaging: () => ({ sendEachForMulticast: async () => ({ responses: [] }) }) };
const fakes = { 'firebase-admin': admin, 'firebase-functions': { logger: { error() {}, info() {}, warn() {} } }, 'firebase-functions/params': { defineSecret: () => ({ value: () => 'x' }) }, 'firebase-functions/v2/firestore': { onDocumentCreated: (o, f) => f, onDocumentUpdated: (o, f) => f, onDocumentWritten: (o, f) => f }, 'firebase-functions/v2/scheduler': { onSchedule: (o, f) => f }, 'firebase-functions/v2/https': { onCall: (a, b) => b || a, onRequest: (a, b) => b || a, HttpsError: Error } };
const load = Module._load; Module._load = function (id, ...r) { return fakes[id] || load.call(this, id, ...r); };
const F = path.join(__dirname, '../functions/'), S = require(F + 'index.js'), D = require(F + 'daily.js'), R = require(F + 'routines.js');
const { chicagoParts } = require(F + 'schedule.js');

// Made-up wording shaped like the real pages (short, invented phrasing close enough to pass the "is this that verse" check).
const V = { NLT: 'But you, be strong, for your work will be rewarded', NIV: 'As for you, be strong and keep on, for your work will be rewarded', KJV: 'Be ye strong therefore, and let not your hands be weak: for your work shall be rewarded.' };
const T = { NLT: 'New Living Translation', NIV: 'New International Version', KJV: 'King James Bible' };
let missing = [], votd = '2 Chronicles 15:7', votdDay = null, claude = [], drafts = [], reviews = [], bodies = [], down = false;
const BSB = require(F + 'study.js').verseText;
const today = () => new Date().toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'long', day: 'numeric', year: 'numeric' });
function page(url) {
  if (url.includes('verse-of-the-day')) return `---\nx\n---\n${votdDay || today()}\n\n${votd}\n\nwords`;
  if (url.includes('/text/')) return "Strong's | Hebrew\n| [2388](https://biblehub.com/hebrew/2388.htm \"2388. chazaq -- to be or grow firm\") | chizqu | V-Qal-Imp-mp |\n| [7939](https://biblehub.com/hebrew/7939.htm \"7939. sakar -- wages\") |";
  const m = /biblehub\.com\/([a-z_0-9]+)\/(\d+)-(\d+)\.htm/.exec(url), ref = `${m[1].replace(/_/g, ' ')} ${m[2]}:${m[3]}`, own = m[1] === '2_chronicles';
  return Object.keys(T).filter((v) => !missing.includes(v)).map((v) => `[${T[v]}](https://biblehub.com/x.htm)  \n${own ? V[v] : BSB(ref)}${v === 'KJV' ? '' : '”'}\n`).join('\n');
}
const good = (x = {}) => ({ setting: 'Azariah speaks to Asa and all Judah as they come home from beating Zerah (15:1-2).', before_after: 'Asa then removes the idols and repairs the altar (15:8).', compare: 'One names courage, another names not letting go.', words: [{ english: 'strong', original: 'chazaq', strongs: 'H2388', meaning: 'to grow firm' }, { english: 'reward', original: 'sakar', strongs: 'H7939', meaning: 'wages' }], links: [{ ref: 'Galatians 6:9', why: 'Same promise.' }, { ref: 'Hebrews 6:10', why: 'God remembers.' }], easy_to_miss: 'The command is plural.', god: 'He sees work.', self: 'I can loosen my grip after a win.', caution: 'It does not promise a sale.', team: 'Tell the crew leads.', takeaway: 'Call one person.', prayer: 'Lord, strengthen us.', ...x });
const say = (t) => ({ content: [{ type: 'text', text: t }] }), use = (name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'u', name, input }] });
global.fetch = async (u, o = {}) => {
  const b = JSON.parse(o.body), ok = (j) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ usage: { input_tokens: 1000, output_tokens: 100 }, stop_reason: 'end_turn', ...j }), text: async () => '' }); bodies.push(b);
  if (down) return { ok: false, status: 529, headers: { get: () => null }, json: async () => ({}), text: async () => 'busy' };
  const q = String(b.messages[0].content), url = /reply with only the word done: (\S+)/.exec(q);
  if (url) return ok({ content: [{ type: 'server_tool_use' }, { type: 'web_fetch_tool_result', content: { content: { source: { data: page(url[1]) } } } }, { type: 'text', text: 'done' }] });
  if (q.includes('Name 5 single Bible verses')) return ok(say('{"refs":["Galatians 6:9","Hebrews 6:10","2 Chronicles 15:2","Hezekiah 3:1"]}'));
  if (q.includes('Check this draft against')) return ok(say(JSON.stringify({ problems: reviews.shift() || [] })));
  if (String(b.system).includes('daily Bible study')) return ok(say(JSON.stringify(drafts.length ? drafts.shift() : good())));
  if ((b.tools || []).some((t) => t.name === 'save_memory')) return ok({ content: [{ type: 'tool_use', name: 'save_memory', input: { facts: [] } }] });
  const r = claude.shift(); if (r && r.status) return { ok: false, status: r.status, headers: { get: () => null }, json: async () => ({}), text: async () => 'x' }; return ok(typeof r === 'function' ? r(b) : r || say('ok'));
};
const msgs = async (a) => (await db.collection(`users/t/agents/${a}/messages`).get()).docs.map((d) => d.data()), bot = async (a) => (await msgs(a)).filter((m) => m.role === 'assistant');
const R1 = db.doc('users/t/routines/r1'), get = async () => (await R1.get()).data(), due = (x = {}) => R1.update({ nextRunAt: Date.now() - 1000, ...x });
const setup = async (agentId, name, x = {}) => R1.set({ agentId, name, prompt: 'Do it', enabled: true, schedule: { days: [0, 1, 2, 3, 4, 5, 6], time: '00:01' }, nextRunAt: Date.now() - 1000, ...x });
test.beforeEach(async () => { db.store.clear(); missing = []; votd = '2 Chronicles 15:7'; votdDay = null; claude = []; drafts = []; reviews = []; bodies = []; down = false;
  await db.doc('users/t').set({ firstName: 'Travis' }); for (const [id, x] of Object.entries({ 'bible-study': { name: 'Bible Study', private: true }, 'office-manager': { name: 'Office Manager' }, 'life-ceo': { name: 'Life CEO', lead: true } })) await db.doc(`users/t/agents/${id}`).set(x); });

test('the study: one finished message, verses copied from the page, whole chapter and the one before read, on the stronger AI when switched on', async () => {
  await setup('bible-study', 'Verse of the Day', { deep: true }); await S.runRoutines(); const m = await bot('bible-study'); assert.equal(m.length, 1);
  for (const [v, t] of Object.entries(V)) assert.ok(m[0].text.includes(`“${t}”`), v); assert.match(m[0].text, /Galatians 6:9:\*\* “/); assert.match(m[0].text, /For your team/);
  const w = bodies.find((b) => String(b.system).includes('daily Bible study')); assert.match(w.model, /opus/); assert.ok(w.output_config); assert.match(w.messages[0].content, /THE CHAPTER BEFORE \(2 Chronicles 14\)[\s\S]*Zerah[\s\S]*THE WHOLE CHAPTER \(2 Chronicles 15\)/);
  const d = await get(); assert.ok(d.lastCost > 0); assert.equal(d.costs.length, 1); assert.equal(d.costs[0].deep, true); assert.ok(d.nextRunAt > Date.now() + 60000); assert.equal(d.lastError, null);
});
test('not switched on, the same study runs on the standard AI', async () => { await setup('bible-study', 'Verse of the Day'); await S.runRoutines(); assert.ok(bodies.every((b) => !/opus/.test(b.model))); assert.equal((await bot('bible-study')).length, 1); });
test('YouVersion a day behind: quiet, one short line on the third try, then the finished study', async () => {
  votdDay = 'January 1, 2020'; await setup('bible-study', 'Verse of the Day', { schedule: { days: [0, 1, 2, 3, 4, 5, 6], time: '00:01' } });
  await S.runRoutines(); assert.equal((await bot('bible-study')).length, 0); let d = await get(); assert.equal(d.tries, 1); assert.ok(d.nextRunAt < Date.now() + 6 * 60000);
  await due(); await S.runRoutines(); assert.equal((await bot('bible-study')).length, 0); assert.equal((await msgs('bible-study')).filter((m) => m.role === 'routine').length, 1, 'only one marker');
  await due(); await S.runRoutines(); let m = await bot('bible-study'); assert.equal(m.length, 1); assert.match(m[0].text, /isn't ready yet|couldn't finish/); assert.ok(m[0].text.length < 150, m[0].text);
  if (/isn't ready/.test(m[0].text)) { votdDay = null; await due(); await S.runRoutines(); m = await bot('bible-study'); assert.equal(m.length, 2); assert.match(m.map((x) => x.text).join(), /# Verse of the Day/); assert.equal((await get()).tries, 0); }
});
test('a translation that cannot be confirmed is left out; with none, nothing is sent', async () => {
  missing = ['NIV']; await setup('bible-study', 'Verse of the Day'); await S.runRoutines(); let m = await bot('bible-study'); assert.match(m[0].text, /\*\*KJV:/); assert.doesNotMatch(m[0].text, /NIV/);
  db.store.delete([...db.store.keys()].find((k) => k.includes('/messages/'))); missing = ['NIV', 'NLT']; await due(); const n = (await bot('bible-study')).length; await S.runRoutines(); assert.equal((await bot('bible-study')).length, n);
});
test('bad drafts are sent back: research notes, invented quotes, wrong Strong\'s number, fake verse', () => {
  const src = { key: V, lex: { nums: new Set([2388, 7939]), text: 'chazaq to be or grow firm' }, links: [{ ref: 'Galatians 6:9', text: 'x' }, { ref: 'Hebrews 6:10', text: 'y' }] }; assert.deepEqual(D.faults(good(), src), []);
  for (const [x, re] of [[{ setting: 'Paul is writing (general knowledge, not checked today). It is from my general knowledge.' }, /research note/], [{ god: 'As it says, “the Lord will always win every battle.”' }, /not in the verse/], [{ words: [{ english: 'a', original: 'b', strongs: 'H9999', meaning: 'c' }, { english: 'reward', original: 'sakar', strongs: 'H7939', meaning: 'w' }] }, /H9999/], [{ god: 'See Romans 8:99.' }, /not a real verse/], [{ links: [{ ref: 'John 3:16', why: 'x' }] }, /not one of the listed/], [{ self: 'word '.repeat(200) }, /words; keep/], [{ prayer: '' }, /empty/]]) assert.match(D.faults(good(x), src).join(' '), re);
  assert.deepEqual(D.faults(good({ team: '' }), src), [], 'no team line when the text gives none');
});
test('the accuracy check sends a wrong setting back, and the fixed one goes out', async () => {
  drafts = [good({ setting: 'This was a hard season.' }), good()]; reviews = [['The setting is wrong: Asa had just won a battle (14:12-15).']]; await setup('bible-study', 'Verse of the Day'); await S.runRoutines();
  const m = await bot('bible-study'); assert.equal(m.length, 1); assert.doesNotMatch(m[0].text, /hard season/); assert.match(m[0].text, /beating Zerah/);
});
test('a study that never passes its checks is not sent', async () => { drafts = Array.from({ length: 9 }, () => good({ god: 'This is unverified.' })); await setup('bible-study', 'Verse of the Day'); await S.runRoutines(); assert.equal((await bot('bible-study')).length, 0); assert.match((await get()).lastError, /did not pass/); });
test('asking in chat gets the same checked study as the whole reply', async () => {
  claude = [use('verse_study', {}), say('Here you go!')]; await db.collection('users/t/agents/bible-study/messages').add({ role: 'user', text: 'try the study again', at: Date.now() });
  await S.agentReply({ params: { uid: 't', aid: 'bible-study' }, data: { data: () => ({ role: 'user', text: 'x' }) } }); const m = await bot('bible-study'); assert.equal(m.length, 1); assert.match(m[0].text, /^# Verse of the Day/); assert.doesNotMatch(m[0].text, /Here you go/);
});

test('each routine has its own switch: the standard AI unless turned on, never for a member account', async () => {
  const model = async () => bodies.filter((b) => b.tools && b.tools.length > 5).at(-1).model;
  await setup('office-manager', 'Bills'); await S.runRoutines(); assert.match(await model(), /sonnet/); await due({ deep: true }); await S.runRoutines(); assert.match(await model(), /opus/); assert.deepEqual((await get()).costs.map((c) => c.deep), [false, true]);
  await setup('life-ceo', 'Plan'); await S.runRoutines(); assert.match(await model(), /sonnet/); await due({ deep: true }); await S.runRoutines(); assert.match(await model(), /opus/);
  const { settingsFor } = require(F + 'models.js'); assert.match(settingsFor({ aid: 'office-manager', agent: {}, owner: false, routine: { deep: true } }).model, /sonnet/); assert.match(settingsFor({ aid: 'office-manager', agent: {}, owner: true, routine: null }).model, /sonnet/);
});
test('every bot can open a page, but never a link from an email, file or JobsMetrix', async () => { await setup('office-manager', 'Bills'); await S.runRoutines(); const w = bodies.at(-1).tools.find((t) => t.name === 'web_fetch'); assert.ok(w); assert.deepEqual(w.url_sources, { client_tool_results: { type: 'none' } }); });
test('any routine: quiet retries, then one short line, then the real thing', async () => {
  await setup('office-manager', 'Bills'); down = true; for (let i = 0; i < 4; i++) { await due(); await S.runRoutines(); } let m = await bot('office-manager'); assert.equal(m.length, 1, 'one line, not four'); assert.ok(m[0].text.length < 150, m[0].text); assert.ok(!m[0].error);
  down = false; claude = [say('Three bills are due.')]; await due({ enabled: true }); await S.runRoutines(); m = await bot('office-manager'); assert.equal(m.length, 2);
});
test('nothing is done twice: after a routine has acted, a failure is not retried', async () => {
  await setup('office-manager', 'Bills'); claude = [use('request_approval', { title: 'Pay', details: 'x', action: 'pay' }), { status: 400 }, { status: 400 }]; await S.runRoutines(); const d = await get(); assert.ok(d.nextRunAt > Date.now() + 5 * 60000 || d.tries === 0); const m = await bot('office-manager'); assert.match(m.at(-1).text, /part of it may already be done/);
});
test('retry timing: 5, 15, then hourly; stops in the evening; never says "later" when no try is coming', () => {
  const next = 9e12, f = (rt, hour, acted) => R.afterFailure(rt, { now: 0, next, hour, acted, today: 'd' }); let rt = {}; const waits = []; const says = []; for (let i = 0; i < 13; i++) { const x = f(rt, 9); waits.push(x.up.nextRunAt / 60000); says.push(x.say); rt = { ...rt, ...x.up }; }
  assert.deepEqual(waits.slice(0, 5), [5, 15, 60, 60, 60]); assert.deepEqual(says.slice(0, 4), ['', '', 'later', '']); assert.equal(says[11], 'stopped'); assert.equal(f({ tries: 2, tryDay: 'd' }, 21).say, 'gaveUp'); assert.equal(f({ tries: 9, tryDay: 'yesterday' }, 9).up.tries, 1);
  assert.equal(R.afterFailure({ tries: 2, tryDay: 'd' }, { now: 0, next: 60000, hour: 9, today: 'd' }).say, 'gaveUp', 'the next regular run comes first');
});
test('step-by-step talk between lookups never reaches the message; notes come out; money warnings stay', async () => {
  await setup('office-manager', 'Bills'); claude = [{ content: [{ type: 'text', text: 'Found it. Checking the rest now.' }, { type: 'web_search_tool_result', content: [] }, { type: 'text', text: 'Rent is due Friday.' }] }]; await S.runRoutines(); assert.equal((await bot('office-manager'))[0].text, 'Rent is due Friday.');
  claude = [say('Rent is due Friday. The gas bill date is unconfirmed.'), (b) => { assert.match(b.system, /KEEP.*money/); return say('Rent is due Friday.'); }]; await due(); await S.runRoutines(); assert.ok((await bot('office-manager')).every((m) => m.text === 'Rent is due Friday.'));
});
