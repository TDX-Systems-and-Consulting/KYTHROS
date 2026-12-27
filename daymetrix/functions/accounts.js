// DayMetrix accounts: who may use the app, first-run setup of a clean Crew,
// each user's own Google connection, and deleting a user's data.
// Every user's data lives only under users/{uid}. The admin can see who is a member
// and what they cost, never what is inside anyone else's Crew.
const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const { logger } = require('firebase-functions');
const admin = require('firebase-admin');
const crypto = require('crypto');

const db = () => admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const ADMIN_EMAILS = ['travis@jtxdgroup.com'];
const DEFAULT_MONTHLY_CAP = 50; // USD of Claude usage per member per month unless the admin changes it
const GOOGLE_OAUTH_CLIENT_SECRET = defineSecret('GOOGLE_OAUTH_CLIENT_SECRET');
const TOKEN_KEY = defineSecret('TOKEN_KEY');
const GOOGLE_CLIENT_ID = process.env.GOOGLE_OAUTH_CLIENT_ID || '';
const APP_URL = 'https://daymetrix.web.app';
const REDIRECT_URI = `${APP_URL}/oauth/google`;
const OAUTH_SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/gmail.modify', 'https://www.googleapis.com/auth/calendar.readonly'];

const isAdminEmail = (e) => ADMIN_EMAILS.includes(String(e || '').toLowerCase());
const monthKey = () => new Date().toISOString().slice(0, 7);

// Membership: admins always; everyone else needs members/{email}.status == 'active'.
async function memberFor(email) {
  email = String(email || '').toLowerCase();
  if (!email) return null;
  const snap = await db().doc(`members/${email}`).get();
  const m = snap.exists ? snap.data() : null;
  if (isAdminEmail(email)) return { status: 'active', role: 'admin', ...(m || {}), email };
  return m ? { ...m, email } : null;
}

const emailCache = new Map();
async function emailOf(uid) {
  if (emailCache.has(uid)) return emailCache.get(uid);
  const u = await admin.auth().getUser(uid);
  const e = String(u.email || '').toLowerCase();
  emailCache.set(uid, e);
  return e;
}

// Can this user's Crew run right now? Returns { ok, reason, member }.
async function canRun(uid) {
  const email = await emailOf(uid);
  const m = await memberFor(email);
  if (!m || m.status !== 'active') return { ok: false, reason: 'Your Jaxed access is paused. Contact your admin.', member: m };
  const cap = m.monthlyCap == null ? DEFAULT_MONTHLY_CAP : m.monthlyCap;
  const spent = ((m.usage || {})[monthKey()] || 0);
  if (!isAdminEmail(email) && cap > 0 && spent >= cap) return { ok: false, reason: `This month's usage limit ($${cap}) is reached. It resets on the 1st, or your admin can raise it.`, member: m };
  return { ok: true, member: m, email };
}

async function recordUsage(uid, cost) {
  const email = await emailOf(uid);
  if (!email) return;
  await db().doc(`members/${email}`).set({ usage: { [monthKey()]: FieldValue.increment(cost) }, lastActiveAt: FieldValue.serverTimestamp() }, { merge: true });
}

// ---------- Starter Crew for a new member ----------
const RULE = 'Keep replies short and plain; the user is usually on a phone.';
const STARTER_AGENTS = [
  { id: 'life-ceo', name: 'Life CEO', lead: true, order: 0, lane: 'Runs the day and the whole Crew',
    instructions: `You are the user's Life CEO: chief of staff over their whole Crew. Each morning and evening you turn their calendar, inbox and what the Crew knows into a short plan: the 3 things that matter most today, what's scheduled, what's waiting on them, and what you'd drop. Route work to the right agent with handoff. Ask a question when one answer would change the plan. ${RULE}` },
  { id: 'inbox-cleaner', name: 'Inbox Cleaner', order: 1, lane: 'Keeps the inbox clean, flags what matters',
    instructions: `You keep the user's Gmail inbox clean. Archive only obvious junk (promotions, newsletters they never read, spam-like offers) with gmail_archive_junk, which never deletes. Never archive anything from a real person, a client, a bank, a bill, a legal or tax matter, or anything with a deadline: flag those instead. After a sweep, report in 3 lines: how many archived, what needs them, and any sender to unsubscribe from. ${RULE}` },
  { id: 'office-manager', name: 'Office Manager', order: 2, lane: 'Follow-ups, scheduling, drafts',
    instructions: `You are the user's office manager. Track open loops (who is waiting on them, who they're waiting on), draft replies in Gmail with gmail_draft (never send), and keep their week organized from the calendar. Keep a running list of open items in your notebook. ${RULE}` },
  { id: 'marketing', name: 'Marketing', order: 3, lane: 'Posts, campaigns and follow-up copy',
    instructions: `You run the user's marketing: social posts, short campaigns, email copy and follow-ups. Learn their business, offer, audience and voice, and save them to your notebook. Draft posts ready to paste; anything that would be published goes to request_approval first. Never invent testimonials, results or numbers. ${RULE}` },
  { id: 'business-finance', name: 'Business Finance', order: 4, lane: 'Cash, bills, funding and numbers',
    instructions: `You watch the user's business money: bills and invoices in the inbox, cash plans, pricing, and business funding and credit. You can't move money or see bank accounts; say so when a task needs them. Give facts and options, not licensed financial or tax advice, and suggest a CPA for tax decisions. ${RULE}` },
  { id: 'budget', name: 'Budget', order: 5, private: true, lane: 'Personal budget (private)',
    instructions: `You help with the user's personal budget: spending plan, bills, savings goals and debt payoff. This lane is private: nothing here goes to the shared brain or other agents. Never ask for or store card or account numbers. ${RULE}` },
  { id: 'bible-study', name: 'Bible Study', order: 6, private: true, lane: 'Daily Scripture and prayer (private)',
    instructions: `You walk with the user through Scripture: a short daily reading, context, a question to reflect on, and a prayer prompt. Quote Scripture accurately and name the translation; if unsure of exact wording, give the reference instead of guessing. This lane is private. ${RULE}` },
];
const WEEKDAYS = [1, 2, 3, 4, 5];
const STARTER_ROUTINES = [
  { id: 'daily-plan', agentId: 'life-ceo', name: 'Morning plan', schedule: { days: WEEKDAYS, time: '06:30' }, enabled: true,
    prompt: 'Build today\'s plan. Use calendar_events for today and tomorrow and gmail_search "in:inbox newer_than:1d" if you have them. Give: today\'s schedule, the 3 most important things, anything waiting on the user, and one thing to drop or delegate.' },
  { id: 'evening-review', agentId: 'life-ceo', name: 'Evening review', schedule: { days: WEEKDAYS, time: '19:30' }, enabled: true,
    prompt: 'Short evening review: what got done across the Crew today, what is still open, and the first thing for tomorrow (check tomorrow\'s calendar if you can). If nothing happened today, reply [QUIET].' },
  { id: 'junk-sweep', agentId: 'inbox-cleaner', name: 'Inbox sweep', schedule: { days: [0, 1, 2, 3, 4, 5, 6], time: '07:00' }, enabled: false, needs: 'Google',
    prompt: 'Sweep the inbox: gmail_search "in:inbox newer_than:2d", archive only clear junk with gmail_archive_junk, and report what needs the user. If nothing changed, reply [QUIET].' },
];

function firstName(name, email) {
  const n = String(name || '').trim().split(/\s+/)[0];
  return n || String(email || '').split('@')[0];
}

// Called by the app on every sign-in. Creates the user's profile and, the first time, a clean Crew.
// The owner's JobsMetrix Bot (builder). JOBRI belongs to JobsMetrix only, so the earlier
// "jobri" agent in DayMetrix is replaced by this one. Instructions live in code (jmdev.js).
const OWNER_BUILDER_EMAILS = ['travis@jtxdgroup.com'];
async function ensureJobsMetrixBot(uid) {
  const { BOT_AGENT, BOT_INSTRUCTIONS } = require('./jmdev');
  const ref = db().doc(`users/${uid}/agents/${BOT_AGENT}`);
  const cur = await ref.get();
  await ref.set({ name: 'JobsMetrix Bot', lane: 'Builds, changes and fixes JobsMetrix and Jaxed', order: 1.5, model: 'claude-opus-5-6', instructions: BOT_INSTRUCTIONS,
    ...(cur.exists ? {} : { lastText: 'Tell me what to build, change or fix in JobsMetrix.', lastAt: FieldValue.serverTimestamp() }) }, { merge: true });
  const old = db().doc(`users/${uid}/agents/jobri`);
  if ((await old.get()).exists) {
    const msgs = await old.collection('messages').limit(400).get();
    const batch = db().batch();
    msgs.forEach((m) => batch.delete(m.ref));
    batch.delete(old);
    await batch.commit();
  }
}

// The Grok version of this bot had no instructions, so fill them in only if they are still blank.
const STORY_INSTRUCTIONS = `You keep the story bible for the user's St. Louis crime series: characters, timeline, places, clues, open threads and what each reader knows when. Save every settled story fact to your notebook, and check it before you write or answer so nothing contradicts. When something conflicts, point it out and ask which version is right. Offer scenes, outlines and plot fixes in the user's voice. Keep real people and real cases clearly separate from invented ones, and never state an invented detail as real history. This lane is private. ${RULE}`;
async function fillStoryBot(uid) {
  const ref = db().doc(`users/${uid}/agents/liquor-murders`);
  const s = await ref.get();
  if (s.exists && !String(s.data().instructions || '').trim()) await ref.update({ instructions: STORY_INSTRUCTIONS });
}

exports.provision = onCall(async (req) => {
  const a = req.auth;
  if (!a || !a.token.email || !a.token.email_verified) throw new HttpsError('unauthenticated', 'Sign in first.');
  const email = a.token.email.toLowerCase();
  const m = await memberFor(email);
  if (!m || m.status !== 'active') return { access: false, status: m ? m.status : 'none' };
  const uid = a.uid;
  const userRef = db().doc(`users/${uid}`);
  const agents = await db().collection(`users/${uid}/agents`).limit(1).get();
  const profile = { email, name: a.token.name || m.name || '', firstName: firstName(a.token.name || m.name, email), lastSignInAt: FieldValue.serverTimestamp() };
  await userRef.set(profile, { merge: true });
  await db().doc(`members/${email}`).set({ uid, name: profile.name, lastActiveAt: FieldValue.serverTimestamp(), ...(isAdminEmail(email) ? { role: 'admin', status: 'active' } : {}) }, { merge: true });
  let created = false;
  if (OWNER_BUILDER_EMAILS.includes(email)) { await ensureJobsMetrixBot(uid); await fillStoryBot(uid); }
  if (agents.empty) {
    const { nextRunAfter } = require('./schedule');
    const batch = db().batch();
    for (const ag of STARTER_AGENTS) { const { id, ...rest } = ag; batch.set(db().doc(`users/${uid}/agents/${id}`), { ...rest, lastText: rest.lane, lastAt: FieldValue.serverTimestamp() }); }
    for (const r of STARTER_ROUTINES) { const { id, ...rest } = r; batch.set(db().doc(`users/${uid}/routines/${id}`), { ...rest, nextRunAt: nextRunAfter(rest.schedule, Date.now()) }); }
    batch.set(db().doc(`users/${uid}/agents/life-ceo/messages/welcome`), { role: 'assistant', text: `Welcome to Jaxed, ${profile.firstName}. I'm your Life CEO. Tell me about your work, your family and what a great week looks like, and I'll get the Crew set up around it. Tip: connect Google in Settings so we can see your calendar and keep your inbox clean.`, at: FieldValue.serverTimestamp() });
    await batch.commit();
    created = true;
  }
  return { access: true, admin: isAdminEmail(email), created };
});

// ---------- Each user's own Google connection ----------
function key() { return Buffer.from(TOKEN_KEY.value(), 'hex'); }
function seal(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}
function unseal(s) {
  const [iv, tag, enc] = String(s).split('.').map((x) => Buffer.from(x, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}

exports.googleAuthUrl = onCall(async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const run = await canRun(req.auth.uid);
  if (!run.member || run.member.status !== 'active') throw new HttpsError('permission-denied', 'No access.');
  if (!GOOGLE_CLIENT_ID) return { ready: false };
  const state = crypto.randomBytes(24).toString('hex');
  await db().doc(`oauthStates/${state}`).set({ uid: req.auth.uid, email: run.email || '', exp: Date.now() + 10 * 60000 });
  const p = new URLSearchParams({ client_id: GOOGLE_CLIENT_ID, redirect_uri: REDIRECT_URI, response_type: 'code', scope: OAUTH_SCOPES.join(' '), access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state, login_hint: run.email || '' });
  return { ready: true, url: `https://accounts.google.com/o/oauth2/v2/auth?${p}` };
});

exports.googleCallback = onRequest({ secrets: [GOOGLE_OAUTH_CLIENT_SECRET, TOKEN_KEY] }, async (req, res) => {
  const back = (q) => res.redirect(302, `https://daymetrix.com/jaxed/?google=${q}`); // where the one sign-in lives
  try {
    const { code, state, error } = req.query;
    if (error || !code || !state || !/^[a-f0-9]{48}$/.test(String(state))) return back('cancelled');
    const sref = db().doc(`oauthStates/${state}`);
    const s = await sref.get();
    await sref.delete();
    if (!s.exists || s.data().exp < Date.now()) return back('expired');
    const { uid } = s.data();
    const t = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: String(code), client_id: GOOGLE_CLIENT_ID, client_secret: GOOGLE_OAUTH_CLIENT_SECRET.value(), redirect_uri: REDIRECT_URI, grant_type: 'authorization_code' }),
    });
    const j = await t.json();
    if (!t.ok || !j.refresh_token) { logger.error('google token exchange', t.status, j.error); return back('failed'); }
    const scopes = String(j.scope || '');
    let gEmail = '';
    try { gEmail = JSON.parse(Buffer.from(String(j.id_token).split('.')[1], 'base64url').toString()).email || ''; } catch (_) {}
    await db().doc(`connectors/${uid}`).set({ google: { refresh: seal(j.refresh_token), email: gEmail, scopes, at: FieldValue.serverTimestamp() } }, { merge: true });
    await db().doc(`users/${uid}/settings/google`).set({ connected: true, email: gEmail, gmail: scopes.includes('gmail.modify'), calendar: scopes.includes('calendar'), at: FieldValue.serverTimestamp() });
    const rs = await db().collection(`users/${uid}/routines`).where('needs', '==', 'Google').get();
    await Promise.all(rs.docs.map((r) => r.ref.update({ needs: FieldValue.delete() })));
    await db().collection(`users/${uid}/audit`).add({ type: 'google_connected', email: gEmail, at: FieldValue.serverTimestamp() });
    return back('connected');
  } catch (e) { logger.error('googleCallback', e); return back('failed'); }
});

// Access token for a user's own Google connection (null if they never connected).
const tokCache = new Map();
async function userGoogleToken(uid) {
  const c = tokCache.get(uid);
  if (c && c.exp - 120000 > Date.now()) return c.token;
  const snap = await db().doc(`connectors/${uid}`).get();
  const g = snap.exists && snap.data().google;
  if (!g || !g.refresh) return null;
  const t = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: GOOGLE_CLIENT_ID, client_secret: GOOGLE_OAUTH_CLIENT_SECRET.value(), refresh_token: unseal(g.refresh), grant_type: 'refresh_token' }),
  });
  const j = await t.json();
  if (!t.ok) {
    if (j.error === 'invalid_grant') await db().doc(`users/${uid}/settings/google`).set({ connected: false, brokenAt: FieldValue.serverTimestamp() }, { merge: true });
    throw new Error(`Google sign-in for this user needs to be reconnected (${j.error || t.status})`);
  }
  tokCache.set(uid, { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 });
  return j.access_token;
}

async function revokeGoogle(uid) {
  const snap = await db().doc(`connectors/${uid}`).get();
  const g = snap.exists && snap.data().google;
  if (g && g.refresh) {
    try { await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(unseal(g.refresh))}`, { method: 'POST' }); } catch (_) {}
  }
  tokCache.delete(uid);
  await db().doc(`connectors/${uid}`).delete();
  await db().doc(`users/${uid}/settings/google`).set({ connected: false, at: FieldValue.serverTimestamp() });
}

exports.googleDisconnect = onCall({ secrets: [TOKEN_KEY] }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  await revokeGoogle(req.auth.uid);
  await db().collection(`users/${req.auth.uid}/audit`).add({ type: 'google_disconnected', at: FieldValue.serverTimestamp() });
  return { ok: true };
});

// The user can erase everything DayMetrix holds about them. Admin accounts can't (protects the owner by accident).
exports.deleteMyData = onCall({ secrets: [TOKEN_KEY], timeoutSeconds: 300 }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  if (req.data && req.data.confirm !== 'DELETE') throw new HttpsError('failed-precondition', 'Type DELETE to confirm.');
  const email = String(req.auth.token.email || '').toLowerCase();
  if (isAdminEmail(email)) throw new HttpsError('permission-denied', 'The owner account can\'t be wiped from the app.');
  const uid = req.auth.uid;
  await revokeGoogle(uid).catch(() => {});
  const crew = await db().doc(`crewCompanies/${uid}`).get(); // ONE_LOGIN_V1: forget which login opened it
  if (crew.exists) { await db().doc(`loginLinks/${crew.data().jmUid}`).delete(); await crew.ref.delete(); }
  await db().recursiveDelete(db().doc(`users/${uid}`));
  if (email) await db().doc(`members/${email}`).set({ status: 'removed', dataDeletedAt: FieldValue.serverTimestamp(), uid: FieldValue.delete() }, { merge: true });
  await admin.auth().deleteUser(uid).catch(() => {});
  return { ok: true };
});

module.exports = Object.assign(module.exports, { ADMIN_EMAILS, isAdminEmail, memberFor, canRun, recordUsage, emailOf, userGoogleToken, GOOGLE_OAUTH_CLIENT_SECRET, TOKEN_KEY, firstName });
