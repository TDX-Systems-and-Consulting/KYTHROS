// JAXED_CHAT_V1 (Travis 12/31/26): Jaxed is a chat app first. Dashboards and to-dos live in DayMetrix.
(function () {
  const FS = firebase.firestore.FieldValue, I = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = { home: I('<path d="M3 11l9-8 9 8M5 10v10h14V10"/>'), crew: I('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-4 3.2-6 6.5-6s5.900 2 6.500 6M16 5.200a3.200 3.200 0 010 5.800M18 14.500c2 .8 3.200 2.700 3.500 5.500"/>'), ok: I('<path d="M4 12.500l5 5L20 6.500"/>'), mem: I('<path d="M12 4a4 4 0 00-4 1.500A3.500 3.500 0 005 11a3.500 3.500 0 002 6 4 4 0 005 2 4 4 0 005-2 3.500 3.500 0 002-6 3.500 3.500 0 00-3-5.500A4 4 0 0012 4zM12 4v15"/>'), pages: I('<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>'), build: I('<path d="M14.500 6a4 4 0 00-5.300 5L3 17.200 6.800 21l6.200-6.200a4 4 0 005-5.300L15.500 12 12 8.500z"/>'), menu: I('<path d="M4 7h16M4 12h16M4 17h16"/>'), day: I('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>') };
  Object.assign(IC, { plus: I('<path d="M12 5v14M5 12h14"/>'), find: I('<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>'), panel: I('<rect x="3.500" y="4.500" width="17" height="15" rx="3"/><path d="M9.500 4.500v15"/>'), gear: I('<circle cx="12" cy="12" r="3"/><path d="M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M5.300 18.700l2.100-2.100M16.600 7.400l2.100-2.100"/>'), copy: I('<rect x="8.500" y="8.500" width="11" height="11" rx="2.500"/><path d="M15.500 8.500v-2a2 2 0 00-2-2h-7a2 2 0 00-2 2v7a2 2 0 002 2h2"/>'), again: I('<path d="M20 11a8 8 0 10-2.300 6.300M20 5v6h-6"/>'), pen: I('<path d="M5 19l1-4L16.500 4.500a2.100 2.100 0 013 3L9 18z"/>'), up: I('<path d="M12 19V5M6 11l6-6 6 6"/>'), stop: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>' });
  let projects = [], where = 'home', pjFiles = [], filesFor = '';
  window.pendingChat = null; window.projectName = (id) => (projects.find((p) => p.id === id) || {}).name || '';
  const chats = () => agents.filter((a) => a.kind === 'chat').sort((a, b) => ((b.lastAt && b.lastAt.toMillis && b.lastAt.toMillis()) || Date.now()) - ((a.lastAt && a.lastAt.toMillis && a.lastAt.toMillis()) || Date.now()));

  const side = Object.assign(document.createElement('nav'), { className: 'side hidden', id: 'side' }); side.setAttribute('aria-label', 'Jaxed');
  side.innerHTML = `<div class="brand"><img src="/jaxed/icon-192.png" alt="">Jaxed<button class="fold" id="sFold" aria-label="Hide the sidebar" title="Hide the sidebar">${IC.panel}</button></div><button class="nav new" id="sNew"><i>${IC.plus}</i>New chat</button><label class="nav find">${IC.find}<input id="sFind" type="search" placeholder="Search chats" aria-label="Search chats"></label><div id="sNav"></div><div class="scroll" id="sList"></div><div class="foot" id="sFoot"></div>`;
  const scrim = Object.assign(document.createElement('div'), { className: 'scrim hidden' }); document.body.append(scrim, side);
  const menu = (on) => { document.body.classList.toggle('nav', on); scrim.classList.toggle('hidden', !on); }; scrim.onclick = () => menu(false);
  for (const spot of [document.querySelector('.thead'), document.querySelector('#home .top')]) { const b = Object.assign(document.createElement('button'), { className: 'menuBtn', innerHTML: IC.menu }); b.setAttribute('aria-label', 'Open menu'); b.onclick = () => menu(true); spot.prepend(b); }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('sheet').classList.contains('hidden')) $('sheet').classList.add('hidden'); else menu(false); } });

  const closeSheet = () => $('sheet').classList.add('hidden');
  const go = (to, fn) => { where = to; menu(false); closeSheet(); fn(); drawSide(); };
  const leave = () => { $('thread').classList.add('hidden'); openId = null; if (unsubMsgs) unsubMsgs(); if (unsubAgent) unsubAgent(); };
  window.newChat = (pid) => { const p = projects.find((x) => x.id === pid); pendingChat = { id: 'jx-' + db.collection('x').doc().id, kind: 'chat', name: 'Jaxed', title: '', pending: true, project: p ? p.id : '', private: !!(p && p.private) }; go(p ? 'p:' + p.id : 'home', () => openThread(pendingChat.id)); if (p) loadFiles(p.id); };
  // The chat is saved only when its first message is sent, so empty chats never pile up.
  window.startChat = async () => { const c = pendingChat; await db.doc(`users/${uid}/agents/${c.id}`).set({ kind: 'chat', name: 'Jaxed', title: '', ...(c.project ? { project: c.project } : {}), ...(c.private ? { private: true } : {}), lastAt: FS.serverTimestamp(), createdAt: FS.serverTimestamp() }); agents.push({ ...c, pending: false }); pendingChat = null; where = 'c'; };

  window.drawSide = () => {
    if (!uid) return; const n = approvals.filter(cardNeedsYou).length, q = $('sFind').value.trim().toLowerCase(), list = chats(), hit = (c) => !q || (c.title || 'New chat').toLowerCase().includes(q) || String(c.lastText || '').toLowerCase().includes(q);
    const nav = (k, ic, t, b) => `<button class="nav ${where === k ? 'on' : ''}" data-go="${k}" ${where === k ? 'aria-current="page"' : ''}>${ic}${t}${b ? `<b>${b}</b>` : ''}</button>`;
    $('sNav').innerHTML = nav('crew', IC.crew, 'The Crew') + nav('pages', IC.pages, 'Pages') + (n ? nav('ok', IC.ok, 'Waiting on you', n) : '');
    const row = (c) => `<div class="row2"><button class="item ${openId === c.id ? 'on' : ''}" data-c="${esc(c.id)}">${isTyping(c) ? '<span aria-hidden="true">✦ </span>' : ''}${esc(c.title || 'New chat')}</button><button class="more" data-m="${esc(c.id)}" aria-label="Options for ${esc(c.title || 'New chat')}">⋯</button></div>`;
    $('sList').innerHTML = `<h4>Projects <button id="sAddP" aria-label="New project">+</button></h4>${projects.filter((p) => !q || p.name.toLowerCase().includes(q)).map((p) => `<div class="row2"><button class="item ${where === 'p:' + p.id ? 'on' : ''}" data-p="${esc(p.id)}">${p.private ? '🔒 ' : ''}${esc(p.name)}</button></div>`).join('') || `<div class="none">${q ? 'No project matches.' : 'Group chats, files and instructions.'}</div>`}<h4>Chats</h4>${list.filter(hit).slice(0, 200).map(row).join('') || `<div class="none">${q ? 'No chat matches.' : 'Your chats will show here.'}</div>`}`;
    const popOpen = $('sPop') && !$('sPop').classList.contains('hidden'); // a refresh must not close an open menu
    $('sFoot').innerHTML = `<div class="pop${popOpen ? '' : ' hidden'}" id="sPop"><button class="nav" data-go="set">${IC.gear}Settings</button><button class="nav" data-go="mem">${IC.mem}Memory</button><button class="nav" data-go="build">${IC.build}Build requests</button><button class="nav" data-go="day">${IC.day}Open DayMetrix</button></div><button class="nav" id="sMe" aria-haspopup="true"><span class="circle">${esc($('me').textContent)}</span>${esc((auth.currentUser && auth.currentUser.displayName) || 'Account')}</button>`; $('sMe').onclick = (e) => { e.stopPropagation(); $('sPop').classList.toggle('hidden'); };
    side.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => go('c', () => { pendingChat = null; openThread(b.dataset.c); })));
    side.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => newChat(b.dataset.p))); side.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => chatMenu(b.dataset.m))); $('sAddP').onclick = () => projectForm();
    side.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { const k = b.dataset.go; if (k === 'day') return window.open('/', '_blank', 'noopener'); if (k === 'crew') return go('crew', leave); menu(false); ({ ok: showCards, mem: () => showBrain(), pages: () => showPages(), build: showBuilds, set: showSettings })[k](); }));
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
  const hello = () => { const h = new Date().getHours(); return h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
  const ASKS = [['Plan my day', 'Plan my day. What needs me first?'], ['Write something', 'Help me write '], ['Think it through', 'Help me think through a decision: '], ['Who owes us money?', 'Who owes us money, and what should I say to them?']];
  window.startView = (a) => {
    const who = ((auth.currentUser && auth.currentUser.displayName) || '').split(' ')[0];
    if (a.project) { const p = projects.find((x) => x.id === a.project) || {}, mine = chats().filter((c) => c.project === a.project);
      return `<div class="start pj"><h1>${esc(p.name || 'Project')}</h1><p class="sub">${p.private ? 'Kept separate from your shared memory.' : 'Shares memory with the rest of Jaxed.'} Start typing below for a new chat in this project.</p>
        <label>Instructions</label><div style="white-space:pre-wrap;color:${p.instructions ? 'inherit' : 'var(--muted)'}">${esc(p.instructions || 'None yet. Add what Jaxed should know or always do here.')}</div><div class="btns"><button class="btn" id="pEdit">Edit project</button></div>
        <label>Files</label>${pjFiles.map((f) => `<div class="line"><button class="nm" data-pf="${esc(f.id)}">${esc(f.name)}</button><button class="btn" data-pd="${esc(f.id)}" aria-label="Remove ${esc(f.name)}">Remove</button></div>`).join('') || '<div style="color:var(--muted)">No files yet. Jaxed can read what you add here in every chat in this project.</div>'}<div class="btns"><button class="btn" id="pAdd">Add files</button></div>
        <label>Chats</label>${mine.map((c) => `<div class="line"><button class="nm" data-pc="${esc(c.id)}">${esc(c.title || 'New chat')}</button><span style="color:var(--muted);flex:none">${when(c.lastAt)}</span></div>`).join('') || '<div style="color:var(--muted)">No chats yet.</div>'}</div>`; }
    return `<div class="start hi"><img src="/jaxed/icon-192.png" alt=""><h1>${hello()}${who ? `, ${esc(who)}` : ''}</h1></div>`;
  };
  window.wireStart = (a) => {
    const m = $('msgs');
    if (!a.project) return; const p = projects.find((x) => x.id === a.project); if ($('pEdit')) $('pEdit').onclick = () => p && projectForm(p); if ($('pAdd')) $('pAdd').onclick = () => pickInto('pj-' + a.project, () => loadFiles(a.project));
    m.querySelectorAll('[data-pf]').forEach((b) => (b.onclick = () => openFile(b.dataset.pf))); m.querySelectorAll('[data-pc]').forEach((b) => (b.onclick = () => go('c', () => { pendingChat = null; openThread(b.dataset.pc); })));
    m.querySelectorAll('[data-pd]').forEach((b) => (b.onclick = async () => { if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again'; return; } const f = pjFiles.find((x) => x.id === b.dataset.pd); try { await dropFile(f.id, f.parts); } catch (_) { toast('Not removed. Try again.'); } loadFiles(a.project); }));
  };
  // ---- chat controls: stop, copy, edit, try again, talk ----
  let busy = false, redo = null;
  $('asks').innerHTML = ASKS.map((x, i) => `<button data-i="${i}">${esc(x[0])}</button>`).join('');
  $('asks').querySelectorAll('button').forEach((b) => (b.onclick = () => { const t = ASKS[b.dataset.i][1]; $('box').value = t; $('box').dispatchEvent(new Event('input')); if (/\s$/.test(t)) $('box').focus(); else send(); }));
  const face = () => { const stop = busy && !$('box').value.trim(); $('sendBtn').innerHTML = stop ? IC.stop : IC.up; $('sendBtn').setAttribute('aria-label', stop ? 'Stop' : 'Send'); $('sendBtn').classList.toggle('idle', !busy && !$('box').value.trim() && !hasPicked()); };
  $('box').addEventListener('input', face);
  window.stopNow = () => { if (!busy || $('box').value.trim() || hasPicked()) return false; db.doc(`users/${uid}/agents/${openId}`).update({ stop: true }).then(() => toast('Stopping…'), () => toast('Could not stop it. Check your connection.')); return true; };
  // Only Jaxed's own chats can be rewound. A bot's history stays as it was.
  const mineToEdit = () => { const a = agents.find((x) => x.id === openId); return !!a && a.kind === 'chat'; };
  window.msgTools = (m, list, typing) => {
    if (!m.text || (m.role !== 'assistant' && m.role !== 'user')) return ''; const b = (k, t) => `<button data-tool="${k}" data-id="${esc(m._id)}" aria-label="${t}" title="${t}">${IC[k]}</button>`;
    const lastAsk = list.filter((x) => x.role === 'user').pop(), rewind = mineToEdit() && !typing && lastAsk;
    const kept = m.role === 'assistant' && (m.kept || []).length ? `<details class="kept"><summary>${IC.mem}Saved to memory</summary><ul>${m.kept.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></details>` : '';
    return `${kept}<div class="tools ${m.role}">${b('copy', 'Copy')}${rewind && m._id === lastAsk._id ? b('pen', 'Edit') : ''}${rewind && m.role === 'assistant' && m === list[list.length - 1] ? b('again', 'Try again') : ''}</div>`;
  };
  const since = (list) => { const i = list.map((x) => x.role).lastIndexOf('user'); return list.slice(i); };
  window.beforeSend = async (to) => { if (!redo) return; const r = redo; redo = null; drawRedo(); if (r.chat !== to) return; const w = db.batch(); r.ids.forEach((id) => w.delete(db.doc(`users/${uid}/agents/${to}/messages/${id}`))); await w.commit(); };
  const drawRedo = () => { $('cbox').classList.toggle('redo', !!redo); };
  const note = Object.assign(document.createElement('div'), { className: 'redoNote', innerHTML: '<span>Editing your last message</span><button>Cancel</button>' }); $('cbox').prepend(note); note.querySelector('button').onclick = () => { redo = null; $('box').value = ''; $('box').dispatchEvent(new Event('input')); drawRedo(); };
  window.afterDraw = (a, list, typing) => {
    busy = typing; face(); const m = $('msgs'); $('thread').classList.toggle('fresh', a.kind === 'chat' && !a.project && !list.length); $('thread').classList.toggle('pjnew', !!a.project && !list.length);
    m.querySelectorAll('.codeCopy').forEach((b) => (b.onclick = () => navigator.clipboard.writeText(b.closest('.codeBox').querySelector('code').textContent).then(() => toast('Copied.'), () => toast('Could not copy.'))));
    m.querySelectorAll('[data-tool]').forEach((b) => (b.onclick = async () => {
      const x = list.find((y) => y._id === b.dataset.id), k = b.dataset.tool; if (!x) return;
      if (k === 'copy') return navigator.clipboard.writeText(x.text).then(() => toast('Copied.'), () => toast('Could not copy.'));
      const turn = since(list), ask = turn[0]; redo = { chat: openId, ids: turn.map((y) => y._id) };
      if (k === 'pen') { $('box').value = ask.text; $('box').dispatchEvent(new Event('input')); drawRedo(); $('box').focus(); return; }
      b.disabled = true; try { await beforeSend(openId); await db.collection(`users/${uid}/agents/${openId}/messages`).add({ role: 'user', text: ask.text, ...(ask.files ? { files: ask.files } : {}), ...(matchMedia('(max-width:640px)').matches ? { phone: true } : {}), at: FS.serverTimestamp() }); } catch (_) { $('box').value = ask.text; $('box').dispatchEvent(new Event('input')); toast('That didn\'t go through. Your message is back in the box.'); }
    }));
  };
  const Talk = window.SpeechRecognition || window.webkitSpeechRecognition; let ear = null;
  if (Talk) { $('micBtn').classList.remove('hidden'); $('micBtn').onclick = () => {
    if (ear) { ear.stop(); return; } const had = $('box').value.trim(); ear = new Talk(); ear.continuous = true; ear.interimResults = true; ear.lang = navigator.language || 'en-US';
    ear.onresult = (e) => { $('box').value = [had, [...e.results].map((r) => r[0].transcript).join('').trim()].filter(Boolean).join(' '); $('box').dispatchEvent(new Event('input')); };
    ear.onerror = (e) => { if (e.error === 'not-allowed') toast('Allow the microphone for this site to talk to Jaxed.'); else if (e.error !== 'no-speech' && e.error !== 'aborted') toast('The microphone stopped. Try again.'); };
    ear.onend = () => { ear = null; $('micBtn').classList.remove('on'); }; try { ear.start(); $('micBtn').classList.add('on'); } catch (_) { ear = null; }
  }; }
  $('box').addEventListener('keydown', (e) => { if (e.key === 'Enter' && ear) ear.stop(); });
  const fold = (on) => { document.body.classList.toggle('folded', on); try { localStorage.setItem('jxFold', on ? '1' : ''); } catch (_) {} };
  try { if (localStorage.getItem('jxFold')) document.body.classList.add('folded'); } catch (_) {}
  $('sFold').onclick = () => (matchMedia('(min-width:900px)').matches ? fold(true) : menu(false));
  document.querySelectorAll('.menuBtn').forEach((b) => (b.onclick = () => (matchMedia('(min-width:900px)').matches ? fold(false) : menu(true))));
  document.addEventListener('click', () => { if ($('sPop')) $('sPop').classList.add('hidden'); });
  // ---- KEYBOARD_V1: iPhone keeps the page full height behind the keyboard, so the chat is sized to what is really visible ----
  const M = $('msgs'), vv = window.visualViewport; let atEnd = true, kept = 0;
  new MutationObserver(() => { const on = !$('thread').classList.contains('hidden'); if (on === document.body.classList.contains('chatting')) return; if (on) kept = window.scrollY; document.body.classList.toggle('chatting', on); if (!on) window.scrollTo(0, kept); }).observe($('thread'), { attributes: true, attributeFilter: ['class'] });
  let high = 0; const stick = () => { high = M.clientHeight; if (atEnd && M.querySelector('.m')) M.scrollTop = M.scrollHeight; };
  // Only a real scroll changes the answer, not the list getting shorter under the reader.
  M.addEventListener('scroll', () => { if (M.clientHeight === high) atEnd = M.scrollHeight - M.scrollTop - M.clientHeight < 80; }, { passive: true });
  $('box').addEventListener('input', () => requestAnimationFrame(stick));
  // The box growing or the keyboard opening makes the messages shorter. Whoever was reading the newest one still sees it.
  new ResizeObserver(stick).observe(M);
  const fit = () => {
    // iPhone shrinks innerHeight along with the visible part, so compare with the page's own full height.
    const full = Math.max(window.innerHeight, document.documentElement.clientHeight), kb = vv.scale < 1.05 && full - vv.height > 120, b = document.body;
    b.style.setProperty('--vvh', `${vv.height}px`); b.style.setProperty('--vvt', `${vv.offsetTop}px`); b.classList.toggle('kb', kb);
  };
  if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); fit(); }
  // Opening a bot from the Crew list keeps the sidebar in step.
  const open0 = openThread; openThread = function (id) { if (redo) { redo = null; $('box').value = ''; drawRedo(); } if (ear) ear.stop(); open0(id); const a = agents.find((x) => x.id === id); if (a && a.kind !== 'chat') { where = 'crew'; } $('box').placeholder = a && a.kind !== 'chat' ? `Message ${a.name}` : 'Ask Jaxed anything'; drawSide(); };
  $('back').onclick = () => go('crew', leave);
  window.enterHome = () => {
    document.body.classList.add('in'); side.classList.remove('hidden'); projects = [];
    keep(db.collection(`users/${uid}/projects`).onSnapshot((s) => { projects = s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => !p.archived).sort((a, b) => a.name.localeCompare(b.name)); drawSide(); redraw(); }, () => {}));
    newChat();
  };
  const screen0 = screen; screen = function (name) { screen0(name); if (name !== 'home') { document.body.classList.remove('in', 'nav'); side.classList.add('hidden'); scrim.classList.add('hidden'); pendingChat = null; projects = []; $('sList').innerHTML = ''; $('sFoot').innerHTML = ''; } };
  // On a slow connection the account can be ready before this file is.
  if (uid && !$('home').classList.contains('hidden')) enterHome();
})();
