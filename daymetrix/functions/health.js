// HEALTH_V1: plain-English errors, retries for a busy Claude API, and a warning before API credits run out.
// Anthropic has no "how much is left" call for a normal key, so the owner enters the balance once
// (users/{owner}/settings/credits) and the server counts down what Jaxed spends from there.
const OUT = /credit balance is too low|insufficient.*credit|billing/i;
const isOutOfCredits = (e) => !!e && [400, 402, 403].includes(e.status) && OUT.test(String(e.message));

function plainError(e) {
  const s = e && e.status;
  if (isOutOfCredits(e)) return 'I can\'t answer because the Claude API credits have run out. Add credits at console.anthropic.com under Billing, then send your message again.';
  if (s === 401) return 'I can\'t answer because Claude didn\'t accept the app\'s API key. The key needs to be replaced.';
  if (s === 429 || s === 529 || s >= 500) return 'Claude is too busy right now. I tried a few times. Send that again in a few minutes.';
  if (e && e.network) return 'I couldn\'t reach Claude just now. Send that again in a minute.';
  return `Something went wrong on my end: ${String((e && e.message) || e).slice(0, 200)}`;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function withRetry(fn) {
  const step = Number(process.env.DM_RETRY_MS || 2000);
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (i >= 2 || !(e.network || e.status === 429 || e.status >= 500)) throw e;
      await wait(Math.min(Math.max(step * 4 ** i, (e.retryAfter || 0) * (step / 2)), 30000));
    }
  }
}

const LEVELS = [15, 5];
const left = (c) => (Number(c.balance) || 0) - (Number(c.spent) || 0);
const nextMonth = (day) => { const [y, m, d] = day.split('-').map(Number); const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10); };

// ref: the owner's settings/credits doc. tell(text): posts to Life CEO and sends a push.
async function noteSpend({ ref, FieldValue, cost, tell }) {
  const s = await ref.get(); if (!s.exists) return;
  const c = s.data(); const now = left(c) - cost;
  const up = { spent: FieldValue.increment(cost), ...(c.out ? { out: false } : {}) };
  let msg = '';
  if (c.balance != null) {
    const hit = LEVELS.filter((x) => now <= x).pop();
    if (hit != null && (c.warnedAt == null || hit < c.warnedAt)) { up.warnedAt = hit; msg = `Heads up: about $${Math.max(0, now).toFixed(2)} of Claude API credit is left by my count. The whole Crew stops when it hits zero. Add credits or turn on auto-reload at console.anthropic.com under Billing.`; }
  }
  await ref.update(up);
  if (msg) await tell(msg);
}
async function noteOut({ ref, tell }) {
  const s = await ref.get();
  if (s.exists && s.data().out) return;
  await ref.set({ out: true }, { merge: true });
  await tell('The Claude API credits have run out, so the Crew can\'t answer and routines are not running. Add credits at console.anthropic.com under Billing. Everything picks back up on its own after that.');
}
// A monthly credit (like a plan's API credit) starts over on its renewal day.
async function renew({ ref, today }) {
  const s = await ref.get(); if (!s.exists) return false;
  const c = s.data();
  if (!(c.renewAmount > 0) || !/^\d{4}-\d\d-\d\d$/.test(c.renewsOn || '') || today <= c.renewsOn) return false;
  let next = c.renewsOn; while (next < today) next = nextMonth(next);
  await ref.update({ balance: c.renewAmount, spent: 0, warnedAt: null, renewsOn: next });
  return true;
}
module.exports = { isOutOfCredits, plainError, withRetry, noteSpend, noteOut, renew, left };
