// AVATARS_V1: your own photo on each bot. Photos are shrunk on this device and saved only in
// your private data (users/{uid}/avatars/{agentId}); they are never public files.
(function () {
  const norm = (s) => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
  // Other names a file may use for a bot id.
  const ALSO = {
    're-license': ['real estate license'], 're-investor': ['real estate investor'], 'weight': ['weight management'],
    'liquor-murders': ['st louis liquor murders', 'saint louis liquor murders'], 'ink-method': ['ink method'],
    'jobsmetrix-bot': ['jobsmetrix bot', 'jobsmetrix'], 'jtxd-marketing': ['jtxd marketing'], 'marketing': ['jtxd marketing'],
    'credit-coach': ['credit coach'], 'trading-desk': ['trading desk'], 'business-finance': ['business finance'],
  };

  // "02 Real Estate License - Anna.jpg" -> "real estate license" -> the bot with that name.
  function matchBot(file, list) {
    const base = String(file).split(/[\\/]/).pop().replace(/\.[a-z0-9]+$/i, '').replace(/^\s*\d+[\s._-]*/, '');
    const want = norm(base.split(/\s+-\s+/)[0]);
    const hit = list.find((a) => norm(a.name) === want) || list.find((a) => norm(a.id) === want)
      || list.find((a) => (ALSO[a.id] || []).includes(want));
    return hit ? hit.id : '';
  }

  async function shrink(blob) {
    const bmp = await createImageBitmap(blob);
    const side = Math.min(bmp.width, bmp.height), size = Math.min(512, side);
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    x.fillStyle = '#1a1a1f'; x.fillRect(0, 0, size, size);
    x.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
    for (const q of [0.85, 0.7, 0.5]) { const d = c.toDataURL('image/jpeg', q); if (d.length < 390000) return d; }
    throw new Error('too large');
  }

  // Minimal zip reader: unpacks the images in a .zip, or the parts of a Word/Excel file named by `want`.
  async function unzip(file, want) {
    if (file.size > 100e6) throw new Error('That zip is too big.');
    const buf = await file.arrayBuffer(), v = new DataView(buf), out = [];
    let e = buf.byteLength - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('That zip could not be read.');
    let p = v.getUint32(e + 16, true);
    for (let i = 0, n = Math.min(v.getUint16(e + 10, true), want ? 5000 : 200); i < n && v.getUint32(p, true) === 0x02014b50; i++) {
      const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), full = v.getUint32(p + 24, true);
      const nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
      const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nl));
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      if (want ? !want.test(name) || full > 60e6 : !/\.(jpe?g|png|webp)$/i.test(name) || /(^|\/)(\.|__MACOSX)/.test(name) || full > 30e6) continue;
      const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
      let blob = new Blob([new Uint8Array(buf, start, size)]);
      if (how === 8) blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
      else if (how !== 0) continue;
      out.push({ name, blob });
    }
    return out;
  }

  window.readZip = unzip;

  const save = (batch, id, data) => batch.set(db.doc(`users/${uid}/avatars/${id}`), { data, at: firebase.firestore.FieldValue.serverTimestamp() });

  function choose(many, then) {
    const i = document.createElement('input'); i.type = 'file'; i.multiple = many; i.id = 'phFile'; i.style.display = 'none';
    i.accept = many ? 'image/*,.zip,application/zip' : 'image/*';
    i.onchange = () => { const f = [...i.files]; i.remove(); if (f.length) then(f).catch((e) => toast(e.message)); };
    const old = $('phFile'); if (old) old.remove();
    document.body.appendChild(i); i.click();
  }

  // botId: one bot's photo. null: a pile of photos, matched by name and checked by you before saving.
  window.pickPhotos = function (botId) {
    if (botId) return choose(false, async (f) => {
      const data = await shrink(f[0]).catch(() => { throw new Error('That file isn\'t a photo this browser can open.'); });
      const b = db.batch(); save(b, botId, data); await b.commit();
      $('sheet').classList.add('hidden'); toast('Photo saved.');
    });
    choose(true, async (files) => {
      toast('Reading photos…');
      let raw = [];
      for (const f of files) raw = raw.concat(/\.zip$/i.test(f.name) ? await unzip(f) : [{ name: f.name, blob: f }]);
      const pics = [], bad = [];
      for (const r of raw) { try { pics.push({ name: r.name.split('/').pop(), data: await shrink(r.blob) }); } catch (_) { bad.push(r.name.split('/').pop()); } }
      pics.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      if (!pics.length) throw new Error('No photos found in that.');
      review(pics, bad);
    });
  };

  function review(pics, bad) {
    const list = agents.slice().sort((a, b) => crewPos(a) - crewPos(b));
    pics.forEach((p) => { p.id = matchBot(p.name, list); });
    const miss = pics.filter((p) => !p.id).length;
    sheet(`<h2>Crew photos <button id="sheetClose" style="font-size:26px">×</button></h2>
      <p style="color:var(--muted);font-size:14px;margin-top:0">Check each match, then save. Only you can see these.${miss ? ` <b style="color:#fbbf24">${miss} photo${miss === 1 ? ' has' : 's have'} no matching bot in your Crew yet.</b>` : ''}</p>
      ${bad.length ? `<p style="color:var(--danger);font-size:14px">Couldn't open: ${esc(bad.join(', '))}</p>` : ''}` +
      pics.map((p, i) => `<div class="pickRow"><img src="${p.data}" alt=""><div class="n">${esc(p.name)}</div>
        <select data-i="${i}" aria-label="Bot for ${esc(p.name)}" class="${p.id ? '' : 'none'}"><option value="">Skip this one</option>${list.map((a) => `<option value="${esc(a.id)}"${a.id === p.id ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div>`).join('') +
      `<div class="btns" style="margin-top:16px"><button class="btn ok" id="phSave">Save photos</button></div><p id="phMsg" style="color:var(--danger);font-size:14px"></p>`);
    document.querySelectorAll('.pickRow select').forEach((s) => (s.onchange = () => { pics[+s.dataset.i].id = s.value; s.classList.toggle('none', !s.value); }));
    $('phSave').onclick = async () => {
      const use = pics.filter((p) => p.id), ids = use.map((p) => p.id);
      const twice = ids.find((id, i) => ids.indexOf(id) !== i);
      if (twice) { $('phMsg').textContent = `${agents.find((a) => a.id === twice).name} has two photos. Set one to "Skip this one".`; return; }
      if (!use.length) { $('phMsg').textContent = 'Pick a bot for at least one photo.'; return; }
      $('phSave').disabled = true; $('phSave').textContent = 'Saving…';
      try {
        const b = db.batch(); use.forEach((p) => save(b, p.id, p.data)); await b.commit();
        $('sheet').classList.add('hidden'); toast(`${use.length} photo${use.length === 1 ? '' : 's'} saved.`);
      } catch (e) { $('phSave').disabled = false; $('phSave').textContent = 'Save photos'; $('phMsg').textContent = 'Not saved: ' + e.message; }
    };
  }

  // Tap a bot's picture at the top of its chat.
  $('tBlob').onclick = () => {
    const a = agents.find((x) => x.id === openId); if (!a) return;
    sheet(`<h2>${esc(a.name)} <button id="sheetClose" style="font-size:26px">×</button></h2>
      <div style="display:flex;justify-content:center;margin:18px 0">${dmAvatar(a.id, { size: 260, title: a.name })}</div>
      <div class="btns" style="justify-content:center"><button class="btn ok" id="phOne">${dmHasPhoto(a.id) ? 'Change photo' : 'Add photo'}</button>${dmHasPhoto(a.id) ? '<button class="btn" id="phDel">Use standard picture</button>' : ''}</div>`);
    $('phOne').onclick = () => pickPhotos(a.id);
    if ($('phDel')) $('phDel').onclick = async () => {
      try { await db.doc(`users/${uid}/avatars/${a.id}`).delete(); $('sheet').classList.add('hidden'); } catch (e) { toast(e.message); }
    };
  };
})();
