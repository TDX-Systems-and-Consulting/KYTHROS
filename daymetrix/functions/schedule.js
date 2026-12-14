// Central-time scheduling helpers shared by routines and account setup.
// Next run time for {days:[0-6 Sun..Sat], time:'HH:MM'} or {monthDay:N, time:'HH:MM'} in Central time.
function chicagoParts(ms) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23', weekday: 'short' });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, hh: +p.hour, mm: +p.minute };
}
function chicagoToUtc(y, m, d, hh, mm) {
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 2; i++) {
    const p = chicagoParts(guess);
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm);
    guess += Date.UTC(y, m - 1, d, hh, mm) - asUtc;
  }
  return guess;
}
function nextRunAfter(schedule, after) {
  const [hh, mm] = String(schedule.time || '07:00').split(':').map(Number);
  const start = chicagoParts(after);
  for (let i = 0; i < 400; i++) {
    const day = new Date(Date.UTC(start.y, start.m - 1, start.d + i));
    const y = day.getUTCFullYear(), m = day.getUTCMonth() + 1, d = day.getUTCDate(), dow = day.getUTCDay();
    const ok = schedule.monthDay ? d === schedule.monthDay : (schedule.days || [0, 1, 2, 3, 4, 5, 6]).includes(dow);
    if (!ok) continue;
    const t = chicagoToUtc(y, m, d, hh, mm);
    if (t > after + 60000) return t;
  }
  return after + 864e5;
}
module.exports = { chicagoParts, chicagoToUtc, nextRunAfter };
