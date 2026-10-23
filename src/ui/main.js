// ONE TV: Fire TV frontend entry point (Part 1).
// Everything the user can do (D-pad select, remote keys, and later voice) is
// translated into a store action via store.dispatch(), so there is one code path.
import { createStore } from '../core/store.js';
import { createNav } from './nav.js';
import { icon } from './icons.js';
import * as S from './screens.js';
import { renderPlaying, updatePlaying } from './player.js';

export function boot({ mount = document.getElementById('stage'), store = createStore() } = {}) {
  const stage = mount;
  const hours = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  stage.innerHTML = `
    <div class="ambient"></div>
    <header id="topbar">
      <div class="brand"><span class="mark"><i></i></span><b>ONE</b><em>TV</em></div>
      <nav class="tabs" data-group="g-tabs" aria-label="Main">
        ${[['home', 'Home'], ['apps', 'Apps'], ['channels', 'Channels'], ['hdmi', 'HDMI'], ['devices', 'Device Center']].map(([k, label]) =>
          `<button class="f tab" data-fkey="tab-${k}" data-tab="${k}" data-scroll="top" data-act='${JSON.stringify({ type: 'NAVIGATE', params: { target: k } })}'>${icon(k)}<span>${label}</span></button>`).join('')}
      </nav>
      <div class="status"><span id="np-pill" class="np-pill" hidden></span><button id="voice-slot" class="f voice-pill" data-fkey="voice-pill" data-ui="voice" data-scroll="top" hidden><span class="vp-dot"></span>Alexa+</button><span class="ic">${icon('wifi')}</span><span id="clock">${hours()}</span></div>
    </header>
    <main id="view"></main>
    <div id="osd-vol" class="osd-vol" aria-live="polite"></div>
    <div id="toast" class="toast" role="status" aria-live="polite"></div>`;

  const view = stage.querySelector('#view');
  const toastEl = stage.querySelector('#toast');
  const volEl = stage.querySelector('#osd-vol');

  // ---------- scale the 1920x1080 stage to any viewport ----------
  let scale = 1;
  const fit = () => {
    scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    stage.style.setProperty('--s', scale);
  };
  window.addEventListener('resize', fit); fit();

  const ctx = { store, get state() { return store.state; }, catalog: store.catalog, now: () => Date.now() };

  // ---------- focus / navigation ----------
  const lastFocus = {};
  const screenKey = () => `${store.state.screen}:${store.state.appId ?? ''}`;
  const nav = createNav({
    root: stage, getScale: () => scale,
    onFocus: (el) => {
      if (el.dataset.hue) stage.style.setProperty('--tint', el.dataset.hue);
      if (el.dataset.fkey && !el.closest('#topbar')) lastFocus[screenKey()] = el.dataset.fkey;
      if (store.state.screen === 'devices' && el.dataset.dev && el.dataset.dev !== S.getSelectedDev()) {
        S.setSelectedDev(el.dataset.dev);
        stage.querySelectorAll('.dev-row').forEach((r) => r.classList.toggle('sel', r === el));
        const d = stage.querySelector('#dev-detail'); if (d) d.innerHTML = S.deviceDetail(ctx);
      }
      if (store.state.screen === 'playing') showOsd();
    },
  });

  view.addEventListener('scroll', (e) => { if (e.target.classList?.contains('screen')) stage.classList.toggle('scrolled', e.target.scrollTop > 24); }, true);

  // ---------- rendering ----------
  const RENDER = { home: S.renderHome, apps: S.renderApps, app: S.renderApp, channels: S.renderChannels, hdmi: S.renderHdmi, devices: S.renderDevices, playing: renderPlaying };
  let focusTab = null; // set when a nav tab triggered the change, to keep focus in the tab bar

  function paintChrome() {
    const st = store.state;
    stage.dataset.screen = st.screen;
    const active = st.screen === 'app' ? 'apps' : st.screen;
    stage.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === active));
    const pill = stage.querySelector('#np-pill'); const np = st.nowPlaying;
    if (np && st.screen !== 'playing') {
      const label = np.kind === 'vod' ? ctx.catalog.content.find((c) => c.id === np.contentId)?.title : np.kind === 'live' ? `Ch ${np.channelNumber}` : `HDMI ${np.port}`;
      pill.hidden = false; pill.innerHTML = `<i class="eq"><b></b><b></b><b></b></i>${S.esc(label)}`;
    } else pill.hidden = true;
  }

  function render({ animate }) {
    const st = store.state;
    const html = RENDER[st.screen](ctx);
    const prevKey = nav.current?.dataset.fkey;
    const old = view.querySelector('.screen:not(.leaving)');
    const keepScroll = !animate && old ? { top: old.scrollTop, xs: [...old.querySelectorAll('.scroll-x')].map((x) => x.scrollLeft) } : null;
    const tpl = document.createElement('template'); tpl.innerHTML = html.trim();
    const el = tpl.content.firstElementChild;
    el.classList.add(animate ? 'enter' : 'still');
    if (old) {
      if (animate) { old.classList.add('leaving'); old.setAttribute('inert', ''); setTimeout(() => old.remove(), 360); }
      else old.remove();
    }
    view.appendChild(el);
    if (keepScroll) {
      el.style.scrollBehavior = 'auto'; el.scrollTop = keepScroll.top;
      el.querySelectorAll('.scroll-x').forEach((x, i) => { x.style.scrollBehavior = 'auto'; x.scrollLeft = keepScroll.xs[i] ?? 0; });
    }
    stage.classList.toggle('scrolled', el.scrollTop > 24);
    paintChrome();
    // Focus placement
    nav.clear();
    if (focusTab) { nav.focusKey(focusTab, { scroll: false }); focusTab = null; }
    else if (!animate && prevKey && nav.focusKey(prevKey, { scroll: false, silent: true })) { /* restored */ }
    else {
      const want = lastFocus[screenKey()];
      if (st.screen === 'channels' && !want) {
        const t = st.nowPlaying?.kind === 'live' ? st.nowPlaying.channelNumber : st.lastChannel;
        const nowBtn = el.querySelector(`[data-fkey^="p-${t}-"].now`);
        if (nowBtn) nav.setFocus(nowBtn); else nav.focusFirst(el);
      } else nav.focusFirst(el, want);
    }
    if (animate) stage.style.setProperty('--tint', el.dataset.hue ?? 225);
    if (st.screen === 'playing') { showOsd(); updatePlaying(el, st); }
  }

  // ---------- Now Playing OSD auto-hide ----------
  let osdTimer = null;
  const npEl = () => view.querySelector('.screen.np:not(.leaving)');
  function showOsd() {
    const el = npEl(); if (!el) return;
    el.classList.remove('osd-hidden');
    clearTimeout(osdTimer);
    osdTimer = setTimeout(() => { const np = store.state.nowPlaying; if (store.state.screen === 'playing' && np && !el.classList.contains('blocked') && !(np.kind === 'vod' && !np.playing)) { el.classList.add('osd-hidden'); } }, 5000);
  }
  const osdHidden = () => npEl()?.classList.contains('osd-hidden');

  // ---------- toasts & volume OSD ----------
  let toastT; let volT;
  function toast(message, tone = 'ok') {
    toastEl.innerHTML = `<span class="t-ic ${tone}">${icon(tone === 'ok' ? 'check' : tone === 'warn' ? 'warn' : tone === 'bell' ? 'bell' : 'error')}</span><span>${S.esc(message)}</span>`;
    toastEl.classList.add('show'); clearTimeout(toastT);
    toastT = setTimeout(() => toastEl.classList.remove('show'), 3400);
  }
  function showVolume() {
    const { volume, muted } = store.state;
    volEl.innerHTML = `<span class="v-ic">${icon(muted || volume === 0 ? 'mute' : 'vol')}</span><span class="v-bar"><i style="width:${muted ? 0 : volume}%"></i></span><b>${muted ? 'Muted' : volume}</b>`;
    volEl.classList.add('show'); clearTimeout(volT); volT = setTimeout(() => volEl.classList.remove('show'), 1700);
  }

  // ---------- activation (select / click) ----------
  function handleUi(el) {
    const ui = el.dataset.ui;
    if (ui === 'dev-open') { const first = stage.querySelector('.dev-actions .f'); if (first) nav.setFocus(first); }
    else if (ui === 'reminder') { const [t, ch, at] = (el.dataset.uiArg ?? '').split('|'); toast(`Reminder set: ${t} on ${ch} at ${at}`, 'bell'); }
    else if (ui === 'goto-devices') store.dispatch({ type: 'NAVIGATE', params: { target: 'devices' } });
    else if (ui === 'cc') { const n = npEl(); n.classList.toggle('cc-on'); el.classList.toggle('on', n.classList.contains('cc-on')); toast(n.classList.contains('cc-on') ? 'Subtitles on' : 'Subtitles off'); }
    else if (ui === 'audio') toast('Audio: English 5.1 (simulated)');
    else if (ui === 'voice') window.dispatchEvent(new CustomEvent('onetv:voice'));
  }
  function activate(el) {
    if (!el) return;
    if (el.dataset.act) {
      if (el.closest('#topbar')) focusTab = el.dataset.fkey;
      store.dispatch(JSON.parse(el.dataset.act), { source: 'remote' });
      focusTab = null;
    } else if (el.dataset.ui) handleUi(el);
    else if (el.dataset.say) window.dispatchEvent(new CustomEvent('onetv:say', { detail: el.dataset.say }));
  }
  stage.addEventListener('click', (e) => { const el = e.target.closest('.f'); if (el && stage.contains(el)) { nav.setFocus(el, { scroll: false }); activate(el); } });

  // ---------- store events ----------
  const INPLACE = new Set(['home', 'apps', 'app', 'channels', 'hdmi', 'devices', 'playing']);
  store.subscribe((evt, st) => {
    switch (evt.type) {
      case 'screen': render({ animate: true }); break;
      case 'devices': if (INPLACE.has(st.screen)) render({ animate: false }); break;
      case 'nowplaying':
        if (evt.soft) { if (st.screen === 'playing') { const el = npEl(); if (el) updatePlaying(el, st); } paintChrome(); }
        else if (INPLACE.has(st.screen)) render({ animate: false });
        break;
      case 'tick': updatePlaying(npEl(), st); break;
      case 'volume': showVolume(); if (st.screen === 'playing') showOsd(); { const m = stage.querySelector('[data-fkey="v-mute"]'); if (m) m.innerHTML = icon(st.muted ? 'mute' : 'vol'); } break;
      case 'result': { const r = evt.result; if (r.source === 'voice') break; if (r.status !== 'success' || ['POWER_DEVICE', 'SIMULATE'].includes(r.type)) toast(r.message, r.status === 'success' ? 'ok' : r.status === 'warning' ? 'warn' : 'error'); break; }
      default: break;
    }
  });

  // ---------- keys (keyboard, Fire TV remote, virtual remote) ----------
  const DIRS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
  const D = (type, params) => store.dispatch({ type, params }, { source: 'remote' });

  function press(key) {
    const st = store.state; const playing = st.screen === 'playing';
    // Global keys
    switch (key) {
      case 'Home': case 'h': D('NAVIGATE', { target: 'home' }); return;
      case 'ContextMenu': case 'F1': case 'm': D('NAVIGATE', { target: 'devices' }); return;
      case 'MediaPlayPause': case 'k': D('PLAYBACK', { command: 'toggle' }); return;
      case 'MediaRewind': case 'j': D('PLAYBACK', { command: 'seek', seconds: -10 }); return;
      case 'MediaFastForward': case 'l': D('PLAYBACK', { command: 'seek', seconds: 10 }); return;
      case 'AudioVolumeUp': case '+': case '=': D('SET_VOLUME', { delta: 5 }); return;
      case 'AudioVolumeDown': case '-': case '_': D('SET_VOLUME', { delta: -5 }); return;
      case 'AudioVolumeMute': case '0': D('SET_VOLUME', { mute: 'toggle' }); return;
      case 'ChannelUp': case 'PageUp': case ']': D('CHANGE_CHANNEL', { direction: 'up' }); return;
      case 'ChannelDown': case 'PageDown': case '[': D('CHANGE_CHANNEL', { direction: 'down' }); return;
      case 'v': case 'V': case 'VoiceAssist': window.dispatchEvent(new CustomEvent('onetv:voice')); return;
      case 'Escape': case 'Backspace': case 'BrowserBack': case 'GoBack':
        if (!store.goBack()) toast('You\'re at Home', 'ok');
        return;
      default: break;
    }
    // Now Playing special handling
    if (playing && DIRS[key]) {
      const np = st.nowPlaying;
      if (osdHidden()) {
        showOsd();
        if (np?.kind === 'live' && (key === 'ArrowUp' || key === 'ArrowDown')) D('CHANGE_CHANNEL', { direction: key === 'ArrowUp' ? 'up' : 'down' });
        return;
      }
      showOsd();
      const cur = nav.current;
      if (cur?.dataset.slider === 'seek' && (key === 'ArrowLeft' || key === 'ArrowRight')) { D('PLAYBACK', { command: 'seek', seconds: key === 'ArrowLeft' ? -10 : 10 }); return; }
    }
    if (DIRS[key]) { if (!nav.move(DIRS[key])) window.dispatchEvent(new CustomEvent('onetv:edge', { detail: DIRS[key] })); return; }
    if (key === 'Enter' || key === ' ' || key === 'Select') {
      if (playing && osdHidden()) { showOsd(); return; }
      activate(nav.current);
    }
  }

  window.addEventListener('keydown', (e) => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    let key = e.key;
    if (e.keyCode === 4) key = 'GoBack'; // Fire TV back on some WebViews
    if (e.keyCode === 82) key = 'ContextMenu';
    if (e.keyCode === 179) key = 'MediaPlayPause'; if (e.keyCode === 227) key = 'MediaRewind'; if (e.keyCode === 228) key = 'MediaFastForward';
    if (key === ' ' && store.state.screen === 'playing' && nav.current?.dataset.slider) key = 'MediaPlayPause';
    const handled = DIRS[key] || ['Enter', ' ', 'Escape', 'Backspace', 'Home', 'ContextMenu', 'MediaPlayPause', 'MediaRewind', 'MediaFastForward', 'GoBack', 'PageUp', 'PageDown', 'AudioVolumeUp', 'AudioVolumeDown', 'AudioVolumeMute', 'ChannelUp', 'ChannelDown'].includes(key)
      || ['h', 'm', 'k', 'j', 'l', '+', '=', '-', '_', '0', ']', '[', 'v', 'V'].includes(key);
    if (!handled) return;
    e.preventDefault();
    press(key);
  });

  // ---------- virtual remote (R toggles) ----------
  const remote = document.createElement('aside');
  remote.id = 'remote'; remote.hidden = true;
  remote.innerHTML = `
    <div class="r-top"><button data-k="v" class="r-mic" title="Voice (V)">${icon('mic')}</button></div>
    <div class="r-pad"><button data-k="ArrowUp" aria-label="Up">${icon('chup')}</button><button data-k="ArrowLeft" aria-label="Left">${icon('back')}</button><button data-k="Enter" class="ok">OK</button><button data-k="ArrowRight" aria-label="Right" class="rt">${icon('back')}</button><button data-k="ArrowDown" aria-label="Down">${icon('chdown')}</button></div>
    <div class="r-row"><button data-k="Escape" title="Back (Esc)">${icon('back')}</button><button data-k="Home" title="Home (H)">${icon('home')}</button><button data-k="ContextMenu" title="Menu (M)">≡</button></div>
    <div class="r-row"><button data-k="MediaRewind" title="Rewind (J)">${icon('back10')}</button><button data-k="MediaPlayPause" title="Play/Pause (K)">${icon('play')}</button><button data-k="MediaFastForward" title="Forward (L)">${icon('fwd10')}</button></div>
    <div class="r-row"><button data-k="AudioVolumeDown" title="Vol − ">${icon('voldown')}</button><button data-k="AudioVolumeMute" title="Mute">${icon('mute')}</button><button data-k="AudioVolumeUp" title="Vol +">${icon('volup')}</button></div>
    <div class="r-row"><button data-k="ChannelDown" title="CH −">CH−</button><button data-k="ChannelUp" title="CH +">CH+</button></div>
    <p class="r-hint">Keys: arrows · Enter · Esc · H · M · +/- · [ ] · V · R</p>`;
  document.body.appendChild(remote);
  remote.addEventListener('click', (e) => { const b = e.target.closest('button[data-k]'); if (b) press(b.dataset.k); });
  const toggleRemote = (on) => { remote.hidden = on === undefined ? !remote.hidden : !on; document.body.classList.toggle('with-remote', !remote.hidden); fit(); };
  window.addEventListener('keydown', (e) => { if (e.key === 'r' && !e.ctrlKey && !e.metaKey && e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') toggleRemote(); });
  if (new URLSearchParams(location.search).has('remote')) toggleRemote(true);

  // ---------- timers ----------
  setInterval(() => store.tick(1), 1000);
  setInterval(() => { const c = stage.querySelector('#clock'); if (c) c.textContent = hours(); }, 15000);
  setInterval(() => { // hero carousel (pauses while the hero has focus)
    if (store.state.screen !== 'home') return;
    const hero = stage.querySelector('#hero'); if (!hero || hero.contains(nav.current)) return;
    S.setHeroIndex(S.getHeroIndex() + 1, ctx.catalog.featured.length);
    hero.classList.add('swap'); setTimeout(() => { hero.innerHTML = S.heroHtml(ctx); hero.classList.remove('swap'); }, 260);
  }, 9000);
  // Re-render guide/rows each minute so "now" stays accurate
  setInterval(() => { if (['home', 'channels'].includes(store.state.screen)) render({ animate: false }); }, 60000);

  render({ animate: true });

  const api = { store, nav, ctx, toast, press, dispatch: (a, o) => store.dispatch(a, o), render, toggleRemote, stage };
  window.oneTV = api;
  return api;
}

