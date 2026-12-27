// ONE_LOGIN_V1 (Travis 12/27/26): one sign-in for DayMetrix, JobsMetrix and Jaxed.
// People sign in once, with their JobsMetrix Google login. This checks that sign-in and
// opens their own Jaxed account with a Firebase custom token, so every bot, chat, note,
// page and photo stays exactly where it is, behind the same rules.
// Each Jaxed account is tied to one JobsMetrix company. The company is always looked up
// here from the person's JobsMetrix email; the browser never gets to name one.
//   loginLinks/{JobsMetrix uid} -> { uid, email, companyId }   which Jaxed account a login opens
//   crewCompanies/{Jaxed uid}   -> { companyId, jmUid, jmEmail, name }   which company a Crew works for
// Both are server-only in firestore.rules.
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { logger } = require('firebase-functions');
const admin = require('firebase-admin');
const { isAdminEmail, memberFor, emailOf } = require('./accounts');

const JM_PROJECT = 'kytrac-72d91';
// Signs the hand-off. The server may already sign as this account (see google.js), so no key is stored.
const SIGNER = 'dm-google@daymetrix.iam.gserviceaccount.com';
const db = () => admin.firestore();
const FieldValue = admin.firestore.FieldValue;
const namedApp = (name, opts) => admin.apps.find((a) => a && a.name === name) || admin.initializeApp(opts, name);
const jm = () => namedApp('jobsmetrix', { projectId: JM_PROJECT });
const signer = () => namedApp('signer', { projectId: 'daymetrix', serviceAccountId: SIGNER });
const low = (s) => String(s || '').trim().toLowerCase();
const deny = (msg, why) => new HttpsError('permission-denied', msg, { why });

// A real JobsMetrix team sign-in: a verified email, and not one of Hipshot's public password accounts.
async function checkJmToken(token) {
  let t;
  try { t = await jm().auth().verifyIdToken(String(token || '')); }
  catch (_) { throw new HttpsError('unauthenticated', 'Your sign-in ran out. Sign in again.'); }
  const how = t.firebase && t.firebase.sign_in_provider;
  if (!t.email || t.email_verified !== true || !how || how === 'password') throw deny('Sign in with Google to open Jaxed.', 'not_google');
  return { jmUid: t.uid, email: low(t.email), name: t.name || '' };
}

// Which company does this email belong to right now, and as what? Read live, so leaving a team takes effect.
async function companyFor(email) {
  const cos = jm().firestore().collection('companies');
  const own = await cos.where('ownerEmail', '==', email).limit(1).get();
  if (!own.empty) return { companyId: own.docs[0].id, name: own.docs[0].data().name || '', role: 'Owner' };
  const mem = await cos.where('memberEmails', 'array-contains', email).limit(1).get();
  if (mem.empty) return null;
  const id = mem.docs[0].id, team = await cos.doc(id).collection('settings').doc('team').get();
  const m = team.exists && (team.data().members || {})[email.replace(/\./g, '_')];
  return m ? { companyId: id, name: mem.docs[0].data().name || '', role: m.role || 'Field Technician' } : null;
}

// Version 1 is for company owners (the admin's own account is always allowed).
const mayUse = (co, dmEmail) => !!co && (co.role === 'Owner' || isAdminEmail(dmEmail));

async function saveLink(who, uid, dmEmail, co) {
  const link = db().doc(`loginLinks/${who.jmUid}`), crew = db().doc(`crewCompanies/${uid}`);
  await db().runTransaction(async (tx) => {
    const [l, c] = [await tx.get(link), await tx.get(crew)];
    if (l.exists && l.data().uid !== uid) throw deny('This login already opens a different Jaxed account.', 'taken');
    if (c.exists && c.data().jmUid !== who.jmUid) throw deny('That Jaxed account is already connected to a different JobsMetrix login.', 'taken');
    tx.set(link, { uid, email: who.email, companyId: co.companyId, at: FieldValue.serverTimestamp() });
    tx.set(crew, { companyId: co.companyId, name: co.name, jmUid: who.jmUid, jmEmail: who.email, at: FieldValue.serverTimestamp() });
  });
  await db().collection(`users/${uid}/audit`).add({ type: 'login_connected', jobsmetrix: who.email, at: FieldValue.serverTimestamp() });
}

// The Jaxed account for someone whose access was turned on under their JobsMetrix email.
async function accountFor(who) {
  try {
    const u = await admin.auth().getUserByEmail(who.email);
    if (!u.emailVerified) await admin.auth().updateUser(u.uid, { emailVerified: true }); // proven by the Google sign-in above
    return u.uid;
  } catch (e) {
    if (e.code !== 'auth/user-not-found') throw e;
    return (await admin.auth().createUser({ email: who.email, emailVerified: true, displayName: who.name || undefined })).uid;
  }
}

// { token, check } -> { state: 'open', jaxed } | { state: 'connect' } | { state: 'off' }
exports.openJaxed = onCall(async (req) => {
  const who = await checkJmToken(req.data && req.data.token);
  const co = await companyFor(who.email);
  const link = await db().doc(`loginLinks/${who.jmUid}`).get();
  // A Jaxed session already open in this browser that is connected to somebody else's login must close.
  const mine = req.auth && await db().doc(`crewCompanies/${req.auth.uid}`).get();
  if (mine && mine.exists && mine.data().jmUid !== who.jmUid) return { state: 'off', notYours: true };
  let uid = link.exists ? link.data().uid : null, dmEmail = uid ? await emailOf(uid) : who.email;
  const m = await memberFor(dmEmail), on = !!m && m.status === 'active' && mayUse(co, dmEmail);
  if (!on) {
    const here = req.auth && req.auth.token.email_verified === true ? low(req.auth.token.email) : '';
    if (!uid && co && mayUse(co, here)) return { state: 'connect' }; // may already have Jaxed under another email
    return { state: 'off', why: !co ? 'no_company' : m && m.status !== 'active' ? 'paused' : 'not_on' };
  }
  if (uid && link.data().companyId !== co.companyId) return { state: 'off', why: 'other_company' };
  if (req.data.check) return { state: 'open' };
  if (!uid) { uid = await accountFor(who); await saveLink(who, uid, dmEmail, co); }
  return { state: 'open', jaxed: await signer().auth().createCustomToken(uid), uid, email: dmEmail };
});

// The one-time connect: signed in to BOTH accounts in this browser, and the person tapped Connect.
exports.connectJaxed = onCall(async (req) => {
  const a = req.auth, who = await checkJmToken(req.data && req.data.token);
  if (!a || !a.token.email || a.token.email_verified !== true) throw new HttpsError('unauthenticated', 'Sign in to your Jaxed account first.');
  const dmEmail = low(a.token.email), m = await memberFor(dmEmail), co = await companyFor(who.email);
  if (!m || m.status !== 'active') throw deny('That Google account doesn\'t have Jaxed access.', 'not_on');
  if (!mayUse(co, dmEmail)) throw deny('Jaxed is for company owners right now.', 'not_owner');
  await saveLink(who, a.uid, dmEmail, co);
  return { ok: true, company: co.name };
});

// ---------- used by the bots ----------
// The company a Crew works for, re-checked against JobsMetrix every few minutes. null = none (or no longer).
const seen = new Map();
async function crewCompany(uid, fresh) {
  const c = seen.get(uid);
  if (!fresh && c && c.until > Date.now()) return c.co;
  const s = await db().doc(`crewCompanies/${uid}`).get();
  let co = null;
  if (s.exists) {
    const d = s.data(), now = await companyFor(d.jmEmail);
    if (now && now.companyId === d.companyId && mayUse(now, await emailOf(uid))) co = { companyId: d.companyId, name: now.name, jmEmail: d.jmEmail };
  }
  seen.set(uid, { co, until: Date.now() + 5 * 60000 });
  return co;
}
// Someone who came in through JobsMetrix and has left that company loses Jaxed: pausing the
// membership makes the database rules refuse them at once. The admin's own account is never paused.
async function endIfLeft(uid) {
  const s = await db().doc(`crewCompanies/${uid}`).get();
  if (!s.exists) return false;
  const email = await emailOf(uid);
  if (isAdminEmail(email) || await crewCompany(uid, true)) return false;
  const ref = db().doc(`members/${email}`), m = await ref.get();
  if (!m.exists || m.data().status !== 'active') return false;
  await ref.set({ status: 'paused', note: 'Left the JobsMetrix company' }, { merge: true });
  await admin.auth().revokeRefreshTokens(uid).catch((e) => logger.error('revoke', e.message));
  return true;
}
async function sweepLeft() {
  const all = await db().collection('crewCompanies').get(); let n = 0;
  for (const d of all.docs) { try { if (await endIfLeft(d.id)) n++; } catch (e) { logger.error('left-company check', e.message); } } // JobsMetrix unreachable: change nothing
  return n;
}
module.exports = Object.assign(module.exports, { crewCompany, sweepLeft, jm, companyFor });
