// PAGES_V1: draws the pages the Crew builds. A page is a list of blocks (data, never code),
// every tap saves to the user's account, and open copies on other devices update live.
// Needs from bots/index.html: $, esc, db, uid, chiParts, sheet, toast, when.
(function () {
  const css = `
  .pg{position:fixed;inset:0;background:var(--bg);z-index:7;overflow-y:auto;padding:calc(env(safe-area-inset-top) + 8px) 16px calc(40px + env(safe-area-inset-bottom))}
  .pg .in{max-width:640px;margin:0 auto}
  .pgTop{display:flex;align-items:center;gap:8px;margin-bottom:10px}.pgTop h2{flex:1;min-width:0;margin:0;font-size:21px;overflow-wrap:anywhere}
  .pgTop button{min-width:44px;min-height:44px}
  .pgB{background:var(--panel);border-radius:16px;padding:16px;margin-bottom:12px}
  .pgB h3{margin:0 0 10px;font-size:15px;font-weight:600;color:#c9c9c9;overflow-wrap:anywhere}
  .pgCount{display:flex;align-items:center;justify-content:space-between;gap:12px}
  .pgCount button{width:68px;height:68px;border-radius:50%;font-size:32px;background:#2c2c2c;flex:none;touch-action:manipulation}
  .pgCount button.plus{background:var(--accent);color:#fff}
  .pgNum{text-align:center;min-width:0}.pgNum b{display:block;font-size:52px;line-height:1.05;font-variant-numeric:tabular-nums}.pgNum span{color:var(--muted);font-size:14px}
  .pgBar{height:8px;border-radius:4px;background:#2c2c2c;margin-top:14px;overflow:hidden}.pgBar i{display:block;height:100%;background:var(--accent);border-radius:4px}.pgBar.met i{background:var(--ok)}
  .pgChart{display:flex;align-items:flex-end;gap:3px;height:92px;margin-top:16px}
  .pgChart div{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:3px;font-size:11px;color:var(--muted);min-width:0}
  .pgChart i{display:block;width:100%;max-width:26px;background:#4b5563;border-radius:3px 3px 0 0;min-height:2px}.pgChart .today i{background:var(--accent)}.pgChart .today{color:var(--text)}
  .pgSum{color:var(--muted);font-size:13px;margin-top:8px}
  .pgChk{display:flex;gap:12px;align-items:flex-start;padding:11px 0;border-top:1px solid var(--line);cursor:pointer}.pgChk input{width:22px;height:22px;margin:0;flex:none;accent-color:var(--accent)}.pgChk.on span{color:var(--muted);text-decoration:line-through}
  .pgF{display:grid;gap:10px}.pgF label{font-size:13px;color:var(--muted);display:grid;gap:4px}
  .pgF input,.pgF select{background:#2c2c2c;color:var(--text);border:0;border-radius:10px;padding:11px 12px;font:inherit;font-size:16px;width:100%;min-width:0}
  .pgRow{display:flex;gap:10px;justify-content:space-between;align-items:flex-start;padding:10px 0;border-top:1px solid var(--line);font-size:15px}.pgRow small{color:var(--muted);display:block}.pgRow button{min-width:36px;min-height:36px;color:var(--muted)}
  .pgNote{white-space:pre-wrap;overflow-wrap:anywhere}
  .pgOpen{align-self:flex-start;border:1px solid var(--accent);color:var(--text);border-radius:14px;padding:10px 14px;font-weight:600;text-align:left;max-width:86%}`;
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));
  const root = Object.assign(document.createElement('div'), { className: 'pg hidden', id: 'page' });
  root.innerHTML = '<div class="in" id="pageIn"></div>';
  document.body.appendChild(root);

  const FV = firebase.firestore.FieldValue, pad = (n) => String(n).padStart(2, '0');
  const today = () => { const p = chiParts(Date.now()); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; };
  const back = (day, n) => { const [y, m, d] = day.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10); };
  const wd = (day) => 'SMTWTFS'[new Date(day + 'T12:00:00Z').getUTCDay()];
  const nice = (day) => new Date(day + 'T12:00:00Z').toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const fmt = (n) => (+n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
  let unsubs = [], timer = null, S = null;

  function close() { unsubs.forEach((u) => u()); unsubs = []; clearInterval(timer); S = null; root.classList.add('hidden'); }
  const oops = (e) => toast(`That didn't save: ${e.message}`);
  const dayRef = (id) => db.doc(`users/${uid}/pages/${S.pid}/days/${id}`);
  const cnt = (day, b) => ((((S.days[day] || {}).counts) || {})[b.id]) || 0;

  function drawCounter(b, el) {
    const t = today(), total = b.period === 'total', n = cnt(total ? 'all' : t, b);
    let h = `<h3>${esc(b.label)}</h3><div class="pgCount"><button class="minus" aria-label="Take away ${fmt(b.step)}">−</button>
      <div class="pgNum" aria-live="polite"><b>${fmt(n)}</b><span>${b.goal ? `of ${fmt(b.goal)}${total ? '' : ' today'}` : total ? 'total' : 'today'}</span></div><button class="plus" aria-label="Add ${fmt(b.step)}">+</button></div>`;
    if (b.goal) h += `<div class="pgBar${n >= b.goal ? ' met' : ''}"><i style="width:${Math.min(100, (n / b.goal) * 100)}%"></i></div>`;
    if (!total) {
      const list = Array.from({ length: 14 }, (_, i) => back(t, 13 - i)), vals = list.map((d) => cnt(d, b));
      const max = Math.max(...vals, b.goal || 0, 1), sum = vals.reduce((x, y) => x + y, 0), met = b.goal ? vals.filter((v) => v >= b.goal).length : 0;
      h += `<div class="pgChart" role="img" aria-label="Last 14 days: ${sum} in all">${list.map((d, i) => `<div class="${d === t ? 'today' : ''}" title="${nice(d)}: ${fmt(vals[i])}">${vals[i] ? fmt(vals[i]) : ''}<i style="height:${Math.round((vals[i] / max) * 56)}px"></i>${wd(d)}</div>`).join('')}</div>
        <div class="pgSum">Last 14 days: ${fmt(sum)}${b.goal ? ` · hit your goal ${met} day${met === 1 ? '' : 's'}` : ''}</div>`;
    }
    el.innerHTML = h;
    const bump = (by) => {
      const day = total ? 'all' : today(), now = cnt(day, b);
      if (by < 0) by = -Math.min(-by, now);
      if (by) dayRef(day).set({ counts: { [b.id]: FV.increment(by) }, updatedAt: FV.serverTimestamp() }, { merge: true }).catch(oops);
    };
    el.querySelector('.plus').onclick = () => bump(b.step); el.querySelector('.minus').onclick = () => bump(-b.step);
  }
  function drawChecks(b, el) {
    const day = b.reset === 'daily' ? today() : 'all', c = (((S.days[day] || {}).checks) || {})[b.id] || {};
    el.innerHTML = `<h3>${esc(b.label)} · ${b.items.filter((i) => c[i.id]).length} of ${b.items.length}${b.reset === 'daily' ? ' today' : ''}</h3>` +
      b.items.map((i) => `<label class="pgChk${c[i.id] ? ' on' : ''}"><input type="checkbox" data-i="${esc(i.id)}" ${c[i.id] ? 'checked' : ''}><span>${esc(i.text)}</span></label>`).join('');
    el.querySelectorAll('input').forEach((x) => (x.onchange = () => dayRef(b.reset === 'daily' ? today() : 'all').set({ checks: { [b.id]: { [x.dataset.i]: x.checked } }, updatedAt: FV.serverTimestamp() }, { merge: true }).catch(oops)));
  }
  function buildLog(b, el) {
    el.innerHTML = `<h3>${esc(b.label)}</h3><form class="pgF">${b.fields.map((f) => `<label>${esc(f.label)}${f.kind === 'choice'
      ? `<select name="${esc(f.id)}"><option value="">Choose…</option>${f.choices.map((c) => `<option>${esc(c)}</option>`).join('')}</select>`
      : `<input name="${esc(f.id)}" type="${f.kind === 'date' ? 'date' : f.kind === 'number' ? 'number' : 'text'}" ${f.kind === 'number' ? 'step="any" inputmode="decimal"' : 'maxlength="500"'} autocomplete="off">`}</label>`).join('')}<button class="btn ok" type="submit">Add</button></form><div class="rows" style="margin-top:12px"></div>`;
    el.querySelector('form').onsubmit = (e) => {
      e.preventDefault(); const form = e.target, values = {};
      for (const f of b.fields) { const v = form.elements[f.id].value.trim(); if (v !== '') values[f.id] = f.kind === 'number' ? Number(v) : v; }
      if (!Object.keys(values).length) return toast('Fill in at least one box.');
      db.collection(`users/${uid}/pages/${S.pid}/entries`).add({ block: b.id, day: today(), values, at: FV.serverTimestamp() }).catch(oops);
      form.reset();
    };
  }
  function drawRows(b, el) {
    const rows = S.rows.filter((r) => r.block === b.id);
    const sums = b.fields.filter((f) => f.kind === 'number').map((f) => `${f.label}: ${fmt(rows.reduce((t, r) => t + (+r.values[f.id] || 0), 0))}`);
    el.querySelector('.rows').innerHTML = (rows.length && sums.length ? `<div class="pgSum" style="margin:0 0 8px">${S.rows.length >= 200 ? 'Latest rows' : 'Total'} · ${esc(sums.join(' · '))}</div>` : '') +
      (rows.map((r) => `<div class="pgRow"><div>${b.fields.filter((f) => r.values[f.id] != null).map((f) => `${esc(f.kind === 'number' ? fmt(r.values[f.id]) : r.values[f.id])}<small>${esc(f.label)}</small>`).join('')}</div><div style="text-align:right"><small>${esc(nice(r.day))}</small><button data-x="${esc(r.id)}" aria-label="Delete row">✕</button></div></div>`).join('') || '<div class="pgSum">Nothing logged yet.</div>');
    el.querySelectorAll('[data-x]').forEach((x) => (x.onclick = () => {
      if (x.dataset.armed) return void db.doc(`users/${uid}/pages/${S.pid}/entries/${x.dataset.x}`).delete().catch(oops);
      x.dataset.armed = '1'; x.textContent = 'Delete?'; x.style.color = 'var(--danger)';
    }));
  }
  function refresh() {
    if (!S || !S.page) return;
    S.drawn = today();
    for (const b of S.page.blocks || []) {
      const el = S.els[b.id]; if (!el) continue;
      if (b.type === 'counter') drawCounter(b, el); else if (b.type === 'checklist') drawChecks(b, el); else if (b.type === 'log') drawRows(b, el);
    }
  }
  function layout() {
    const p = S.page; S.els = {};
    $('pageIn').innerHTML = `<div class="pgTop"><button id="pgBack" style="font-size:28px" aria-label="Back">‹</button><h2>${esc(p.title)}</h2><button id="pgRm" style="color:var(--muted);font-size:14px">Remove</button></div><div id="pgBody"></div><p class="pgSum">Built by ${esc(p.agentName)}. Every tap is saved. Want it different? Just tell ${esc(p.agentName)}.</p>`;
    $('pgBack').onclick = close;
    $('pgRm').onclick = async () => {
      const b = $('pgRm'); if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again'; b.style.color = 'var(--danger)'; return; }
      try { await db.doc(`users/${uid}/pages/${S.pid}`).update({ archived: true }); close(); showPages(); toast('Removed. You can bring it back from Pages.'); } catch (e) { oops(e); }
    };
    for (const b of p.blocks || []) {
      const el = Object.assign(document.createElement('section'), { className: 'pgB' }); el.dataset.b = b.id; S.els[b.id] = el; $('pgBody').appendChild(el);
      if (b.type === 'note') el.innerHTML = `${b.label ? `<h3>${esc(b.label)}</h3>` : ''}<div class="pgNote">${esc(b.text)}</div>`;
      if (b.type === 'log') buildLog(b, el);
    }
    refresh();
  }
  window.openPage = function (pid) {
    close(); S = { pid, page: null, days: {}, rows: [], els: {}, drawn: '' };
    $('pageIn').innerHTML = '<div class="empty">Opening…</div>'; root.classList.remove('hidden'); root.scrollTop = 0;
    const ref = db.doc(`users/${uid}/pages/${pid}`), bad = (e) => { $('pageIn').innerHTML = `<div class="empty">Couldn't open this page. ${esc(e.message || '')}<p><button class="btn" id="pgBack">Back</button></p></div>`; $('pgBack').onclick = close; };
    let shape = '';
    unsubs.push(ref.onSnapshot((s) => {
      if (!S) return; if (!s.exists || s.data().archived) return bad({ message: 'It was removed.' });
      S.page = s.data(); const k = JSON.stringify([S.page.title, S.page.blocks]); if (k !== shape) { shape = k; layout(); }
    }, bad));
    // "all" sorts after every date, so this one query brings the last two weeks and the running totals.
    unsubs.push(ref.collection('days').where(firebase.firestore.FieldPath.documentId(), '>=', back(today(), 14)).onSnapshot((s) => { if (!S) return; S.days = {}; s.docs.forEach((d) => (S.days[d.id] = d.data())); refresh(); }, bad));
    unsubs.push(ref.collection('entries').orderBy('at', 'desc').limit(200).onSnapshot((s) => { if (!S) return; S.rows = s.docs.map((d) => ({ id: d.id, ...d.data() })); refresh(); }, bad));
    timer = setInterval(() => { if (S && S.drawn && S.drawn !== today()) refresh(); }, 30000); // a new day starts the daily blocks over
  };
  window.showPages = async function () {
    let docs; try { docs = (await db.collection(`users/${uid}/pages`).get()).docs.map((d) => ({ id: d.id, ...d.data() })); } catch (e) { return toast(e.message); }
    docs.sort((a, b) => ((b.updatedAt && b.updatedAt.toMillis()) || 0) - ((a.updatedAt && a.updatedAt.toMillis()) || 0));
    const on = docs.filter((p) => !p.archived), off = docs.filter((p) => p.archived);
    sheet(`<h2>Pages <button id="sheetClose" style="font-size:26px">×</button></h2><p style="color:var(--muted);font-size:14px;margin-top:0">Trackers, checklists and pages your Crew built for you.</p>` +
      (on.map((p) => `<button class="modeItem" data-p="${esc(p.id)}"><b>${p.private ? '🔒 ' : ''}${esc(p.title)}</b><small>${esc(p.agentName)} · ${when(p.updatedAt)}</small></button>`).join('') || '<div class="empty">None yet. Ask any agent: "Build me a tracker for…"</div>') +
      (off.length ? '<div class="group" style="padding-left:0">Removed</div>' + off.map((p) => `<div class="fact"><div>${esc(p.title)}</div><button class="btn" data-un="${esc(p.id)}">Bring back</button></div>`).join('') : ''));
    document.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => openPage(b.dataset.p)));
    document.querySelectorAll('[data-un]').forEach((b) => (b.onclick = async () => { try { await db.doc(`users/${uid}/pages/${b.dataset.un}`).update({ archived: false }); showPages(); } catch (e) { oops(e); } }));
  };
  window.pageButtons = (m) => (m.pages || []).map((p) => `<button class="pgOpen" data-open="${esc(p.id)}">📊 Open ${esc(p.title)}</button>`).join('');
})();
