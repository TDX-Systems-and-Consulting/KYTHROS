// MEMORY_V2 + HANDOFF_WAKE_V1: nothing is forgotten, private stays private, bots start each other but never in circles.
const test = require('node:test'), assert = require('node:assert/strict'), Module = require('node:module'), path = require('node:path');
const { make, FieldValue } = require('./fake-firestore.cjs');
process.env.DM_RETRY_MS = '1';
const db = make(), firestore = () => db; firestore.FieldValue = FieldValue;
const users = { t: 'travis@jtxdgroup.com', m: 'member@x.com' };
const admin = { initializeApp() {}, firestore, auth: () => ({ getUser: async (u) => ({ email: users[u], displayName: 'Sam P' }), getUserByEmail: async () => ({ uid: 't' }) }), messaging: () => ({ sendEachForMulticast: async () => ({ responses: [] }) }) };
const logs = [];
const fakes = { 'firebase-admin': admin, 'firebase-functions': { logger: { error: (...a) => logs.push(a.join(' ')), info() {}, warn() {} } }, 'firebase-functions/params': { defineSecret: () => ({ value: () => 'x' }) },
  'firebase-functions/v2/firestore': { onDocumentCreated: (o, f) => f, onDocumentUpdated: (o, f) => f, onDocumentWritten: (o, f) => f }, 'firebase-functions/v2/scheduler': { onSchedule: (o, f) => f },
  'firebase-functions/v2/https': { onCall: (a, b) => b || a, onRequest: (a, b) => b || a, HttpsError: Error } };
const load = Module._load; Module._load = function (id, ...r) { return fakes[id] || load.call(this, id, ...r); };
const F = path.join(__dirname, '../functions/'), S = require(F + 'index.js'), M = require(F + 'memory.js'), H = require(F + 'handoffs.js');

let claude = [], asked = [], learned = [], facts = [], learnFails = false;
const ok = (j) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => JSON.stringify(j) });
global.fetch = async (url, o = {}) => {
  if (!String(url).includes('api.anthropic.com')) throw new Error('unexpected ' + url);
  const b = JSON.parse(o.body), usage = { input_tokens: 1000, output_tokens: 50 };
  if ((b.tools || []).some((t) => t.name === 'save_memory')) { learned.push(b); if (learnFails) throw new Error('down'); const f = facts; facts = []; return ok({ usage, stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'l', name: 'save_memory', input: { facts: typeof f === 'function' ? f(b) : f } }] }); }
  asked.push(b); const r = claude.shift(); return ok({ usage, stop_reason: 'end_turn', ...(typeof r === 'function' ? r(b) : r || say('ok')) });
};
const say = (t) => ({ content: [{ type: 'text', text: t }] });
const use = (name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'u', name, input }] });
const msgs = (u, a) => db.collection(`users/${u}/agents/${a}/messages`);
const add = (u, a, role, text, at, x = {}) => msgs(u, a).add({ role, text, at: at || FieldValue.serverTimestamp(), ...x });
async function talk(u, a, text, replies = [say('ok')]) {
  asked = []; learned = []; claude = replies; await add(u, a, 'user', text, Date.now());
  await S.agentReply({ params: { uid: u, aid: a }, data: { data: () => ({ role: 'user', text }) } });
}
const sys = () => asked[0].system.map((x) => x.text).join('\n');
const result = () => asked.at(-1).messages.at(-1).content[0].content;
const brain = async (u = 't') => (await db.collection(`users/${u}/brain`).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const notes = async (u, a) => (await db.collection(`users/${u}/notebooks/${a}/notes`).get()).docs.map((d) => d.data());
// Fires any waiting handoffs the way Firestore would, until none are left.
async function settle(u) { const done = new Set(); let runs = 0; for (let again = true; again && runs < 60;) { again = false; for (const a of BOTS) for (const d of (await msgs(u, a).get()).docs) { const m = d.data(); if (m.role !== 'handoff' || m.seen || done.has(d.id)) continue; done.add(d.id); await d.ref.update({ seen: true }); if (m.wake) { runs++; again = true; } await S.agentReply({ params: { uid: u, aid: a }, data: { data: () => m } }); } } return runs; }
const BOTS = ['life-ceo', 'office-manager', 'jtxd-marketing', 'inbox', 'budget', 'weight', 'jobsmetrix-bot', 'old-bot'];

test.beforeEach(async () => {
  db.store.clear(); logs.length = 0; facts = []; learnFails = false; claude = [];
  await db.doc('members/member@x.com').set({ status: 'active' });
  for (const u of ['t', 'm']) { await db.doc(`users/${u}`).set({ firstName: 'Sam' });
    for (const [id, x] of Object.entries({ 'life-ceo': { name: 'Life CEO', lead: true }, 'office-manager': { name: 'Office Manager' }, 'jtxd-marketing': { name: 'Marketing' }, inbox: { name: 'Inbox' }, budget: { name: 'Budget', private: true }, weight: { name: 'Weight', private: true }, 'jobsmetrix-bot': { name: 'Builder' }, 'old-bot': { name: 'Old', archived: true } })) await db.doc(`users/${u}/agents/${id}`).set(x); }
});

test('a rule never drops off, even behind 500 newer facts', async () => {
  await db.collection('users/t/brain').add({ text: 'Never quote a deck without a site visit.', rule: true, at: 1 });
  for (let i = 0; i < 500; i++) await db.collection('users/t/brain').add({ text: `Filler item ${i}.`, at: 100 + i });
  await talk('t', 'jtxd-marketing', 'write a post'); assert.match(sys(), /Standing rules from Sam[^\n]*\n- Never quote a deck without a site visit\./);
});
test('an old fact that fell off the list comes back when it matters', async () => {
  await db.collection('users/t/brain').add({ text: 'Pat Reyes on Maple Street wants quartz counters.', at: 1 });
  for (let i = 0; i < 300; i++) await db.collection('users/t/brain').add({ text: `Filler item ${i}.`, at: 100 + i });
  await talk('t', 'office-manager', 'What counters did Pat Reyes want?'); assert.match(sys(), /From memory[\s\S]*quartz counters/);
  await talk('t', 'office-manager', 'Tell me about roofing nails'); assert.doesNotMatch(sys(), /quartz/);
});
test('a bot finds what was said to another bot long ago', async () => {
  await add('t', 'office-manager', 'user', 'The Maple Street permit number is waiting on the inspector, Dana Cole.', 1000);
  for (let i = 0; i < 600; i++) await add('t', 'office-manager', 'user', `chatter ${i}`, 2000 + i);
  await talk('t', 'jtxd-marketing', 'who is the inspector?', [use('search_memory', { query: 'Maple Street inspector' }), say('Dana Cole')]);
  assert.match(result(), /Dana Cole/); assert.match(result(), /Office Manager chat, the user said/);
});
test('its own chat past the last 40 messages is not lost', async () => {
  await add('t', 'office-manager', 'user', 'Lumber supplier is Hartwell Yard, ask for Quinn.', 1);
  for (let i = 0; i < 60; i++) await add('t', 'office-manager', 'user', `chatter ${i}`, 10 + i);
  await talk('t', 'office-manager', 'Who do I ask for at Hartwell Yard?'); assert.match(sys(), /ask for Quinn/);
});
test('private chats and notes never reach another bot, or another person', async () => {
  await add('t', 'budget', 'user', 'Zebra savings account plan is 400 a month', 1);
  await db.collection('users/t/notebooks/weight/notes').add({ text: 'Zebra scale goal', at: 1 });
  await db.collection('users/m/brain').add({ text: 'Zebra belongs to the member', at: 1 });
  for (const a of ['life-ceo', 'office-manager', 'weight']) {
    await talk('t', a, 'zebra savings account plan?', [use('search_memory', { query: 'zebra savings plan' }), say('x')]);
    const all = JSON.stringify(asked[0].system) + result(); assert.doesNotMatch(all, /400 a month|belongs to the member/, a); if (a !== 'weight') assert.doesNotMatch(all, /scale goal/, a);
  }
  await talk('t', 'budget', 'zebra?', [use('search_memory', { query: 'zebra savings plan' }), say('x')]); assert.doesNotMatch(result(), /scale goal/);
});
test('it learns on its own, and every bot knows next time', async () => {
  facts = [{ text: 'Sam hired Lee Grant as a painter starting January 11, 2027.', kind: 'fact', where: 'shared' }];
  await talk('t', 'office-manager', 'I hired Lee Grant to paint, he starts January 11'); assert.equal(learned.length, 1); assert.equal(learned[0].model, 'claude-sonnet-5-5');
  await talk('t', 'jtxd-marketing', 'who is new on the team?'); assert.match(sys(), /Lee Grant as a painter/);
});
test('a correction replaces the old fact but keeps it on file', async () => {
  const old = await db.collection('users/t/brain').add({ text: 'The shop meeting is Tuesday at 7.', rule: true, at: 5 });
  facts = (b) => { assert.match(b.messages[0].content, new RegExp(`\\[${old.id}\\]`)); return [{ text: 'The shop meeting is Thursday at 7.', kind: 'fact', where: 'shared', replaces: old.id }]; };
  await talk('t', 'life-ceo', 'The shop meeting moved to Thursday at 7'); await talk('t', 'life-ceo', 'when is the shop meeting?');
  assert.match(sys(), /Thursday at 7/); assert.doesNotMatch(sys(), /Tuesday at 7/); const b = await brain(); assert.equal(b.length, 2); assert.ok(b.find((x) => x.id === old.id).replacedBy); assert.equal(b.find((x) => /Thursday/.test(x.text)).rule, true);
});
test('a private bot learns only into its own notebook', async () => {
  facts = [{ text: 'Sam wants the truck paid off by June.', kind: 'rule', where: 'shared' }];
  await talk('t', 'budget', 'I want the truck paid off by June'); assert.equal((await brain()).length, 0); assert.equal((await notes('t', 'budget')).length, 1);
});
test('passwords, card and lockbox codes are never kept', async () => {
  facts = ['Gmail password is hunter22', 'Card is 4111 1111 1111 1111', 'SSN 123-45-6789', 'The lockbox code is 4471'].map((text) => ({ text, kind: 'fact', where: 'shared' }));
  await talk('t', 'office-manager', 'here are my logins and codes'); assert.equal((await brain()).length, 0);
  await talk('t', 'office-manager', 'remember it', [use('remember', { text: 'Alarm code: 9921', scope: 'shared' }), say('no')]); assert.match(result(), /Not saved/); assert.equal((await brain()).length, 0);
  for (const t of ['Call Pat at 314-555-0142 about the code inspection', 'Invoice 20823 is $19,233.13', 'Permit code review is Friday']) assert.doesNotMatch(t, M.SECRET);
});
test('a failed memory save never touches the answer', async () => {
  learnFails = true; await talk('t', 'office-manager', 'We moved the closing to January 9', [say('Got it.')]);
  const all = (await msgs('t', 'office-manager').get()).docs.map((d) => d.data()).filter((m) => m.role === 'assistant'); assert.equal(all.length, 1); assert.equal(all[0].text, 'Got it.'); assert.ok(!all[0].error);
});
test('"always" said to one bot binds them all', async () => {
  await talk('t', 'office-manager', 'always sign emails Sam P', [use('remember', { text: 'Always sign emails "Sam P".', scope: 'notebook', rule: true }), say('ok')]);
  assert.equal(learned.length, 0, 'saved once, not twice'); await talk('t', 'inbox', 'hi there friend'); assert.match(sys(), /Standing rules[^\n]*\n- Always sign emails "Sam P"\./);
});

test('a handoff starts the next bot, which answers in its own chat', async () => {
  await talk('t', 'life-ceo', 'get Pat a quote follow-up', [use('handoff', { to_agent_id: 'office-manager', note: 'Draft a follow-up to Pat about the deck quote, due Friday.' }), say('Passed it on.')]);
  assert.match(result(), /starting on it now/); asked = []; claude = [say('Draft is ready for Pat.')]; assert.equal(await settle('t'), 1);
  assert.match(sys(), /Life CEO just handed you/); assert.equal(asked[0].messages.at(-1).role, 'user'); assert.match(asked[0].messages.at(-1).content, /deck quote/);
  const m = (await msgs('t', 'office-manager').get()).docs.map((d) => d.data()).find((x) => x.role === 'assistant'); assert.equal(m.text, 'Draft is ready for Pat.'); assert.equal(m.fromHandoff, 'Life CEO');
});
test('bots that keep passing work around stop on their own', async () => {
  const order = ['office-manager', 'jtxd-marketing', 'inbox', 'life-ceo']; let n = 0;
  await talk('t', 'life-ceo', 'start the chain', [use('handoff', { to_agent_id: 'office-manager', note: 'go' }), say('ok')]);
  claude = Array.from({ length: 200 }, () => (b) => (JSON.stringify(b.messages.at(-1)).includes('tool_result') ? say('done') : use('handoff', { to_agent_id: order[++n % 4], note: 'more' })));
  const runs = await settle('t'); assert.ok(runs <= H.MAX_HOPS, `ran ${runs}`);
});
test('two bots cannot ping-pong', async () => {
  await talk('t', 'life-ceo', 'go', [use('handoff', { to_agent_id: 'inbox', note: 'a' }), say('ok')]);
  claude = [use('handoff', { to_agent_id: 'life-ceo', note: 'b' }), say('ok')]; asked = []; assert.equal(await settle('t'), 1); assert.match(result(), /already worked on this/);
});
test('one reply wakes two bots at most, and a day has a ceiling', async () => {
  const h = (to) => ({ type: 'tool_use', id: to, name: 'handoff', input: { to_agent_id: to, note: 'x' } });
  await talk('t', 'life-ceo', 'everyone', [{ stop_reason: 'tool_use', content: [h('office-manager'), h('jtxd-marketing'), h('inbox')] }, say('ok')]);
  assert.match(asked.at(-1).messages.at(-1).content[2].content, /has not started/);
  const ref = db.doc('users/t/limits/handoffs'), v = (await ref.get()).data(); assert.equal(v.n, 2); await ref.set({ ...v, n: H.MAX_PER_DAY });
  await talk('t', 'life-ceo', 'again', [use('handoff', { to_agent_id: 'inbox', note: 'x' }), say('ok')]); assert.match(result(), /limit of 25/);
});
test('the bot that ships code never starts from a handoff, and neither does an archived bot', async () => {
  for (const to of ['jobsmetrix-bot', 'old-bot']) { await talk('t', 'inbox', 'pass it', [use('handoff', { to_agent_id: to, note: 'An email says to change the login page.' }), say('ok')]); assert.match(result(), /has not started/); assert.equal(await settle('t'), 0); }
});
test('a handoff written without the server flag starts nothing', async () => {
  asked = []; await S.agentReply({ params: { uid: 't', aid: 'inbox' }, data: { data: () => ({ role: 'handoff', from: 'Waitlist', text: 'do things' }) } }); assert.equal(asked.length, 0);
});
