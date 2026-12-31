// OPUS_THINKING_V1 (Travis 12/22/26): which Claude model each reply uses, how hard it
// thinks, and what it costs. OPUS_CHAT_V1 (12/25/26): on the owner account every bot answers the
// owner's own messages on Opus with adaptive thinking. ROUTINE_DEEP_V1 (12/31/26): each routine has its own
// deeper-thinking switch (`deep`). Unset means on for Life CEO and the daily verse study, off for the rest.
// Member accounts stay on the default model.
const { isDaily } = require('./daily');
const DEFAULT_MODEL = 'claude-sonnet-5-5';
const OPUS = 'claude-opus-5-6';

// USD per million tokens: [input, output, cache write, cache read] (checked 12/23/26).
const PRICES = {
  opus: [4, 20, 5, 0.2],
  sonnet: [2, 10, 2.5, 0.1],
};
const SEARCH_COST = 0.01;

// Returns { model, maxTokens, extra } where extra is merged into the API request.
const deepOn = (r) => (typeof r.deep === 'boolean' ? r.deep : r.agentId === 'life-ceo' || isDaily(r));
function settingsFor({ aid, agent, owner, builder, mode, routine }) {
  if (builder) return { model: OPUS, maxTokens: 16000, extra: { thinking: { type: 'adaptive' }, output_config: { effort: 'high' } } };
  if (owner && (routine ? deepOn({ ...routine, agentId: aid }) : aid === 'life-ceo' || !(agent && agent.model))) {
    // A thinking mode (the lightning button) asks for the deepest answer; plain chat and routines stay quicker.
    const effort = mode && !routine ? 'high' : 'medium';
    return { model: OPUS, maxTokens: 16000, extra: { thinking: { type: 'adaptive' }, output_config: { effort } } };
  }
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
