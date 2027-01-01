// ROUTINE_FINISH_V1: every routine sends one finished message. If a run fails it is tried again quietly; after
// three tries one short line says the update will come later, and it keeps trying each hour until the evening.
const FAST = [5, 15], TELL_AT = 3, MAX_TRIES = 12, MIN = 60000;
// Tools that only look things up. After anything else has run, a retry could do it twice, so there is none.
const READS = new Set(['search_memory', 'read_memory', 'routine_list', 'open_file', 'page_read', 'page_list', 'gmail_search', 'gmail_read', 'gmail_read_message', 'gmail_thread', 'calendar_events', 'calendar_list',
  'jobsmetrix_pipeline', 'jobsmetrix_jobs', 'jobsmetrix_job', 'jobsmetrix_estimate', 'jobsmetrix_todos', 'jobsmetrix_schedule', 'jobsmetrix_quick_captures']);
const later = (name) => `Your "${name}" update isn't ready yet. I'll send it as soon as it is.`;
const gaveUp = (name) => `I couldn't finish "${name}" on this run, and part of it may already be done. Ask me about it and I'll check and finish it.`;

// What to do after a failed run. rt: the routine as stored; next: its next regular time; hour: Central hour now.
function afterFailure(rt, { now, next, hour, acted, today }) {
  const tries = (rt.tryDay === today ? rt.tries || 0 : 0) + 1;
  if (acted) return { up: { tries: 0, tryDay: today, nextRunAt: next }, say: 'gaveUp' };
  const stop = tries >= MAX_TRIES || (tries >= TELL_AT && hour >= 20);
  const wait = tries <= FAST.length ? FAST[tries - 1] : 60, at = now + wait * MIN;
  // Say "later" only when another try is really coming.
  const told = rt.tryDay === today && !!rt.told, again = !stop && at < next;
  return { up: { tries: again ? tries : 0, tryDay: today, told: told || tries >= TELL_AT, nextRunAt: again ? at : next }, say: tries === TELL_AT && !told ? (again ? 'later' : 'gaveUp') : stop && told ? 'stopped' : '' };
}
const stopped = (name) => `I couldn't finish "${name}" today. I'll run it again at its next regular time.`;
// Cost of the last few runs, shown in Settings so the user can judge what deeper thinking is worth.
const costs = (rt, cost, at) => ({ lastCost: Math.round(cost * 1e4) / 1e4, costs: [...(Array.isArray(rt.costs) ? rt.costs : []), { at, c: Math.round(cost * 1e4) / 1e4, deep: !!rt.usedDeep }].slice(-10) });
module.exports = { READS, afterFailure, later, gaveUp, stopped, costs, TELL_AT };
