// JAXED_HOME_V1: Jaxed as one assistant: many chats, projects, shared memory, live answers, asking the bots, the home numbers.
const test = require('node:test'), assert = require('node:assert/strict'), Module = require('node:module'), path = require('node:path');
const { make, FieldValue } = require('./fake-firestore.cjs'); process.env.DM_RETRY_MS = '1';
const db = make(), jmdb = make(), firestore = () => db; firestore.FieldValue = FieldValue; const users = { t: 'travis@jtxdgroup.com', m: 'member@x.com' };
const admin = { initializeApp: (o, n) => (n ? { firestore: () => jmdb, auth: () => ({}) } : {}), apps: [], app: () => ({ firestore: () => jmdb }), firestore, auth: () => ({ getUser: async (u) => ({ email: users[u], displayName: 'Sam P' }), getUserByEmail: async () => ({ uid: 't' }) }), messaging: () => ({ sendEachForMulticast: async () => ({ responses: [] }) }) };
class HttpsError extends Error { constructor(c, m) { super(m); this.code = c; } }
const fakes = { 'firebase-admin': admin, 'firebase-functions': { logger: { error() {}, info() {}, warn() {} } }, 'firebase-functions/params': { defineSecret: () => ({ value: () => 'x' }) }, 'firebase-functions/v2/firestore': { onDocumentCreated: (o, f) => f, onDocumentUpdated: (o, f) => f, onDocumentWritten: (o, f) => f }, 'firebase-functions/v2/scheduler': { onSchedule: (o, f) => f }, 'firebase-functions/v2/https': { onCall: (a, b) => b || a, onRequest: (a, b) => b || a, HttpsError } };
const load = Module._load; Module._load = function (id, ...r) { return fakes[id] || load.call(this, id, ...r); };
const F = path.join(__dirname, '../functions/'), S = require(F + 'index.js'), C = require(F + 'chats.js'), J = require(F + 'jobsmetrix.js');

let plan = [], asked = [], facts = [], titled = 0, drop = false;
const sse = (events) => ({ ok: true, status: 200, headers: { get: (h) => (/content-type/i.test(h) ? 'text/event-stream; charset=utf-8' : null) }, body: (async function* () { const t = events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), b = Buffer.from(t); for (let i = 0; i < b.length; i += 37) yield b.subarray(i, i + 37); })() });
const stream = (blocks, stop = 'end_turn') => { const ev = [{ type: 'message_start', message: { id: 'm', model: 'x', usage: { input_tokens: 900 } } }]; blocks.forEach((b, index) => {
  if (b.type === 'text') { ev.push({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } }); for (const w of b.text.match(/.{1,9}/gs)) ev.push({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: w } }); }
  else if (b.type === 'thinking') ev.push({ type: 'content_block_start', index, content_block: { type: 'thinking', thinking: '' } }, { type: 'content_block_delta', index, delta: { type: 'thinking_delta', thinking: 'hmm' } }, { type: 'content_block_delta', index, delta: { type: 'signature_delta', signature: 'SIG' } });
  else { ev.push({ type: 'content_block_start', index, content_block: { type: 'tool_use', id: 'u' + index, name: b.name, input: {} } }); for (const w of JSON.stringify(b.input).match(/.{1,11}/gs)) ev.push({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: w } }); }
  ev.push({ type: 'content_block_stop', index }); }); ev.push({ type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: 50 } }); if (!drop) ev.push({ type: 'message_stop' }); return sse(ev); };
const json = (content) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ content, usage: { input_tokens: 10, output_tokens: 5 }, stop_reason: 'end_turn' }), text: async () => '' });
global.fetch = async (u, o) => { const b = JSON.parse(o.body); if ((b.tools || []).some((t) => t.name === 'save_memory')) return json([{ type: 'tool_use', name: 'save_memory', input: { facts: facts.splice(0) } }]);
  if (/Write a title/.test(String(b.messages[0].content))) { titled++; return json([{ type: 'text', text: '"Maple Kitchen Start."' }]); } asked.push(b); const r = plan.shift(); return typeof r === 'function' ? r(b) : stream(r || [{ type: 'text', text: 'ok' }], (r || []).some((x) => x.name) ? 'tool_use' : 'end_turn'); };
const say = (text) => [{ type: 'text', text }], use = (name, input) => [{ type: 'thinking' }, { name, input }];
const A = (id, u = 't') => db.doc(`users/${u}/agents/${id}`), msgs = async (id, u = 't') => (await A(id, u).collection('messages').get()).docs.map((d) => d.data());
async function talk(id, text, p = [say('ok')], u = 't') { plan = p; asked = []; await A(id, u).collection('messages').add({ role: 'user', text, at: Date.now() }); await S.agentReply({ params: { uid: u, aid: id }, data: { data: () => ({ role: 'user', text }) } }); return (await msgs(id, u)).filter((m) => m.role === 'assistant').at(-1); }
const sys = () => asked[0].system.map((x) => x.text).join('\n'), tools = () => asked[0].tools.map((t) => t.name), result = () => asked.at(-1).messages.at(-1).content[0].content;
const chat = (id, x = {}) => A(id).set({ kind: 'chat', name: 'Jaxed', lastAt: Date.now(), ...x });
test.beforeEach(async () => { db.store.clear(); plan = []; facts = []; titled = 0; drop = false; await db.doc('members/member@x.com').set({ status: 'active' });
  for (const u of ['t', 'm']) { await db.doc(`users/${u}`).set({ firstName: 'Sam' }); for (const [id, x] of Object.entries({ 'life-ceo': { name: 'Life CEO', lead: true }, 'office-manager': { name: 'Office Manager', lane: 'Office', instructions: 'You run the office.' }, budget: { name: 'Budget', private: true } })) await db.doc(`users/${u}/agents/${id}`).set(x); } });

test('a Jaxed chat answers live, is titled once, and keeps its draft clean', async () => {
  await chat('jx-1'); const seen = [], ref = A('jx-1'), up = ref.update; const m = await talk('jx-1', 'When does the Maple kitchen start?', [say('February 16. '.repeat(30))]);
  assert.equal(m.text.slice(0, 11), 'February 16'); assert.equal(asked[0].stream, true); const d = (await ref.get()).data(); assert.equal(d.title, 'Maple Kitchen Start'); assert.equal(d.draft, ''); assert.equal(d.typing, false);
  await talk('jx-1', 'thanks a lot'); assert.equal(titled, 1); assert.match(sys(), /You are Jaxed: Sam's own AI, built by JTXD/); assert.match(sys(), /never deny a model's name/); assert.ok(tools().includes('ask_crew')); assert.match(asked[0].model, /sonnet/); assert.deepEqual(asked[0].thinking, { type: 'between_tools' });
});
test('the live reader rebuilds tools, thinking and text exactly, and refuses a cut-off answer', async () => {
  const words = [], used = []; const r = await C.readStream(stream([{ type: 'thinking' }, { type: 'text', text: 'Héllo “there” ✓' }, { name: 'x', input: { a: 'é', n: [1, 2] } }], 'tool_use'), (t) => words.push(t), (t) => used.push(t));
  assert.deepEqual(r.content, [{ type: 'thinking', thinking: 'hmm', signature: 'SIG' }, { type: 'text', text: 'Héllo “there” ✓' }, { type: 'tool_use', id: 'u2', name: 'x', input: { a: 'é', n: [1, 2] } }]); assert.equal(r.stop_reason, 'tool_use'); assert.equal(r.usage.output_tokens, 50); assert.equal(words.at(-1), 'Héllo “there” ✓'); assert.deepEqual(used, ['x']);
  drop = true; await assert.rejects(C.readStream(stream(say('half an ans')), () => {}, () => {}), /dropped partway/);
});
test('the draft shows words while they are written, then stops for good', async () => {
  const saves = [], d = C.liveDraft({ update: async (x) => saves.push(x) }, { every: 5 }); d.text('Hel'); await new Promise((r) => setTimeout(r, 20)); d.text('Hello'); d.tool('jobsmetrix_job'); await new Promise((r) => setTimeout(r, 20)); await d.end(); d.text('late'); await new Promise((r) => setTimeout(r, 20));
  assert.equal(saves[0].draft, 'Hel'); assert.ok(saves.some((x) => x.draft === 'Hello')); assert.ok(saves.some((x) => /JobsMetrix/.test(x.doing))); assert.ok(!saves.some((x) => x.draft === 'late'));
});
test('memory is shared: one chat learns it, another chat and the bots know it', async () => {
  await chat('jx-1'); await chat('jx-2'); facts = [{ text: 'Sam picked Bramwell Tile as the supplier.', kind: 'fact', where: 'shared' }]; await talk('jx-1', 'We are going with Bramwell Tile from now on');
  await talk('jx-2', 'who is our tile supplier?'); assert.match(sys(), /Bramwell Tile as the supplier/); await talk('office-manager', 'who is our tile supplier?'); assert.match(sys(), /Bramwell Tile as the supplier/);
});
test('an old Jaxed chat can be found from a new one; chats never show up as bots to hand work to', async () => {
  await chat('jx-old', { title: 'Permit talk' }); await A('jx-old').collection('messages').add({ role: 'user', text: 'The Maple permit inspector is Dana Cole.', at: 5 }); await chat('jx-new');
  await talk('jx-new', 'who was the Maple permit inspector?', [use('search_memory', { query: 'Maple permit inspector' }), say('Dana')]); assert.match(result(), /Dana Cole/); assert.match(result(), /Jaxed \("Permit talk"\) chat/);
  await talk('life-ceo', 'hello there friend'); assert.doesNotMatch(sys().split('## Standing rules')[0], /jx-old|jx-new/);
});
test('a project gives its instructions and files; its chats share notes', async () => {
  await db.doc('users/t/projects/p1').set({ name: 'Maple Street', instructions: 'Always use metric.' }); await db.doc('users/t/files/f1').set({ name: 'plan.txt', kind: 'text', type: 'text/plain', parts: 1, aid: 'pj-p1' }); await db.doc('users/t/files/f1/parts/0').set({ d: Buffer.from('Island is 9 feet.').toString('base64') }); await db.doc('users/t/files/f2').set({ name: 'other.txt', kind: 'text', parts: 1, aid: 'pj-p2' });
  await chat('jx-1', { project: 'p1' }); await talk('jx-1', 'how long is the island?', [use('open_file', { id: 'f1' }), say('9 feet')]); assert.match(sys(), /Project: Maple Street[\s\S]*Always use metric[\s\S]*plan\.txt/); assert.match(JSON.stringify(asked.at(-1).messages.at(-1)), /Island is 9 feet/);
  await talk('jx-1', 'and the other?', [use('open_file', { id: 'f2' }), say('no')]); assert.match(result(), /No file/); await chat('jx-9'); await talk('jx-9', 'open it', [use('open_file', { id: 'f1' }), say('no')]); assert.match(result(), /No file/);
});
test('a separate project keeps its memory in, and nobody else can read it', async () => {
  await db.doc('users/t/projects/p2').set({ name: 'Book', private: true }); await chat('jx-a', { project: 'p2', private: true }); await chat('jx-b', { project: 'p2', private: true }); await chat('jx-c'); facts = [{ text: 'The villain is Zorander.', kind: 'rule', where: 'shared' }];
  await talk('jx-a', 'The villain is named Zorander now'); assert.equal((await db.collection('users/t/brain').get()).docs.length, 0); await talk('jx-b', 'who is the villain?'); assert.match(sys(), /Zorander/); assert.ok(!tools().some((t) => /gmail|jobsmetrix/.test(t)));
  for (const id of ['jx-c', 'life-ceo']) { await talk(id, 'who is the villain Zorander?', [use('search_memory', { query: 'villain Zorander named' }), say('?')]); assert.doesNotMatch(sys() + result(), /named Zorander now|villain is Zorander/, id); }
});
test('Jaxed can ask a bot, but never a private one', async () => {
  await chat('jx-1'); await talk('jx-1', 'what does the office think?', [use('ask_crew', { agent_id: 'office-manager', question: 'What is due?' }), (b) => { assert.match(b.system[0].text, /You run the office/); assert.match(b.messages[0].content, /What is due\?/); return json([{ type: 'text', text: 'Rent on Friday.' }]); }, say('Rent is due Friday.')]); assert.match(result(), /Office Manager says:\nRent on Friday/);
  await talk('jx-1', 'ask budget', [use('ask_crew', { agent_id: 'budget', question: 'x' }), say('no')]); assert.match(result(), /is private/); await talk('jx-1', 'ask', [use('ask_crew', { agent_id: 'jx-1', question: 'x' }), say('no')]); assert.match(result(), /No bot with that id/);
});
test('a member gets the same chats on the standard AI, with no sending and no builder', async () => { await A('jx-1', 'm').set({ kind: 'chat', name: 'Jaxed' }); await talk('jx-1', 'hello there', [say('hi')], 'm'); assert.match(asked[0].model, /sonnet/); assert.ok(!tools().some((t) => /send_email|schedule_post|code/.test(t))); });
test('home numbers: owed money, my to-dos, pipeline; drafts, voids, closed jobs and other people left out', async () => {
  const c = jmdb.collection('companies').doc('acme'), job = (id, x, inv = []) => Promise.all([c.collection('jobs').doc(id).set(x), ...inv.map((v, i) => c.collection('jobs').doc(id).collection('invoices').doc('i' + i).set(v))]);
  await job('a', { client: 'Pat', jobNumber: 'J1', status: 'In Progress' }, [{ status: 'Sent', total: 1000 }, { status: 'Paid', total: 500, amtPaid: 500 }, { status: 'Draft', total: 99 }]); await job('b', { client: 'Lee', status: 'Scheduled' }, [{ status: 'Partial', total: 300, amtPaid: 100 }]); await job('c', { client: 'Old', status: 'Closed Completed' }, [{ status: 'Sent', total: 7777 }]); await job('t', { isTemplate: true, status: 'In Progress' });
  for (const [i, x] of [{ text: 'Call Pat', assignee: 'Sam@x.com', dueDate: '2026-01-01' }, { text: 'Later', assignee: 'sam@x.com', dueDate: '2027-09-01' }, { text: 'Not mine', assignee: 'joe@x.com' }].entries()) await c.collection('todos').doc('t' + i).set({ done: false, ...x }); await c.collection('leads').doc('l').set({ stage: 'hipshot', hipHigh: 90000 }); await c.collection('leads').doc('l2').set({ stage: 'lost', value: 5 });
  const b = await C.board({ companyId: 'acme', jmEmail: 'sam@x.com', name: 'Acme' }, { jm: () => ({ firestore: () => jmdb }), readInvoices: J.readInvoices, pipelineNumbers: J.pipelineNumbers, today: '2026-12-31' });
  assert.equal(b.active, 2); assert.equal(b.running, 1); assert.equal(b.owedTotal, 1200); assert.deepEqual(b.owed.map((x) => [x.job, x.owed]), [['Pat', 1000], ['Lee', 200]]); assert.equal(b.todoCount, 2); assert.equal(b.overdue, 1); assert.equal(b.todos[0].text, 'Call Pat'); assert.deepEqual(b.pipeline, { stages: [{ stage: 'Hipshot Sent', n: 1, sum: 90000 }], n: 1, sum: 90000 }); assert.equal(b.missed, 0);
  await assert.rejects(S.homeBoard({}), /Sign in/); const out = await S.homeBoard({ auth: { uid: 'm' } }); assert.equal(out.connected, false); assert.ok(!out.work);
});
test('remember in one Jaxed chat is there in the next one, filed under its subject', async () => {
  await chat('jx-1'); await chat('jx-2'); let m = await talk('jx-1', 'remember the cabinet guy is Lou', [use('remember', { text: 'The cabinet guy is Lou.', scope: 'notebook', about: 'Cabinets' }), say('Saved.')]); assert.deepEqual(m.kept, ['The cabinet guy is Lou.']);
  await talk('jx-2', 'who does cabinets?', [use('read_memory', { subjects: ['Cabinets'] }), say('Lou')]); assert.match(sys(), /## Memory files[^\n]*\n[^\n]*Cabinets \(1\)/); assert.match(result(), /The cabinet guy is Lou/);
});
test('the screen is told what was saved, and loose facts get filed', async () => {
  const B = (id) => db.doc('users/t/brain/' + id); for (const i of [1, 2, 3]) await B('f' + i).set({ text: `Loose fact ${i}`, at: i }); await chat('jx-1'); facts = [{ text: 'Pat starts February 16, 2027.', about: 'Maple job', kind: 'fact', where: 'shared' }];
  const f0 = global.fetch; global.fetch = async (u, o) => { const b = JSON.parse(o.body); return (b.tools || []).some((t) => t.name === 'file_facts') ? json([{ type: 'tool_use', name: 'file_facts', input: { items: [{ id: 'f1', about: 'Tools' }, { id: 'f2', about: 'Tools' }, { id: 'nope', about: 'x' }] } }]) : f0(u, o); };
  try { await talk('jx-1', 'Pat starts February 16 on the Maple job', [say('Got it.')]); } finally { global.fetch = f0; }
  assert.deepEqual((await msgs('jx-1')).at(-1).kept, ['Pat starts February 16, 2027.']); assert.equal((await B('f1').get()).data().about, 'Tools'); assert.equal((await B('nope').get()).exists, false); await talk('jx-1', 'hello again there'); assert.match(sys(), /Tools \(2\)/); assert.match(sys(), /Maple job \(1\)/);
});
test('forget deletes the fact and its older wordings, saves nothing new, and a separate project cannot touch shared memory', async () => {
  const B = (id) => db.doc('users/t/brain/' + id); await B('new').set({ text: 'Lou quit.', at: 2 }); await B('old').set({ text: 'Lou works here.', at: 1, replacedBy: 'new' }); await B('keep').set({ text: 'Dana is hired.', at: 3 }); await chat('jx-1'); await chat('jx-p', { project: 'p2', private: true });
  await talk('jx-p', 'forget Lou', [use('forget', { ids: ['new'] }), say('no')]); assert.equal((await B('new').get()).exists, true); facts = [{ text: 'Sam asked to forget Lou.', about: 'Lou', kind: 'fact', where: 'shared' }];
  await talk('jx-1', 'forget what I said about Lou', [use('forget', { ids: ['new', '../../x'] }), say('Gone.')]); assert.match(result(), /Deleted for good:\n- Lou quit/); const left = (await db.collection('users/t/brain').get()).docs.map((d) => d.data().text); assert.deepEqual(left, ['Dana is hired.']);
});
test('Stop cuts the answer off, keeps what was written, and starts nothing new', async () => {
  await chat('jx-1'); const slow = (b, o) => ({ ok: true, status: 200, headers: { get: (h) => (/content-type/i.test(h) ? 'text/event-stream' : null) }, body: (async function* () { const e = (x) => Buffer.from(`data: ${JSON.stringify(x)}\n\n`);
    yield e({ type: 'message_start', message: { id: 'm', usage: { input_tokens: 100 } } }); yield e({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }); yield e({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'First part' } });
    await A('jx-1').update({ stop: true }); await new Promise((r) => setTimeout(r, 1400)); throw new Error('aborted'); })() });
  const m = await talk('jx-1', 'write a long one', [slow, say('never sent')]); assert.equal(m.text, 'First part'); assert.ok(!m.error); assert.equal(plan.length, 1, 'no retry'); const d = (await A('jx-1').get()).data(); assert.equal(d.typing, false); assert.equal(d.draft, ''); assert.ok((await db.doc('users/t').get()).data().usage);
  assert.equal((await talk('jx-1', 'go again please', [say('second')])).text, 'second', 'the next message is not stopped');
});
test('a message sent from a phone asks for short sections, a computer one does not, and a routine does', async () => {
  await chat('jx-1'); await talk('jx-1', 'from the computer'); const live = () => asked.at(-1).system.map((x) => x.text).join('\n'); assert.doesNotMatch(live(), /reading this on a phone/);
  await A('jx-1').collection('messages').add({ role: 'user', text: 'from the phone', phone: true, at: Date.now() + 1e6 }); plan = [say('ok')]; await S.agentReply({ params: { uid: 't', aid: 'jx-1' }, data: { data: () => ({ role: 'user', text: 'from the phone' }) } });
  assert.match(asked.filter((b) => b.system && Array.isArray(b.system)).at(-1).system.map((x) => x.text).join('\n'), /reading this on a phone\. Use short sections/);
});
