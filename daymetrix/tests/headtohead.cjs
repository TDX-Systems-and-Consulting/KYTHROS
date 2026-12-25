// Head-to-head: runs the REAL bot server and the REAL Claude API on the same requests you would give another
// bot app, for a made-up contractor (no real person's data). Writes headtohead.json. Deploys nothing.
//   ANTHROPIC_API_KEY=... node headtohead.cjs
const Module = require('node:module'), path = require('node:path'), fs = require('node:fs');
const { make, FieldValue } = require('./fake-firestore.cjs');
const db = make(), firestore = () => db; firestore.FieldValue = FieldValue;
const admin = { initializeApp() {}, firestore, auth: () => ({ getUser: async () => ({ email: 'travis@jtxdgroup.com', displayName: 'Sam Porter' }), getUserByEmail: async () => ({ uid: 't' }) }), messaging: () => ({}) };
const secrets = { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY, BUFFER_API_KEY: 'unset' };
const fakes = { 'firebase-admin': admin, 'firebase-functions': { logger: { error: console.error, info() {}, warn() {} } }, 'firebase-functions/params': { defineSecret: (n) => ({ value: () => secrets[n] || 'unset' }) }, 'firebase-functions/v2/firestore': { onDocumentCreated: (o, f) => f, onDocumentUpdated: (o, f) => f }, 'firebase-functions/v2/scheduler': { onSchedule: (o, f) => f }, 'firebase-functions/v2/https': { onCall: (a, b) => b || a, onRequest: (a, b) => b || a, HttpsError: Error } };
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
  const pick = process.env.ONLY ? process.env.ONLY.split(',') : null, out = [];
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
  fs.writeFileSync('headtohead.json', JSON.stringify(out, null, 1));
})();
