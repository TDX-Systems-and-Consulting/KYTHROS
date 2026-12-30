// ONE_LOGIN_V1 + CREW_COMPANY_V1: one sign-in, and nobody ever lands in someone else's Crew or company. Made-up people.
// Run: node --test login.test.cjs
const test = require('node:test'), assert = require('node:assert/strict'), Module = require('node:module'), path = require('node:path');
const { make, FieldValue } = require('./fake-firestore.cjs');
const db = make(), jmdb = make(), ADMIN = 'travis@jtxdgroup.com';
class HttpsError extends Error { constructor(code, m, d) { super(m); this.code = code; this.details = d; } }
const users = { adm: { uid: 'adm', email: ADMIN, emailVerified: true }, old: { uid: 'old', email: 'pat@gmail.test', emailVerified: true } }; let revoked = [], jmDown = false;
const userBy = (f) => { const u = Object.values(users).find(f); if (!u) throw Object.assign(new Error('none'), { code: 'auth/user-not-found' }); return u; };
const dmAuth = { getUser: async (id) => userBy((u) => u.uid === id), getUserByEmail: async (e) => userBy((u) => u.email === e), createUser: async (x) => (users['n' + x.email] = { uid: 'n' + x.email, ...x }), updateUser: async (id, x) => Object.assign(userBy((u) => u.uid === id), x),
  createCustomToken: async (uid) => 'CT:' + uid, revokeRefreshTokens: async (u) => { revoked.push(u); } };
const jmAuth = { verifyIdToken: async (t) => { if (!String(t).startsWith('{')) throw new Error('bad'); return JSON.parse(t); } };
const fsOf = (d) => { const f = () => d; f.FieldValue = FieldValue; return f; };
const apps = [];
const admin = { apps, initializeApp(o, name) { const a = { name: name || '[DEFAULT]', opts: o, auth: () => (name === 'jobsmetrix' ? jmAuth : dmAuth), firestore: () => { if (jmDown) throw new Error('JobsMetrix is down'); return jmdb; } }; apps.push(a); return a; }, firestore: fsOf(db), auth: () => dmAuth, messaging: () => ({}) };
const fakes = { 'firebase-admin': admin, 'firebase-functions': { logger: { error() {}, info() {}, warn() {} } }, 'firebase-functions/params': { defineSecret: () => ({ value: () => 'x' }) },
  'firebase-functions/v2/firestore': { onDocumentCreated: (o, f) => f, onDocumentUpdated: (o, f) => f, onDocumentWritten: (o, f) => f }, 'firebase-functions/v2/scheduler': { onSchedule: (o, f) => f },
  'firebase-functions/v2/https': { onCall: (a, b) => b || a, onRequest: (a, b) => b || a, HttpsError } };
const load = Module._load; Module._load = function (id, ...r) { return fakes[id] || load.call(this, id, ...r); };
const F = path.join(__dirname, '../functions/'), L = require(F + 'login.js'), J = require(F + 'jobsmetrix.js'), A = require(F + 'accounts.js');
const jt = (uid, email, x = {}) => JSON.stringify({ uid, email, name: 'N', email_verified: true, firebase: { sign_in_provider: 'google.com' }, ...x });
const open = (token, o = {}) => L.openJaxed({ data: { token, ...o.data }, auth: o.auth }), as = (u) => ({ uid: u.uid, token: { email: u.email, email_verified: true } });
const no = async (p, code) => { try { await p; } catch (e) { assert.equal(e.code, code); return e.message; } assert.fail('it was let in'); };

test.before(async () => {
  await jmdb.doc('companies/acme').set({ name: 'Acme', ownerEmail: 'pat@acme.test', memberEmails: ['crew@acme.test', 'co@acme.test'] });
  await jmdb.doc('companies/acme/settings/team').set({ members: { 'crew@acme_test': { role: 'Field Technician' }, 'co@acme_test': { role: 'Owner' } } });
  await jmdb.doc('companies/beta').set({ name: 'Beta', ownerEmail: 'bo@beta.test', memberEmails: ['boss@day.test'] });
  await jmdb.doc('companies/beta/settings/team').set({ members: { 'boss@day_test': { role: 'Project Manager' } } });
  for (const c of ['acme', 'beta']) { await jmdb.doc(`companies/${c}/todos/t1`).set({ text: `${c} secret to-do`, done: false, assignee: c === 'acme' ? 'pat@acme.test' : 'bo@beta.test', dueDate: '2026-01-05' }); await jmdb.doc(`companies/${c}/todos/t2`).set({ text: `${c} teammate to-do`, done: false, assignee: 'x@x.test' }); await jmdb.doc(`companies/${c}/jobs/j1`).set({ jobNumber: `${c}-1`, client: `${c} client`, status: 'In Progress' }); }
  await db.doc('members/pat@gmail.test').set({ status: 'active' }); await db.doc('users/old/agents/budget').set({ name: 'Budget', private: true }); await db.doc('users/old/avatars/budget').set({ data: 'photo' });
  await db.doc('members/bo@beta.test').set({ status: 'active' });
});

test('a bad, old, unverified or password sign-in opens nothing', async () => {
  await no(open('junk'), 'unauthenticated'); await no(open(''), 'unauthenticated');
  await no(open(jt('h', 'pat@acme.test', { email_verified: false })), 'permission-denied');
  await no(open(jt('h', 'pat@acme.test', { firebase: { sign_in_provider: 'password' } })), 'permission-denied');
});
test('an owner who has not been turned on is offered the one-time connect, and gets no account', async () => {
  const n = Object.keys(users).length; assert.deepEqual(await open(jt('jpat', 'pat@acme.test')), { state: 'connect' }); assert.equal(Object.keys(users).length, n);
});
test('crew, and people with no company, get nothing', async () => {
  assert.deepEqual(await open(jt('jc', 'crew@acme.test')), { state: 'off', why: 'not_on' }); assert.deepEqual(await open(jt('jx', 'who@x.test')), { state: 'off', why: 'no_company' });
  await db.doc('members/crew@acme.test').set({ status: 'active' }); assert.equal((await open(jt('jc', 'crew@acme.test'))).state, 'off', 'owners only in Version 1, even if turned on by mistake');
});
test('connect: both sign-ins once, then the JobsMetrix login opens the SAME old account with everything in it', async () => {
  await no(L.connectJaxed({ data: { token: jt('jpat', 'pat@acme.test') } }), 'unauthenticated');
  await no(L.connectJaxed({ data: { token: 'junk' }, auth: as(users.old) }), 'unauthenticated');
  assert.deepEqual(await L.connectJaxed({ data: { token: jt('jpat', 'pat@acme.test') }, auth: as(users.old) }), { ok: true, company: 'Acme' });
  const r = await open(jt('jpat', 'pat@acme.test')); assert.deepEqual(r, { state: 'open', jaxed: 'CT:old', uid: 'old', email: 'pat@gmail.test' });
  assert.equal((await db.doc('users/old/avatars/budget').get()).data().data, 'photo'); assert.equal((await db.doc('users/old/agents/budget').get()).data().private, true);
});
test('nobody can take over a connected Crew, or point a login at a second one', async () => {
  await no(L.connectJaxed({ data: { token: jt('jco', 'co@acme.test') }, auth: as(users.old) }), 'permission-denied');
  users.two = { uid: 'two', email: 'two@gmail.test', emailVerified: true }; await db.doc('members/two@gmail.test').set({ status: 'active' });
  await no(L.connectJaxed({ data: { token: jt('jpat', 'pat@acme.test') }, auth: as(users.two) }), 'permission-denied');
  assert.equal((await open(jt('jpat', 'pat@acme.test'))).uid, 'old');
});
test('crew cannot connect to a Jaxed account even if one is open in the browser', async () => { await no(L.connectJaxed({ data: { token: jt('jc', 'crew@acme.test') }, auth: as(users.two) }), 'permission-denied'); });
test('a Crew left open on a shared computer closes when someone else signs in', async () => { assert.deepEqual(await open(jt('jbo', 'bo@beta.test'), { auth: as(users.old) }), { state: 'off', notYours: true }); });
test('a new customer owner, once turned on, gets a brand-new Crew of their own', async () => {
  assert.deepEqual(await open(jt('jbo', 'bo@beta.test'), { data: { check: true } }), { state: 'open' }); assert.ok(!users['nbo@beta.test'], 'just checking creates nothing');
  const r = await open(jt('jbo', 'bo@beta.test')); assert.equal(r.uid, 'nbo@beta.test'); assert.equal(users[r.uid].emailVerified, true);
  assert.equal((await db.doc('crewCompanies/nbo@beta.test').get()).data().companyId, 'beta'); assert.equal((await db.doc('crewCompanies/old').get()).data().companyId, 'acme');
  assert.equal((await open(jt('jbo', 'bo@beta.test'))).uid, r.uid, 'the same one next time');
});
test('the browser cannot name a company', async () => { const r = await open(jt('jbo', 'bo@beta.test'), { data: { companyId: 'acme', uid: 'old' } }); assert.equal(r.uid, 'nbo@beta.test'); assert.equal((await L.crewCompany('nbo@beta.test', true)).companyId, 'beta'); });
test('the admin account can connect from a login that is not an owner', async () => { await L.connectJaxed({ data: { token: jt('jboss', 'boss@day.test') }, auth: as(users.adm) }); assert.equal((await open(jt('jboss', 'boss@day.test'))).uid, 'adm'); });

// ---- bots ----
const tool = async (uid, name, input) => J.runJmTool(name, input, await L.crewCompany(uid), 'Life CEO');
test('bots read only their own company', async () => {
  for (const [uid, mine, other] of [['old', 'acme', 'beta'], ['nbo@beta.test', 'beta', 'acme']]) for (const [n, i] of [['jobsmetrix_todos', {}], ['jobsmetrix_jobs', {}], ['jobsmetrix_job', { query: '-1' }], ['jobsmetrix_jobs', { companyId: other, search: '' }]]) { const t = await tool(uid, n, i); assert.match(t, new RegExp(mine)); assert.doesNotMatch(t, new RegExp(other)); }
  assert.match(await tool('old', 'jobsmetrix_todos', { mine: true }), /acme secret/); assert.doesNotMatch(await tool('old', 'jobsmetrix_todos', { mine: true }), /teammate/);
  assert.match(await tool('old', 'jobsmetrix_todos', {}), /OVERDUE acme secret to-do.*due 2026-01-05/);
});
test('invoices read the way JobsMetrix shows them: paid, part paid, void, draft, unpaid', async () => {
  const j = 'companies/acme/jobs/inv1'; await jmdb.doc(j).set({ jobNumber: 'JOB-INV', client: 'Invoice Person', status: 'In Progress' });
  const put = (id, v) => jmdb.doc(`${j}/invoices/${id}`).set({ number: `INV-${id}`, ...v });
  await put('1', { status: 'Paid', total: 1000, amtPaid: 1000 }); await put('2', { status: 'paid', total: 500 }); // marked paid, no amount entered
  let t = await tool('old', 'jobsmetrix_job', { query: 'JOB-INV' }); assert.match(t, /Invoices: 2 · billed \$1,500 · paid \$1,500 · still owed \$0\n/);
  await put('3', { status: 'Partial', total: 800.5, amtPaid: 300.25 }); await put('4', { status: 'Void', total: 9999 }); await put('5', { status: 'Draft', total: 700 }); await put('6', { status: 'Sent', total: 200 }); await put('7', { status: 'Overdue', total: 100, amtPaid: 150 }); await put('8', { status: 'Cancelled', total: 5000 });
  t = await tool('old', 'jobsmetrix_job', { query: 'JOB-INV' });
  assert.match(t, /Invoices: 5 · billed \$2,600\.50 · paid \$1,950\.25 · still owed \$700\.25 · plus 1 draft not sent \(\$700\) · 2 void/);
  assert.match(t, /INV-3: Partial · total \$800\.50 · paid \$300\.25 · owed \$500\.25/); assert.match(t, /INV-4: void, not counted/); assert.match(t, /INV-5: draft, not sent/); assert.match(t, /INV-6: Sent · total \$200 · paid \$0 · owed \$200/); assert.match(t, /INV-7: Overdue .* owed \$0/);
});
test('estimate lines: every level, quantities, signed proposal, and never a cost or price', async () => {
  const j = 'companies/acme/jobs/est1', g = `${j}/estimateGroups/g1`, line = (desc, qty, unit, costType) => ({ desc, qty, unit, costType, unitCost: 3.33, unitPrice: 4.44, markup: 77 });
  await jmdb.doc(j).set({ jobNumber: 'JOB-EST', client: 'Est Person', status: 'In Progress' }); await jmdb.doc('companies/acme/jobs/tpl').set({ jobNumber: 'JOB-EST-T', isTemplate: true });
  await jmdb.doc(g).set({ name: 'First Floor' }); await jmdb.doc(`${g}/items/a`).set(line('Permit', 1, 'ea', 'Materials'));
  await jmdb.doc(`${g}/subgroups/s`).set({ name: 'Living Room' }); await jmdb.doc(`${g}/subgroups/s/items/b`).set(line('LVP plank', 660, 'sqft', 'Materials')); await jmdb.doc(`${g}/subgroups/s/items/c`).set(line('LVP install', 660, 'sqft', 'Labor'));
  await jmdb.doc(`${g}/subgroups/s/subgroups/x`).set({ name: 'Closet' }); await jmdb.doc(`${g}/subgroups/s/subgroups/x/items/d`).set(line('Carpet', undefined, 'sqft', 'Materials'));
  await jmdb.doc(`${j}/proposals/p1`).set({ status: 'approved', version: 1, snapshot: { rooms: [{ name: 'First Floor', catBlocks: [{ label: 'Living Room', items: [{ label: 'Old LVP', qtyText: '500 sq ft', price: 4.44 }] }] }] } });
  await jmdb.doc(`${j}/proposals/p2`).set({ status: 'approved', version: 2, snapshot: { grandTotal: 4.44, rooms: [{ name: 'First Floor', directBlocks: [{ label: 'Permit', price: 4.44 }], catBlocks: [{ label: 'Living Room', items: [{ label: 'LVP plank', qtyText: '640 sq ft', price: 4.44 }] }] }] } });
  await jmdb.doc(`${j}/proposals/p3`).set({ status: 'draft', version: 3, snapshot: { rooms: [] } });
  let t = await tool('old', 'jobsmetrix_estimate', { query: 'JOB-EST' });
  assert.match(t, /Estimate as it is now: 4 lines/); assert.match(t, /First Floor > Living Room \| LVP plank \| 660 sqft \| Materials/); assert.match(t, /First Floor > Living Room > Closet \| Carpet \| quantity not set/); assert.match(t, /First Floor \| Permit \| 1 ea/);
  assert.match(t, /Signed proposal \(version 2/); assert.match(t, /LVP plank \| 640 sq ft/); assert.match(t, /Permit \| quantity not saved/); assert.doesNotMatch(t, /3\.33|4\.44|77|Old LVP|JOB-EST-T/); assert.match(t, /change orders are NOT included/);
  await jmdb.doc('companies/acme/jobs/est2').set({ jobNumber: 'JOB-OLD', client: 'Old Person', status: 'In Progress' }); await jmdb.doc('companies/acme/jobs/est2/estimateGroups/g').set({ name: 'Bath' });
  await jmdb.doc('companies/acme/jobs/est2/estimateGroups/g/items/a').set(line('Flooring — LVP Labor x 1,150.5 sqft', 1, 'ea', 'Labor')); await jmdb.doc('companies/acme/jobs/est2/estimateGroups/g/items/b').set(line('LVP: 7"x48"x4.5mm/12mil', 660, 'ea', 'Materials'));
  await jmdb.doc('companies/acme/jobs/est2/proposals/p').set({ status: 'pending', version: 1, snapshot: { rooms: [{ name: 'Bath', catBlocks: [{ label: 'x', items: [{ label: 'LVP', price: 9 }] }] }] } });
  const o = await tool('old', 'jobsmetrix_estimate', { query: 'JOB-OLD' }); assert.match(o, /1,150\.5 sq ft \(size is in the line's name; saved as 1 ea\)/); assert.match(o, /12mil \| 660 ea \|/); assert.match(o, /NOT marked approved.*saved no quantities/);
  t = await tool('old', 'jobsmetrix_estimate', { query: 'JOB-EST', find: 'floor, LVP, carpet' }); assert.match(t, /3 of 4 lines match/); assert.doesNotMatch(t, /Permit/);
  for (let i = 0; i < 400; i++) await jmdb.doc(`${g}/items/z${i}`).set(line(`Long tile line number ${i} with plenty of words in it`, 1, 'ea', 'Labor'));
  t = await tool('old', 'jobsmetrix_estimate', { query: 'JOB-EST' }); assert.match(t, /CUT OFF: \d+ more lines/); assert.ok(t.length < 22000);
  assert.match(await tool('nbo@beta.test', 'jobsmetrix_estimate', { query: 'JOB-EST' }), /No job matches/, 'another company sees nothing');
});
test('no company, or a bot outside the work lanes: no JobsMetrix tools', async () => { assert.deepEqual(J.jmToolsFor('life-ceo', null), []); assert.deepEqual(J.jmToolsFor('budget', { companyId: 'acme' }), []); assert.ok(J.jmToolsFor('life-ceo', { companyId: 'acme' }).includes('daymetrix_add_todo')); assert.equal(await L.crewCompany('two'), null); });
test('adding a to-do goes to the right company and person, whatever the bot says', async () => {
  const sent = []; const real = global.fetch; let status = 200, body = { ok: true };
  global.fetch = async (u, o = {}) => { if (String(u).startsWith('http://metadata')) return { ok: true, text: async () => 'PASS\n' }; sent.push({ u, h: o.headers, b: JSON.parse(o.body) }); return { ok: status === 200, status, json: async () => body }; };
  try {
    assert.match(await tool('old', 'daymetrix_add_todo', { text: '  Call the\nsupplier ', due_date: '2026-12-28', companyId: 'beta', email: 'bo@beta.test', assignee: 'bo@beta.test' }), /Added to the Morning Screen: "Call the supplier" \(due 2026-12-28\)/);
    assert.equal(sent[0].b.companyId, 'acme'); assert.equal(sent[0].b.email, 'pat@acme.test'); assert.equal(sent[0].b.assignee, undefined); assert.equal(sent[0].h.Authorization, 'Bearer PASS'); assert.equal(sent[0].b.bot, 'Life CEO');
    await tool('old', 'daymetrix_add_todo', { text: 'call the supplier', due_date: '2026-12-28' }); assert.equal(sent[1].b.id, sent[0].b.id, 'the same to-do twice has the same id');
    await tool('nbo@beta.test', 'daymetrix_add_todo', { text: 'Call the supplier', due_date: '2026-12-28' }); assert.notEqual(sent[2].b.id, sent[0].b.id); assert.equal(sent[2].b.companyId, 'beta');
    for (const bad of [{ text: ' ' }, { text: 'x'.repeat(301) }, { text: 'a', due_date: 'tomorrow' }, { text: 'a', due_date: '2026-13-45' }]) assert.match(await tool('old', 'daymetrix_add_todo', bad), /Nothing was added/);
    assert.equal(sent.length, 3); status = 403; body = { error: 'not on this team' }; await assert.rejects(tool('old', 'daymetrix_add_todo', { text: 'b' }), /not on this team/);
  } finally { global.fetch = real; }
});
test('leaving the company closes Jaxed; the data stays; the admin is never locked out; an outage changes nothing', async () => {
  jmDown = true; assert.equal(await L.sweepLeft(), 0); jmDown = false; assert.equal(await L.sweepLeft(), 0, 'nobody has left yet');
  await jmdb.doc('companies/beta').set({ name: 'Beta', ownerEmail: 'new@beta.test', memberEmails: [] });
  assert.equal(await L.sweepLeft(), 1); assert.equal((await db.doc('members/bo@beta.test').get()).data().status, 'paused'); assert.deepEqual(revoked, ['nbo@beta.test']);
  assert.equal((await A.canRun('nbo@beta.test')).ok, false); assert.equal(await L.crewCompany('nbo@beta.test'), null); assert.equal((await open(jt('jbo', 'bo@beta.test'))).state, 'off');
  assert.equal((await A.canRun('adm')).ok, true); assert.equal((await A.canRun('old')).ok, true);
});
test('moving to a different company does not carry the old Crew along', async () => { await jmdb.doc('companies/acme').set({ name: 'Acme', ownerEmail: 'new@acme.test', memberEmails: [] }); await jmdb.doc('companies/gamma').set({ name: 'Gamma', ownerEmail: 'pat@acme.test', memberEmails: [] }); assert.deepEqual(await open(jt('jpat', 'pat@acme.test')), { state: 'off', why: 'other_company' }); assert.equal(await L.crewCompany('old', true), null); });
