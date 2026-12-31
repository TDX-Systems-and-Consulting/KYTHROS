// What Claude's page reader returns for the study's sources. Prints shapes and short samples only.
const pages = ['https://www.bible.com/verse-of-the-day', 'https://biblehub.com/2_chronicles/15-7.htm', 'https://biblehub.com/text/2_chronicles/15-7.htm', 'https://biblehub.com/2_corinthians/5-17.htm', 'https://biblehub.com/text/2_corinthians/5-17.htm', 'https://www.bible.com/bible/116/2CO.5.17.NLT', 'https://www.bible.com/bible/111/2CO.5.17.NIV'];
(async () => { for (const url of pages) for (const cap of [6000]) {
  const t0 = Date.now(), r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: 'claude-sonnet-5-5', max_tokens: 300, tools: [{ type: 'web_fetch_20260309', name: 'web_fetch', max_uses: 1, max_content_tokens: cap, use_cache: false, allowed_callers: ['direct'] }], messages: [{ role: 'user', content: `Fetch this page, then reply with only the word done: ${url}` }] }) });
  const j = await r.json(); if (!r.ok) { console.log('PROBE', url, r.status, JSON.stringify(j).slice(0, 400)); continue; }
  const f = j.content.find((c) => c.type === 'web_fetch_tool_result'), src = f && f.content && f.content.content && f.content.content.source, t = (src && src.data) || '';
  console.log('PROBE', url, Date.now() - t0, 'ms', JSON.stringify(j.usage), f ? (f.content.error_code || t.length) : 'no fetch', 'types', j.content.map((c) => c.type).join());
  for (const k of ['New International Version', 'New Living Translation', 'King James Bible', 'English Standard Version', 'Strong', 'December 31', 'Dec 31', '2026']) { const i = t.indexOf(k); console.log('PROBE   ', k, i, i < 0 ? '' : JSON.stringify(t.slice(i, i + 170))); }
  console.log('PROBE    head', JSON.stringify(t.slice(0, 700)));
} })();
