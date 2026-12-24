// BUFFER_V1: schedule text posts through Buffer (GraphQL API). A bot can only list accounts
// and write a card; the post is created by the server after the owner taps Approve.
// Needs the BUFFER_API_KEY secret. While it is 'unset' the bots simply don't get these tools.
const { defineSecret } = require('firebase-functions/params');
const { chicagoToUtc } = require('./schedule');
const BUFFER_API_KEY = defineSecret('BUFFER_API_KEY');
const TEXT_OK = ['facebook', 'threads', 'twitter', 'linkedin', 'bluesky', 'mastodon'];

function key() { let k = ''; try { k = String(BUFFER_API_KEY.value() || '').trim(); } catch (_) {} return k === 'unset' ? '' : k; }
const bufferReady = () => !!key();

async function gql(query, variables) {
  let r;
  try { r = await fetch('https://api.buffer.com', { method: 'POST', headers: { Authorization: `Bearer ${key()}`, 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) }); }
  catch (e) { const err = new Error('Buffer could not be reached'); err.unsure = true; throw err; }
  if (r.status >= 500) { const err = new Error(`Buffer had a problem (${r.status})`); err.unsure = true; throw err; }
  const j = await r.json().catch(() => ({}));
  if (r.status === 429) throw new Error('Buffer says too many requests; try again in a few minutes');
  const bad = (j.errors || [])[0];
  if (bad) {
    const code = (bad.extensions || {}).code;
    const err = new Error(code === 'UNAUTHORIZED' ? 'Buffer did not accept the API key; make a new one in Buffer and save it again' : String(bad.message || 'Buffer error').slice(0, 200));
    if (code === 'UNEXPECTED') err.unsure = true;
    throw err;
  }
  if (!r.ok || !j.data) throw new Error(`Buffer ${r.status}`);
  return j.data;
}

async function accounts() {
  const orgs = (await gql('query { account { organizations { id } } }')).account.organizations;
  const out = [];
  for (const o of orgs) out.push(...(await gql('query C($input: ChannelsInput!) { channels(input: $input) { id name displayName service isDisconnected isLocked } }', { input: { organizationId: o.id } })).channels);
  return out;
}
const label = (c) => `${c.service[0].toUpperCase()}${c.service.slice(1)} · ${c.displayName || c.name}`;
function trouble(c) {
  if (c.isDisconnected) return `${label(c)} is disconnected in Buffer. It has to be reconnected at publish.buffer.com before anything can post there.`;
  if (c.isLocked) return `${label(c)} is locked in Buffer (plan limit).`;
  if (!TEXT_OK.includes(c.service)) return `${label(c)} needs a picture or video, and Jaxed can only post text so far. Offer the text for the user to post by hand.`;
  return '';
}

// "2026-12-28T09:00" in Central time -> ms, or NaN.
function centralTime(s) {
  const m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)/.exec(String(s || ''));
  return m ? chicagoToUtc(+m[1], +m[2], +m[3], +m[4], +m[5]) : NaN;
}

async function createPost(p) {
  if (p.dueAt && p.dueAt < Date.now() + 60000) throw new Error('the scheduled time has already passed; ask the bot for a new time');
  const input = { text: p.text, channelId: p.channelId, schedulingType: 'automatic', mode: p.dueAt ? 'customScheduled' : 'addToQueue', ...(p.dueAt ? { dueAt: new Date(p.dueAt).toISOString() } : {}), ...(p.service === 'facebook' ? { metadata: { facebook: { type: 'post' } } } : {}) };
  const r = (await gql('mutation P($input: CreatePostInput!) { createPost(input: $input) { ... on PostActionSuccess { post { id } } ... on MutationError { message } } }', { input })).createPost;
  if (!r || !r.post) throw new Error((r && r.message) || 'Buffer did not confirm the post');
  return r.post.id;
}
module.exports = { BUFFER_API_KEY, bufferReady, accounts, label, trouble, centralTime, createPost };
