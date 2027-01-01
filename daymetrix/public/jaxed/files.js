// FILES_V1: send photos and files to a bot, and open the PDFs a bot makes. Photos are shrunk on this device
// first. Word and Excel files are read here and sent as text. Everything saves only to your private data.
(function () {
  const PART = 900000, MAX = 9e6, FS = firebase.firestore.FieldValue;
  let picked = []; // waiting to be sent: { name, kind, type, b64, size, thumb }
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: `
  .clip{flex:none;width:44px;height:44px;border-radius:50%;background:var(--field);border:0;color:var(--text);font-size:19px;cursor:pointer}
  .tray{display:flex;gap:8px;overflow-x:auto;padding:10px 14px 0}.tray div{position:relative;flex:none;background:var(--field);border-radius:12px;padding:8px 30px 8px 10px;font-size:13px;max-width:200px;display:flex;align-items:center;gap:8px}.tray span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tray img{width:40px;height:40px;object-fit:cover;border-radius:8px}.tray button{position:absolute;right:2px;top:2px;width:28px;height:28px;color:var(--muted)}
  .fchips{display:flex;flex-wrap:wrap;gap:8px;max-width:86%}.fchips.mine{align-self:flex-end;justify-content:flex-end}
  .fchip{border:1px solid var(--line);background:var(--field);color:var(--text);border-radius:14px;padding:11px 14px;font-weight:600;text-align:left;font-size:15px;min-height:44px;overflow-wrap:anywhere}.fchip small{display:block;color:var(--muted);font-weight:400}.fchip.pic{padding:0;overflow:hidden;line-height:0}.fchip.pic img{width:150px;height:150px;object-fit:cover}.fchip.doc{border-color:var(--accent)}
  .job .bar{height:8px;border-radius:4px;background:var(--field);overflow:hidden;margin:10px 0 6px}.job .bar i{display:block;height:100%;background:var(--accent);transition:width .4s}` }));
  const box = $('cbox');
  const btn = Object.assign(document.createElement('button'), { className: 'cbtn', id: 'clipBtn', innerHTML: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>', title: 'Add photos or files' }); btn.setAttribute('aria-label', 'Add photos or files');
  $('modeBtn').before(btn);
  const tray = Object.assign(document.createElement('div'), { className: 'tray hidden', id: 'tray' }); box.prepend(tray);

  const toB64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('That file could not be read.')); r.readAsDataURL(blob); });
  function draw(bmp, max, q, square) {
    const s = square ? 1 : Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'), x = c.getContext('2d');
    if (square) { const e = Math.min(bmp.width, bmp.height); c.width = c.height = max; x.drawImage(bmp, (bmp.width - e) / 2, (bmp.height - e) / 2, e, e, 0, 0, max, max); }
    else { c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s)); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height); }
    return c.toDataURL('image/jpeg', q);
  }
  const xml = async (b) => new DOMParser().parseFromString(await b.text(), 'application/xml');
  const kids = (n, tag) => [...n.getElementsByTagName(tag)];
  async function wordText(file) {
    const z = await readZip(file, /^word\/document\.xml$/); if (!z.length) throw new Error('That Word file could not be read.');
    const d = await xml(z[0].blob), para = (p) => [...p.getElementsByTagName('*')].map((n) => (n.nodeName === 'w:t' ? n.textContent : n.nodeName === 'w:tab' ? '\t' : n.nodeName === 'w:br' ? '\n' : '')).join('');
    const out = []; const body = kids(d, 'w:body')[0]; if (!body) throw new Error('That Word file could not be read.');
    for (const n of body.children) { if (n.nodeName === 'w:p') out.push(para(n)); else if (n.nodeName === 'w:tbl') kids(n, 'w:tr').forEach((r) => out.push(kids(r, 'w:tc').map((c) => kids(c, 'w:p').map(para).join(' ')).join(' | '))); }
    return out.join('\n');
  }
  async function sheetText(file) {
    const z = await readZip(file, /^xl\/(workbook|sharedStrings|_rels\/workbook\.xml|worksheets\/sheet\d+)\.(xml|rels)$/), get = (n) => z.find((f) => f.name === n);
    if (!get('xl/workbook.xml')) throw new Error('That spreadsheet could not be read.');
    const wb = await xml(get('xl/workbook.xml').blob), rel = get('xl/_rels/workbook.xml.rels') ? kids(await xml(get('xl/_rels/workbook.xml.rels').blob), 'Relationship') : [];
    const ss = get('xl/sharedStrings.xml') ? kids(await xml(get('xl/sharedStrings.xml').blob), 'si').map((s) => kids(s, 't').map((t) => t.textContent).join('')) : [], out = [];
    for (const s of kids(wb, 'sheet')) {
      const r = rel.find((x) => x.getAttribute('Id') === s.getAttribute('r:id')), f = r && get('xl/' + r.getAttribute('Target').replace(/^\/?xl\//, '')); if (!f) continue;
      out.push(`## Sheet: ${s.getAttribute('name')}`);
      kids(await xml(f.blob), 'row').forEach((row) => { const line = kids(row, 'c').map((c) => { const v = kids(c, 'v')[0], t = c.getAttribute('t'), val = t === 's' ? ss[+(v && v.textContent)] : t === 'inlineStr' ? kids(c, 't').map((q) => q.textContent).join('') : v ? v.textContent : ''; return val === '' || val == null ? '' : `${c.getAttribute('r')}: ${val}`; }).filter(Boolean); if (line.length) out.push(line.join(' | ')); });
    }
    return out.join('\n') + '\n(Dates in Excel show here as day numbers counted from 1900.)';
  }
  async function prepare(file) {
    const n = file.name || 'photo.jpg', ext = (n.split('.').pop() || '').toLowerCase();
    if (/^image\//.test(file.type) || /^(jpe?g|png|webp|heic|heif|gif)$/.test(ext)) {
      let bmp; try { bmp = await createImageBitmap(file); } catch (_) { throw new Error(`This browser can't open ${n}. Save it as a JPG and try again.`); }
      const data = draw(bmp, 1568, 0.84), b64 = data.split(',')[1];
      return { name: n.replace(/\.[^.]+$/, '') + '.jpg', kind: 'image', type: 'image/jpeg', b64, size: Math.floor(b64.length * 0.75), thumb: draw(bmp, 200, 0.7, true) };
    }
    if (file.size > MAX) throw new Error(`${n} is over 9 MB. Send a smaller one, or just the pages you need.`);
    if (ext === 'pdf' || file.type === 'application/pdf') return { name: n, kind: 'pdf', type: 'application/pdf', b64: await toB64(file), size: file.size };
    let text;
    if (ext === 'docx') text = await wordText(file); else if (ext === 'xlsx' || ext === 'xlsm') text = await sheetText(file);
    else if (/^text\//.test(file.type) || /^(txt|csv|tsv|md|json|eml|ics|vcf|html?)$/.test(ext)) text = await file.text();
    else throw new Error(`Jaxed can't read .${ext} files yet. A photo, PDF, Word, Excel or text file works.`);
    if (!text.trim()) throw new Error(`${n} has no text in it.`);
    const blob = new Blob([text]); if (blob.size > MAX) throw new Error(`${n} has too much text to send.`);
    return { name: n, kind: 'text', type: 'text/plain', b64: await toB64(blob), size: blob.size };
  }
  function showTray() {
    tray.classList.toggle('hidden', !picked.length);
    tray.innerHTML = picked.map((f, i) => `<div>${f.thumb ? `<img src="${f.thumb}" alt="">` : '📄'}<span>${esc(f.name)}</span><button data-r="${i}" aria-label="Remove ${esc(f.name)}">✕</button></div>`).join('');
    tray.querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => { picked.splice(+b.dataset.r, 1); showTray(); }));
  }
  async function add(files) {
    btn.disabled = true;
    for (const f of files) { if (picked.length >= 10) { toast('Ten at a time.'); break; } try { picked.push(await prepare(f)); showTray(); } catch (e) { toast(e.message); } }
    btn.disabled = false; $('box').focus();
  }
  btn.onclick = () => {
    const i = Object.assign(document.createElement('input'), { type: 'file', multiple: true, id: 'fPick', accept: 'image/*,.pdf,.docx,.xlsx,.xlsm,.csv,.tsv,.txt,.md,.eml' }); i.style.display = 'none';
    const old = $('fPick'); if (old) old.remove(); document.body.appendChild(i); i.onchange = () => { const f = [...i.files]; i.remove(); add(f); }; i.click();
  };
  $('box').addEventListener('paste', (e) => { const f = [...((e.clipboardData && e.clipboardData.files) || [])]; if (f.length) { e.preventDefault(); add(f); } });
  const thread = box.parentNode; thread.addEventListener('dragover', (e) => e.preventDefault()); thread.addEventListener('drop', (e) => { e.preventDefault(); if (e.dataTransfer.files.length) add([...e.dataTransfer.files]); });

  // Adds files to a project instead of a message.
  window.pickInto = (aid, after) => {
    const i = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: 'image/*,.pdf,.docx,.xlsx,.xlsm,.csv,.tsv,.txt,.md,.eml' }); i.style.display = 'none'; document.body.appendChild(i);
    i.onchange = async () => { const list = [...i.files], keep = picked; i.remove(); picked = []; for (const f of list.slice(0, 10)) { try { toast(`Adding ${f.name}…`); picked.push(await prepare(f)); } catch (e) { toast(e.message); } } try { if (picked.length) { await uploadPicked(aid); toast('Added.'); } } catch (_) { toast('Those files didn\'t save. Try again.'); } picked = keep; showTray(); after(); }; i.click();
  };
  window.clearPicked = () => { picked = []; showTray(); };
  window.hasPicked = () => picked.length > 0;
  // Saves the waiting files for one bot and returns what the message carries. The bytes go first, so a message
  // never points at a file that isn't there.
  window.uploadPicked = async function (aid) {
    const out = [];
    for (const f of picked) {
      const ref = db.collection(`users/${uid}/files`).doc(), n = Math.ceil(f.b64.length / PART);
      for (let i = 0; i < n; i++) await ref.collection('parts').doc(String(i)).set({ d: f.b64.slice(i * PART, (i + 1) * PART) });
      await ref.set({ name: f.name.slice(0, 120), kind: f.kind, type: f.type, size: f.size, parts: n, aid, at: FS.serverTimestamp() });
      out.push({ id: ref.id, name: f.name.slice(0, 120), kind: f.kind, ...(f.thumb ? { thumb: f.thumb } : {}) });
    }
    clearPicked(); return out;
  };

  const okThumb = (t) => typeof t === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(t);
  window.fileChips = (m) => !(m.files || []).length ? '' : `<div class="fchips${m.role === 'user' ? ' mine' : ''}">${m.files.map((f) => f.kind === 'image' && okThumb(f.thumb) ? `<button class="fchip pic" data-file="${esc(f.id)}" aria-label="Open ${esc(f.name)}"><img src="${f.thumb}" alt="${esc(f.name)}"></button>` : `<button class="fchip${m.role === 'user' ? '' : ' doc'}" data-file="${esc(f.id)}">📄 ${esc(f.name)}<small>${f.pages ? `PDF · ${+f.pages} page${f.pages === 1 ? '' : 's'} · tap to open` : 'Tap to open'}</small></button>`).join('')}</div>`;
  window.openFile = async function (id) {
    try {
      toast('Opening…');
      const s = await db.doc(`users/${uid}/files/${id}`).get(); if (!s.exists) throw new Error('That file was removed.');
      const m = s.data(), parts = await Promise.all(Array.from({ length: m.parts }, (_, i) => db.doc(`users/${uid}/files/${id}/parts/${i}`).get()));
      const bin = atob(parts.map((p) => p.data().d).join('')), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
      const type = m.kind === 'image' ? 'image/jpeg' : m.kind === 'pdf' ? 'application/pdf' : 'text/plain;charset=utf-8', name = m.kind === 'text' && !/\.(txt|csv|md)$/i.test(m.name) ? m.name + '.txt' : m.name;
      const file = new File([a], name, { type }), url = URL.createObjectURL(file); setTimeout(() => URL.revokeObjectURL(url), 30 * 60000);
      const share = navigator.canShare && navigator.canShare({ files: [file] });
      sheet(`<h2 style="overflow-wrap:anywhere">${esc(m.name)} <button id="sheetClose" style="font-size:26px">×</button></h2>${m.kind === 'image' ? `<img src="${url}" alt="" style="width:100%;border-radius:12px">` : ''}
        <div class="btns" style="margin:14px 0"><a class="btn ok" href="${url}" target="_blank" rel="noopener" style="text-decoration:none">Open</a><a class="btn" href="${url}" download="${esc(name)}" style="text-decoration:none">Save</a>${share ? '<button class="btn" id="fShare">Share</button>' : ''}</div>`);
      if (share) $('fShare').onclick = () => navigator.share({ files: [file] }).catch(() => {});
    } catch (e) { toast(e.message || 'That file could not be opened.'); }
  };

  // Long documents being written in the background.
  window.jobCards = (aid) => jobList.filter((j) => j.agentId === aid).map((j) => {
    const n = (j.done || []).length, paused = j.status === 'paused', pct = j.phase === 'write' ? (n / j.total) * 90 : j.phase === 'finish' ? 98 : 93;
    return `<div class="card appr job"><b>${esc(j.title)}</b><div class="bar"><i style="width:${Math.max(3, pct)}%"></i></div><div class="k">${paused ? `Paused with ${n} of ${j.total} sections written. ${esc(j.error || '')}` : j.phase === 'write' ? `Writing: ${n} of ${j.total} sections done. You can close the app.` : j.phase === 'finish' ? 'Making the PDF…' : 'Reading it back and fixing mistakes…'}</div>
      <div class="btns">${paused ? `<button class="btn ok" data-j="${esc(j.id)}" data-s="running">Continue</button>` : ''}<button class="btn no" data-j="${esc(j.id)}" data-s="stopped">Stop</button></div></div>`;
  }).join('');
  window.wireFiles = (root) => {
    root.querySelectorAll('[data-file]').forEach((b) => (b.onclick = () => openFile(b.dataset.file)));
    root.querySelectorAll('[data-j]').forEach((b) => (b.onclick = async () => {
      if (b.dataset.s === 'stopped' && !b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again to stop'; return; }
      b.disabled = true; try { await db.doc(`users/${uid}/jobs/${b.dataset.j}`).update({ status: b.dataset.s }); toast(b.dataset.s === 'stopped' ? 'Stopped.' : 'Picking up where it left off.'); } catch (e) { b.disabled = false; toast('That didn\'t work. Try again.'); }
    }));
  };
})();
