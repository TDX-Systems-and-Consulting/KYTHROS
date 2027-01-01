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
  .pg .in{max-width:760px}
  @media screen and (min-width:900px){.pg .in{max-width:1200px}.pg .pgSvg{display:block;max-width:660px;margin-left:auto;margin-right:auto}}
  .pgHead{margin:6px 0 18px}.pgHead h1{font-size:28px;line-height:1.15;margin:0;overflow-wrap:anywhere;text-wrap:balance}.pgHead p{margin:8px 0 0;color:#b4b4b4;font-size:15px}
  .pgTop .sp{flex:1}.pgTop .act{background:#2c2c2c;border-radius:12px;padding:0 14px;font-size:14px;font-weight:600}
  .rich{white-space:normal;overflow-wrap:anywhere}.rich>*{margin:0 0 9px}.rich>*:last-child{margin-bottom:0}.rich h4{font-size:1.06em;margin-top:14px}.rich h4:first-child{margin-top:0}.rich ul,.rich ol{padding-left:20px}.rich li{margin:3px 0}.rich a{color:#93b4ff}.rich code{background:#0004;border-radius:4px;padding:1px 4px}
  /* TABLE_PHONE_V1: a column is never narrower than its longest word. On a phone, two columns become cards and wider tables scroll inside their box. */
  .rich .tw{overflow-x:auto;-webkit-overflow-scrolling:touch}.rich .tw .c{overflow-wrap:break-word;word-break:normal}.rich table{border-collapse:collapse;font-size:.92em}.rich th,.rich td{border:1px solid #ffffff24;padding:5px 9px;text-align:left}
  .pgStats{display:grid;grid-template-columns:repeat(auto-fit,minmax(128px,1fr));gap:10px;margin-bottom:12px}
  .pgStats>div{background:var(--panel);border-radius:16px;padding:14px 16px}.pgStats b{display:block;font-size:25px;line-height:1.15;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.pgStats span{color:#b4b4b4;font-size:13px}
  .pgB.tip{background:#16233f}.pgB.warning{background:#3a2c0c}.pgB.tip h3,.pgB.warning h3{color:var(--text)}
  .pgTw{overflow-x:auto;margin:0 -16px;padding:0 16px}.pgT{border-collapse:collapse;width:100%;font-size:15px}.pgT th{color:#b4b4b4;font-weight:600;font-size:13px;text-align:left;padding:0 14px 8px 0;vertical-align:bottom}.pgT td{border-top:1px solid var(--line);padding:10px 14px 10px 0;vertical-align:top;min-width:64px}.pgT .n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.pgT tr.tot td{font-weight:700}
  .pgTabs{display:flex;gap:6px;overflow-x:auto;margin:0 -16px 12px;padding:0 16px 4px;scrollbar-width:none}.pgTabs button{flex:none;min-height:40px;padding:0 15px;border-radius:20px;background:#2c2c2c;font-size:14px;font-weight:600}.pgTabs button[aria-selected=true]{background:var(--accent);color:#fff}
  .pgPane h4{display:none;margin:0 0 4px;font-size:17px}.pgPane .sum{color:#b4b4b4;font-size:14px;margin:0 0 6px}.pgPane[hidden]{display:none}
  .pgIt{display:flex;gap:12px;padding:12px 0;border-top:1px solid var(--line);align-items:flex-start}.pgIt:first-of-type{border-top:0}.pgIt .tag{flex:0 0 84px;font-size:13px;font-weight:600;color:#93b4ff;padding-top:2px;overflow-wrap:anywhere}.pgIt .bd{flex:1;min-width:0;overflow-wrap:anywhere}.pgIt small{display:block;color:#b4b4b4;font-size:14px;margin-top:3px}.pgIt input{width:22px;height:22px;margin:0;flex:none;accent-color:var(--accent)}.pgIt.on .bd{color:var(--muted);text-decoration:line-through}
  .pgLink{display:block;padding:11px 0;border-top:1px solid var(--line);color:#93b4ff;overflow-wrap:anywhere}.pgLink small{display:block;color:var(--muted)}
  .pgSvg{width:100%;height:auto;display:block}
  @media print{@page{margin:14mm}:root,html,body,#page{color-scheme:light!important}html,body{background:#fff!important}#page .pgSvg text{fill:#222!important}body>*:not(#page){display:none!important}
    #page,#page *{color:#111!important;background:transparent!important;box-shadow:none!important}#page{position:static;overflow:visible;padding:0;font-size:12px}
    #page .noP,#page .pgTabs,#page form,#page .pgCount button,#page [data-x]{display:none!important}.pgB,.pgStats>div{border:1px solid #ccc;break-inside:avoid;padding:10px 12px}.pgB.long{break-inside:auto}
    .pgPane[hidden]{display:block!important}.pgPane h4{display:block}.pgPane{break-inside:avoid;margin-bottom:12px}.pgIt,.pgT td,.pgLink{border-color:#ddd}.pgIt small,.pgHead p,.pgStats span,.pgT th,.pgPane .sum{color:#444!important}.pgIt.on .bd{text-decoration:none}.pgTw{overflow:visible}.pgSvg .bar{fill:#3b62c4!important}}
  .pgNote{overflow-wrap:anywhere}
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

  // RICH_V1: turns a bot's plain-text formatting into real formatting. Everything is escaped first,
  // so nothing a bot (or an email it read) writes can become live HTML.
  const inline = (t) => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,!?:;]|$)/g, '$1<i>$2</i>')
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)"'<>]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/(^|[\s(])(https:\/\/[^\s<>"')]+[^\s<>"').,;:!?])/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
  window.rich = function (text) {
    const L = String(text == null ? '' : text).replace(/\r/g, '').split('\n'), out = []; let i = 0, m;
    const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    while (i < L.length) {
      const l = L[i];
      if (!l.trim()) { i++; continue; }
      if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { i++; continue; }
      if ((m = /^\s*```(\w*)/.exec(l))) { const code = []; i++; while (i < L.length && !/^\s*```\s*$/.test(L[i])) code.push(L[i++]); i++; out.push(`<div class="codeBox"><div><span>${esc(m[1] || 'text')}</span><button class="codeCopy">Copy</button></div><pre><code>${esc(code.join('\n'))}</code></pre></div>`); continue; }
      if (/^\s*>/.test(l)) { const q = []; while (i < L.length && /^\s*>/.test(L[i])) q.push(L[i++].replace(/^\s*>\s?/, '')); out.push(`<blockquote>${window.rich(q.join('\n'))}</blockquote>`); continue; }
      if ((m = /^\s*#{1,6}\s+(.*)/.exec(l))) { out.push(`<h4>${inline(m[1])}</h4>`); i++; continue; }
      if (/^\s*\|.*\|/.test(l) && /^[\s|:-]+$/.test(L[i + 1] || 'x') && /-/.test(L[i + 1])) {
        const head = cells(l); i += 2; const rows = [];
        while (i < L.length && /^\s*\|/.test(L[i])) rows.push(cells(L[i++]));
        out.push(`<div class="tw ${head.length === 2 ? 'two' : head.length > 2 ? 'many' : ''}" ${head.length > 2 ? 'tabindex="0" role="region" aria-label="Table"' : ''}><table><tr>${head.map((c) => `<th><div class="c">${inline(c)}</div></th>`).join('')}</tr>${rows.map((r) => `<tr>${head.map((_, k) => `<td><div class="c">${inline(r[k] || '')}</div></td>`).join('')}</tr>`).join('')}</table></div>`); continue;
      }
      const li = /^\s*(?:([-*•])|(\d+)[.)])\s+(.*)/;
      if ((m = li.exec(l))) {
        const num = !!m[2], items = [], start = m[2];
        while (i < L.length && (m = li.exec(L[i])) && !!m[2] === num) { items.push(inline(m[3])); i++; if (!(L[i] || '').trim() && li.test(L[i + 1] || '') && !!li.exec(L[i + 1])[2] === num) i++; }
        out.push(num ? `<ol start="${+start}">${items.map((x) => `<li>${x}</li>`).join('')}</ol>` : `<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>`); continue;
      }
      const p = []; while (i < L.length && L[i].trim() && !/^\s*(#{1,6}\s|>|```|[-*•]\s|\d+[.)]\s|\|.*\|)/.test(L[i])) p.push(inline(L[i++]));
      if (!p.length) p.push(inline(L[i++]));
      out.push(`<p>${p.join('<br>')}</p>`);
    }
    return `<div class="rich">${out.join('')}</div>`;
  };

  // A column is numbers when every filled cell is one ($1,200, 45%, 3.5 lb ok).
  const isNum = (c) => /^[-+~≈]?\s*\$?\s*[-+]?\d[\d,]*(\.\d+)?\s*(%|[a-zA-Z]{1,5})?$/.test(c);
  function drawTable(b, el) {
    const numCol = b.columns.map((_, i) => { const v = b.rows.map((r) => r.cells[i]).filter(Boolean); return i > 0 && v.length > 0 && v.every(isNum); });
    el.innerHTML = `<h3>${esc(b.label)}</h3><div class="pgTw"><table class="pgT"><thead><tr>${b.columns.map((c, i) => `<th class="${numCol[i] ? 'n' : ''}">${esc(c)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr class="${/^(grand )?total\b/i.test(r.cells[0]) ? 'tot' : ''}">${r.cells.map((c, i) => `<td class="${numCol[i] ? 'n' : ''}">${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  // Opens on today when the tabs are weekdays.
  function firstTab(b) {
    const w = new Date(today() + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }).toLowerCase();
    const i = b.tabs.findIndex((t) => t.title.toLowerCase().startsWith(w)); return i < 0 ? 0 : i;
  }
  function drawTabs(b, el) {
    const c = (((S.days.all || {}).checks) || {})[b.id] || {}, at = Math.min(S.tab[b.id] == null ? firstTab(b) : S.tab[b.id], b.tabs.length - 1); S.tab[b.id] = at;
    const x = el.querySelector('.pgTabs') ? el.querySelector('.pgTabs').scrollLeft : null, all = b.tabs.flatMap((t) => t.items);
    el.innerHTML = `<h3>${esc(b.label)}${b.check ? ` · ${all.filter((i) => c[i.id]).length} of ${all.length} done` : ''}</h3><div class="pgTabs" role="tablist">${b.tabs.map((t, i) => `<button role="tab" aria-selected="${i === at}" data-t="${i}">${esc(t.title)}${b.check && t.items.every((k) => c[k.id]) ? ' ✓' : ''}</button>`).join('')}</div>` +
      b.tabs.map((t, i) => `<div class="pgPane" role="tabpanel" ${i === at ? '' : 'hidden'}><h4>${esc(t.title)}</h4>${t.summary ? `<p class="sum">${inline(t.summary)}</p>` : ''}${t.items.map((k) => `<${b.check ? 'label' : 'div'} class="pgIt${b.check && c[k.id] ? ' on' : ''}">${b.check ? `<input type="checkbox" data-i="${esc(k.id)}" ${c[k.id] ? 'checked' : ''}>` : ''}${k.label ? `<span class="tag">${esc(k.label)}</span>` : ''}<span class="bd">${inline(k.text)}${k.detail ? `<small>${inline(k.detail)}</small>` : ''}</span></${b.check ? 'label' : 'div'}>`).join('')}</div>`).join('');
    const bar = el.querySelector('.pgTabs'); if (x != null) bar.scrollLeft = x; else { const on = bar.children[at]; bar.scrollLeft = Math.max(0, on.offsetLeft - bar.offsetLeft - 60); }
    bar.querySelectorAll('button').forEach((k) => (k.onclick = () => { S.tab[b.id] = +k.dataset.t; drawTabs(b, el); }));
    el.querySelectorAll('input').forEach((k) => (k.onchange = () => dayRef('all').set({ checks: { [b.id]: { [k.dataset.i]: k.checked } }, updatedAt: FV.serverTimestamp() }, { merge: true }).catch(oops)));
  }
  function drawChart(b, el) {
    const W = 640, H = 260, top = 32, bot = 34, v = b.points.map((p) => p.value), hi = Math.max(0, ...v), lo = Math.min(0, ...v), span = hi - lo || 1, n = v.length, w = W / n;
    const y = (q) => top + (H - top - bot) * (hi - q) / span, val = (q) => (b.unit === '$' ? (q < 0 ? '-$' : '$') + fmt(Math.abs(q)) : fmt(q) + (b.unit && b.unit !== '$' ? (b.unit === '%' ? '%' : ' ' + b.unit) : ''));
    const every = Math.ceil(n / 7), show = (i) => i % every === 0 || i === n - 1;
    const body = b.kind === 'line'
      ? `<polyline fill="none" stroke="#3b82f6" stroke-width="3" stroke-linejoin="round" points="${v.map((q, i) => `${w * (i + 0.5)},${y(q)}`).join(' ')}"/>` + v.map((q, i) => `<circle class="bar" cx="${w * (i + 0.5)}" cy="${y(q)}" r="4" fill="#3b82f6"/>`).join('')
      : v.map((q, i) => `<rect class="bar" x="${w * i + w * 0.15}" width="${w * 0.7}" y="${Math.min(y(q), y(0))}" height="${Math.max(1, Math.abs(y(q) - y(0)))}" rx="3" fill="#3b82f6"/>`).join('');
    el.innerHTML = `<h3>${esc(b.label)}</h3><svg class="pgSvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(b.points.map((p) => `${p.label}: ${val(p.value)}`).join(', '))}"><line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="#666"/>${body}${b.points.map((p, i) => show(i) ? `<text x="${w * (i + 0.5)}" y="${H - 6}" text-anchor="middle" font-size="20" fill="#b4b4b4">${esc(p.label.slice(0, 9))}</text><text x="${w * (i + 0.5)}" y="${(p.value < 0 ? y(p.value) + 22 : y(p.value) - 8)}" text-anchor="middle" font-size="20" fill="#f0f0f0">${esc(val(p.value))}</text>` : '').join('')}</svg>`;
  }
  // The page as plain text, for Share: what someone sees when it is texted to them.
  function asText(p) {
    const c = (id) => (((S.days.all || {}).checks) || {})[id] || {}, plain = (t) => String(t).replace(/\*\*|`|^#+ /gm, '');
    return [p.title, p.subtitle || '', ...(p.blocks || []).map((b) => {
      const h = b.label ? b.label.toUpperCase() + '\n' : '';
      if (b.type === 'note') return h + plain(b.text);
      if (b.type === 'stats') return h + b.stats.map((s) => `${s.label}: ${s.value}`).join('\n');
      if (b.type === 'table') return h + b.rows.map((r) => '- ' + r.cells.map((x, i) => (i && x ? `${b.columns[i]}: ${plain(x)}` : plain(x))).filter(Boolean).join(', ')).join('\n');
      if (b.type === 'tabs') return h + b.tabs.map((t) => `${t.title}\n` + t.items.map((k) => `- ${k.label ? k.label + ': ' : ''}${plain(k.text)}`).join('\n')).join('\n\n');
      if (b.type === 'checklist') return h + b.items.map((k) => `${b.reset !== 'daily' && c(b.id)[k.id] ? '[x]' : '[ ]'} ${k.text}`).join('\n');
      if (b.type === 'links') return h + b.links.map((l) => `${l.label}: ${l.url}`).join('\n');
      if (b.type === 'chart') return h + b.points.map((q) => `${q.label}: ${fmt(q.value)}`).join('\n');
      return '';
    })].filter(Boolean).join('\n\n');
  }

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
      if (b.type === 'counter') drawCounter(b, el); else if (b.type === 'checklist') drawChecks(b, el); else if (b.type === 'log') drawRows(b, el); else if (b.type === 'tabs') drawTabs(b, el);
    }
  }
  function layout() {
    const p = S.page; S.els = {};
    $('pageIn').innerHTML = `<div class="pgTop noP"><button id="pgBack" style="font-size:28px" aria-label="Back">‹</button><span class="sp"></span><button id="pgShare" class="act">Share</button><button id="pgPdf" class="act">Print / PDF</button></div><header class="pgHead"><h1>${esc(p.title)}</h1>${p.subtitle ? `<p>${esc(p.subtitle)}</p>` : ''}</header><div id="pgBody"></div><p class="pgSum">Built by ${esc(p.agentName)}.<span class="noP"> Your taps are saved. Want it different? Just tell ${esc(p.agentName)}.</span></p><button id="pgRm" class="noP" style="color:var(--muted);font-size:14px;min-height:44px">Remove this page</button>`;
    $('pgPdf').onclick = () => { const was = document.title; document.title = p.title; window.print(); document.title = was; };
    $('pgShare').onclick = async () => {
      const text = asText(p);
      try { if (navigator.share) await navigator.share({ title: p.title, text }); else { await navigator.clipboard.writeText(text); toast('Copied. Paste it into a text or email.'); } }
      catch (e) { if (e.name !== 'AbortError') toast('Sharing is blocked here. Use Print / PDF.'); }
    };
    $('pgBack').onclick = close;
    $('pgRm').onclick = async () => {
      const b = $('pgRm'); if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again'; b.style.color = 'var(--danger)'; return; }
      try { await db.doc(`users/${uid}/pages/${S.pid}`).update({ archived: true }); close(); showPages(); toast('Removed. You can bring it back from Pages.'); } catch (e) { oops(e); }
    };
    for (const b of p.blocks || []) {
      const el = Object.assign(document.createElement('section'), { className: 'pgB' }); el.dataset.b = b.id; S.els[b.id] = el; $('pgBody').appendChild(el);
      if (b.type === 'note') { if (b.tone) el.classList.add(b.tone); el.innerHTML = `${b.label ? `<h3>${esc(b.label)}</h3>` : ''}<div class="pgNote">${rich(b.text)}</div>`; }
      if (b.type === 'stats') { el.className = ''; el.innerHTML = `${b.label ? `<h3 class="pgSum">${esc(b.label)}</h3>` : ''}<div class="pgStats">${b.stats.map((s) => `<div><b>${esc(s.value)}</b><span>${esc(s.label)}</span></div>`).join('')}</div>`; }
      if (b.type === 'table') drawTable(b, el);
      if (b.type === 'chart') drawChart(b, el);
      if (b.type === 'links') el.innerHTML = `<h3>${esc(b.label)}</h3>${b.links.map((l) => `<a class="pgLink" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}<small>${esc(l.url.replace(/^https:\/\/(www\.)?/, '').split('/')[0])}</small></a>`).join('')}`;
      if (['tabs', 'table'].includes(b.type)) el.classList.add('long');
      if (b.type === 'log') buildLog(b, el);
    }
    refresh();
  }
  window.openPage = function (pid) {
    close(); S = { pid, page: null, days: {}, rows: [], els: {}, tab: {}, drawn: '' };
    $('pageIn').innerHTML = '<div class="empty">Opening…</div>'; root.classList.remove('hidden'); root.scrollTop = 0;
    const ref = db.doc(`users/${uid}/pages/${pid}`), bad = (e) => { $('pageIn').innerHTML = `<div class="empty">Couldn't open this page. ${esc(e.message || '')}<p><button class="btn" id="pgBack">Back</button></p></div>`; $('pgBack').onclick = close; };
    let shape = '';
    unsubs.push(ref.onSnapshot((s) => {
      if (!S) return; if (!s.exists || s.data().archived) return bad({ message: 'It was removed.' });
      S.page = s.data(); const k = JSON.stringify([S.page.title, S.page.subtitle, S.page.blocks]); if (k !== shape) { shape = k; layout(); }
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
    sheet(`<h2>Pages <button id="sheetClose" style="font-size:26px">×</button></h2><p style="color:var(--muted);font-size:14px;margin-top:0">Plans, reports, trackers and lists your Crew built for you.</p>` +
      (on.map((p) => `<button class="modeItem" data-p="${esc(p.id)}"><b>${p.private ? '🔒 ' : ''}${esc(p.title)}</b><small>${esc(p.agentName)} · ${when(p.updatedAt)}</small></button>`).join('') || '<div class="empty">None yet. Ask any bot for a plan, a comparison or a tracker.</div>') +
      (off.length ? '<div class="group" style="padding-left:0">Removed</div>' + off.map((p) => `<div class="fact"><div>${esc(p.title)}</div><button class="btn" data-un="${esc(p.id)}">Bring back</button></div>`).join('') : ''));
    document.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => openPage(b.dataset.p)));
    document.querySelectorAll('[data-un]').forEach((b) => (b.onclick = async () => { try { await db.doc(`users/${uid}/pages/${b.dataset.un}`).update({ archived: false }); showPages(); } catch (e) { oops(e); } }));
  };
  window.pageButtons = (m) => (m.pages || []).map((p) => `<button class="pgOpen" data-open="${esc(p.id)}">📊 Open ${esc(p.title)}</button>`).join('');
})();
