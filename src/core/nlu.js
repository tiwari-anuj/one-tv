// ONE TV natural-language understanding (Alexa+ command layer, step 1).
//
//   parse(utterance, ctx) -> { status, intents:[{ intent, confidence, action, target, assumptions, alternatives }], clarification? }
//
// Deterministic and dependency-free: intent detection by pattern, entity
// resolution by fuzzy matching against the live catalog. Runs in the browser
// (simulated Alexa+ panel) and in Node (MCP server) from the same code.
// An optional LLM can be plugged in front via `fallback` for phrasings these
// rules do not cover; the structured action contract stays identical.

import { CATALOG } from './catalog.js';

// ---------- text normalisation ----------
const UNITS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

export function wordsToNumbers(s) {
  const t = s.split(' '); const out = [];
  for (let i = 0; i < t.length;) {
    const w = t[i];
    if (w in UNITS || w in TENS) {
      let cur = 0; let j = i; let last = null;
      while (j < t.length) {
        const x = t[j];
        if (x in TENS && (last === null || last === 'hundred')) { cur += TENS[x]; last = 'tens'; }
        else if (x in UNITS && (last === null || last === 'tens' || last === 'hundred') && !(last === 'tens' && UNITS[x] >= 10)) { cur += UNITS[x]; last = 'unit'; }
        else if (x === 'hundred' && last && last !== 'hundred') { cur = (cur || 1) * 100; last = 'hundred'; }
        else if (x === 'and' && last === 'hundred' && (t[j + 1] in UNITS || t[j + 1] in TENS)) { /* "one hundred and five" */ }
        else break;
        j++;
      }
      out.push(String(cur)); i = j;
    } else if (w === 'hundred') { out.push('100'); i++; } else { out.push(w); i++; }
  }
  return out.join(' ');
}

export function norm(s) {
  const base = String(s ?? '').toLowerCase().replace(/&/g, ' and ').replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  return wordsToNumbers(base);
}

const NOISE = new Set(['the', 'a', 'an', 'my', 'please', 'app', 'application', 'channel', 'tv', 'television', 'hd', 'on', 'in', 'to', 'some', 'any', 'up', 'of']);
const core = (s) => { const t = norm(s).split(' ').filter(Boolean); const c = t.filter((w) => !NOISE.has(w)); return c.length ? c : t; };

function lev(a, b) {
  if (a === b) return 0; if (!a.length) return b.length; if (!b.length) return a.length;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}
const tokEq = (a, b) => {
  if (a === b) return true;
  if (/^\d+$/.test(a) || /^\d+$/.test(b)) return false;
  const m = Math.min(a.length, b.length);
  if (m >= 4 && (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) <= 2) return true;
  const d = lev(a, b);
  return (m >= 4 && d <= 1) || (m >= 7 && d <= 2);
};

// How well does `query` identify `name`? 0..1
export function similarity(query, name) {
  const q = core(query); const n = core(name);
  if (!q.length || !n.length) return 0;
  if (q.join(' ') === n.join(' ')) return 1;
  const qNums = q.filter((x) => /^\d+$/.test(x)); const nNums = n.filter((x) => /^\d+$/.test(x));
  const numClash = qNums.some((x) => !nNums.includes(x)) || (nNums.length && !qNums.length && false);
  const nHit = n.filter((x) => q.some((y) => tokEq(x, y))).length;
  const qHit = q.filter((y) => n.some((x) => tokEq(x, y))).length;
  const covN = nHit / n.length; const covQ = qHit / q.length;
  let s;
  if (covN === 1 && covQ === 1) s = 0.97;
  else if (covN === 1) s = 0.66 + 0.26 * covQ * covQ;
  else if (covQ === 1) s = 0.52 + 0.30 * covN;
  else s = 0.45 * covN * covQ;
  if (numClash) s = Math.min(s, 0.42);
  return s;
}

// ---------- entity index ----------
const TOPIC_SYN = {
  funny: ['comedy'], laugh: ['comedy'], humor: ['comedy'], soccer: ['football'], exercise: ['fitness'], workout: ['fitness'], gym: ['fitness'], yoga: ['yoga'],
  cartoons: ['kids'], cartoon: ['kids'], children: ['kids'], songs: ['music'], song: ['music'], playlist: ['playlist'], recipes: ['cooking'], recipe: ['cooking'], food: ['food'],
  film: ['movie'], films: ['movie'], movies: ['movie'], shows: ['series'], show: ['series'], scary: ['mystery', 'suspense'], romantic: ['romance'], love: ['romance'],
  headlines: ['news'], nature: ['nature'], wildlife: ['wildlife'], sci: ['scifi'], space: ['space'], match: ['match'], game: ['match'],
};
const TOPIC_STOP = new Set(['something', 'anything', 'good', 'interesting', 'some', 'any', 'a', 'an', 'the', 'to', 'watch', 'on', 'tv', 'me', 'my', 'for', 'of', 'in', 'live', 'now', 'today', 'tonight', 'stuff', 'about', 'related', 'type', 'kind', 'new', 'latest', 'please', 'one']);

export function buildIndex(catalog = CATALOG, aliases = {}) {
  const apps = catalog.apps.map((a) => ({ type: 'app', id: a.id, label: a.name, names: [a.name, ...(a.aliases ?? []), ...Object.entries(aliases.apps ?? {}).filter(([, v]) => v === a.id).map(([k]) => k)] }));
  const groups = new Map();
  const channels = catalog.channels.map((c) => {
    if (c.group) { const g = groups.get(c.group); if (!g || c.number < g.number) groups.set(c.group, c); }
    const extra = Object.entries(aliases.channels ?? {}).filter(([, v]) => v === c.number).map(([k]) => k);
    return { type: 'channel', id: c.number, label: `${c.name}`, number: c.number, names: [c.name, ...(c.aliases ?? []), ...extra] };
  });
  for (const [name, c] of groups) channels.push({ type: 'channel', id: c.number, label: c.name, number: c.number, names: [name], viaGroup: name, group: name });
  const devices = catalog.devices.filter((d) => d.hdmi || ['tv'].includes(d.type)).map((d) => ({
    type: 'device', id: d.id, label: d.name, port: d.hdmi, names: [d.name, ...(d.aliases ?? []), ...(d.hdmi ? [`hdmi ${d.hdmi}`] : []), ...Object.entries(aliases.devices ?? {}).filter(([, v]) => v === d.id).map(([k]) => k)],
  }));
  const content = catalog.content.map((c) => ({ type: 'content', id: c.id, label: c.title, names: [c.title], ref: c, keywords: new Set([...core(c.title), ...c.genres.flatMap(core), ...c.tags.flatMap(core), c.kind === 'series' ? 'series' : c.kind === 'movie' ? 'movie' : c.kind]) }));
  return { apps, channels, devices, content, catalog, aliases };
}

function rank(query, entities) {
  const out = [];
  for (const e of entities) {
    let best = 0; let via = null;
    for (const n of e.names) { const s = similarity(query, n); if (s > best) { best = s; via = n; } }
    if (best > 0) out.push({ entity: e, score: best, via });
  }
  return out.sort((a, b) => b.score - a.score);
}

function rankContent(query, index, { app } = {}) {
  const qTokens = core(query).filter((t) => !TOPIC_STOP.has(t));
  const wantsLive = /\blive\b/.test(norm(query));
  const out = [];
  for (const e of index.content) {
    if (app && e.ref.appId !== app) continue;
    const title = similarity(query, e.label);
    let topic = 0;
    if (qTokens.length) {
      const hits = qTokens.filter((t) => [t, ...(TOPIC_SYN[t] ?? [])].some((x) => e.keywords.has(x) || [...e.keywords].some((k) => tokEq(k, x))));
      topic = hits.length ? 0.9 * (hits.length / qTokens.length) : 0;
    }
    let score = Math.max(title, topic);
    if (score >= 0.6 && e.ref.kind === 'live') score = Math.min(1, score + (wantsLive ? 0.1 : 0.05));
    if (score > 0) out.push({ entity: e, score, via: title >= topic ? 'title' : 'topic' });
  }
  return out.sort((a, b) => b.score - a.score || (b.entity.ref.kind === 'live') - (a.entity.ref.kind === 'live'));
}

// ---------- helpers ----------
const strip = (u) => u
  .replace(/^(hey |ok |okay )?alexa\b\s*/, '')
  .replace(/\b(please|thanks|thank you|for me|right now|now)\b/g, ' ')
  .replace(/^(can|could|would|will) (you|i)\b\s*/, '')
  .replace(/^(i want you to|i need you to|i would like you to|go ahead and)\s*/, '')
  .replace(/^(i want to|i wanna|i would like to|id like to|i need to|i feel like|lets|let us|can we)\s+/, '')
  .replace(/\s+/g, ' ').trim();

const trimTarget = (s) => s.replace(/^(the|my|a|an)\s+/, '').replace(/\s+(app|channel|please)$/, '').trim();

function actionFor(hit) {
  const e = hit.entity;
  if (e.type === 'app') return { intent: 'OPEN_APP', action: { type: 'OPEN_APP', params: { appId: e.id } } };
  if (e.type === 'channel') return { intent: 'CHANGE_CHANNEL', action: { type: 'CHANGE_CHANNEL', params: { number: e.number } } };
  if (e.type === 'device') return { intent: 'SWITCH_HDMI', action: { type: 'SWITCH_HDMI', params: { port: e.port, deviceId: e.id } } };
  return { intent: 'PLAY_CONTENT', action: { type: 'PLAY_CONTENT', params: { contentId: e.id } } };
}

const ok = (intent, action, confidence, extra = {}) => ({ intent, action, confidence, assumptions: [], alternatives: [], ...extra });

// Pick the best hit among typed candidate lists with per-type bias.
function resolveTarget(target, index, { bias = {}, types = ['app', 'channel', 'device', 'content'], app } = {}) {
  const cands = [];
  const add = (hits, type) => hits.slice(0, 4).forEach((h) => cands.push({ ...h, adj: h.score + (bias[type] ?? 0) }));
  if (types.includes('app')) add(rank(target, index.apps), 'app');
  if (types.includes('channel')) add(rank(target, index.channels), 'channel');
  if (types.includes('device')) add(rank(target, index.devices.filter((d) => d.port)), 'device');
  if (types.includes('content')) add(rankContent(target, index, { app }), 'content');
  cands.sort((a, b) => b.adj - a.adj);
  return cands;
}

function finalize(target, cands, { verb } = {}) {
  if (!cands.length || cands[0].score < 0.45) return { unrecognized: true, near: cands.filter((c) => c.score >= 0.3).slice(0, 3) };
  const top = cands[0];
  const assumptions = []; const alternatives = [];
  let hit = top;

  // Group tie-break ("Stadium Sports" -> lowest number)
  if (top.entity.type === 'channel' && top.entity.viaGroup) {
    assumptions.push(`"${target}" matches several channels; tuning to the lowest-numbered one (${top.entity.label}).`);
    alternatives.push(...cands.filter((c) => c.entity.type === 'channel' && c.entity.number !== top.entity.number && c.entity.names.some((n) => core(n).join(' ').startsWith(core(top.entity.viaGroup).join(' ')))).map((c) => c.entity.label));
  }
  const rivals = cands.filter((c) => c !== top && c.entity.type === top.entity.type && c.entity.id !== top.entity.id && top.adj - c.adj < 0.05 && c.score >= 0.6);
  const sameGroup = top.entity.type === 'channel' && rivals.every((r) => r.entity.group && r.entity.group === top.entity.group);
  if (rivals.length && top.entity.type !== 'content' && !top.entity.viaGroup && !sameGroup && top.score < 1) {
    return { clarify: true, options: [top, ...rivals].slice(0, 4) };
  }
  if (top.entity.type === 'content') {
    alternatives.push(...cands.filter((c) => c !== top && c.entity.type === 'content' && c.score >= 0.6).slice(0, 3).map((c) => c.entity.label));
  }
  if (top.score < 0.7) { return { clarify: true, options: cands.filter((c) => c.score >= 0.45).slice(0, 3), soft: true }; }
  if (top.score < 0.85 && top.via !== 'topic' && top.entity.type !== 'content') assumptions.push(`Matched "${target}" to ${top.entity.label}.`);
  return { hit, assumptions, alternatives, verb };
}

// ---------- intent rules ----------
const NUM = '(\\d{1,3})';

function parseVolume(u) {
  if (/\bunmute\b/.test(u)) return ok('SET_VOLUME', { type: 'SET_VOLUME', params: { mute: false } }, 0.98);
  if (/^(mute|silence)\b|\bmute (the )?(tv|sound|volume|audio)?\b/.test(u) && !/\bunmute\b/.test(u)) return ok('SET_VOLUME', { type: 'SET_VOLUME', params: { mute: true } }, 0.98);
  let m;
  if ((m = u.match(new RegExp(`\\b(?:volume|sound)\\b.*?\\b${NUM}\\b|\\b${NUM}\\b.*?\\b(?:volume|percent)\\b`)))) {
    const n = Number(m[1] ?? m[2]);
    if (!/\b(by|up|down|increase|decrease|raise|lower)\b/.test(u) || /\b(to|at)\b/.test(u)) return ok('SET_VOLUME', { type: 'SET_VOLUME', params: { level: Math.min(100, n) } }, 0.97);
  }
  if (/\b(max|maximum|full) volume\b|\bvolume (to )?(max|maximum|full)\b/.test(u)) return ok('SET_VOLUME', { type: 'SET_VOLUME', params: { level: 100 } }, 0.95);
  if (/\bhalf volume\b|\bvolume (to )?half\b/.test(u)) return ok('SET_VOLUME', { type: 'SET_VOLUME', params: { level: 50 } }, 0.92);
  const by = (u.match(new RegExp(`\\bby ${NUM}\\b`)) ?? [])[1];
  const step = by ? Number(by) : /\b(a lot|much)\b/.test(u) ? 20 : /\b(a little|a bit|slightly)\b/.test(u) ? 5 : 10;
  if (/\b(turn|make|bring|crank)( it| the volume| the sound)? up\b|\blouder\b|\b(increase|raise|boost|higher) (the )?(volume|sound)\b|\bvolume up\b|\bcan('?t| not) hear\b|\btoo (quiet|low|soft)\b|\bincrease\b/.test(u) && /\b(up|louder|increase|raise|boost|higher|hear|quiet|low|soft|volume)\b/.test(u)) return ok('SET_VOLUME', { type: 'SET_VOLUME', params: { delta: step } }, 0.95);
  if (/\b(turn|make|bring)( it| the volume| the sound)? down\b|\b(quieter|softer|lower)\b|\b(decrease|reduce|lower) (the )?(volume|sound)\b|\bvolume down\b|\btoo (loud|high)\b/.test(u)) return ok('SET_VOLUME', { type: 'SET_VOLUME', params: { delta: -step } }, 0.95);
  return null;
}

function parsePlayback(u) {
  let m;
  if (/^(pause|hold on|freeze)\b/.test(u)) return ok('PLAYBACK', { type: 'PLAYBACK', params: { command: 'pause' } }, 0.97);
  if (/^(resume|continue|unpause|keep playing|carry on)\b/.test(u) || /^play$/.test(u)) return ok('PLAYBACK', { type: 'PLAYBACK', params: { command: 'play' } }, 0.95);
  if (/^(stop|stop (playing|watching|playback))\b/.test(u)) return ok('PLAYBACK', { type: 'PLAYBACK', params: { command: 'stop' } }, 0.95);
  const unit = (s, n) => (/min/.test(s ?? '') ? n * 60 : n);
  if ((m = u.match(/\b(skip|forward|fast forward|jump|go|move)( ahead| forward)?( by)?\s*(\d+)?\s*(seconds?|secs?|minutes?|mins?)?\b/)) && /\b(skip|forward|ahead|fast forward|ffwd)\b/.test(u) && !/\bback\b/.test(u)) {
    const n = m[4] ? unit(m[5], Number(m[4])) : 10; return ok('PLAYBACK', { type: 'PLAYBACK', params: { command: 'seek', seconds: n } }, 0.93);
  }
  if ((m = u.match(/\b(rewind|go back|skip back|jump back|back up|replay)\s*(?:by )?(\d+)?\s*(seconds?|secs?|minutes?|mins?)?\b/)) && (m[1] === 'rewind' || m[1] === 'replay' || m[2])) {
    const n = m[2] ? unit(m[3], Number(m[2])) : 10; return ok('PLAYBACK', { type: 'PLAYBACK', params: { command: 'seek', seconds: -n } }, 0.93);
  }
  return null;
}

function parseNavigation(u) {
  const verb = /^(open|show|go to|go|take me to|take me|navigate to|display|bring up|switch to|list)?\s*(me )?(the )?/;
  const rest = u.replace(verb, '').replace(/\s+(screen|page|menu)$/, '').trim();
  if (/^(home|home screen|launcher|start)$/.test(rest) && (u !== 'start')) return ok('NAVIGATE', { type: 'NAVIGATE', params: { target: 'home' } }, 0.97);
  if (/^(go )?back$|^previous screen$/.test(u)) return ok('NAVIGATE', { type: 'NAVIGATE', params: { target: 'back' } }, 0.95);
  if (/^(device center|device centre|devices|connected devices|my devices|settings)$/.test(rest)) return ok('NAVIGATE', { type: 'NAVIGATE', params: { target: 'devices' } }, 0.96);
  if (/^(apps|all apps|my apps|app list|apps list)$/.test(rest)) return ok('NAVIGATE', { type: 'NAVIGATE', params: { target: 'apps' } }, 0.96);
  if (/^(channel guide|tv guide|program guide|programme guide|guide|channels|channel list|live tv|live guide)$/.test(rest)) return ok('NAVIGATE', { type: 'NAVIGATE', params: { target: 'channels' } }, 0.96);
  if (/^(hdmi inputs?|inputs?|input list|sources?|hdmi|input menu)$/.test(rest)) return ok('NAVIGATE', { type: 'NAVIGATE', params: { target: 'hdmi' } }, 0.94);
  if (/\b(now playing|whats playing|what is playing|show (the )?player|return to (the )?(video|show))\b/.test(u)) return ok('NAVIGATE', { type: 'NAVIGATE', params: { target: 'playing' } }, 0.94);
  return null;
}

function parseChannelNav(u) {
  let m;
  if (/\b(next channel|channel up|channel plus|go up a channel|channel forward)\b/.test(u)) return ok('CHANGE_CHANNEL', { type: 'CHANGE_CHANNEL', params: { direction: 'up' } }, 0.96);
  if (/\b(previous channel|channel down|channel minus|channel back|go down a channel)\b/.test(u) && !/\blast\b/.test(u)) return ok('CHANGE_CHANNEL', { type: 'CHANGE_CHANNEL', params: { direction: 'down' } }, 0.96);
  if (/\b(last channel|go back to the previous channel|previous channel i was|channel i was watching)\b/.test(u)) return ok('CHANGE_CHANNEL', { type: 'CHANGE_CHANNEL', params: { direction: 'last' } }, 0.94);
  if ((m = u.match(/\b(?:channel|ch)\s*((?:\d+|oh)(?: (?:\d|oh))*)\b/)) && !/\b(hdmi|input|volume)\b/.test(u)) {
    const toks = m[1].split(' ').map((x) => (x === 'oh' ? '0' : x));
    const n = Number(toks.length > 1 && toks.every((x) => x.length === 1) ? toks.join('') : toks[0]);
    return ok('CHANGE_CHANNEL', { type: 'CHANGE_CHANNEL', params: { number: n } }, 0.97, { target: { type: 'channel', number: n } });
  }
  return null;
}

function parseHdmi(u, index) {
  const m = u.match(/\b(?:hdmi|input|source)\s*(?:port )?(\d)\b/);
  if (!m || /\b(volume|channel)\b/.test(u)) return null;
  const port = Number(m[1]);
  const dev = index.devices.find((d) => d.port === port);
  return ok('SWITCH_HDMI', { type: 'SWITCH_HDMI', params: { port, ...(dev ? { deviceId: dev.id } : {}) } }, 0.97, { target: { type: 'input', port } });
}

function parsePower(u, index) {
  const m = u.match(/\b(?:turn|switch|power|shut)\s+(on|off|down)\b\s*(?:the\s+|my\s+)?(.*)$|\b(wake|wake up|power on|power off|shut down|start up|boot)\b\s*(?:the\s+|my\s+)?(.*)$/);
  if (!m) return null;
  const word = m[1] ?? m[3]; const target = trimTarget((m[2] ?? m[4] ?? '').trim());
  if (!target) return null;
  const power = /^(on|wake|wake up|power on|start up|boot)$/.test(word) ? 'on' : 'off';
  const hits = rank(target, index.devices);
  if (!hits.length || hits[0].score < 0.55) return { unrecognized: true, intent: 'POWER_DEVICE', target };
  return ok('POWER_DEVICE', { type: 'POWER_DEVICE', params: { deviceId: hits[0].entity.id, power } }, 0.92 * Math.min(1, hits[0].score + 0.1), { target: { type: 'device', id: hits[0].entity.id, name: hits[0].entity.label } });
}

const OPEN_RE = /^(?:open|launch|start|run|fire up|load|bring up|go to|take me to|navigate to)\s+(.+)$/;
const SWITCH_RE = /^(?:switch to|switch over to|change to|change the channel to|change channel to|go to|tune to|tune in to|turn to|flip to|move to|jump to|set (?:the )?(?:channel|input) to)\s+(.+)$/;
const WATCH_RE = /^(?:watch|play|stream|put on|show|find|search for|look for|search|queue up|i want to watch|start playing|start watching|play me)\s+(.+)$/;

function resolveVerb(target, index, opts, label) {
  const t = trimTarget(target);
  const bias = { ...(opts.bias ?? {}) };
  if (/\bchannel\b/.test(norm(target))) bias.channel = (bias.channel ?? 0) + 0.3;
  if (/\bapp\b/.test(norm(target))) bias.app = (bias.app ?? 0) + 0.3;
  const cands = resolveTarget(t, index, { ...opts, bias });
  const f = finalize(t, cands);
  if (f.unrecognized) return { unrecognized: true, intent: label, target: t, near: f.near };
  if (f.clarify) return { clarify: true, intent: label, target: t, options: f.options, soft: f.soft };
  const base = actionFor(f.hit);
  return ok(base.intent, base.action, Math.min(0.99, 0.55 + f.hit.score * 0.44), { exact: f.hit.score >= 1, target: { type: f.hit.entity.type, id: f.hit.entity.id, name: f.hit.entity.label }, assumptions: f.assumptions, alternatives: f.alternatives });
}

function parseOne(u, index, { allowBare = true } = {}) {
  const strict = [parseVolume, parsePlayback, parseNavigation, parseChannelNav, (x) => parseHdmi(x, index), (x) => parsePower(x, index)];
  for (const fn of strict) { const r = fn(u); if (r) return r; }
  let m;
  if ((m = u.match(OPEN_RE))) return resolveVerb(m[1], index, { bias: { app: 0.12, channel: 0, device: -0.02, content: -0.1 } }, 'OPEN_APP');
  if ((m = u.match(SWITCH_RE))) {
    const t = trimTarget(m[1]);
    return resolveVerb(t, index, { bias: { channel: 0.04, device: 0.04, app: 0.0, content: -0.05 } }, 'SWITCH');
  }
  if ((m = u.match(WATCH_RE))) {
    let t = m[1]; let app;
    const on = t.match(/^(.*?)\s+(?:on|in|from|using|with)\s+(.+)$/);
    if (on) { const a = rank(on[2], index.apps)[0]; if (a && a.score >= 0.8) { t = on[1]; app = a.entity.id; } }
    const r = resolveVerb(t, index, { bias: { content: 0.12, channel: 0, device: -0.02, app: -0.05 }, app }, 'PLAY_CONTENT');
    if (r.action && app && r.action.type === 'PLAY_CONTENT') r.target = { ...r.target, app };
    return r;
  }
  if (!allowBare) return null;
  // Bare phrase ("lumeo", "stadium sports 2", "cricket"): accept only confident matches
  const cands = resolveTarget(trimTarget(u), index, { bias: { app: 0.05, channel: 0.03, device: 0.0, content: 0.0 } });
  if (cands[0] && cands[0].score >= 0.85) { const base = actionFor(cands[0]); return ok(base.intent, base.action, 0.7 * cands[0].score, { target: { type: cands[0].entity.type, id: cands[0].entity.id, name: cands[0].entity.label }, assumptions: [`I assumed you wanted ${cands[0].entity.label}.`] }); }
  return null;
}

// ---------- public API ----------
export function createNLU({ catalog = CATALOG, aliases = {}, fallback = null } = {}) {
  const index = buildIndex(catalog, aliases);

  function toClarification(r) {
    const opts = r.options.map((h) => { const b = actionFor(h); return { label: h.entity.label, intent: b.intent, action: b.action }; });
    const q = r.soft ? `I'm not sure. Did you mean ${opts.map((o) => o.label).join(', or ')}?` : `Which one did you mean: ${opts.map((o) => o.label).join(', or ')}?`;
    return { question: q, options: opts };
  }

  function parse(utterance) {
    const raw = String(utterance ?? '');
    const u = strip(norm(raw));
    const base = { utterance: raw, normalized: u, intents: [] };
    if (!u) return { ...base, status: 'unrecognized', hint: 'I didn\'t catch that.' };

    // Compound commands ("open Lumeo and set volume to 20"): only when every part stands alone.
    const whole = parseOne(u, index);
    if (whole?.action && whole.exact) return { ...base, status: 'ok', intents: [whole] }; // e.g. a title that contains "and"
    const parts = u.split(/\s+(?:and then|and also|then|and)\s+/).filter(Boolean);
    if (parts.length > 1) {
      const rs = parts.map((p) => parseOne(strip(p), index, { allowBare: false }));
      if (rs.every((r) => r && r.action && r.confidence >= 0.6)) return { ...base, status: 'ok', intents: rs };
    }
    const r = whole ?? parseOne(u, index);
    if (r?.action) return { ...base, status: 'ok', intents: [r] };
    if (r?.clarify) return { ...base, status: 'clarify', clarification: toClarification(r) };
    if (fallback) { const f = fallback(raw, { index }); if (f) return { ...base, status: 'ok', intents: f }; }
    const near = r?.near?.length ? r.near.map((h) => h.entity.label) : [];
    return { ...base, status: 'unrecognized', target: r?.target, hint: near.length ? `I couldn't find "${r.target}". Did you mean ${near.join(' or ')}?` : r?.target ? `I couldn't find "${r.target}" on this TV.` : 'Sorry, I can open apps, change channels, switch HDMI inputs, play something or set the volume.', suggestions: near };
  }

  // Resolve a single spoken entity (used by MCP tools that receive free-text args)
  function find(type, text, opts = {}) {
    const q = String(text ?? '');
    const list = { app: index.apps, channel: index.channels, device: index.devices.filter((d) => d.port) }[type];
    const hits = type === 'content' ? rankContent(q, index, opts) : rank(q, list);
    return hits.filter((h) => h.score >= 0.55);
  }

  return { parse, find, index, norm };
}
