// Alexa+ panel for ONE TV (Part 2): simulated voice input + results display.
// Does NOT redraw the TV UI: it sends structured actions through the same store.dispatch()
// the remote uses, and renders the returned ActionResult as an overlay card.
import { createNLU, norm } from '../core/nlu.js';
import { createVoice } from '../core/voice.js';
import { connectTv } from '../core/bridge-client.js';
import { icon } from './icons.js';
import { esc } from './screens.js';

const SUGGEST = ['Open Lumeo', 'Change to Stadium Sports', 'Switch to the game console', 'I want to watch cricket', 'Set volume to 40', 'Turn on the media player'];

export async function mountAlexa(api) {
  const { store, stage, nav } = api;
  const params = new URLSearchParams(location.search);
  let aliases = {};
  if (params.has('demoAliases')) { try { aliases = await (await fetch('/examples/brand-aliases.example.json')).json(); } catch { /* optional */ } }

  const nlu = createNLU({ aliases });
  const voice = createVoice({ nlu, norm, execute: async (actions) => actions.map((a) => store.dispatch(a, { source: 'voice' })) });

  const root = document.createElement('div');
  root.id = 'alexa'; root.className = 'alexa'; root.hidden = true; root.dataset.state = 'idle';
  root.innerHTML = `
    <div class="alexa-card" role="dialog" aria-label="Alexa+">
      <div class="orb" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="alexa-body">
        <p class="a-label"><span>Alexa+</span><em id="a-via"></em></p>
        <p class="a-heard" id="a-heard"></p>
        <div class="a-result" id="a-result"></div>
        <div class="a-chips" id="a-chips" data-group="g-voice"></div>
        <form class="a-form" id="a-form" autocomplete="off">
          <input id="a-input" type="text" maxlength="200" placeholder="Type a command, or press the mic" aria-label="Command" />
          <button type="button" class="a-mic" id="a-mic" aria-label="Listen">${icon('mic')}</button>
        </form>
      </div>
    </div>`;
  stage.appendChild(root);
  const el = { heard: root.querySelector('#a-heard'), result: root.querySelector('#a-result'), chips: root.querySelector('#a-chips'), input: root.querySelector('#a-input'), form: root.querySelector('#a-form'), mic: root.querySelector('#a-mic'), via: root.querySelector('#a-via') };
  const pill = stage.querySelector('#voice-slot'); pill.hidden = false;

  let hideT = null; let recog = null;
  const setState = (s) => { root.dataset.state = s; if (s === 'idle' || s === 'clarify' || s === 'listening') root.setAttribute('data-trap', ''); else root.removeAttribute('data-trap'); pill.classList.toggle('on', s !== 'idle' || !root.hidden); };
  const chips = (list, attr = 'data-say') => { el.chips.innerHTML = list.map((t, i) => `<button class="f chip-btn" data-fkey="vc-${i}" ${attr}="${esc(t)}">${esc(t)}</button>`).join(''); };

  function open({ listen = false } = {}) {
    clearTimeout(hideT); root.hidden = false; setState('idle');
    el.heard.textContent = 'Try saying…'; el.result.innerHTML = ''; el.via.textContent = ''; chips(SUGGEST);
    el.input.value = ''; el.input.focus();
    if (listen) startListening();
  }
  function close() { clearTimeout(hideT); stopListening(); root.hidden = true; setState('idle'); root.removeAttribute('data-trap'); el.input.blur(); if (!nav.current || !nav.current.isConnected) nav.focusFirst(stage.querySelector('#view .screen') ?? stage); }
  const scheduleClose = (ms) => { clearTimeout(hideT); hideT = setTimeout(close, ms); };

  function renderResult(out, { via } = {}) {
    el.via.textContent = via ? `· via ${via}` : '';
    el.heard.textContent = out.utterance ? `“${out.utterance}”` : (out.actions?.length ? `Request from Alexa+: ${out.actions.map((a) => a.type).join(' + ')}` : 'Request from Alexa+');
    const tone = out.status === 'success' ? 'ok' : out.status === 'warning' ? 'warn' : out.status === 'clarify' ? 'warn' : 'err';
    const ic = tone === 'ok' ? 'check' : tone === 'warn' ? 'warn' : 'error';
    const acts = (out.actions ?? []).map((a, i) => {
      const r = out.results?.[i];
      return `<div class="a-act ${r?.status ?? ''}"><code class="a-type">${esc(a.type)}</code><code class="a-params">${esc(JSON.stringify(a.params))}</code>${r ? `<span class="a-code">${esc(r.code)}</span>` : ''}</div>`;
    }).join('');
    const conf = out.intents?.[0]?.confidence;
    el.result.innerHTML = `<div class="a-msg ${tone}"><span class="a-ic">${icon(ic)}</span><p>${esc(out.reply ?? '')}</p></div>${acts ? `<div class="a-acts">${acts}</div>` : ''}${conf ? `<p class="a-meta">intent ${esc(out.intents[0].intent)} · confidence ${Math.round(conf * 100)}% · ${out.ms ?? 0} ms</p>` : ''}`;
  }

  async function say(text, { via } = {}) {
    const t = String(text ?? '').trim(); if (!t) return;
    clearTimeout(hideT); stopListening();
    if (root.hidden) { root.hidden = false; }
    el.heard.textContent = `“${t}”`; el.result.innerHTML = '<div class="a-think"><i></i><i></i><i></i></div>'; el.chips.innerHTML = ''; setState('thinking');
    const out = await voice.handle(t);
    renderResult(out, { via });
    if (out.status === 'clarify') { setState('clarify'); chips(out.clarification.options.map((o) => o.label)); const f = el.chips.querySelector('.f'); if (f) nav.setFocus(f, { scroll: false }); return; }
    setState('result'); chips([]);
    el.input.value = '';
    scheduleClose(out.status === 'success' || out.status === 'warning' ? 6500 : 9000);
  }

  // Commands that arrive from the real Alexa+ path (MCP tool call -> bridge)
  function showExternal(cmd, results) {
    const status = results.every((r) => r.status === 'error') ? 'error' : results.some((r) => r.status === 'error') ? 'partial' : results.some((r) => r.status === 'warning') ? 'warning' : 'success';
    clearTimeout(hideT); root.hidden = false; setState('result'); chips([]);
    renderResult({ utterance: cmd.utterance, status, actions: cmd.actions, results, reply: results.map((r) => r.speech ?? r.message).join(' ') }, { via: 'Alexa+ (MCP)' });
    scheduleClose(7000);
  }

  // ---- speech recognition (where the browser provides it) ----
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  function startListening() {
    if (!SR) { el.heard.textContent = 'Voice capture isn\'t available in this browser. Type a command instead.'; return; }
    try {
      recog = new SR(); recog.lang = 'en-US'; recog.interimResults = true; recog.maxAlternatives = 1;
      setState('listening'); el.heard.textContent = 'Listening…';
      recog.onresult = (e) => { const r = e.results[e.results.length - 1]; el.heard.textContent = `“${r[0].transcript}”`; if (r.isFinal) say(r[0].transcript); };
      recog.onerror = (e) => { setState('idle'); el.heard.textContent = e.error === 'not-allowed' ? 'Microphone permission is blocked. Type a command instead.' : 'I didn\'t catch that. Try again or type.'; };
      recog.onend = () => { if (root.dataset.state === 'listening') { setState('idle'); el.heard.textContent = 'Try saying…'; } };
      recog.start();
    } catch { setState('idle'); }
  }
  function stopListening() { try { recog?.abort(); } catch { /* noop */ } recog = null; }

  // ---- events ----
  window.addEventListener('onetv:voice', () => (root.hidden ? open({ listen: Boolean(SR) }) : close()));
  window.addEventListener('onetv:say', (e) => say(e.detail));
  window.addEventListener('onetv:edge', (e) => { if (!root.hidden && e.detail === 'up' && root.dataset.state !== 'result') { el.input.focus(); } });
  el.form.addEventListener('submit', (e) => { e.preventDefault(); say(el.input.value); });
  el.mic.addEventListener('click', () => (root.dataset.state === 'listening' ? (stopListening(), setState('idle')) : startListening()));
  el.input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); const f = el.chips.querySelector('.f'); if (f) { el.input.blur(); nav.setFocus(f, { scroll: false }); } }
  });
  window.addEventListener('keydown', (e) => { if (!root.hidden && e.key === 'Escape' && e.target !== el.input) { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, true);

  // ---- real Alexa+ link (MCP server bridge), only when the page is served by server/index.js ----
  store.setVoice({ linked: true, mode: 'simulated', endpoint: null });
  let bridge = null;
  try {
    if (!/^https?:$/.test(location.protocol)) throw new Error('static');
    const ping = await fetch('/tv/ping', { cache: 'no-store' });
    if (ping.ok && (await ping.json()).ok) {
      bridge = connectTv({
        store,
        onStatus: ({ connected }) => store.setVoice({ linked: true, mode: connected ? 'mcp' : 'simulated', endpoint: connected ? `${location.origin}/mcp` : null }),
        onCommand: (cmd, results) => showExternal(cmd, results),
      });
    }
  } catch { /* static hosting: simulated mode only */ }

  const api2 = { open, close, say, nlu, voice, get bridge() { return bridge; } };
  api.alexa = api2; window.oneTV.alexa = api2;
  return api2;
}
