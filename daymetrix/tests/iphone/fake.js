(() => {
  const D = new Map(), W = new Set(), ts = (n) => ({ toDate: () => new Date(n), toMillis: () => n }), now = Date.now() - 6e5; let t = 0;
  const put = (p, d) => D.set(p, d), at = () => ts(now + 1000 * ++t), U = 'users/t/';
  for (const n of ['Life CEO', 'Office Manager', 'Business Finance', 'Marketing', 'Bible Study', 'Budget', 'Real Estate Investor', 'Weight Management', 'JobsMetrix Bot', 'Build Bot', 'Research Bot', 'Calendar Bot']) put(U + 'agents/' + n.toLowerCase().replace(/ /g, '-'), { name: n, lead: n === 'Life CEO', order: t, lane: '', lastText: 'Ready when you are.', lastAt: at() });
  put(U + 'projects/p1', { name: 'Sample Journal', instructions: '', at: at() });
  put(U + 'agents/jx-1', { name: 'Who owns what', kind: 'chat', project: 'p1', lastText: '', lastAt: at(), createdAt: at() });
  const M = (role, text) => put(U + 'agents/jx-1/messages/m' + String(t).padStart(3, '0'), { role, text, at: at() });
  for (let i = 1; i < 6; i++) { M('user', `Earlier question ${i}`); M('assistant', `Earlier answer ${i}. `.repeat(14)); }
  M('user', 'Who owns what?');
  M('assistant', '## Who owns what\n\n| Person | Owns | Reports to | When |\n|---|---|---|---|\n| Office manager | Invoices, deposits, subcontractor payments and the books | Project manager | Starts January 4 |\n| Superintendent | Crews, inspections and punch lists | Project manager | Starts in March |\n\nAnd the short version:\n\n| Role | Details |\n|---|---|\n| Office manager | Money and paperwork: invoices, deposits, payments and payroll |\n| Superintendent | Runs the field and calls subs back |\n\nThat is the whole split.');
  const fix = (v) => v === '__ts' ? at() : v, snap = (p) => ({ id: p.split('/').pop(), exists: D.has(p), data: () => D.get(p), ref: doc(p) }), fire = () => W.forEach((f) => setTimeout(f));
  const val = (x) => x && x.toMillis ? x.toMillis() : x;
  const q = (p, m = {}) => {
    const run = () => { let r = [...D.keys()].filter((k) => k.startsWith(p + '/') && !k.slice(p.length + 1).includes('/')).map(snap);
      for (const [f, o, v] of m.w || []) r = r.filter((d) => { const x = d.data()[f]; return o === 'in' ? v.includes(x) : o === '==' ? x === v : true; });
      if (m.o) r.sort((a, b) => (val(a.data()[m.o[0]]) - val(b.data()[m.o[0]])) * (m.o[1] === 'desc' ? -1 : 1)); if (m.n) r = r.slice(0, m.n); if (m.l) r = r.slice(-m.l);
      return { docs: r, size: r.length, empty: !r.length, forEach: (f) => r.forEach(f), docChanges: () => [] }; };
    return { where: (...w) => q(p, { ...m, w: [...(m.w || []), w] }), orderBy: (...o) => q(p, { ...m, o }), limit: (n) => q(p, { ...m, n }), limitToLast: (l) => q(p, { ...m, l }), get: async () => run(), onSnapshot: (ok) => { const f = () => ok(run()); W.add(f); setTimeout(f); return () => W.delete(f); } };
  };
  const write = (p, d, merge) => { const c = merge ? { ...D.get(p) } : {}; for (const k in d) c[k] = fix(d[k]); D.set(p, c); fire(); };
  const doc = (p) => ({ id: p.split('/').pop(), path: p, collection: (c) => col(p + '/' + c), get: async () => snap(p), set: async (d, o) => write(p, d, o && o.merge), update: async (d) => write(p, d, true), delete: async () => { D.delete(p); fire(); }, onSnapshot: (ok) => { const f = () => ok(snap(p)); W.add(f); setTimeout(f); return () => W.delete(f); } });
  const col = (p) => ({ ...q(p), doc: (id) => doc(p + '/' + (id || 'x' + ++t)), add: async (d) => { const r = doc(p + '/x' + ++t); write(r.path, d); if (d.role === 'user') setTimeout(() => write(p + '/x' + ++t, { role: 'assistant', text: 'Got it. This is the newest answer.', at: '__ts' }), 600); return r; } });
  const db = { collection: col, doc, settings() {}, batch: () => ({ set() {}, update() {}, delete() {}, commit: async () => {} }) };
  const fs = Object.assign(() => db, { FieldValue: { serverTimestamp: () => '__ts', delete: () => undefined, increment: (n) => n, arrayUnion: (...a) => a } });
  const auth = () => ({ currentUser: { uid: 't', email: 'sam@example.com', getIdToken: async () => '' }, onAuthStateChanged() {} });
  window.firebase = { initializeApp() {}, app: () => ({ options: {} }), auth, firestore: fs, functions: () => ({ httpsCallable: (n) => async () => ({ data: n === 'provision' ? { access: true, admin: false } : {} }) }), messaging: Object.assign(() => ({}), { isSupported: async () => false }) };
  (async () => { for (;;) { try { const c = await (await fetch('/_next')).text(); if (c) { let r; try { r = (0, eval)('(()=>{' + c + '})()'); } catch (e) { r = 'ERR ' + e.message; } await fetch('/_done', { method: 'POST', body: JSON.stringify(r === undefined ? 1 : r) }); } } catch (_) {} await new Promise((r) => setTimeout(r, 200)); } })();
})();
