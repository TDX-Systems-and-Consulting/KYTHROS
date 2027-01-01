// JOBS_V1: work too long for one reply. The bot plans the document, then the server writes it a few sections at
// a time in the background, reads the whole thing back to catch mistakes, fixes them, and delivers a PDF.
//   users/{uid}/jobs/{jid}  { status, phase, title, ..., sections:[{title,instructions}], done:[n], leaseUntil }
//   users/{uid}/jobs/{jid}/sections/{n}  { body }
// Each step holds a lease, so a repeated or overlapping trigger can't do the same work twice. If the server dies,
// the lease runs out and the five-minute check starts the next step.
const { makePdf, COLORS } = require('./pdf');
const study = require('./study');
const LEASE = 9.5 * 60000, STEP = 5 * 60000, TOGETHER = 24, MAX_SECTIONS = 60, MAX_COST = 12, MAX_TRIES = 3;
const clip = (s, n) => String(s == null ? '' : s).trim().slice(0, n);

const JOB_TOOLS = [
  { name: 'start_document', description: 'Start a long document (more than about 6 pages: a binder, workbook, course, manual, book draft, full report). It is written in the background and delivered here as a PDF; you do not write it yourself. Give a complete plan: every section, in order, with instructions detailed enough that a writer who sees only the brief, the list of sections and that one instruction gets it right. Put everything that must be consistent (voice, Bible translation, names, numbers, dates, the exact parts every section has) in the brief. Up to 60 sections; one section can run several pages.', input_schema: { type: 'object', properties: {
    title: { type: 'string' }, subtitle: { type: 'string' }, brief: { type: 'string', description: 'Who it is for, the goal, voice, facts to use, and the layout every section follows' },
    sections: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, instructions: { type: 'string' } }, required: ['title', 'instructions'] } },
    color: { type: 'string', enum: COLORS }, binder: { type: 'boolean', description: 'Wide side margins for hole punching' }, research: { type: 'boolean', description: 'true if sections need current facts from the web' },
  }, required: ['title', 'brief', 'sections'] } },
  { name: 'make_pdf', description: 'Make a short PDF (a letter, one-pager, form, handout, up to about 6 pages) right now from text you write. For anything longer use start_document. For something the user will tap and track, use page_save instead.', input_schema: { type: 'object', properties: {
    title: { type: 'string' }, subtitle: { type: 'string' }, body: { type: 'string', description: 'Supports ## headings, **bold**, - lists, 1. lists, - [ ] checkboxes, | tables |, > quotes, and ___ on its own line for a writing line' }, color: { type: 'string', enum: COLORS },
  }, required: ['title', 'body'] } },
  { name: 'job_status', description: 'See how your background documents are coming along.', input_schema: { type: 'object', properties: {} } },
];
const FORMAT = 'Write only the body of this section: no title line, no "Section 3", no notes to the reader about the writing. You can use ## headings, **bold**, *italic*, - bullets, 1. lists, - [ ] checkboxes, | tables | with a |---| row, > for quotes, and ___ alone on a line for each blank writing line. No emoji. Finish the section completely; never write "continue" or leave a placeholder.';

function make({ db, FieldValue, audit, logger, saveFile, ask, bill, canRun, say, onOut, isOut, plainError }) {
  const jobRef = (uid, id) => db.doc(`users/${uid}/jobs/${id}`);

  // STUDY_V1: a Bible study binder is a normal job whose sections are data for a fixed design
  async function startStudy(uid, aid, agent, input, mode) { const p = study.planBinder(input); if (p.problem) return { text: p.problem }; const r = await start(uid, aid, agent, { ...p, binder: true }, p.study, mode); return r.id ? { ...r, text: `${r.text} It will be ${p.pages} pages.` } : r; }
  async function start(uid, aid, agent, input, st, mode) {
    const sections = (Array.isArray(input.sections) ? input.sections : []).map((s) => ({ title: clip(s && s.title, 120), instructions: clip(s && s.instructions, 3000) })).filter((s) => s.title && s.instructions);
    const title = clip(input.title, 120), brief = clip(input.brief, 20000);
    if (!title || !brief) return { text: 'It needs a title and a brief.' };
    if (!sections.length) return { text: 'It needs sections, each with a title and instructions.' };
    if (sections.length !== (input.sections || []).length) return { text: 'Every section needs a title and instructions. Send the whole plan again.' };
    if (sections.length > MAX_SECTIONS) return { text: `${MAX_SECTIONS} sections at most. Combine some, or make two documents.` };
    const busy = (await db.collection(`users/${uid}/jobs`).where('status', '==', 'running').get()).docs.length;
    if (busy >= 3) return { text: 'Three documents are already being written. Wait for one to finish.' };
    const ref = await db.collection(`users/${uid}/jobs`).add({ status: 'running', phase: 'write', title, subtitle: clip(input.subtitle, 200), brief, sections, total: sections.length, done: [], color: COLORS.includes(input.color) ? input.color : 'navy', binder: input.binder === true, research: input.research === true, ...(st ? { study: st } : {}), ...(mode ? { mode } : {}), agentId: aid, agentName: agent.name || aid, cost: 0, tries: 0, leaseUntil: 0, at: FieldValue.serverTimestamp() });
    await audit(uid, { agent: aid, type: 'job_start', job: ref.id, title, sections: sections.length });
    return { id: ref.id, text: `Started "${title}" (${sections.length} sections). It is NOT finished; the PDF arrives in this chat on its own. A progress card with a Stop button is showing. Tell the user what it will contain and that they can close the app.` };
  }

  const outline = (j) => j.sections.map((s, i) => `${i + 1}. ${s.title}`).join('\n');
  const sharedPrompt = (j, ctx) => j.study ? `${ctx.system}\n\n## The document you are writing\n${j.brief}\n\nAll sections:\n${outline(j)}` : `${ctx.system}\n\n## The document you are writing\nTitle: ${j.title}${j.subtitle ? `\nSubtitle: ${j.subtitle}` : ''}\n\nBrief:\n${j.brief}\n\nAll sections:\n${outline(j)}\n\n${FORMAT}`;
  async function writeOne(uid, j, ctx, n, fix) {
    const s = j.sections[n], old = fix ? ((await jobRef(uid, j.id).collection('sections').doc(String(n)).get()).data() || {}).body : '';
    if (j.study) return writeStudy(uid, j, ctx, n, fix, old);
    const r = await ask({ ctx, research: j.research, system: sharedPrompt(j, ctx),
      prompt: fix ? `Section ${n + 1}, "${s.title}", needs a correction: ${fix}\n\nIts instructions were: ${s.instructions}\n\nHere is the current text:\n\n${old}\n\nWrite the whole corrected section.` : `Write section ${n + 1} of ${j.total}: "${s.title}".\n\nInstructions: ${s.instructions}` });
    const text = String(r.text || '').trim().replace(/^#{1,2}\s+(section \d+[:.]?\s*)?/i, (m, sec) => m); // keep headings; titles are drawn separately
    const first = text.split('\n')[0].replace(/[#*]/g, '').trim().toLowerCase();
    const body = first === s.title.toLowerCase() ? text.split('\n').slice(1).join('\n').trim() : text;
    if (body.length < 40) throw new Error('a section came back empty');
    if (r.cut) throw new Error('a section was too long to finish');
    await jobRef(uid, j.id).collection('sections').doc(String(n)).set({ body });
    return r.cost;
  }
  async function writeStudy(uid, j, ctx, n, fix, old) {
    let cost = 0, wrong = fix, was = old;
    for (let k = 0; k < 3; k++) {
      const r = await ask({ ctx, system: sharedPrompt(j, ctx), prompt: study.ask(j.study, n) + (wrong ? `\n\nHere is the version you wrote before:\n${was}\n\nIt needs this correction: ${wrong}\nSend the whole corrected JSON.` : '') });
      cost += r.cost; const got = study.repair(j.study, n, study.read(j.study, n, r.text));
      if (!got.problem || (k === 2 && got.data)) { await jobRef(uid, j.id).collection('sections').doc(String(n)).set({ body: JSON.stringify(got.data), doubt: got.doubt || [] }); return cost; }
      wrong = `${fix ? `${fix} Also: ` : ''}${got.problem}`; was = clip(r.text, 40000); logger.error('study section retry', j.sections[n].title, got.problem);
    }
    await bill(uid, j.agentId, cost); throw new Error(`"${j.sections[n].title}" would not fit the page design`);
  }
  const bodies = async (uid, j) => (await Promise.all(j.sections.map((_, n) => jobRef(uid, j.id).collection('sections').doc(String(n)).get()))).map((d) => (d.data() || {}).body || '');

  // One trigger = one step. Safe to call any number of times.
  async function step(uid, id) {
    const ref = jobRef(uid, id), now = Date.now();
    const j = await db.runTransaction(async (tx) => {
      const s = await tx.get(ref); if (!s.exists) return null; const d = s.data();
      if (d.status !== 'running' || d.leaseUntil > now) return null;
      tx.update(ref, { leaseUntil: now + LEASE }); return { ...d, id };
    });
    if (!j) return;
    let spent = 0;
    const pay = async (c) => { spent += c; await bill(uid, j.agentId, c); };
    const stopped = async () => (await ref.get()).data().status !== 'running';
    try {
      const ok = await canRun(uid); if (!ok.ok) throw Object.assign(new Error(ok.reason), { pause: true });
      const cap = j.cap || MAX_COST; if (j.cost > cap) throw Object.assign(new Error(`it reached the $${cap} spending limit I keep on one document. Continue allows another $${MAX_COST}.`), { pause: true, cap: cap + MAX_COST });
      const ctx = await ask.context(uid, j.agentId, j.mode || null);
      if (j.phase === 'write') {
        // FAST_V1: many sections at once, each writer picking up the next section as soon as it is free, instead of
        // small groups that wait for their slowest one. A tiny first call saves the shared prompt so all of them read it cheaply.
        const done = new Set(j.done || []), left = j.sections.map((_, n) => n).filter((n) => !done.has(n)), cap = j.cap || MAX_COST; let bad = null, saving = Promise.resolve();
        if (left.length > 6 && ask.warm) await ask.warm(ctx, sharedPrompt(j, ctx)).then(pay, () => {});
        const writer = async () => {
          while (left.length && !bad && Date.now() - now < STEP && j.cost + spent <= cap) {
            const n = left.shift(); if (await stopped()) return;
            try { await pay(await writeOne(uid, j, ctx, n)); done.add(n); saving = saving.then(() => ref.update({ done: [...done].sort((a, b) => a - b), cost: j.cost + spent, tries: 0 })); await saving; } catch (e) { if (!bad || isOut(e)) bad = e; }
          }
        };
        await Promise.all(Array.from({ length: Math.min(TOGETHER, left.length) }, writer)); if (bad) throw bad;
        await ref.update({ leaseUntil: 0, ...(done.size >= j.total ? { phase: 'check' } : {}) }); return;
      }
      const all = await bodies(uid, j);
      if (j.phase === 'check') {
        // A long document is read in parts at the same time; each part also gets the opening section, so facts stay consistent.
        const tag = (n) => `<section n="${n + 1}" title="${j.sections[n].title}">\n${all[n]}\n</section>`, size = j.total > 14 ? 9 : j.total, groups = [];
        for (let a = 0; a < j.total; a += size) { const ns = all.map((_, n) => n).slice(a, a + size); groups.push({ ns, text: (a ? [0, ...ns] : ns).map(tag).join('\n') }); }
        let fixes = [];
        if (j.total > 1) {
          const res = await Promise.allSettled(groups.filter((part) => part.text.length < 700000).map(async (part) => {
            const r = await ask({ ctx, system: ctx.system, prompt: `You are the editor. Read this ${groups.length > 1 ? 'part of a finished document' : 'finished document'} before the user sees it.\n\nBrief:\n${j.brief}\n\nInstructions by section:\n${j.sections.map((s, i) => `${i + 1}. ${s.title}: ${s.instructions}`).filter((_, i) => part.ns.includes(i)).join('\n')}\n\n${part.text}\n\nFind real problems only: wrong facts, math or Scripture references, sections that contradict each other, a missing part the brief requires, placeholders, unfinished text, the same material repeated${j.study ? ', and Bible verses quoted wrong or with the wrong reference (compare each one carefully with the translation named in the brief), and business principles the verse does not really support' : ''}. Not style. Reply with JSON only: {"fixes":[{"section":3,"problem":"what is wrong and what it should say"}]}. At most ${groups.length > 1 ? 4 : 8}, most important first. Use {"fixes":[]} if it is sound.` });
            await pay(r.cost); const m = /\{[\s\S]*\}/.exec(r.text || '');
            return ((m && JSON.parse(m[0]).fixes) || []).filter((x) => x && Number.isInteger(x.section) && part.ns.includes(x.section - 1) && x.problem).slice(0, 8).map((x) => ({ n: x.section - 1, problem: clip(x.problem, 1000) }));
          }));
          for (const r of res) if (r.status === 'fulfilled') fixes.push(...r.value); else { if (isOut(r.reason)) throw r.reason; logger.error('job check skipped', r.reason && r.reason.message); }
        }
        const merged = [...new Map(fixes.map((f) => [f.n, fixes.filter((x) => x.n === f.n).map((x) => x.problem).join(' Also: ')])).entries()].map(([n, problem]) => ({ n, problem }));
        await ref.update({ phase: merged.length ? 'fix' : 'finish', fixes: merged, cost: j.cost + spent, leaseUntil: 0, tries: 0 }); return;
      }
      if (j.phase === 'fix') {
        const res = await Promise.allSettled(j.fixes.slice(0, TOGETHER).map((f) => writeOne(uid, j, ctx, f.n, f.problem)));
        for (const r of res) if (r.status === 'fulfilled') await pay(r.value); else { if (isOut(r.reason)) throw r.reason; logger.error('job fix skipped', r.reason && r.reason.message); }
        const left = j.fixes.slice(TOGETHER); await ref.update({ fixes: left, fixed: (j.fixed || 0) + res.filter((r) => r.status === 'fulfilled').length, phase: left.length ? 'fix' : 'finish', cost: j.cost + spent, leaseUntil: 0, tries: 0 }); return;
      }
      // finish: build the PDF, then hand it over exactly once
      const pdf = j.study ? await study.makeBinder(j.study, all.map((b) => JSON.parse(b))) : await makePdf({ title: j.title, subtitle: j.subtitle, author: `Prepared by ${j.agentName}`, color: j.color, binder: j.binder, sections: j.sections.map((s, n) => ({ title: s.title, body: all[n] })) });
      const doubt = j.study ? [...new Set((await jobRef(uid, id).collection('sections').get()).docs.flatMap((d) => d.data().doubt || []))] : [];
      if (await stopped()) return;
      const file = await saveFile(db, FieldValue, uid, { name: `${j.title}.pdf`, kind: 'pdf', type: 'application/pdf', buffer: pdf.buffer, aid: j.agentId, pages: pdf.pages });
      const mine = await db.runTransaction(async (tx) => { const s = await tx.get(ref); if (s.data().status !== 'running') return false; tx.update(ref, { status: 'done', file, leaseUntil: 0, finishedAt: Date.now() }); return true; });
      if (!mine) return;
      await audit(uid, { agent: j.agentId, type: 'job_done', job: id, title: j.title, pages: pdf.pages, cost: j.cost });
      await say(uid, j.agentId, `✓ **${j.title}** is ready: ${pdf.pages} pages.${j.fixed ? ` I read it back before sending it and corrected ${j.fixed} section${j.fixed === 1 ? '' : 's'}.` : ''} ${doubt.length ? `Check these quotes against your own Bible, because I couldn't confirm the wording: ${doubt.join(', ')}. ` : ''}Tell me what to change and I'll redo it.`, { files: [file] });
    } catch (e) {
      logger.error('job step', id, e.message);
      if (isOut(e)) await onOut();
      const tries = (j.tries || 0) + 1, pause = isOut(e) || e.pause || tries >= MAX_TRIES;
      if (await stopped()) { await ref.update({ cost: j.cost + spent }); return; }
      const why = e.pause ? e.message : e.status || e.network ? plainError(e) : e.message;
      await ref.update({ tries: pause ? 0 : tries, cost: j.cost + spent, leaseUntil: pause ? 0 : Date.now() + 60000 * tries, ...(e.cap ? { cap: e.cap } : {}), ...(pause ? { status: 'paused', error: clip(why, 300) } : {}) });
      if (pause) await say(uid, j.agentId, `⚠ "${j.title}" is paused: ${clip(why, 300)} ${(j.done || []).length ? 'What\'s written so far is saved.' : ''} Tap Continue on its card to pick up where it stopped.`, { error: true });
    }
  }
  // Restarts work whose server run died, or whose short wait is over.
  async function sweep(uid, now = Date.now()) {
    for (const d of (await db.collection(`users/${uid}/jobs`).where('status', '==', 'running').get()).docs) if (!(d.data().leaseUntil > now)) await d.ref.update({ nudgedAt: now });
  }
  async function status(uid, aid) {
    const mine = (await db.collection(`users/${uid}/jobs`).where('agentId', '==', aid).get()).docs.map((d) => d.data()).slice(-10);
    return mine.map((j) => `- "${j.title}": ${j.status === 'running' ? (j.phase === 'write' ? `writing, ${(j.done || []).length} of ${j.total} sections done` : 'written; being checked and turned into a PDF') : j.status}${j.error && j.status === 'paused' ? ` (${j.error})` : ''}`).join('\n') || 'No background documents.';
  }
  return { start, startStudy, step, sweep, status };
}
module.exports = { make, JOB_TOOLS };
