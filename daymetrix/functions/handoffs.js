// HANDOFF_WAKE_V1: a handoff starts the next bot working, with hard limits so bots can't run in circles or run up the bill.
const MAX_HOPS = 2;      // you -> A -> B -> C, then it stops
const MAX_PER_REPLY = 2; // one reply can wake at most two bots
const MAX_PER_DAY = 25;  // per person
function make({ db, chicagoParts }) {
  const today = () => { const p = chicagoParts(Date.now()); return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`; };
  // Returns { wake, hops, trail } or { why } when the note should just wait.
  async function plan(uid, aid, to, ctx, { builder, paused }) {
    const from = ctx.handoff || { hops: 0, trail: [] }, trail = [...from.trail, aid], hops = from.hops + 1;
    if (builder) return { why: 'It ships code, so it starts only when the user messages it.' };
    if (paused) return { why: 'That bot is archived.' };
    if (trail.includes(to)) return { why: 'That bot already worked on this, so it will not start again on its own.' };
    if (hops > MAX_HOPS) return { why: 'This has already been passed along twice.' };
    if ((ctx.woken || 0) >= MAX_PER_REPLY) return { why: 'You already started two bots in this reply.' };
    const ref = db.doc(`users/${uid}/limits/handoffs`), day = today();
    const ok = await db.runTransaction(async (tx) => { const s = await tx.get(ref), d = s.exists ? s.data() : {}, n = d.day === day ? d.n || 0 : 0; if (n >= MAX_PER_DAY) return false; tx.set(ref, { day, n: n + 1 }); return true; });
    if (!ok) return { why: `The limit of ${MAX_PER_DAY} automatic handoffs a day is used up.` };
    ctx.woken = (ctx.woken || 0) + 1; return { wake: true, hops, trail };
  }
  return { plan };
}
module.exports = { make, MAX_HOPS, MAX_PER_REPLY, MAX_PER_DAY };
