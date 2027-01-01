// Times how the answer arrives while it is being written. Numbers only.
const run = async (name, extra, headers) => {
  const t0 = Date.now(), r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', ...headers }, body: JSON.stringify({ model: 'claude-opus-5-6', max_tokens: 6000, stream: true, messages: [{ role: 'user', content: 'Write a 350 word job ad for a carpenter.' }], ...extra }) });
  let buf = '', n = 0, chars = 0, first = 0, last = 0; const secs = new Set(), dec = new TextDecoder();
  for await (const c of r.body) { buf += dec.decode(c, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (/"text_delta"/.test(l)) { n++; chars += JSON.parse(l.slice(5)).delta.text.length; last = Date.now() - t0; first = first || last; secs.add(Math.floor(last / 500)); } } }
  console.log('PROBE', name, r.status, 'encoding', r.headers.get('content-encoding'), 'deltas', n, 'chars', chars, 'first', first, 'last', last, 'half-seconds with text', secs.size);
};
(async () => { const t = { thinking: { type: 'adaptive' } }; await run('plain', {}, {}); await run('thinking', t, {}); await run('thinking identity', t, { 'accept-encoding': 'identity' }); })();
