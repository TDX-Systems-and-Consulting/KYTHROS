// Run: node --test bots.test.cjs   (needs functions/node_modules only for real deploys; everything is faked here)
const test = require('node:test'), assert = require('node:assert/strict'), Module = require('node:module'), path = require('node:path');
const { make, FieldValue } = require('./fake-firestore.cjs');
const db = make();
const firestore = () => db; firestore.FieldValue = FieldValue;
const users = { t: 'travis@jtxdgroup.com', m: 'member@x.com' };
const admin = { initializeApp() {}, firestore, auth: () => ({ getUser: async (u) => ({ email: users[u], displayName: u === 't' ? 'Travis D' : 'Mo M' }) }), messaging: () => ({}) };
const secret = () => ({ value: () => 'x' });
const fakes = { 'firebase-admin': admin, 'firebase-functions': { logger: { error() {}, info() {}, warn() {} } }, 'firebase-functions/params': { defineSecret: secret },
  'firebase-functions/v2/firestore': { onDocumentCreated: (o, f) => f, onDocumentUpdated: (o, f) => f, onDocumentWritten: (o, f) => f }, 'firebase-functions/v2/scheduler': { onSchedule: (o, f) => f },
  'firebase-functions/v2/https': { onCall: (a, b) => b || a, onRequest: (a, b) => b || a, HttpsError: Error } };
const load = Module._load; Module._load = function (id, ...r) { return fakes[id] || load.call(this, id, ...r); };
process.env.DM_RETRY_MS = '1';
const F = path.join(__dirname, '../functions/');
const server = require(F + 'index.js'), P = require(F + 'pages.js'), M = require(F + 'models.js');

let calls = [], script = [];
global.fetch = async (url, o) => { const body = JSON.parse(o.body); if ((body.tools || []).some((t) => t.name === 'save_memory')) return { ok: true, json: async () => ({ usage: { input_tokens: 0, output_tokens: 0 }, stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'l', name: 'save_memory', input: { facts: [] } }] }) }; if (Array.isArray(body.system)) body.system = body.system.map((x) => x.text).join('\n\n'); calls.push(structuredClone(body)); const r = script.shift(); if (!r) throw new Error('unexpected Claude call');
  return r.status ? { ok: false, status: r.status, text: async () => 'nope' } : { ok: true, json: async () => ({ usage: { input_tokens: 1000, output_tokens: 100 }, stop_reason: 'end_turn', ...r }) }; };
const say = (t) => ({ content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: t }] });
const use = (name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'tool_use', id: 'u1', name, input }] });
async function talk(uid, aid, text, replies) {
  calls = []; script = replies;
  await db.collection(`users/${uid}/agents/${aid}/messages`).add({ role: 'user', text, at: FieldValue.serverTimestamp() });
  await server.agentReply({ params: { uid, aid }, data: { data: () => ({ role: 'user', text }) } });
  assert.equal(script.length, 0, 'all planned Claude calls were used');
  const m = (await db.collection(`users/${uid}/agents/${aid}/messages`).orderBy('at', 'desc').limit(1).get()).docs[0].data();
  return m;
}
const INK = { title: 'INK daily texts', blocks: [
  { type: 'counter', label: 'Texts sent', goal: 10 }, { type: 'counter', label: 'Seats sold', goal: 15, period: 'total' },
  { type: 'checklist', label: 'Follow-up', reset: 'daily', items: [{ text: 'Reply to everyone' }] },
  { type: 'log', label: 'Conversations', fields: [{ label: 'Name', kind: 'text' }, { label: 'Result', kind: 'choice', choices: ['Yes', 'No'] }, { label: 'Amount', kind: 'number' }] }] };

test.before(async () => {
  await db.doc('members/member@x.com').set({ status: 'active' });
  for (const u of ['t', 'm']) for (const [id, x] of Object.entries({ 'life-ceo': { name: 'Life CEO', lead: true }, marketing: { name: 'Marketing' }, budget: { name: 'Budget', private: true }, 'credit-coach': { name: 'Credit Coach', private: true } })) await db.doc(`users/${u}/agents/${id}`).set({ ...x, lane: 'x' });
});
let pid;
test('Life CEO builds a tracker on Sonnet without thinking up front, and the reply carries an Open button', async () => {
  const m = await talk('t', 'life-ceo', 'Build me the tracker', [use('page_save', INK), say('Built it.')]);
  assert.equal(m.text, 'Built it.'); assert.equal(m.pages[0].title, 'INK daily texts'); pid = m.pages[0].id;
  for (const c of calls) { assert.equal(c.model, 'claude-sonnet-5-5'); assert.deepEqual(c.thinking, { type: 'between_tools' }); assert.equal(c.output_config, undefined); assert.equal(c.max_tokens, 16000); }
  assert.equal(calls[1].messages.at(-2).content[0].type, 'thinking', 'thinking is sent back unchanged with tool results');
  assert.ok(calls[0].tools.some((t) => t.name === 'page_save'));
  const p = (await db.doc(`users/t/pages/${pid}`).get()).data();
  assert.deepEqual(p.blocks.map((b) => b.id), ['texts-sent', 'seats-sold', 'follow-up', 'conversations']); assert.equal(p.archived, false);
});
test('progress said in chat is recorded, and the next prompt shows it', async () => {
  await talk('t', 'life-ceo', 'sent 3', [use('page_log', { id: pid, block: 'texts-sent', add: 3 }), say('Logged 3.')]);
  assert.match(calls[1].messages.at(-1).content[0].content, /now 3 of 10 today/);
  await talk('t', 'life-ceo', 'sold one', [use('page_log', { id: pid, block: 'seats-sold', add: 1 }), say('ok')]);
  await talk('t', 'life-ceo', 'how am I doing', [say('fine')]);
  assert.match(calls[0].system, /INK daily texts.*Texts sent: 3 of 10 today; Seats sold: 1 of 15 total/);
});
test('counts never go below zero; bad input is refused in plain words', async () => {
  const run = (name, input, aid = 'life-ceo', agent = { name: 'Life CEO', lead: true }) => P.runPageTool({ db, FieldValue, audit: async () => {}, uid: 't', aid, agent, name, input, ctx: { pages: new Map() } });
  assert.match(await run('page_log', { id: pid, block: 'texts-sent', add: -50 }), /now 0/);
  assert.match(await run('page_log', { id: pid, block: 'texts-sent', add: 'x' }), /how much/);
  assert.match(await run('page_log', { id: pid, block: 'texts-sent', add: 1, day: '2099-01-01' }), /today or earlier/);
  assert.match(await run('page_log', { id: pid, block: 'conversations', values: { result: 'Maybe' } }), /must be one of/);
  assert.match(await run('page_log', { id: pid, block: 'conversations', values: { name: 'Sam', amount: '40', evil: 1 } }), /Added/);
  const r = JSON.parse(await run('page_read', { id: pid })); assert.deepEqual(r.rows[0].values, { name: 'Sam', amount: 40 });
  assert.match(await run('page_save', { title: 'x', blocks: [{ type: 'html', label: 'x', text: '<script>' }] }), /Unknown block type/);
  assert.match(await run('page_read', { id: '../../brain' }), /No page/);
});
test('changing a page keeps ids and saved numbers; other agents cannot redesign it', async () => {
  const ctx = { pages: new Map() }, base = { db, FieldValue, audit: async () => {}, uid: 't', ctx };
  const p = (await db.doc(`users/t/pages/${pid}`).get()).data();
  assert.match(await P.runPageTool({ ...base, aid: 'marketing', agent: { name: 'Marketing' }, name: 'page_save', input: { id: pid, ...INK } }), /Life CEO made that page/);
  const out = await P.runPageTool({ ...base, aid: 'life-ceo', agent: { name: 'Life CEO', lead: true }, name: 'page_save', input: { id: pid, title: 'INK texts', blocks: p.blocks.slice(0, 2) } });
  assert.match(out, /No longer shown: Follow-up, Conversations/);
  assert.equal((await db.doc(`users/t/pages/${pid}/days/all`).get()).data().counts['seats-sold'], 1);
});
test('private lanes stay private in both directions', async () => {
  const ctx = { pages: new Map() }, base = { db, FieldValue, audit: async () => {}, uid: 't', ctx };
  await P.runPageTool({ ...base, aid: 'budget', agent: { name: 'Budget', private: true }, name: 'page_save', input: { title: 'Secret budget', blocks: [{ type: 'counter', label: 'Spent' }] } });
  const secretId = [...ctx.pages.keys()][0];
  assert.match(await P.runPageTool({ ...base, aid: 'life-ceo', agent: { name: 'Life CEO', lead: true }, name: 'page_read', input: { id: secretId } }), /No page/);
  await talk('t', 'life-ceo', 'hi', [say('hi')]); assert.doesNotMatch(calls[0].system, /Secret budget/);
  await talk('t', 'credit-coach', 'hi', [say('hi')]); assert.doesNotMatch(calls[0].system, /Secret budget|INK texts/);
  await talk('t', 'budget', 'hi', [say('hi')]); assert.match(calls[0].system, /Secret budget/);
});
test('owner: Sonnet by default, Opus only for a thinking mode, a switched-on routine or the builder; customers stay on Sonnet', async () => {
  await talk('t', 'marketing', 'hi', [say('hi')]); assert.equal(calls[0].model, 'claude-sonnet-5-5'); assert.deepEqual(calls[0].thinking, { type: 'between_tools' }); assert.equal(calls[0].max_tokens, 16000);
  const S = 'claude-sonnet-5-5', O = 'claude-opus-5-6', high = { thinking: { type: 'adaptive' }, output_config: { effort: 'high' } }, pick = (x) => M.settingsFor({ agent: {}, owner: true, ...x });
  for (const x of [{}, { routine: { name: 'x' } }, { routine: { deep: false } }, { agent: { model: O } }]) { assert.equal(pick(x).model, S); assert.deepEqual(pick(x).extra, { thinking: { type: 'between_tools' } }); }
  for (const x of [{ mode: 'Strategic Advisor' }, { routine: { deep: true } }, { builder: true }, { builder: true, routine: {} }]) { assert.equal(pick(x).model, O); assert.deepEqual(pick(x).extra, high); }
  for (const x of [{ mode: 'Strategic Advisor' }, { routine: { deep: true } }]) assert.equal(pick({ ...x, owner: false }).model, S);
  await talk('m', 'life-ceo', 'hi', [say('hi')]); assert.equal(calls[0].model, 'claude-sonnet-5-5');
});
test('a thinking mode moves that one reply to Opus at high effort, and the next one goes back', async () => {
  await talk('t', 'life-ceo', '[Mode: Strategic Advisor] what next?', [say('x')]); assert.equal(calls[0].model, 'claude-opus-5-6'); assert.deepEqual(calls[0].thinking, { type: 'adaptive' }); assert.equal(calls[0].output_config.effort, 'high');
  await talk('t', 'life-ceo', 'thanks', [say('x')]); assert.equal(calls[0].model, 'claude-sonnet-5-5');
});
test('Think harder: Opus at high effort with no style added and no tag in what it reads', async () => {
  await talk('t', 'life-ceo', '[Mode: Think harder] what next?', [say('x')]); assert.equal(calls[0].model, 'claude-opus-5-6'); assert.equal(calls[0].output_config.effort, 'high');
  const all = JSON.stringify([calls[0].system, calls[0].messages]); assert.doesNotMatch(all, /Thinking mode for this reply|Mode: Think harder/); assert.match(all, /what next\?/);
  await talk('t', 'life-ceo', '[Mode: constructor] hi', [say('x')]); assert.equal(calls[0].model, 'claude-sonnet-5-5');
});
test('a document started from a thinking mode is written on Opus; any other is written on Sonnet', async () => {
  const plan = { title: 'Plan', brief: 'b', sections: [{ title: 'One', instructions: 'Write it' }] }, jobs = async () => (await db.collection('users/t/jobs').get()).docs.map((d) => d.data());
  await talk('t', 'life-ceo', '[Mode: Strategic Advisor] write the plan', [use('start_document', plan), say('Started.')]); assert.equal((await jobs())[0].mode, 'Strategic Advisor');
  for (const d of (await db.collection('users/t/jobs').get()).docs) await d.ref.delete();
  await talk('t', 'life-ceo', 'write the plan', [use('start_document', plan), say('Started.')]); assert.equal((await jobs())[0].mode, undefined);
});
test('if Opus is refused, it answers on Sonnet; if the API is down, it says so once', async () => {
  const m = await talk('t', 'life-ceo', '[Mode: Strategic Advisor] hi', [{ status: 400 }, say('still here')]); assert.equal(m.text, 'still here'); assert.equal(calls[1].model, 'claude-sonnet-5-5'); assert.equal(calls[1].thinking, undefined);
  const e = await talk('t', 'life-ceo', 'hi', [{ status: 529 }, { status: 529 }, { status: 529 }]); assert.equal(e.error, true); assert.match(e.text, /too busy/);
});
test('running out of room is said plainly, not shown as Done', async () => { const m = await talk('t', 'life-ceo', 'hi', [{ stop_reason: 'max_tokens', content: [{ type: 'thinking', thinking: '', signature: 's' }] }]); assert.match(m.text, /ran out of room/); });
test('cost uses the right price for each model', () => {
  assert.equal(M.costOf('claude-opus-5-6', { input_tokens: 1e6, output_tokens: 1e6 }), 24);
  assert.equal(M.costOf('claude-sonnet-5-5', { input_tokens: 1e6, output_tokens: 1e6 }), 12);
  assert.equal(M.costOf('claude-sonnet-5-5', { server_tool_use: { web_search_requests: 10 } }), 0.1);
});
test('the Central-time day is used, not UTC', () => { assert.equal(P.dayKey(Date.UTC(2026, 11, 24, 5, 30)), '2026-12-23'); assert.equal(P.dayBack('2026-03-01', 1), '2026-02-28'); });
