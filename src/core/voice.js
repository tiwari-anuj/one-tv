// ONE TV Alexa+ command orchestrator (step 2): utterance -> NLU -> actions -> results -> reply.
//
// `execute(actions)` is injected so the same orchestrator drives:
//   - the in-browser simulated Alexa+ panel (execute = store.dispatch, source 'voice')
//   - the MCP server (execute = send to the connected TV over the bridge and await results)

let counter = 0;
const ORD = { first: 0, '1': 0, one: 0, second: 1, '2': 1, two: 1, third: 2, '3': 2, three: 2, fourth: 3, '4': 3 };

export function summarize(results) {
  if (!results.length) return 'error';
  const errs = results.filter((r) => r.status === 'error').length;
  if (errs === results.length) return 'error';
  if (errs) return 'partial';
  return results.some((r) => r.status === 'warning') ? 'warning' : 'success';
}

export function createVoice({ nlu, execute, norm = (s) => String(s).toLowerCase() }) {
  let pending = null;

  async function run(intents, base) {
    const actions = intents.map((i) => i.action);
    const results = await execute(actions, { utterance: base.utterance, via: 'voice' });
    const status = summarize(results);
    const notes = intents.flatMap((i) => i.assumptions ?? []).slice(0, 1);
    const alts = intents.flatMap((i) => i.alternatives ?? []).slice(0, 3);
    let reply = results.map((r) => r.speech ?? r.message).join(' ');
    if (notes.length && status !== 'error') reply += ` ${notes[0]}`;
    if (alts.length && status !== 'error') reply += ` Also available: ${alts.join(', ')}.`;
    return { ...base, status, intents, actions, results, reply: reply.trim(), alternatives: alts };
  }

  async function handle(utterance) {
    const id = `cmd_${++counter}`;
    const t0 = Date.now();
    const base = { id, utterance: String(utterance ?? ''), at: new Date().toISOString() };

    if (pending) {
      const said = norm(utterance); const p = pending; pending = null;
      if (/\b(cancel|never ?mind|forget it|stop|no)\b/.test(said)) return { ...base, status: 'cancelled', nlu: null, intents: [], actions: [], results: [], reply: 'Okay, cancelled.', ms: Date.now() - t0 };
      let pick = null;
      const tok = said.split(' ').find((w) => w in ORD);
      if (tok !== undefined && p.options[ORD[tok]]) pick = p.options[ORD[tok]];
      if (!pick) pick = p.options.find((o) => norm(o.label) === said) ?? p.options.find((o) => said.includes(norm(o.label)) || norm(o.label).includes(said));
      if (pick) {
        const out = await run([{ intent: pick.intent, action: pick.action, confidence: 1, assumptions: [], alternatives: [] }], base);
        return { ...out, nlu: { status: 'ok', clarified: true }, ms: Date.now() - t0 };
      }
      // not an answer: fall through and treat as a fresh command
    }

    const parsed = nlu.parse(utterance);
    if (parsed.status === 'ok') {
      const out = await run(parsed.intents, base);
      return { ...out, nlu: parsed, ms: Date.now() - t0 };
    }
    if (parsed.status === 'clarify') {
      pending = parsed.clarification;
      return { ...base, status: 'clarify', nlu: parsed, intents: [], actions: [], results: [], clarification: parsed.clarification, reply: parsed.clarification.question, ms: Date.now() - t0 };
    }
    return { ...base, status: 'unrecognized', nlu: parsed, intents: [], actions: [], results: [], reply: parsed.hint, suggestions: parsed.suggestions ?? [], ms: Date.now() - t0 };
  }

  return { handle, get pending() { return pending; }, clearPending() { pending = null; } };
}
