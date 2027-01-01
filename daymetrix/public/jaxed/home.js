// JAXED_HOME_V1: the Jaxed app around the chats: sidebar, projects, and a home screen with live numbers.
(function () {
  const FS = firebase.firestore.FieldValue, I = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = { home: I('<path d="M3 11l9-8 9 8M5 10v10h14V10"/>'), crew: I('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-4 3.2-6 6.5-6s5.900 2 6.500 6M16 5.200a3.200 3.200 0 010 5.800M18 14.500c2 .8 3.200 2.700 3.500 5.500"/>'), ok: I('<path d="M4 12.500l5 5L20 6.500"/>'), mem: I('<path d="M12 4a4 4 0 00-4 1.500A3.500 3.500 0 005 11a3.500 3.500 0 002 6 4 4 0 005 2 4 4 0 005-2 3.500 3.500 0 002-6 3.500 3.500 0 00-3-5.500A4 4 0 0012 4zM12 4v15"/>'), pages: I('<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>'), build: I('<path d="M14.500 6a4 4 0 00-5.300 5L3 17.200 6.800 21l6.200-6.200a4 4 0 005-5.300L15.500 12 12 8.500z"/>'), menu: I('<path d="M4 7h16M4 12h16M4 17h16"/>'), day: I('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>') };
  let projects = [], board = null, boardAt = 0, loading = false, where = 'home', pjFiles = [], filesFor = '';
  window.pendingChat = null; window.projectName = (id) => (projects.find((p) => p.id === id) || {}).name || '';
  const money = (v) => '$' + Math.round(v || 0).toLocaleString('en-US'), nice = (d) => (d ? new Date(d + 'T12:00').toLocaleDateString([], { month: 'short', day: 'numeric' }) : '');
  const chats = () => agents.filter((a) => a.kind === 'chat').sort((a, b) => ((b.lastAt && b.lastAt.toMillis && b.lastAt.toMillis()) || Date.now()) - ((a.lastAt && a.lastAt.toMillis && a.lastAt.toMillis()) || Date.now()));

  const side = Object.assign(document.createElement('nav'), { className: 'side hidden', id: 'side' }); side.setAttribute('aria-label', 'Jaxed');
  side.innerHTML = `<div class="brand"><img src="/jaxed/icon-192.png" alt="">Jaxed</div><button class="new" id="sNew">New chat</button><input class="find" id="sFind" type="search" placeholder="Search chats" aria-label="Search chats"><div id="sNav"></div><div class="scroll" id="sList"></div><div class="foot" id="sFoot"></div>`;
  const scrim = Object.assign(document.createElement('div'), { className: 'scrim hidden' }); document.body.append(scrim, side);
  const menu = (on) => { document.body.classList.toggle('nav', on); scrim.classList.toggle('hidden', !on); }; scrim.onclick = () => menu(false);
  for (const spot of [document.querySelector('.thead'), document.querySelector('#home .top')]) { const b = Object.assign(document.createElement('button'), { className: 'menuBtn', innerHTML: IC.menu }); b.setAttribute('aria-label', 'Open menu'); b.onclick = () => menu(true); spot.prepend(b); }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('sheet').classList.contains('hidden')) $('sheet').classList.add('hidden'); else menu(false); } });

  const closeSheet = () => $('sheet').classList.add('hidden');
  const go = (to, fn) => { where = to; menu(false); closeSheet(); fn(); drawSide(); };
  const leave = () => { $('thread').classList.add('hidden'); openId = null; if (unsubMsgs) unsubMsgs(); if (unsubAgent) unsubAgent(); };
  window.newChat = (pid) => { const p = projects.find((x) => x.id === pid); pendingChat = { id: 'jx-' + db.collection('x').doc().id, kind: 'chat', name: 'Jaxed', title: '', pending: true, project: p ? p.id : '', private: !!(p && p.private) }; go(p ? 'p:' + p.id : 'home', () => openThread(pendingChat.id)); if (!p) loadBoard(); else loadFiles(p.id); };
  // The chat is saved only when its first message is sent, so empty chats never pile up.
  window.startChat = async () => { const c = pendingChat; await db.doc(`users/${uid}/agents/${c.id}`).set({ kind: 'chat', name: 'Jaxed', title: '', ...(c.project ? { project: c.project } : {}), ...(c.private ? { private: true } : {}), lastAt: FS.serverTimestamp(), createdAt: FS.serverTimestamp() }); agents.push({ ...c, pending: false }); pendingChat = null; where = 'c'; $('msgs').classList.remove('wide'); };

  window.drawSide = () => {
    if (!uid) return; const n = approvals.filter(cardNeedsYou).length, q = $('sFind').value.trim().toLowerCase(), list = chats(), hit = (c) => !q || (c.title || 'New chat').toLowerCase().includes(q) || String(c.lastText || '').toLowerCase().includes(q);
    const nav = (k, ic, t, b) => `<button class="nav ${where === k ? 'on' : ''}" data-go="${k}" ${where === k ? 'aria-current="page"' : ''}>${ic}${t}${b ? `<b>${b}</b>` : ''}</button>`;
    $('sNav').innerHTML = nav('home', IC.home, 'Home') + nav('crew', IC.crew, 'The Crew', agents.filter((a) => a.kind !== 'chat' && a.unread).length || '') + nav('ok', IC.ok, 'Waiting on you', n || '') + nav('mem', IC.mem, 'Memory') + nav('pages', IC.pages, 'Pages') + nav('day', IC.day, 'DayMetrix');
    const row = (c) => `<div class="row2"><button class="item ${openId === c.id ? 'on' : ''}" data-c="${esc(c.id)}">${isTyping(c) ? '<span aria-hidden="true">✦ </span>' : ''}${esc(c.title || 'New chat')}</button><button class="more" data-m="${esc(c.id)}" aria-label="Options for ${esc(c.title || 'New chat')}">⋯</button></div>`;
    $('sList').innerHTML = `<h4>Projects <button id="sAddP" aria-label="New project">+</button></h4>${projects.filter((p) => !q || p.name.toLowerCase().includes(q)).map((p) => `<div class="row2"><button class="item ${where === 'p:' + p.id ? 'on' : ''}" data-p="${esc(p.id)}">${p.private ? '🔒 ' : ''}${esc(p.name)}</button></div>`).join('') || `<div class="none">${q ? 'No project matches.' : 'Group chats, files and instructions.'}</div>`}<h4>Chats</h4>${list.filter(hit).slice(0, 200).map(row).join('') || `<div class="none">${q ? 'No chat matches.' : 'Your chats will show here.'}</div>`}`;
    $('sFoot').innerHTML = `<button class="nav" data-go="build">${IC.build}Build requests</button><button class="nav" data-go="set"><span class="circle">${esc($('me').textContent)}</span>${esc((auth.currentUser && auth.currentUser.displayName) || 'Settings')}</button>`;
    side.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => go('c', () => { pendingChat = null; $('msgs').classList.remove('wide'); openThread(b.dataset.c); })));
    side.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => newChat(b.dataset.p))); side.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => chatMenu(b.dataset.m))); $('sAddP').onclick = () => projectForm();
    side.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { const k = b.dataset.go; if (k === 'home') return newChat(); if (k === 'day') return window.open('/', '_blank', 'noopener'); if (k === 'crew') return go('crew', leave); menu(false); ({ ok: showCards, mem: () => showBrain(), pages: () => showPages(), build: showBuilds, set: showSettings })[k](); }));
  };
  $('sNew').onclick = () => newChat(); $('sFind').oninput = drawSide;

  function chatMenu(id) {
    const c = agents.find((x) => x.id === id); if (!c) return;
    sheet(`<h2>Chat <button id="sheetClose" style="font-size:26px" aria-label="Close">×</button></h2><div class="pjform"><label for="cT">Name</label><input type="text" id="cT" maxlength="70" value="${esc(c.title || '')}"><div class="btns"><button class="btn ok" id="cSave">Save name</button><button class="btn no" id="cDel">Delete chat</button></div>
      ${projects.length ? `<label style="display:block;margin-top:18px" for="cP">Project</label><select class="cr" id="cP"><option value="">None</option>${projects.map((p) => `<option value="${esc(p.id)}" ${c.project === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select><div class="k" style="color:var(--muted);font-size:13.500px;margin-top:6px">Moving a chat into a separate project also takes it out of shared memory from then on. Facts already saved stay.</div>` : ''}</div>`);
    const ref = db.doc(`users/${uid}/agents/${id}`), fail = () => toast('Not saved. Check your connection and try again.');
    $('cSave').onclick = () => ref.update({ title: $('cT').value.trim().slice(0, 70) }).then(closeSheet, fail);
    if ($('cP')) $('cP').onchange = () => { const p = projects.find((x) => x.id === $('cP').value); ref.update({ project: p ? p.id : '', private: !!(p && p.private) }).then(() => toast(p ? `Moved to ${p.name}.` : 'Moved out of the project.'), fail); };
    $('cDel').onclick = async () => { const b = $('cDel'); if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again. It can\'t be undone.'; return; } b.disabled = true;
      try { const rs = await db.collection(`users/${uid}/routines`).where('agentId', '==', id).get(); for (const r of rs.docs) await r.ref.update({ enabled: false }); for (;;) { const m = await ref.collection('messages').limit(200).get(); if (!m.size) break; const w = db.batch(); m.docs.forEach((d) => w.delete(d.ref)); await w.commit(); } for (const f of (await db.collection(`users/${uid}/files`).where('aid', '==', id).get()).docs) await dropFile(f.id, f.data().parts); await ref.delete(); closeSheet(); if (openId === id) newChat(); toast('Chat deleted. Facts saved to memory stay.'); } catch (_) { b.disabled = false; fail(); } };
  }
  function projectForm(p) {
    sheet(`<h2>${p ? 'Project settings' : 'New project'} <button id="sheetClose" style="font-size:26px" aria-label="Close">×</button></h2><div class="pjform pj"><label for="pN">Name</label><input type="text" id="pN" maxlength="120" value="${esc(p ? p.name : '')}" placeholder="Maple Street kitchen"><label for="pI">Instructions</label><textarea id="pI" rows="6" maxlength="20000" placeholder="What should Jaxed know or always do in this project?">${esc(p ? p.instructions || '' : '')}</textarea>
      <label class="chk"><input type="checkbox" id="pS" ${p && p.private ? 'checked' : ''}><span>Keep this project separate<br><small style="color:var(--muted)">Its chats won't add to your shared memory or be seen by your bots. They also can't use email, calendar or JobsMetrix.</small></span></label><div class="btns"><button class="btn ok" id="pSave">${p ? 'Save' : 'Create project'}</button>${p ? '<button class="btn no" id="pDel">Delete project</button>' : ''}</div></div>`);
    $('pN').focus();
    $('pSave').onclick = async () => { const name = $('pN').value.trim(); if (!name) { toast('Give it a name.'); return; } const d = { name, instructions: $('pI').value.trim(), private: $('pS').checked, updatedAt: FS.serverTimestamp() };
      try { let id = p && p.id; if (p) { await db.doc(`users/${uid}/projects/${id}`).update(d); if (!!p.private !== d.private) for (const c of chats().filter((x) => x.project === id)) await db.doc(`users/${uid}/agents/${c.id}`).update({ private: d.private }); } else id = (await db.collection(`users/${uid}/projects`).add({ ...d, at: FS.serverTimestamp() })).id; if (!projects.some((x) => x.id === id)) projects.push({ id, ...d }); else Object.assign(projects.find((x) => x.id === id), d); newChat(id); } catch (_) { toast('Not saved. Check your connection and try again.'); } };
    if (p) $('pDel').onclick = async () => { const b = $('pDel'); if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again. Its chats stay, its files go.'; return; }
      try { for (const c of chats().filter((x) => x.project === p.id)) await db.doc(`users/${uid}/agents/${c.id}`).update({ project: '' }); for (const f of (await db.collection(`users/${uid}/files`).where('aid', '==', 'pj-' + p.id).get()).docs) await dropFile(f.id, f.data().parts); await db.doc(`users/${uid}/projects/${p.id}`).delete(); newChat(); toast('Project deleted.'); } catch (_) { toast('Not deleted. Check your connection and try again.'); } };
  }
  async function dropFile(id, parts) { for (let i = 0; i < (parts || 0); i++) await db.doc(`users/${uid}/files/${id}/parts/${i}`).delete(); await db.doc(`users/${uid}/files/${id}`).delete(); }
  async function loadFiles(pid) { if (filesFor !== pid) { pjFiles = []; filesFor = pid; } try { const s = await db.collection(`users/${uid}/files`).where('aid', '==', 'pj-' + pid).get(); if (filesFor === pid) { pjFiles = s.docs.map((d) => ({ id: d.id, ...d.data() })); redraw(); } } catch (_) {} }
  const redraw = () => { if (pendingChat && openId === pendingChat.id && redrawThread) redrawThread(); };
  async function loadBoard(force) {
    if (loading || (!force && board && Date.now() - boardAt < 300000)) return; loading = true;
    try { board = await call('homeBoard'); boardAt = Date.now(); } catch (_) { if (!board) board = { failed: true }; } loading = false; redraw();
  }

  const hello = () => { const h = new Date().getHours(); return h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
  const ASKS = ['What needs me first today?', 'Who owes us money, and what should I say to them?', 'Which leads have gone quiet?', 'Help me think through a decision'];
  window.startView = (a) => {
    $('msgs').classList.toggle('wide', !a.project); const who = ((auth.currentUser && auth.currentUser.displayName) || '').split(' ')[0];
    if (a.project) { const p = projects.find((x) => x.id === a.project) || {}, mine = chats().filter((c) => c.project === a.project);
      return `<div class="start pj"><h1>${esc(p.name || 'Project')}</h1><p class="sub">${p.private ? 'Kept separate from your shared memory.' : 'Shares memory with the rest of Jaxed.'} Start typing below for a new chat in this project.</p>
        <label>Instructions</label><div style="white-space:pre-wrap;color:${p.instructions ? 'inherit' : 'var(--muted)'}">${esc(p.instructions || 'None yet. Add what Jaxed should know or always do here.')}</div><div class="btns"><button class="btn" id="pEdit">Edit project</button></div>
        <label>Files</label>${pjFiles.map((f) => `<div class="line"><button class="nm" data-pf="${esc(f.id)}">${esc(f.name)}</button><button class="btn" data-pd="${esc(f.id)}" aria-label="Remove ${esc(f.name)}">Remove</button></div>`).join('') || '<div style="color:var(--muted)">No files yet. Jaxed can read what you add here in every chat in this project.</div>'}<div class="btns"><button class="btn" id="pAdd">Add files</button></div>
        <label>Chats</label>${mine.map((c) => `<div class="line"><button class="nm" data-pc="${esc(c.id)}">${esc(c.title || 'New chat')}</button><span style="color:var(--muted);flex:none">${when(c.lastAt)}</span></div>`).join('') || '<div style="color:var(--muted)">No chats yet.</div>'}</div>`; }
    const b = board || {}, w = b.work, top = w ? Math.max(1, ...w.pipeline.stages.map((s) => s.sum)) : 1, need = approvals.filter(cardNeedsYou).length;
    const cal = (b.calendar || []).filter((l) => l.startsWith('- ')).map((l) => l.slice(2).replace(/ \[[^\]]*\]$/, '').split(' | '));
    const tiles = !board ? '<div class="tile" style="grid-column:1/-1"><small>Loading your numbers…</small></div>' : b.failed ? '<div class="tile" style="grid-column:1/-1"><small>Your numbers didn\'t load.</small> <button class="btn" id="bRetry">Try again</button></div>' : (w ? `
      <div class="tile"><h3>Still owed to you</h3><div class="big hot">${money(w.owedTotal)}</div><small>${w.owedJobs} job${w.owedJobs === 1 ? '' : 's'} with open invoices${w.missed ? `. ${w.missed} could not be read, so this may be low` : ''}</small><ul>${w.owed.slice(0, 3).map((x) => `<li><span>${esc(x.job)}</span><span>${money(x.owed)}</span></li>`).join('')}</ul></div>
      <div class="tile"><h3>Jobs</h3><div class="big">${w.active}</div><small>${w.running} in progress, ${w.active - w.running} scheduled or waiting</small></div>
      <div class="tile"><h3>Waiting on you</h3><div class="big ${w.overdue || need ? 'hot' : ''}">${w.todoCount + need}</div><small>${w.overdue} overdue to-do${w.overdue === 1 ? '' : 's'}, ${need} card${need === 1 ? '' : 's'} to approve</small>${need ? '<div class="btns"><button class="btn" id="bCards">See cards</button></div>' : ''}</div>
      <div class="tile wide"><h3>Your to-dos</h3>${w.todos.length ? `<ul>${w.todos.slice(0, 5).map((t) => `<li><span>${esc(t.text)}</span><span class="${t.due && t.due < b.today ? 'late' : ''}">${nice(t.due)}</span></li>`).join('')}</ul>` : '<small>Nothing open.</small>'}</div>
      <div class="tile wide"><h3>Pipeline, ${money(w.pipeline.sum)} across ${w.pipeline.n}</h3>${w.pipeline.stages.map((s) => `<div class="pl"><span>${esc(s.stage)} (${s.n})</span><span>${money(s.sum)}</span></div><div class="pbar"><i style="width:${Math.max(2, (s.sum / top) * 100)}%"></i></div>`).join('') || '<small>No open leads.</small>'}</div>` : `<div class="tile" style="grid-column:1/-1"><small>${b.workError ? 'JobsMetrix didn\'t answer just now.' : 'Connect JobsMetrix to see jobs, money and leads here.'}</small></div>`)
      + (cal.length ? `<div class="tile" style="grid-column:1/-1"><h3>On your calendar</h3><ul>${cal.slice(0, 5).map((c) => `<li><span>${esc(c[1] || '')}</span><span>${esc(c[0])}</span></li>`).join('')}</ul></div>` : '');
    return `<div class="start"><h1>${hello()}${who ? `, <span>${esc(who)}</span>` : ''}.</h1><p class="sub">${new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}. Ask anything, or start with one of these.</p><div class="asks" style="margin:0 0 18px">${ASKS.map((t) => `<button data-ask="${esc(t)}">${esc(t)}</button>`).join('')}</div><div class="board">${tiles}</div></div>`;
  };
  window.wireStart = (a) => {
    const m = $('msgs'); m.querySelectorAll('[data-ask]').forEach((b) => (b.onclick = () => { $('box').value = b.dataset.ask; if (/decision$/.test(b.dataset.ask)) { $('box').value += ': '; $('box').focus(); } else $('sendBtn').click(); }));
    if ($('bRetry')) $('bRetry').onclick = () => { board = null; redraw(); loadBoard(true); }; if ($('bCards')) $('bCards').onclick = showCards;
    if (!a.project) return; const p = projects.find((x) => x.id === a.project); if ($('pEdit')) $('pEdit').onclick = () => p && projectForm(p); if ($('pAdd')) $('pAdd').onclick = () => pickInto('pj-' + a.project, () => loadFiles(a.project));
    m.querySelectorAll('[data-pf]').forEach((b) => (b.onclick = () => openFile(b.dataset.pf))); m.querySelectorAll('[data-pc]').forEach((b) => (b.onclick = () => go('c', () => { pendingChat = null; $('msgs').classList.remove('wide'); openThread(b.dataset.pc); })));
    m.querySelectorAll('[data-pd]').forEach((b) => (b.onclick = async () => { if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again'; return; } const f = pjFiles.find((x) => x.id === b.dataset.pd); try { await dropFile(f.id, f.parts); } catch (_) { toast('Not removed. Try again.'); } loadFiles(a.project); }));
  };
  // Opening a bot from the Crew list keeps the sidebar in step.
  const open0 = openThread; openThread = function (id) { open0(id); const a = agents.find((x) => x.id === id); if (a && a.kind !== 'chat') { where = 'crew'; $('msgs').classList.remove('wide'); } $('box').placeholder = a && a.kind !== 'chat' ? `Message ${a.name}` : 'Ask Jaxed anything'; drawSide(); };
  $('back').onclick = () => go('crew', leave);
  window.enterHome = () => {
    document.body.classList.add('in'); side.classList.remove('hidden'); board = null; projects = [];
    keep(db.collection(`users/${uid}/projects`).onSnapshot((s) => { projects = s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => !p.archived).sort((a, b) => a.name.localeCompare(b.name)); drawSide(); redraw(); }, () => {}));
    newChat();
  };
  const screen0 = screen; screen = function (name) { screen0(name); if (name !== 'home') { document.body.classList.remove('in', 'nav'); side.classList.add('hidden'); scrim.classList.add('hidden'); pendingChat = null; board = null; projects = []; $('sList').innerHTML = ''; $('sFoot').innerHTML = ''; } };
})();
