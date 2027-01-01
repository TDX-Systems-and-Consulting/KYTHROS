// PAGES_V1 (Travis 12/22/26): agents build pages, trackers and checklists in chat, saved to the account.
// An agent never writes code or HTML. It sends a list of blocks; this file cleans them and the app
// draws them. So a page can't run scripts, reach the internet, or see anything outside itself.
//   users/{uid}/pages/{pid}                the layout (written only here)
//   users/{uid}/pages/{pid}/days/{day}     counts and checkmarks for a Central-time day, or "all"
//   users/{uid}/pages/{pid}/entries/{eid}  log rows
const { chicagoParts } = require('./schedule');

const MAX_PAGES = 200, MAX_BLOCKS = 40, MAX_SIZE = 250000;
const para = (v, n) => String(v == null ? '' : v).replace(/\r/g, '').trim().slice(0, n);
const str = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const slug = (v) => str(v, 60).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const num = (v, d) => (v !== '' && v != null && Number.isFinite(Number(v)) ? Number(v) : d);
const pad = (n) => String(n).padStart(2, '0');
function dayKey(ms) { const p = chicagoParts(ms == null ? Date.now() : ms); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; }
function dayBack(day, n) { const [y, m, d] = day.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10); }
function validDay(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s; }

function uniqueId(want, fallback, used) {
  const base = slug(want) || slug(fallback) || 'item';
  let id = base; for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
  used.add(id); return id;
}

const BLOCK_TYPES = ['stats', 'note', 'table', 'tabs', 'chart', 'links', 'checklist', 'counter', 'log'];
// Clean a list of blocks from an agent. Returns { blocks } or { error }.
function cleanBlocks(raw) {
  if (!Array.isArray(raw) || !raw.length) return { error: 'blocks must be a list with at least one block.' };
  if (raw.length > MAX_BLOCKS) return { error: `A page can have at most ${MAX_BLOCKS} blocks.` };
  const used = new Set(), blocks = [];
  for (const b of raw) {
    if (!b || typeof b !== 'object') return { error: 'Every block must be an object.' };
    const label = str(b.label, 80);
    if (b.type === 'note') {
      const text = para(b.text, 12000);
      if (!text) return { error: 'A note block needs text.' };
      blocks.push({ id: uniqueId(b.id, label || 'note', used), type: 'note', label, text, ...(['tip', 'warning'].includes(b.tone) ? { tone: b.tone } : {}) }); continue;
    }
    // PAGES_V2: finished pages, not just trackers.
    if (b.type === 'stats') {
      const stats = (Array.isArray(b.stats) ? b.stats : []).slice(0, 8).map((s) => ({ value: str(s && s.value, 24), label: str(s && s.label, 60) })).filter((s) => s.value && s.label);
      if (!stats.length) return { error: 'A stats block needs stats, each with a value and a label.' };
      blocks.push({ id: uniqueId(b.id, label || 'stats', used), type: 'stats', label, stats }); continue;
    }
    if (!label) return { error: `The ${str(b.type, 20) || 'unknown'} block needs a label.` };
    const id = uniqueId(b.id, label, used);
    if (b.type === 'counter') {
      const goal = num(b.goal, 0), step = num(b.step, 1);
      blocks.push({ id, type: 'counter', label, goal: goal > 0 ? goal : 0, step: step > 0 ? step : 1, period: b.period === 'total' ? 'total' : 'day' });
    } else if (b.type === 'checklist') {
      const itemIds = new Set();
      const items = (Array.isArray(b.items) ? b.items : []).slice(0, 50)
        .map((it) => (typeof it === 'string' ? { text: it } : it || {})).filter((it) => str(it.text, 200))
        .map((it) => ({ id: uniqueId(it.id, it.text, itemIds), text: str(it.text, 200) }));
      if (!items.length) return { error: `Checklist "${label}" needs items.` };
      blocks.push({ id, type: 'checklist', label, items, reset: b.reset === 'daily' ? 'daily' : 'never' });
    } else if (b.type === 'log') {
      const fieldIds = new Set(), fields = [];
      for (const f of (Array.isArray(b.fields) ? b.fields : []).slice(0, 8)) {
        const fl = str(f && f.label, 60); if (!fl) continue;
        const kind = ['text', 'number', 'date', 'choice'].includes(f.kind) ? f.kind : 'text';
        const choices = kind === 'choice' ? (Array.isArray(f.choices) ? f.choices : []).map((c) => str(c, 60)).filter(Boolean).slice(0, 20) : null;
        if (kind === 'choice' && !choices.length) return { error: `Choice field "${fl}" needs choices.` };
        fields.push({ id: uniqueId(f.id, fl, fieldIds), label: fl, kind, ...(choices ? { choices } : {}) });
      }
      if (!fields.length) return { error: `Log "${label}" needs fields.` };
      blocks.push({ id, type: 'log', label, fields });
    } else if (b.type === 'table') {
      const columns = (Array.isArray(b.columns) ? b.columns : []).slice(0, 8).map((c) => str(c, 60));
      if (!columns.length || columns.some((c) => !c)) return { error: `Table "${label}" needs a name for every column (8 at most).` };
      // Firestore can't hold a list inside a list, so each row is stored as { cells: [...] }.
      const rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, 200).map((r) => Array.isArray(r) ? r : (r && r.cells) || []).filter((r) => r.length).map((r) => ({ cells: columns.map((_, i) => str(r[i], 400)) }));
      if (!rows.length) return { error: `Table "${label}" needs rows.` };
      blocks.push({ id, type: 'table', label, columns, rows });
    } else if (b.type === 'tabs') {
      const tabIds = new Set(), itemIds = new Set(), tabs = [];
      for (const t of (Array.isArray(b.tabs) ? b.tabs : []).slice(0, 31)) {
        const title = str(t && t.title, 40); if (!title) return { error: `Every tab in "${label}" needs a title.` };
        const items = (Array.isArray(t.items) ? t.items : []).slice(0, 40).filter((i) => i && str(i.text, 600))
          .map((i) => ({ id: uniqueId(i.id, `${title} ${str(i.label, 20) || str(i.text, 20)}`, itemIds), label: str(i.label, 40), text: str(i.text, 600), detail: str(i.detail, 600) }));
        if (!items.length) return { error: `Tab "${title}" is empty. Fill in every tab.` };
        tabs.push({ id: uniqueId(t.id, title, tabIds), title, summary: str(t.summary, 300), items });
      }
      if (!tabs.length) return { error: `"${label}" needs tabs.` };
      blocks.push({ id, type: 'tabs', label, check: b.check === true, tabs });
    } else if (b.type === 'chart') {
      const points = (Array.isArray(b.points) ? b.points : []).slice(0, 60).map((q) => ({ label: str(q && q.label, 24), value: num(q && q.value, null) }));
      if (!points.length || points.some((q) => q.value == null || !q.label)) return { error: `Chart "${label}" needs points, each with a label and a number.` };
      blocks.push({ id, type: 'chart', label, kind: b.kind === 'line' ? 'line' : 'bar', unit: str(b.unit, 8), points });
    } else if (b.type === 'links') {
      const links = (Array.isArray(b.links) ? b.links : []).slice(0, 30).map((l) => ({ label: str(l && l.label, 120), url: str(l && l.url, 600) })).filter((l) => l.label && /^https:\/\/[^\s"'<>]+$/.test(l.url));
      if (!links.length) return { error: `Links "${label}" needs links, each with a label and an https address.` };
      blocks.push({ id, type: 'links', label, links });
    } else return { error: `Unknown block type "${str(b.type, 20)}". Use ${BLOCK_TYPES.join(', ')}.` };
  }
  if (JSON.stringify(blocks).length > MAX_SIZE) return { error: 'That page is too big. Split it into two pages.' };
  return { blocks };
}

// Private lanes stay private both ways: other agents can't see a private agent's pages, and a
// private agent only works with its own. Layout changes: the agent that made it, or the lead.
const canSee = (page, aid, agent) => page.agentId === aid || (!page.private && !agent.private);
const canEdit = (page, aid, agent) => page.agentId === aid || (canSee(page, aid, agent) && (!!agent.lead || agent.kind === 'chat'));

function summary(page, dayDoc, allDoc) {
  const parts = [];
  for (const b of page.blocks || []) {
    const src = (b.type === 'counter' ? b.period === 'total' : b.reset !== 'daily') ? allDoc : dayDoc;
    if (b.type === 'counter') { const n = ((src || {}).counts || {})[b.id] || 0; parts.push(`${b.label}: ${n}${b.goal ? ' of ' + b.goal : ''} ${b.period === 'total' ? 'total' : 'today'}`); }
    if (b.type === 'checklist') { const c = ((src || {}).checks || {})[b.id] || {}; parts.push(`${b.label}: ${b.items.filter((i) => c[i.id]).length} of ${b.items.length} done`); }
    if (b.type === 'log') parts.push(`${b.label}: log`);
    if (b.type === 'tabs' && b.check) { const c = ((allDoc || {}).checks || {})[b.id] || {}, all = b.tabs.flatMap((t) => t.items); parts.push(`${b.label}: ${all.filter((i) => c[i.id]).length} of ${all.length} done`); }
  }
  return parts.join('; ');
}

const PAGE_TOOLS = [
  {
    name: 'page_save',
    description: 'Build a finished page for the user right now, or change one (pass id). It is saved to their account, works on their phone, and can be printed, saved as a PDF or shared. Use it for anything they will come back to: a plan, schedule, comparison, budget, research report, study guide, checklist, tracker. Do not file a build request for those. Build a page someone would be glad to be handed: open with stats or a short note that gives the bottom line, then the full content, then what to do next. Fill in everything: every day, every row, every step. Blocks, in the order shown: stats (headline numbers), note (text; tone tip or warning stands out), table (comparisons, budgets, lists), tabs (one tab per day, week, step or option; Mon-Sun tabs open on today; check:true adds saved checkboxes), chart (bar or line of real numbers), links (sources, https only), checklist (things to do or buy), counter (big + and - buttons; daily counters get a 14-day chart), log (a small form whose rows are kept). Add numbers up yourself and check the totals before saving. When changing a page, page_read it first and send every block with its id, or saved taps are lost from view.',
    input_schema: { type: 'object', properties: {
      id: { type: 'string', description: 'Existing page id to change; omit to create a new page' },
      title: { type: 'string' },
      subtitle: { type: 'string', description: 'One line: who or what it is for, and the dates' },
      blocks: { type: 'array', items: { type: 'object', properties: {
        id: { type: 'string', description: 'Keep the existing id when changing a page' },
        type: { type: 'string', enum: BLOCK_TYPES },
        stats: { type: 'array', items: { type: 'object', properties: { value: { type: 'string' }, label: { type: 'string' } }, required: ['value', 'label'] }, description: 'stats: up to 8 headline numbers' },
        columns: { type: 'array', items: { type: 'string' }, description: 'table' },
        rows: { type: 'array', items: { type: 'array', items: { type: 'string' } }, description: 'table: one list of cells per row, in column order' },
        check: { type: 'boolean', description: 'tabs: true gives every item a checkbox that is saved' },
        tabs: { type: 'array', items: { type: 'object', properties: { title: { type: 'string', description: 'Short: Mon, Week 1, Step 1' }, summary: { type: 'string' }, items: { type: 'array', items: { type: 'object', properties: { label: { type: 'string', description: 'Short tag: a time or a category' }, text: { type: 'string' }, detail: { type: 'string', description: 'Smaller second line' } }, required: ['text'] } } }, required: ['title', 'items'] }, description: 'tabs' },
        kind: { type: 'string', enum: ['bar', 'line'], description: 'chart' }, unit: { type: 'string', description: 'chart: $ or %' },
        points: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, value: { type: 'number' } }, required: ['label', 'value'] }, description: 'chart' },
        links: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, url: { type: 'string' } }, required: ['label', 'url'] } },
        tone: { type: 'string', enum: ['tip', 'warning'], description: 'note: makes it stand out' },
        label: { type: 'string' },
        goal: { type: 'number', description: 'counter: target number' },
        step: { type: 'number', description: 'counter: how much one tap adds (default 1)' },
        period: { type: 'string', enum: ['day', 'total'], description: 'counter: starts over each day, or one running total' },
        items: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, text: { type: 'string' } }, required: ['text'] }, description: 'checklist' },
        reset: { type: 'string', enum: ['daily', 'never'], description: 'checklist' },
        fields: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, label: { type: 'string' }, kind: { type: 'string', enum: ['text', 'number', 'date', 'choice'] }, choices: { type: 'array', items: { type: 'string' } } }, required: ['label', 'kind'] }, description: 'log' },
        text: { type: 'string', description: 'note: may use **bold**, - bullets and ## headings' },
      }, required: ['type'] } },
    }, required: ['title', 'blocks'] },
  },
  {
    name: 'page_read',
    description: 'Read one saved page: its blocks with ids, and what the user has logged over recent days. Use it before reporting on a tracker or changing a page.',
    input_schema: { type: 'object', properties: { id: { type: 'string' }, days: { type: 'integer', description: 'How many days back, 1-60 (default 14)' } }, required: ['id'] },
  },
  {
    name: 'page_log',
    description: 'Record something on a saved page when the user tells you in chat, e.g. "I sent 3 texts". counter: add (may be negative to correct). checklist: item + done. log: values keyed by field id. Only log what the user said happened.',
    input_schema: { type: 'object', properties: {
      id: { type: 'string' }, block: { type: 'string', description: 'Block id' },
      add: { type: 'number' }, item: { type: 'string', description: 'Checklist item id' }, done: { type: 'boolean' },
      values: { type: 'object', description: 'Log row, e.g. {"name":"Sam","amount":40}' },
      day: { type: 'string', description: 'YYYY-MM-DD if it was not today' },
    }, required: ['id', 'block'] },
  },
];
const PAGE_TOOL_NAMES = PAGE_TOOLS.map((t) => t.name);

async function listFor(db, uid, aid, agent) {
  const snap = await db.collection(`users/${uid}/pages`).where('archived', '==', false).get();
  return snap.docs.filter((d) => canSee(d.data(), aid, agent));
}
// Lines for the system prompt, with today's numbers, so an evening review knows where things stand.
async function promptLines(db, uid, aid, agent) {
  const docs = (await listFor(db, uid, aid, agent)).slice(0, 20), today = dayKey();
  const rows = await Promise.all(docs.map(async (d) => {
    const [a, b] = await Promise.all([d.ref.collection('days').doc(today).get(), d.ref.collection('days').doc('all').get()]);
    return `- ${d.id}: "${d.data().title}" (by ${d.data().agentName}) — ${summary(d.data(), a.data(), b.data())}`;
  }));
  return rows.join('\n');
}

async function runPageTool({ db, FieldValue, audit, uid, aid, agent, name, input, ctx }) {
  const col = db.collection(`users/${uid}/pages`);
  const pid = String(input.id || '').replace(/[^A-Za-z0-9_-]/g, '');
  const cur = pid ? await col.doc(pid).get() : null;
  const found = cur && cur.exists && !cur.data().archived && canSee(cur.data(), aid, agent);

  if (name === 'page_save') {
    const title = str(input.title, 80); if (!title) return 'The page needs a title.';
    const subtitle = str(input.subtitle, 200);
    const c = cleanBlocks(input.blocks); if (c.error) return c.error;
    if (input.id) {
      if (!found) return 'No page with that id. Check the Pages list.';
      if (!canEdit(cur.data(), aid, agent)) return `${cur.data().agentName} made that page. Use handoff to ask them to change it.`;
      const keep = new Map(c.blocks.map((b) => [b.id, b.type]));
      const lost = (cur.data().blocks || []).filter((b) => (['counter', 'checklist', 'log'].includes(b.type) || b.check) && keep.get(b.id) !== b.type).map((b) => b.label);
      await cur.ref.update({ title, ...(input.subtitle != null ? { subtitle } : {}), blocks: c.blocks, updatedAt: FieldValue.serverTimestamp() });
      await audit(uid, { agent: aid, type: 'page_change', page: pid, title });
      ctx.pages.set(pid, title);
      return `Updated "${title}".${lost.length ? ` No longer shown: ${lost.join(', ')} (its saved numbers are kept; send the same block id to bring it back).` : ''} An Open button is under your message.`;
    }
    const n = (await col.where('archived', '==', false).get()).size;
    if (n >= MAX_PAGES) return `The user already has ${MAX_PAGES} pages. Ask which one to remove first.`;
    const ref = await col.add({ title, subtitle, blocks: c.blocks, agentId: aid, agentName: agent.name || aid, private: !!agent.private, archived: false, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    await audit(uid, { agent: aid, type: 'page_create', page: ref.id, title });
    ctx.pages.set(ref.id, title);
    return `Built "${title}" (id ${ref.id}). It is live now: an Open button is under your message, and it stays under the Pages button. Block ids: ${c.blocks.map((b) => b.id).join(', ')}.`;
  }

  if (!found) return 'No page with that id. Check the Pages list.';
  const page = cur.data();
  if (name === 'page_read') {
    const n = Math.min(60, Math.max(1, Math.round(num(input.days, 14))));
    const from = dayBack(dayKey(), n - 1);
    const [days, rows] = await Promise.all([
      cur.ref.collection('days').get(),
      cur.ref.collection('entries').orderBy('at', 'desc').limit(100).get(),
    ]);
    const hist = {}; days.docs.forEach((d) => { if (d.id === 'all' || d.id >= from) { const v = d.data(); hist[d.id] = { counts: v.counts || {}, checks: v.checks || {} }; } });
    ctx.pages.set(pid, page.title);
    return JSON.stringify({ id: pid, title: page.title, subtitle: page.subtitle || '', madeBy: page.agentName, today: dayKey(), blocks: page.blocks, history: hist, rows: rows.docs.map((d) => d.data()).filter((r) => r.day >= from).map((r) => ({ block: r.block, day: r.day, values: r.values })) }).slice(0, 120000);
  }

  // page_log
  const b = (page.blocks || []).find((x) => x.id === String(input.block || ''));
  if (!b) return `No block with that id. This page has: ${(page.blocks || []).map((x) => x.id).join(', ')}.`;
  const today = dayKey(), day = input.day ? String(input.day) : today;
  if (!validDay(day) || day > today) return 'day must be a real date, YYYY-MM-DD, today or earlier.';
  let done;
  if (b.type === 'counter') {
    const add = num(input.add, null); if (add == null || !add || Math.abs(add) > 1e6) return 'Say how much to add (a number other than 0).';
    const ref = cur.ref.collection('days').doc(b.period === 'total' ? 'all' : day);
    const now = await db.runTransaction(async (tx) => {
      const s = await tx.get(ref); const was = (((s.data() || {}).counts) || {})[b.id] || 0; const next = Math.max(0, was + add);
      tx.set(ref, { counts: { [b.id]: next }, updatedAt: FieldValue.serverTimestamp() }, { merge: true }); return next;
    });
    done = `${b.label} is now ${now}${b.goal ? ' of ' + b.goal : ''}${b.period === 'total' ? '' : day === today ? ' today' : ' for ' + day}.`;
  } else if (b.type === 'checklist') {
    const it = b.items.find((i) => i.id === String(input.item || '')); if (!it) return `Which item? This list has: ${b.items.map((i) => i.id).join(', ')}.`;
    const on = input.done !== false;
    await cur.ref.collection('days').doc(b.reset === 'daily' ? day : 'all').set({ checks: { [b.id]: { [it.id]: on } }, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    done = `"${it.text}" marked ${on ? 'done' : 'not done'}.`;
  } else if (b.type === 'tabs' && b.check) {
    const all = b.tabs.flatMap((t) => t.items), it = all.find((i) => i.id === String(input.item || '')); if (!it) return `Which item? This block has: ${all.map((i) => i.id).join(', ')}.`;
    const on = input.done !== false;
    await cur.ref.collection('days').doc('all').set({ checks: { [b.id]: { [it.id]: on } }, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    done = `"${it.text}" marked ${on ? 'done' : 'not done'}.`;
  } else if (b.type === 'log') {
    const values = {};
    for (const f of b.fields) {
      const v = (input.values || {})[f.id]; if (v == null || v === '') continue;
      if (f.kind === 'number') { const x = num(v, null); if (x == null) return `${f.label} must be a number.`; values[f.id] = x; }
      else if (f.kind === 'choice') { if (!f.choices.includes(String(v))) return `${f.label} must be one of: ${f.choices.join(', ')}.`; values[f.id] = String(v); }
      else if (f.kind === 'date') { if (!validDay(String(v))) return `${f.label} must be YYYY-MM-DD.`; values[f.id] = String(v); }
      else values[f.id] = str(v, 500);
    }
    if (!Object.keys(values).length) return `Nothing to log. Fields: ${b.fields.map((f) => f.id).join(', ')}.`;
    await cur.ref.collection('entries').add({ block: b.id, day, values, at: FieldValue.serverTimestamp() });
    done = `Added a row to ${b.label}.`;
  } else return 'Nothing to log on that block. To change what it says, use page_save.';
  await audit(uid, { agent: aid, type: 'page_log', page: pid, block: b.id });
  ctx.pages.set(pid, page.title);
  return done;
}
module.exports = { PAGE_TOOLS, PAGE_TOOL_NAMES, cleanBlocks, runPageTool, promptLines, dayKey, dayBack, validDay, summary, canSee, canEdit };
