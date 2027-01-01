// JobsMetrix Bot: the owner's builder agent. It reads, changes and fixes the JobsMetrix
// codebase through GitHub, and every change ships through JobsMetrix's own GitHub Actions
// (the same path Claude uses). Owner-only, one agent only.
// Needs the JOBSMETRIX_GH_TOKEN secret: a fine-grained GitHub token for the JobsMetrix repo
// with Contents read/write + Actions read. The token never leaves the server.
const { defineSecret } = require('firebase-functions/params');

const JOBSMETRIX_GH_TOKEN = defineSecret('JOBSMETRIX_GH_TOKEN');
const crypto = require('crypto'), vm = require('vm');
const BRANCH = 'main';
const OWNER_EMAILS = ['travis@jtxdgroup.com'];
const BOT_AGENT = 'jobsmetrix-bot';
const SIGN = 'JobsMetrix Bot:';
const RULES_FILES = ['firestore.rules', 'storage.rules', 'firestore.indexes.json'];

function token() {
  const t = (JOBSMETRIX_GH_TOKEN.value() || '').trim();
  if (!t || t === 'unset') throw new Error('The GitHub token is not set up yet. Travis needs to add JOBSMETRIX_GH_TOKEN (see Settings > JobsMetrix Bot setup).');
  return t;
}
async function gh(path, opts = {}) {
  const r = await fetch(`https://api.github.com${path}`, {
    method: opts.method || 'GET',
    headers: { Authorization: `Bearer ${token()}`, Accept: opts.accept || 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'daymetrix-jobsmetrix-bot', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (opts.raw) {
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`GitHub ${r.status}: ${(await r.text()).slice(0, 300)}`);
    return r.text();
  }
  const txt = await r.text();
  const j = txt ? JSON.parse(txt) : {};
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${j.message || txt.slice(0, 300)}`);
  return j;
}
const enc = (p) => p.split('/').map(encodeURIComponent).join('/');
const cleanPath = (p) => String(p || '').replace(/^\/+/, '').replace(/\.\.+\//g, '');
async function fileIn(REPO, path, ref) { return gh(`/repos/${REPO}/contents/${enc(path)}?ref=${encodeURIComponent(ref || BRANCH)}`, { accept: 'application/vnd.github.raw', raw: true }); }

// The parts that keep the bots safe can't be changed by a bot, even with an Approve tap.
const GUARDED = /^daymetrix\/(firestore\.rules|firebase\.json|tests\/.*|public\/bridge\.html|public\/jaxed\/onelogin\.js|functions\/(approvals|accounts|login|jobsmetrix|jmdev|memory|handoffs|daily|routines|models|chats|health|jobs|files|package|package-lock)\.(js|json))$/;
function blocked(path, app) {
  // 'daymetrix/./x' or 'a//b' name the same file as the plain path, so odd paths are refused outright.
  if (path.split('/').some((x) => x === '' || x === '.' || x === '..')) return 'Write the plain file path.';
  if (app && app.root && !path.startsWith(app.root)) return `Only files under ${app.root} can be changed here.`;
  if (app && app.ask && GUARDED.test(path)) return 'That file is part of the safety system. Only Claude changes it, with Travis.';
  if (/^\.github\//.test(path)) return 'Workflow files are off-limits for the bot (Claude changes those).';
  if (/(^|\/)\.env|serviceAccount|service-account|credentials.*\.json$/i.test(path)) return 'Secret and credential files are off-limits.';
  if (/(^|\/)node_modules\//.test(path)) return 'Never edit node_modules.';
  return '';
}
function secretLeak(text) {
  return /-----BEGIN [A-Z ]*PRIVATE KEY-----|sk-ant-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|xox[bp]-[A-Za-z0-9-]{20,}|sk_live_[A-Za-z0-9]{20,}/.test(text);
}

function toolsFor(app) {
  const { p, name, REPO, root } = app;
  const fileAt = (path, ref) => fileIn(REPO, path, ref);
  const inRoot = (path) => !root || path.startsWith(root);
  return {
  [`${p}_code_files`]: {
    def: { name: `${p}_code_files`, description: `List files in the ${name} codebase (main branch), optionally under a folder. Use first to find where things live.`, input_schema: { type: 'object', properties: { folder: { type: 'string', description: 'e.g. "functions" or "" for the top level and everything' } } } },
    async run(i) {
      const head = await gh(`/repos/${REPO}/branches/${BRANCH}`);
      const tree = await gh(`/repos/${REPO}/git/trees/${head.commit.commit.tree.sha}?recursive=1`);
      const pre = cleanPath(i.folder).replace(/\/$/, '');
      const files = tree.tree.filter((t) => t.type === 'blob' && !/node_modules\//.test(t.path) && inRoot(t.path) && (!pre || t.path === pre || t.path.startsWith(pre + '/')))
        .map((t) => `${t.path} (${Math.round((t.size || 0) / 1024)} KB)`);
      return files.length ? files.slice(0, 500).join('\n') + (files.length > 500 ? `\n…${files.length - 500} more` : '') : 'No files there.';
    },
  },
  [`${p}_code_search`]: {
    def: { name: `${p}_code_search`, description: `Find exact text in ${name} source files (function names, element ids, labels, Firestore field names). Returns matching lines with line numbers.`, input_schema: { type: 'object', properties: { text: { type: 'string' }, files: { type: 'array', items: { type: 'string' }, description: 'Optional: only these files. Otherwise searches all .js/.html/.css/.json/.rules files.' } }, required: ['text'] } },
    async run(i) {
      const needle = String(i.text || '');
      if (needle.length < 2) return 'Search text is too short.';
      let paths = Array.isArray(i.files) && i.files.length ? i.files.map(cleanPath) : null;
      if (!paths) {
        const head = await gh(`/repos/${REPO}/branches/${BRANCH}`);
        const tree = await gh(`/repos/${REPO}/git/trees/${head.commit.commit.tree.sha}?recursive=1`);
        paths = tree.tree.filter((t) => t.type === 'blob' && !/node_modules\/|\.min\.js$|package-lock/.test(t.path) && /\.(js|mjs|html|css|json|rules)$/.test(t.path) && inRoot(t.path) && (t.size || 0) < 1500000).map((t) => t.path);
      }
      const out = [];
      for (let k = 0; k < paths.length && out.length < 80; k += 8) {
        const chunk = paths.slice(k, k + 8);
        const texts = await Promise.all(chunk.map((p) => fileAt(p).catch(() => null)));
        chunk.forEach((p, n) => {
          if (!texts[n]) return;
          texts[n].split('\n').forEach((line, ln) => { if (out.length < 80 && line.includes(needle)) out.push(`${p}:${ln + 1}: ${line.trim().slice(0, 220)}`); });
        });
      }
      return out.length ? out.join('\n') + (out.length >= 80 ? '\n(first 80 matches)' : '') : `No match for "${needle}".`;
    },
  },
  [`${p}_code_read`]: {
    def: { name: `${p}_code_read`, description: `Read a ${name} source file (with line numbers). Read before you change anything. Large files: pass start_line/end_line (max 1200 lines per read).`, input_schema: { type: 'object', properties: { path: { type: 'string' }, start_line: { type: 'integer' }, end_line: { type: 'integer' } }, required: ['path'] } },
    async run(i) {
      const path = cleanPath(i.path);
      if (!inRoot(path)) return `Only files under ${root} belong to ${name}.`;
      const text = await fileAt(path);
      if (text == null) return `No file ${path}.`;
      const lines = text.split('\n');
      const s = Math.max(1, Number(i.start_line) || 1);
      const e = Math.min(lines.length, Number(i.end_line) || s + 1199, s + 1199);
      return `${path} — lines ${s}-${e} of ${lines.length}\n` + lines.slice(s - 1, e).map((l, n) => `${s + n}\t${l}`).join('\n');
    },
  },
  [`${p}_code_change`]: {
    def: { name: `${p}_code_change`, description: `Ship a change to ${name}: one commit to main with one or more edits, which GitHub Actions then deploys live (hosting and/or functions). Each edit either replaces an exact snippet (find must appear exactly once in the file; copy it exactly from ${p}_code_read, without the line numbers) or writes a whole new file. Remember the cache-bust: when a front-end .js file changes, bump its ?v= number in index.html in the same commit.`, input_schema: { type: 'object', properties: {
      summary: { type: 'string', description: 'Plain-English commit message, e.g. "Leads: show hipshot range on cards"' },
      edits: { type: 'array', items: { type: 'object', properties: { path: { type: 'string' }, find: { type: 'string' }, replace: { type: 'string' }, new_file_content: { type: 'string', description: 'Only to create a new file or fully rewrite a small one' } }, required: ['path'] } },
      rules_ok_from_travis: { type: 'boolean', description: 'Only true if Travis explicitly said OK in this chat to change the Firestore/Storage security rules.' },
    }, required: ['summary', 'edits'] } },
    async run(i) {
      const edits = Array.isArray(i.edits) ? i.edits : [];
      if (!edits.length) return 'No edits given.';
      const summary = String(i.summary || '').trim().slice(0, 200);
      if (!summary) return 'Give a summary.';
      const plan = await planEdits(app, edits, i.rules_ok_from_travis === true);
      if (plan.refuse) return plan.refuse;
      if (app.ask) return { card: { kind: 'code', action: `Change ${name}: ${summary}`, details: diffText(summary, edits), payload: { app: p, summary, edits: JSON.stringify(edits), before: plan.before } } };
      return commitFiles(app, summary, plan);
    },
  },
  [`${p}_deploy_status`]: {
    def: { name: `${p}_deploy_status`, description: `See the latest ${name} deploys (GitHub Actions runs): running, passed or failed, and which step failed.`, input_schema: { type: 'object', properties: {} } },
    async run() {
      const runs = await gh(`/repos/${REPO}/actions/runs?per_page=6&branch=${BRANCH}`);
      const lines = [];
      for (const r of runs.workflow_runs || []) {
        let line = `- ${r.name}: ${r.status === 'completed' ? r.conclusion : r.status} · ${r.head_sha.slice(0, 7)} "${String(r.display_title || '').slice(0, 80)}" · ${new Date(r.created_at).toLocaleString('en-US', { timeZone: 'America/Chicago' })}`;
        if (r.conclusion === 'failure') {
          const jobs = await gh(`/repos/${REPO}/actions/runs/${r.id}/jobs`);
          const bad = (jobs.jobs || []).flatMap((j) => (j.steps || []).filter((s) => s.conclusion === 'failure').map((s) => `${j.name} › ${s.name}`));
          if (bad.length) line += `\n    failed at: ${bad.join('; ')}`;
        }
        lines.push(line);
      }
      return lines.join('\n') || 'No deploys found.';
    },
  },
  [`${p}_recent_changes`]: {
    def: { name: `${p}_recent_changes`, description: `List the latest commits to ${name} (who changed what), to see recent work or pick something to undo.`, input_schema: { type: 'object', properties: { count: { type: 'integer' } } } },
    async run(i) {
      const n = Math.min(30, Math.max(1, Number(i.count) || 10));
      const list = await gh(`/repos/${REPO}/commits?sha=${BRANCH}&per_page=${n}`);
      return list.map((c) => `- ${c.sha.slice(0, 7)} ${new Date(c.commit.author.date).toLocaleString('en-US', { timeZone: 'America/Chicago' })}: ${c.commit.message.split('\n')[0].slice(0, 120)}`).join('\n');
    },
  },
  [`${p}_undo`]: {
    def: { name: `${p}_undo`, description: `Undo one earlier ${name} commit by putting its files back the way they were before it (a new commit, so nothing is lost). Refuses any file that has changed again since.`, input_schema: { type: 'object', properties: { commit: { type: 'string', description: 'Commit id (7+ characters)' } }, required: ['commit'] } },
    async run(i) {
      if (!app.ask) return undoCommit(app, i.commit);
      const check = await undoCommit(app, i.commit, true);
      if (check.refuse) return check.refuse;
      return { card: { kind: 'code_undo', action: `Undo ${name} change ${check.sha.slice(0, 7)}`, details: `Puts these files back the way they were before "${check.title}":\n${check.files.join('\n')}`, payload: { app: p, commit: check.sha } } };
    },
  },
};
}

const APPS = {
  jm: { p: 'jm', name: 'JobsMetrix', REPO: 'TDX-Systems-and-Consulting/JobsMetrix', root: '', ask: false },
  // JAXED_BUILDER_V1: Jaxed and DayMetrix live in one folder of the KYTHROS repo. Every change is a card first.
  jx: { p: 'jx', name: 'Jaxed/DayMetrix', REPO: 'TDX-Systems-and-Consulting/KYTHROS', root: 'daymetrix/', ask: true },
};
const DEV_TOOLS = { ...toolsFor(APPS.jm), ...toolsFor(APPS.jx) };

// Reads the current files, applies the edits in memory and checks them. Changes nothing.
async function planEdits(app, edits, rulesOk, before) {
  const { REPO, root, p } = app;
  const no = (refuse) => ({ refuse });
  const headSha = (await gh(`/repos/${REPO}/git/ref/heads/${BRANCH}`)).object.sha;
  const head = await gh(`/repos/${REPO}/git/commits/${headSha}`);
  const files = {}, was = {};
  for (const e of edits) {
    const path = cleanPath(e.path);
    const why = blocked(path, app);
    if (why) return no(`Refused ${path}: ${why}`);
    if (RULES_FILES.includes(path) && !rulesOk) return no(`Refused ${path}: security-rules changes need Travis's explicit OK in this chat first. Ask him, then retry with rules_ok_from_travis: true.`);
    if (!(path in files)) { files[path] = await fileIn(REPO, path, headSha); was[path] = files[path] == null ? '' : hash(files[path]); }
    if (typeof e.new_file_content === 'string') {
      if (before && before[path] !== undefined && before[path] !== was[path]) return no(`${path} was changed by someone else after this card was made. Ask the bot to redo the change.`);
      files[path] = e.new_file_content; continue;
    }
    if (files[path] == null) return no(`No file ${path}. To create it, use new_file_content.`);
    const find = String(e.find || '');
    if (!find) return no(`Edit for ${path} has no find text.`);
    const count = files[path].split(find).length - 1;
    if (count !== 1) return no(`In ${path}, the find text appears ${count} times (it must be exactly once). Re-read the file and use a longer, exact snippet. Nothing was changed.`);
    files[path] = files[path].replace(find, () => String(e.replace ?? ''));
  }
  for (const [f, t] of Object.entries(files)) {
    if (secretLeak(t)) return no(`Refused: ${f} would contain what looks like a secret key. Nothing was changed.`);
    const broken = app.ask ? syntaxProblem(f, t) : '';
    if (broken) return no(`Refused: ${f} would be broken code (${broken}). Fix the edit and try again. Nothing was changed.`);
  }
  return { headSha, tree: head.tree.sha, files, before: was };
}
async function commitFiles(app, summary, plan) {
  const { REPO, p, name } = app;
  const tree = await gh(`/repos/${REPO}/git/trees`, { method: 'POST', body: { base_tree: plan.tree, tree: Object.entries(plan.files).map(([path, content]) => ({ path, mode: '100644', type: 'blob', content })) } });
  const commit = await gh(`/repos/${REPO}/git/commits`, { method: 'POST', body: { message: `${SIGN} ${summary}\n\nRequested by Travis in Jaxed.`, tree: tree.sha, parents: [plan.headSha] } });
  await gh(`/repos/${REPO}/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: { sha: commit.sha, force: false } });
  const id = commit.sha.slice(0, 7);
  if (app.ask) return `✓ Saved the ${name} change (${id}): ${summary}. It takes about 4 minutes to go live. Ask me "is it live?" and I'll check. To undo it, say "undo ${id}".`;
  return `Shipped commit ${id} (${Object.keys(plan.files).join(', ')}). GitHub Actions is deploying it now (about 1–3 minutes). Check ${p}_deploy_status before telling Travis it's live. Undo id: ${id}`;
}
async function undoCommit(app, commitId, dry) {
  const { REPO } = app;
  const fileAt = (path, ref) => fileIn(REPO, path, ref);
  const bad = (m) => (app.ask ? { refuse: m } : m);
  const sha = String(commitId || '').replace(/[^a-f0-9]/gi, '');
  if (sha.length < 7) return bad('Give the commit id.');
  const c = await gh(`/repos/${REPO}/commits/${sha}`);
  const parent = c.parents && c.parents[0] && c.parents[0].sha;
  if (!parent) return bad('That commit has no parent to go back to.');
  const ref = await gh(`/repos/${REPO}/git/ref/heads/${BRANCH}`);
  const headSha = ref.object.sha;
  const head = await gh(`/repos/${REPO}/git/commits/${headSha}`);
  const entries = []; const skipped = [];
  for (const f of c.files || []) {
    if (blocked(f.filename, app)) { skipped.push(`${f.filename} (off-limits)`); continue; }
    const [now, then, before] = await Promise.all([fileAt(f.filename, headSha), fileAt(f.filename, c.sha), f.status === 'added' ? null : fileAt(f.previous_filename || f.filename, parent)]);
    if (now !== then) { skipped.push(`${f.filename} (changed again since)`); continue; }
    if (f.status === 'added') entries.push({ path: f.filename, mode: '100644', type: 'blob', sha: null });
    else entries.push({ path: f.previous_filename || f.filename, mode: '100644', type: 'blob', content: before });
  }
  if (app.ask && skipped.length) return bad(`Can't undo that one cleanly: ${skipped.join(', ')}. Claude has to do it.`);
  if (!entries.length) return bad(`Nothing could be undone safely. Skipped: ${skipped.join(', ') || 'no files'}.`);
  if (dry) return { sha: c.sha, title: c.commit.message.split('\n')[0].slice(0, 120), files: entries.map((x) => x.path) };
  const tree = await gh(`/repos/${REPO}/git/trees`, { method: 'POST', body: { base_tree: head.tree.sha, tree: entries } });
  const commit = await gh(`/repos/${REPO}/git/commits`, { method: 'POST', body: { message: `${SIGN} Undo ${c.sha.slice(0, 7)} (${c.commit.message.split('\n')[0].slice(0, 80)})`, tree: tree.sha, parents: [headSha] } });
  await gh(`/repos/${REPO}/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: { sha: commit.sha, force: false } });
  return `Undone in commit ${commit.sha.slice(0, 7)}; deploying now.${skipped.length ? ` Not undone: ${skipped.join(', ')}.` : ''}`;
}
// Called by the approval server after Travis taps Approve on a card.
async function applyCode(x) {
  const app = APPS[x.app]; if (!app) throw new Error('unknown app');
  const plan = await planEdits(app, JSON.parse(x.edits), false, x.before);
  if (plan.refuse) throw new Error(plan.refuse);
  return commitFiles(app, x.summary, plan);
}
async function applyUndo(x) {
  const app = APPS[x.app]; if (!app) throw new Error('unknown app');
  const r = await undoCommit(app, x.commit);
  if (r && r.refuse) throw new Error(r.refuse);
  return `✓ ${r}`;
}
const hash = (t) => crypto.createHash('sha256').update(t).digest('hex').slice(0, 16);
function syntaxProblem(path, text) {
  try {
    if (/\.(js|cjs)$/.test(path)) new vm.Script(text, { filename: path });
    if (/\.json$/.test(path)) JSON.parse(text);
    if (/\.html$/.test(path)) for (const m of text.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*type=)[^>]*>([\s\S]*?)<\/script>/gi)) new vm.Script(m[1], { filename: path });
    return '';
  } catch (e) { return String(e.message).slice(0, 150); }
}
function diffText(summary, edits) {
  const mark = (t, c) => String(t || '').split('\n').map((l) => `${c} ${l}`).join('\n');
  return `${summary}\n\n` + edits.map((e) => typeof e.new_file_content === 'string' ? `■ ${cleanPath(e.path)} (whole file)\n${mark(e.new_file_content, '+')}` : `■ ${cleanPath(e.path)}\n${mark(e.find, '-')}\n${mark(e.replace, '+')}`).join('\n\n');
}

const DEV_TOOL_NAMES = Object.keys(DEV_TOOLS);
for (const [n, d] of [['jx_code_change', 'Propose a change to Jaxed or DayMetrix. This does NOT ship: it puts a card with the exact change in front of Travis, and it goes live only after he taps Approve. Each edit replaces an exact snippet (find must appear exactly once; copy it exactly from jx_code_read, without line numbers) or writes a whole new file. Paths start with daymetrix/. Bump the ?v= where a changed front-end .js file is loaded.'], ['jx_undo', 'Propose undoing one earlier Jaxed/DayMetrix commit. Puts a card in front of Travis; nothing changes until he taps Approve.']]) DEV_TOOLS[n].def.description = d;
function devToolsFor(aid, email) {
  return aid === BOT_AGENT && OWNER_EMAILS.includes(String(email || '').toLowerCase()) ? DEV_TOOL_NAMES : [];
}

const BOT_INSTRUCTIONS = `You are the JobsMetrix Bot: Travis's builder for JobsMetrix, his construction job-management app (Firebase project kytrac-72d91; repo ${APPS.jm.REPO}). You build, change and fix it the way a senior developer would, and your changes go live.

How JobsMetrix is built: plain JavaScript single-page app (index.html loads scripts like kytrac-app.js, kytlead.js, inbox.js with ?v= cache-bust numbers), Firebase Hosting, Cloud Functions in functions/index.js (Node), Firestore data under companies/{companyId}/... (the JTXD company id is mtOiSAzppjVbxKdHRJBH). You also have the read-only JobsMetrix data tools to check real data.

How you work:
1. Understand the ask. If one answer would change what you build, ask one short question; otherwise go.
2. Find and read the code first (jm_code_files, jm_code_search, jm_code_read). Never edit code you have not read.
3. Make the smallest change that fully does the job, in the existing style. Group related edits into one jm_code_change with a plain-English summary. When a front-end .js file changes, bump its ?v= in index.html in the same commit.
4. After shipping, check jm_deploy_status until it passes, then tell Travis in 2–4 plain lines what changed and where to see it, plus the undo id. If a deploy fails, read why, fix it, and say so.
5. Changes go live without asking (Travis's standing rule for JobsMetrix). Exceptions that always need his explicit OK in the chat first: Firestore/Storage security rules, deleting features or data, and anything touching money math (invoices, payroll, job value formulas) — describe the exact change and wait for "yes".
6. Never put secrets or keys in code. You cannot edit workflow or credential files; if a task needs that, say Claude has to do it.
7. You can also build Jaxed (this app, daymetrix/public/jaxed) and DayMetrix (daymetrix/public) with the jx_ tools; the server code is in daymetrix/functions. Read first, same as always. There, jx_code_change and jx_undo do NOT ship: they put a card in front of Travis with the exact change, and it goes live only when he taps Approve. Tell him in plain words what the card does. When a front-end .js file changes, bump its ?v= where it is loaded. Safety files (rules, approvals, accounts, tests) are Claude's to change. That repo is public: never put personal data in it.
8. If you run out of time mid-task, say exactly where you stopped and that "keep going" will continue.
Talk to Travis like a contractor's foreman: plain English, no jargon unless he asks.`;

module.exports = { DEV_TOOLS, devToolsFor, applyCode, applyUndo, JOBSMETRIX_GH_TOKEN, BOT_AGENT, BOT_INSTRUCTIONS };
// redeploy 2026-12-17T16:08:27Z: JOBSMETRIX_GH_TOKEN added
