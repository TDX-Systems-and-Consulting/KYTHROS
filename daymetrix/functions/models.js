// ON_DEMAND_V1 (Travis 1/1/27, replaces STRONG_V1): which Claude model each reply uses, how hard it thinks, and
// what it costs. On the owner account, chats and bot replies run on Sonnet without extended thinking. A thinking
// mode (the lightning button) moves that one reply, and any document or study it starts, to Opus with adaptive
// thinking at high effort. A routine runs on Sonnet unless its own switch (`deep`) is on. The builder bot is always
// on Opus. Member accounts stay on the default model.
const DEFAULT_MODEL = 'claude-sonnet-5-5';
const OPUS = 'claude-opus-5-6';

// USD per million tokens: [input, output, cache write, cache read] (checked 12/23/26).
const PRICES = {
  opus: [4, 20, 5, 0.2],
  sonnet: [2, 10, 2.5, 0.1],
};
const SEARCH_COST = 0.01;

const DEEP = { thinking: { type: 'adaptive' }, output_config: { effort: 'high' } };
// Sonnet 5.5 thinks when no thinking setting is sent and refuses "disabled". This is its setting for no thinking up front.
const QUICK = { thinking: { type: 'between_tools' } };

// Returns { model, maxTokens, extra } where extra is merged into the API request.
const deepOn = (r) => r.deep === true;
function settingsFor({ agent, owner, builder, mode, routine }) {
  if (builder || (owner && (routine ? deepOn(routine) : mode))) return { model: OPUS, maxTokens: 16000, extra: DEEP };
  // The model saved on a bot is not used here, so an old setting can't quietly keep one on Opus.
  if (owner) return { model: DEFAULT_MODEL, maxTokens: 16000, extra: QUICK };
  // A routine has nobody there to say "keep going", so it gets room to finish.
  return { model: (agent && agent.model) || DEFAULT_MODEL, maxTokens: Math.max((agent && agent.maxTokens) || 4000, routine ? 8000 : 0), extra: {} };
}

// If Opus is refused by the account (not available, settings not accepted), answer on the default model
// instead of going quiet. Rate limits, overloads and billing errors are not a model problem.
function shouldFallBack(status, model) { return model !== DEFAULT_MODEL && [400, 403, 404].includes(status); }

function costOf(model, u) {
  const p = /opus/.test(model) ? PRICES.opus : PRICES.sonnet;
  return ((u.input_tokens || 0) * p[0] + (u.output_tokens || 0) * p[1] + (u.cache_creation_input_tokens || 0) * p[2] + (u.cache_read_input_tokens || 0) * p[3]) / 1e6 +
    (((u.server_tool_use || {}).web_search_requests) || 0) * SEARCH_COST;
}
module.exports = { DEFAULT_MODEL, OPUS, settingsFor, deepOn, shouldFallBack, costOf };
