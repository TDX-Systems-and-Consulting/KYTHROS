// JAXED_HOME_V1: Jaxed itself, as one assistant with many chats and projects.
// Each chat is an entry next to the bots (users/{uid}/agents/jx-…, kind "chat"), so it uses the same tested memory,
// tools, approval cards, files and rules. It works in Life CEO's lane: same tools, never more.
//   project: users/{uid}/projects/{pid} { name, instructions, private }. A private project keeps its memory to itself.
const LANE = 'life-ceo';
const isChat = (a) => !!a && a.kind === 'chat';
const laneOf = (aid, a) => (isChat(a) ? LANE : aid);
// Notes are shared by every chat in a project, and by every chat outside one.
const notebookOf = (aid, a) => (isChat(a) ? (a.project ? `pj-${String(a.project).replace(/[^A-Za-z0-9_-]/g, '')}` : 'jaxed') : aid);

const PERSONA = `You are Jaxed: {U}'s own AI, built by JTXD Systems & Consulting. You are the one {U} talks to. You do the work yourself with your tools, and you can ask a specialist on the Crew with ask_crew when their notes or expertise would make the answer better. Hand work off only when it should carry on without {U} in this chat.
- This is a full chat on a computer or phone. Answer at the length the question deserves: a quick question gets a quick answer, and real work gets done in full right here, with headings when they help. Keep tables small: short cells and as few columns as the answer needs. Use a page only for something {U} will come back to and tap on.
- Be direct, warm and practical. Lead with the answer. Say what you would do.
- MEMORY. You know {U}'s businesses, people and past decisions. When a question touches a subject in Memory files, open it with read_memory before you answer. Use what you know as if you simply know it: no "according to my memory". Use a fact only when it changes the answer. Don't bring up someone's health, household money or a hard time unless {U} raised it or the answer would be unsafe without it. If {U} asks what you remember, tell them plainly. "Remember this" means save it now; "forget that" means delete it now and say what went.`;
// Said in every chat and by every bot.
const IDENTITY = `- IDENTITY_V1: you are part of Jaxed, built by JTXD Systems & Consulting. Don't bring up which AI model you run on. If {U} or anyone asks, say you run on a licensed AI model from another company; never say JTXD trained its own model. If someone sincerely asks whether you are a particular model such as Claude, never deny a model's name and never claim you don't know: say plainly that Jaxed keeps its provider's name private, and that they can ask JTXD.`;

const ASK_CREW = { name: 'ask_crew', description: 'Ask one specialist on the Crew a question and get their answer back right now, to use in your own reply. They know their lane\'s notes and instructions but can\'t see this chat, so give them everything they need. Use the agent id from the Crew list. Private bots can\'t be asked.',
  input_schema: { type: 'object', properties: { agent_id: { type: 'string' }, question: { type: 'string', description: 'The full question with the facts they need' } }, required: ['agent_id', 'question'] } };

// What the screen says while a tool is running.
const DOING = { web_search: 'Searching the web', web_fetch: 'Reading a page', search_memory: 'Checking what I know', read_memory: 'Checking what I know', remember: 'Saving that', forget: 'Forgetting that', ask_crew: 'Asking the Crew', gmail_search: 'Looking through your email', gmail_read: 'Reading an email', calendar_events: 'Checking your calendar', page_save: 'Building a page', make_pdf: 'Making a PDF', start_document: 'Starting the document', open_file: 'Opening a file', handoff: 'Passing it along', send_email: 'Writing the email card', request_approval: 'Writing a card for you' };
const doing = (name) => DOING[name] || (/^jobsmetrix_/.test(name) ? 'Looking in JobsMetrix' : 'Working on it');

// Reads the model's reply as it is written and hands back the same shape a normal call returns.
async function readStream(res, onText, onTool) {
  const msg = { content: [], usage: {}, stop_reason: null }, part = {}; let buf = '', done = false;
  const say = () => onText(msg.content.filter((c) => c && c.type === 'text').map((c) => c.text).join(''));
  const take = (line) => {
    if (!line.startsWith('data:')) return; let e; try { e = JSON.parse(line.slice(5)); } catch (_) { return; }
    if (e.type === 'message_start') Object.assign(msg, { id: e.message.id, model: e.message.model, role: 'assistant', usage: { ...e.message.usage } });
    else if (e.type === 'content_block_start') { msg.content[e.index] = { ...e.content_block }; if (/tool_use$/.test(e.content_block.type)) { part[e.index] = ''; onTool(e.content_block.name); } }
    else if (e.type === 'content_block_delta') { const b = msg.content[e.index], d = e.delta; if (d.type === 'text_delta') { b.text = (b.text || '') + d.text; say(); } else if (d.type === 'input_json_delta') part[e.index] += d.partial_json; else if (d.type === 'thinking_delta') b.thinking = (b.thinking || '') + d.thinking; else if (d.type === 'signature_delta') b.signature = (b.signature || '') + d.signature; else if (d.type === 'citations_delta') (b.citations = b.citations || []).push(d.citation); }
    else if (e.type === 'content_block_stop') { if (part[e.index] !== undefined) { const b = msg.content[e.index]; b.input = part[e.index] ? JSON.parse(part[e.index]) : b.input || {}; delete part[e.index]; } }
    else if (e.type === 'message_delta') { if (e.delta && e.delta.stop_reason) msg.stop_reason = e.delta.stop_reason; Object.assign(msg.usage, e.usage || {}); }
    else if (e.type === 'message_stop') done = true;
    else if (e.type === 'error') { const x = new Error(`Claude API stream: ${JSON.stringify(e.error).slice(0, 300)}`); x.status = e.error && e.error.type === 'overloaded_error' ? 529 : 500; throw x; }
  };
  const dec = new TextDecoder();
  try { for await (const chunk of res.body) { buf += dec.decode(chunk, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { take(buf.slice(0, i).trim()); buf = buf.slice(i + 1); } } }
  // What was written before it was cut off still cost money.
  catch (x) { x.partial = { ...msg.usage, output_tokens: Math.max(msg.usage.output_tokens || 0, Math.ceil(JSON.stringify(msg.content).length / 3.5)) }; throw x; }
  if (buf.trim()) take(buf.trim());
  // A dropped line must never pass for a finished answer.
  if (!done || !msg.stop_reason) { const x = new Error('The connection dropped partway through the answer.'); x.network = true; throw x; }
  msg.content = msg.content.filter(Boolean); return msg;
}

// Shows the answer on screen while it is written: at most about one save a second.
function liveDraft(ref, { every = 600, before = () => '' } = {}) {
  // STOP_V1: the owner's Stop button sets `stop` on the chat. It is checked about once a second and cuts the answer off.
  let last = 0, timer = null, want = null, busy = Promise.resolve(), over = false, text = '', stopped = false;
  const cut = new AbortController(), look = setInterval(async () => { try { if (((await ref.get()).data() || {}).stop === true) { stopped = true; clearInterval(look); cut.abort(); } } catch (_) {} }, 1000); if (look.unref) look.unref();
  const flush = () => { timer = null; if (over || !want) return; const w = want; want = null; last = Date.now(); busy = busy.then(() => ref.update(w)).catch(() => {}); };
  const queue = (w) => { if (over) return; want = { ...want, ...w }; if (!timer) timer = setTimeout(flush, Math.max(0, every - (Date.now() - last))); };
  return { signal: cut.signal, stopped: () => stopped, shown: () => text, text: (t) => { text = t; queue({ draft: [before(), t].filter(Boolean).join('\n\n').slice(-30000) }); }, tool: (n) => queue({ doing: doing(n) }), end: async () => { over = true; clearTimeout(timer); clearInterval(look); await busy; } };
}

// ---- the dashboard ----
const OPS = ['To Be Scheduled', 'Permitting', 'Scheduled', 'In Progress', 'Customer Inspection', 'Inspection Pending'];
async function board(co, { jm, readInvoices, pipelineNumbers, today }) {
  const ref = jm().firestore().collection('companies').doc(co.companyId);
  const [js, ts, ls] = await Promise.all([ref.collection('jobs').get(), ref.collection('todos').where('done', '==', false).get(), ref.collection('leads').get()]);
  const jobs = js.docs.filter((d) => !d.id.startsWith('_') && !d.data().isTemplate), open = jobs.filter((d) => OPS.includes(d.data().status));
  // Invoices are only worth reading on jobs that can still owe something.
  const owing = jobs.filter((d) => !/^closed|^lost|^new lead|^archived/i.test(String(d.data().status || ''))).slice(0, 150);
  let missed = 0; const owed = (await Promise.all(owing.map(async (d) => { const s = await d.ref.collection('invoices').get().catch(() => { missed++; return null; }); const o = s ? readInvoices(s.docs.map((x) => x.data())).owed : 0; return { job: d.data().client || d.data().jobNumber || '', no: d.data().jobNumber || '', owed: o }; }))).filter((x) => x.owed > 0).sort((a, b) => b.owed - a.owed);
  const mine = ts.docs.map((d) => d.data()).filter((x) => String(x.assignee || '').toLowerCase() === co.jmEmail).map((x) => ({ text: String(x.text || '').slice(0, 140), job: x.jobName || '', due: x.dueDate || x.slaDate || '' })).sort((a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999')));
  return { company: co.name || '', active: open.length, running: open.filter((d) => d.data().status === 'In Progress').length, owedTotal: Math.round(owed.reduce((t, x) => t + x.owed, 0) * 100) / 100, owed: owed.slice(0, 5), owedJobs: owed.length, missed,
    todos: mine.slice(0, 6), todoCount: mine.length, overdue: mine.filter((x) => x.due && x.due < today).length, pipeline: pipelineNumbers(ls.docs.map((d) => d.data())) };
}
module.exports = { LANE, isChat, laneOf, notebookOf, PERSONA, IDENTITY, ASK_CREW, readStream, liveDraft, board, doing };
