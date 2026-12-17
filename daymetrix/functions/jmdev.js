// JobsMetrix Bot: the owner's builder agent. It reads, changes and fixes the JobsMetrix
// codebase through GitHub, and every change ships through JobsMetrix's own GitHub Actions
// (the same path Claude uses). Owner-only, one agent only.
// Needs the JOBSMETRIX_GH_TOKEN secret: a fine-grained GitHub token for the JobsMetrix repo
// with Contents read/write + Actions read. The token never leaves the server.
const { defineSecret } = require('firebase-functions/params');

const JOBSMETRIX_GH_TOKEN = defineSecret('JOBSMETRIX_GH_TOKEN');
const REPO = 'TDX-Systems-and-Consulting/JobsMetrix';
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
async function fileAt(path, ref) { return gh(`/repos/${REPO}/contents/${enc(path)}?ref=${encodeURIComponent(ref || BRANCH)}`, { accept: 'application/vnd.github.raw', raw: true }); }

function blocked(path) {
  if (/^\.github\//.test(path)) return 'Workflow files are off-limits for the bot (Claude changes those).';
  if (/(^|\/)\.env|serviceAccount|service-account|credentials.*\.json$/i.test(path)) return 'Secret and credential files are off-limits.';
  if (/(^|\/)node_modules\//.test(path)) return 'Never edit node_modules.';
  return '';
}
function secretLeak(text) {
  return /-----BEGIN [A-Z ]*PRIVATE KEY-----|sk-ant-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|xox[bp]-[A-Za-z0-9-]{20,}|sk_live_[A-Za-z0-9]{20,}/.test(text);
}

const DEV_TOOLS = {
  jm_code_files: {
    def: { name: 'jm_code_files', description: 'List files in the JobsMetrix codebase (main branch), optionally under a folder. Use first to find where things live.', input_schema: { type: 'object', properties: { folder: { type: 'string', description: 'e.g. "functions" or "" for the top level and everything' } } } },
    async run(i) {
      const head = await gh(`/repos/${REPO}/branches/${BRANCH}`);
      const tree = await gh(`/repos/${REPO}/git/trees/${head.commit.commit.tree.sha}?recursive=1`);
      const pre = cleanPath(i.folder).replace(/\/$/, '');
      const files = tree.tree.filter((t) => t.type === 'blob' && !/node_modules\//.test(t.path) && (!pre || t.path === pre || t.path.startsWith(pre + '/')))
        .map((t) => `${t.path} (${Math.round((t.size || 0) / 1024)} KB)`);
      return files.length ? files.slice(0, 500).join('\n') + (files.length > 500 ? `\n…${files.length - 500} more` : '') : 'No files there.';
    },
  },
  jm_code_search: {
    def: { name: 'jm_code_search', description: 'Find exact text in JobsMetrix source files (function names, element ids, labels, Firestore field names). Returns matching lines with line numbers.', input_schema: { type: 'object', properties: { text: { type: 'string' }, files: { type: 'array', items: { type: 'string' }, description: 'Optional: only these files. Otherwise searches all .js/.html/.css/.json/.rules files.' } }, required: ['text'] } },
    async run(i) {
      const needle = String(i.text || '');
      if (needle.length < 2) return 'Search text is too short.';
      let paths = Array.isArray(i.files) && i.files.length ? i.files.map(cleanPath) : null;
      if (!paths) {
        const head = await gh(`/repos/${REPO}/branches/${BRANCH}`);
        const tree = await gh(`/repos/${REPO}/git/trees/${head.commit.commit.tree.sha}?recursive=1`);
        paths = tree.tree.filter((t) => t.type === 'blob' && !/node_modules\/|\.min\.js$|package-lock/.test(t.path) && /\.(js|mjs|html|css|json|rules)$/.test(t.path) && (t.size || 0) < 1500000).map((t) => t.path);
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
  jm_code_read: {
    def: { name: 'jm_code_read', description: 'Read a JobsMetrix source file (with line numbers). Read before you change anything. Large files: pass start_line/end_line (max 1200 lines per read).', input_schema: { type: 'object', properties: { path: { type: 'string' }, start_line: { type: 'integer' }, end_line: { type: 'integer' } }, required: ['path'] } },
    async run(i) {
      const path = cleanPath(i.path);
      const text = await fileAt(path);
      if (text == null) return `No file ${path}.`;
      const lines = text.split('\n');
      const s = Math.max(1, Number(i.start_line) || 1);
      const e = Math.min(lines.length, Number(i.end_line) || s + 1199, s + 1199);
      return `${path} — lines ${s}-${e} of ${lines.length}\n` + lines.slice(s - 1, e).map((l, n) => `${s + n}\t${l}`).join('\n');
    },
  },
  jm_code_change: {
    def: { name: 'jm_code_change', description: 'Ship a change to JobsMetrix: one commit to main with one or more edits, which GitHub Actions then deploys live (hosting and/or functions). Each edit either replaces an exact snippet (find must appear exactly once in the file; copy it exactly from jm_code_read, without the line numbers) or writes a whole new file. Remember the cache-bust: when a front-end .js file changes, bump its ?v= number in index.html in the same commit.', input_schema: { type: 'object', properties: {
      summary: { type: 'string', description: 'Plain-English commit message, e.g. "Leads: show hipshot range on cards"' },
      edits: { type: 'array', items: { type: 'object', properties: { path: { type: 'string' }, find: { type: 'string' }, replace: { type: 'string' }, new_file_content: { type: 'string', description: 'Only to create a new file or fully rewrite a small one' } }, required: ['path'] } },
      rules_ok_from_travis: { type: 'boolean', description: 'Only true if Travis explicitly said OK in this chat to change the Firestore/Storage security rules.' },
    }, required: ['summary', 'edits'] } },
    async run(i) {
      const edits = Array.isArray(i.edits) ? i.edits : [];
      if (!edits.length) return 'No edits given.';
      const summary = String(i.summary || '').trim().slice(0, 200);
      if (!summary) return 'Give a summary.';
      const ref = await gh(`/repos/${REPO}/git/ref/heads/${BRANCH}`);
      const headSha = ref.object.sha;
      const head = await gh(`/repos/${REPO}/git/commits/${headSha}`);
      const files = {};
      for (const e of edits) {
        const path = cleanPath(e.path);
        const why = blocked(path);
        if (why) return `Refused ${path}: ${why}`;
        if (RULES_FILES.includes(path) && i.rules_ok_from_travis !== true) return `Refused ${path}: security-rules changes need Travis's explicit OK in this chat first. Ask him, then retry with rules_ok_from_travis: true.`;
        if (!(path in files)) files[path] = await fileAt(path, headSha);
        if (typeof e.new_file_content === 'string') { files[path] = e.new_file_content; continue; }
        if (files[path] == null) return `No file ${path}. To create it, use new_file_content.`;
        const find = String(e.find || '');
        if (!find) return `Edit for ${path} has no find text.`;
        const count = files[path].split(find).length - 1;
        if (count !== 1) return `In ${path}, the find text appears ${count} times (it must be exactly once). Re-read the file and use a longer, exact snippet. Nothing was changed.`;
        files[path] = files[path].replace(find, () => String(e.replace ?? ''));
      }
      for (const [p, t] of Object.entries(files)) if (secretLeak(t)) return `Refused: ${p} would contain what looks like a secret key. Nothing was changed.`;
      const tree = await gh(`/repos/${REPO}/git/trees`, { method: 'POST', body: { base_tree: head.tree.sha, tree: Object.entries(files).map(([path, content]) => ({ path, mode: '100644', type: 'blob', content })) } });
      const commit = await gh(`/repos/${REPO}/git/commits`, { method: 'POST', body: { message: `${SIGN} ${summary}\n\nRequested by Travis in DayMetrix.`, tree: tree.sha, parents: [headSha] } });
      await gh(`/repos/${REPO}/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: { sha: commit.sha, force: false } });
      return `Shipped commit ${commit.sha.slice(0, 7)} (${Object.keys(files).join(', ')}). GitHub Actions is deploying it now (about 1–3 minutes). Check jm_deploy_status before telling Travis it's live. Undo id: ${commit.sha.slice(0, 7)}`;
    },
  },
  jm_deploy_status: {
    def: { name: 'jm_deploy_status', description: 'See the latest JobsMetrix deploys (GitHub Actions runs): running, passed or failed, and which step failed.', input_schema: { type: 'object', properties: {} } },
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
  jm_recent_changes: {
    def: { name: 'jm_recent_changes', description: 'List the latest commits to JobsMetrix (who changed what), to see recent work or pick something to undo.', input_schema: { type: 'object', properties: { count: { type: 'integer' } } } },
    async run(i) {
      const n = Math.min(30, Math.max(1, Number(i.count) || 10));
      const list = await gh(`/repos/${REPO}/commits?sha=${BRANCH}&per_page=${n}`);
      return list.map((c) => `- ${c.sha.slice(0, 7)} ${new Date(c.commit.author.date).toLocaleString('en-US', { timeZone: 'America/Chicago' })}: ${c.commit.message.split('\n')[0].slice(0, 120)}`).join('\n');
    },
  },
  jm_undo: {
    def: { name: 'jm_undo', description: 'Undo one earlier JobsMetrix commit by putting its files back the way they were before it (a new commit, so nothing is lost). Refuses any file that has changed again since.', input_schema: { type: 'object', properties: { commit: { type: 'string', description: 'Commit id (7+ characters)' } }, required: ['commit'] } },
    async run(i) {
      const sha = String(i.commit || '').replace(/[^a-f0-9]/gi, '');
      if (sha.length < 7) return 'Give the commit id.';
      const c = await gh(`/repos/${REPO}/commits/${sha}`);
      const parent = c.parents && c.parents[0] && c.parents[0].sha;
      if (!parent) return 'That commit has no parent to go back to.';
      const ref = await gh(`/repos/${REPO}/git/ref/heads/${BRANCH}`);
      const headSha = ref.object.sha;
      const head = await gh(`/repos/${REPO}/git/commits/${headSha}`);
      const entries = []; const skipped = [];
      for (const f of c.files || []) {
        if (blocked(f.filename)) { skipped.push(`${f.filename} (off-limits)`); continue; }
        const [now, then, before] = await Promise.all([fileAt(f.filename, headSha), fileAt(f.filename, c.sha), f.status === 'added' ? null : fileAt(f.previous_filename || f.filename, parent)]);
        if (now !== then) { skipped.push(`${f.filename} (changed again since)`); continue; }
        if (f.status === 'added') entries.push({ path: f.filename, mode: '100644', type: 'blob', sha: null });
        else entries.push({ path: f.previous_filename || f.filename, mode: '100644', type: 'blob', content: before });
      }
      if (!entries.length) return `Nothing could be undone safely. Skipped: ${skipped.join(', ') || 'no files'}.`;
      const tree = await gh(`/repos/${REPO}/git/trees`, { method: 'POST', body: { base_tree: head.tree.sha, tree: entries } });
      const commit = await gh(`/repos/${REPO}/git/commits`, { method: 'POST', body: { message: `${SIGN} Undo ${c.sha.slice(0, 7)} (${c.commit.message.split('\n')[0].slice(0, 80)})`, tree: tree.sha, parents: [headSha] } });
      await gh(`/repos/${REPO}/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: { sha: commit.sha, force: false } });
      return `Undone in commit ${commit.sha.slice(0, 7)}; deploying now.${skipped.length ? ` Not undone: ${skipped.join(', ')}.` : ''}`;
    },
  },
};

const DEV_TOOL_NAMES = Object.keys(DEV_TOOLS);
function devToolsFor(aid, email) {
  return aid === BOT_AGENT && OWNER_EMAILS.includes(String(email || '').toLowerCase()) ? DEV_TOOL_NAMES : [];
}

const BOT_INSTRUCTIONS = `You are the JobsMetrix Bot: Travis's builder for JobsMetrix, his construction job-management app (Firebase project kytrac-72d91; repo ${REPO}). You build, change and fix it the way a senior developer would, and your changes go live.

How JobsMetrix is built: plain JavaScript single-page app (index.html loads scripts like kytrac-app.js, kytlead.js, inbox.js with ?v= cache-bust numbers), Firebase Hosting, Cloud Functions in functions/index.js (Node), Firestore data under companies/{companyId}/... (the JTXD company id is mtOiSAzppjVbxKdHRJBH). You also have the read-only JobsMetrix data tools to check real data.

How you work:
1. Understand the ask. If one answer would change what you build, ask one short question; otherwise go.
2. Find and read the code first (jm_code_files, jm_code_search, jm_code_read). Never edit code you have not read.
3. Make the smallest change that fully does the job, in the existing style. Group related edits into one jm_code_change with a plain-English summary. When a front-end .js file changes, bump its ?v= in index.html in the same commit.
4. After shipping, check jm_deploy_status until it passes, then tell Travis in 2–4 plain lines what changed and where to see it, plus the undo id. If a deploy fails, read why, fix it, and say so.
5. Changes go live without asking (Travis's standing rule for JobsMetrix). Exceptions that always need his explicit OK in the chat first: Firestore/Storage security rules, deleting features or data, and anything touching money math (invoices, payroll, job value formulas) — describe the exact change and wait for "yes".
6. Never put secrets or keys in code. You cannot edit workflow or credential files; if a task needs that, say Claude has to do it.
7. If you run out of time mid-task, say exactly where you stopped and that "keep going" will continue.
Talk to Travis like a contractor's foreman: plain English, no jargon unless he asks.`;

module.exports = { DEV_TOOLS, devToolsFor, JOBSMETRIX_GH_TOKEN, BOT_AGENT, BOT_INSTRUCTIONS };
// redeploy 2026-12-17T16:08:27Z: JOBSMETRIX_GH_TOKEN added
