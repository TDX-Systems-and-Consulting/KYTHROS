// APPROVALS_V2: cards that do what they say once the user taps Approve.
// A bot can only write a card. What will happen is stored on the card by the server (payload) and the
// app can't change it; the user can only change status. One tap = at most one send:
//   pending -> approved (user) -> sending (server claims it) -> done | failed | unsure
//   failed  = it definitely did not go out; the user may try again.
//   unsure  = the connection dropped mid-send; never retried automatically, the user is told to check.
const KINDS = ['email', 'post', 'code', 'code_undo'];
const clip = (s, n) => String(s == null ? '' : s).slice(0, n);

function make({ db, FieldValue, audit, notify, logger, emailOf, isAdminEmail, canRun, gmailSend, createPost, applyCode, applyUndo }) {
  async function create(uid, aid, agent, card) {
    const ref = await db.collection(`users/${uid}/approvals`).add({ agent: aid, agentName: agent.name, kind: card.kind || 'manual', action: clip(card.action, 200), details: clip(card.details, 100000), ...(card.payload ? { payload: card.payload } : {}), status: 'pending', at: FieldValue.serverTimestamp() });
    await audit(uid, { agent: aid, type: 'approval_requested', kind: card.kind || 'manual', approval: ref.id, action: clip(card.action, 200) });
    return ref.id;
  }

  async function say(uid, aid, text, error) {
    const agent = db.doc(`users/${uid}/agents/${aid}`);
    const a = await agent.get(); if (!a.exists) return;
    await agent.collection('messages').add({ role: 'assistant', text, system: true, ...(error ? { error: true } : {}), at: FieldValue.serverTimestamp() });
    await agent.update({ lastText: clip(text, 160), lastAt: FieldValue.serverTimestamp(), unread: FieldValue.increment(1) });
    if (error) await notify(uid, a.data().name, text);
  }

  async function execute(uid, p) {
    const x = p.payload || {};
    // These act as the owner (his mailbox, his Buffer, his code), so only the owner's cards may run.
    const email = await emailOf(uid);
    if (!isAdminEmail(email)) throw new Error('sending is not turned on for this account');
    const ok = await canRun(uid); if (!ok.ok) throw new Error(ok.reason);
    if (p.kind === 'email') { await gmailSend(x, { uid, email }); return `✓ Sent to ${x.to}${x.cc ? ` (cc ${x.cc})` : ''}: "${x.subject}"`; }
    if (p.kind === 'post') { await createPost(x); return `✓ ${x.dueAt ? 'Scheduled' : 'Added to your Buffer queue'}: ${x.where}${x.when ? `, ${x.when}` : ''}. You can see or change it in Buffer.`; }
    if (p.kind === 'code') return applyCode(x);
    if (p.kind === 'code_undo') return applyUndo(x);
    throw new Error('unknown kind of card');
  }

  // Runs when a card changes. Safe to run twice: only the run that moves approved -> sending acts.
  async function onChange(uid, id, before, after) {
    if (!before || !after || before.status === after.status) return;
    const ref = db.doc(`users/${uid}/approvals/${id}`);
    if (after.status === 'denied') {
      await audit(uid, { agent: after.agent, type: 'approval_denied', approval: id });
      if (before.status === 'pending') await say(uid, after.agent, `✕ You said no, so I won't: ${after.action}`);
      return;
    }
    if (after.status !== 'approved') return;
    const auto = KINDS.includes(after.kind);
    const mine = await db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists || s.data().status !== 'approved') return null;
      tx.update(ref, { status: auto ? 'sending' : 'done', startedAt: Date.now(), error: null });
      return s.data();
    });
    if (!mine) return;
    await audit(uid, { agent: mine.agent, type: 'approval_approved', approval: id, kind: mine.kind || 'manual' });
    if (!auto) { await say(uid, mine.agent, `✓ You OK'd: ${mine.action}. This one is yours to do by hand; I can't do it from here.`); return; }
    let result;
    try { result = await execute(uid, mine); }
    catch (e) {
      const status = e.unsure ? 'unsure' : 'failed';
      const why = clip(e.message || e, 300);
      logger.error('approval action', status, mine.kind, why);
      await ref.update({ status, error: why, finishedAt: Date.now() });
      await audit(uid, { agent: mine.agent, type: `approval_${status}`, approval: id, error: why });
      await say(uid, mine.agent, e.unsure
        ? `⚠ I lost the connection partway through "${mine.action}", so I can't tell if it went out. Check ${where(mine.kind)} before trying again.`
        : `⚠ "${mine.action}" did not go out: ${why}. The card is still there if you want to try again.`, true);
      return;
    }
    await ref.update({ status: 'done', result: clip(result, 500), finishedAt: Date.now() });
    await audit(uid, { agent: mine.agent, type: 'approval_done', approval: id, kind: mine.kind, result: clip(result, 300) });
    await say(uid, mine.agent, result);
  }
  const where = (k) => (k === 'email' ? 'your Gmail Sent folder' : k === 'post' ? 'Buffer' : 'the recent changes');

  // A card can't hang: if the server died mid-send, or never started, say so.
  async function sweep(uid, now = Date.now()) {
    const col = db.collection(`users/${uid}/approvals`);
    for (const d of (await col.where('status', '==', 'sending').get()).docs) {
      const p = d.data(); if (!(p.startedAt < now - 10 * 60000)) continue;
      await d.ref.update({ status: 'unsure', error: 'Stopped partway through' });
      await say(uid, p.agent, `⚠ "${p.action}" stopped partway, so I can't tell if it went out. Check ${where(p.kind)} before trying again.`, true);
    }
    for (const d of (await col.where('status', '==', 'approved').get()).docs) {
      const p = d.data(); if (!KINDS.includes(p.kind)) continue;
      const t = p.decidedAt && p.decidedAt.toMillis ? p.decidedAt.toMillis() : Number(p.decidedAt) || 0;
      if (t > now - 10 * 60000) continue;
      const got = await db.runTransaction(async (tx) => { const s = await tx.get(d.ref); if (s.data().status !== 'approved') return false; tx.update(d.ref, { status: 'failed', error: 'It never started' }); return true; });
      if (got) await say(uid, p.agent, `⚠ "${p.action}" never started, so nothing went out. Open the card to try again.`, true);
    }
  }
  return { create, onChange, sweep };
}
module.exports = { make, KINDS };
