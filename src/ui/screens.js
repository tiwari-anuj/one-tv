// Screen renderers. Each returns an HTML string; focusable elements are `.f`
// and carry a `data-act` JSON payload that main.js dispatches to the store.
import { art, artBackground } from './art.js';
import { icon } from './icons.js';
import { getSchedule, nowNext, fmtTime } from '../core/epg.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const act = (type, params = {}) => `data-act="${esc(JSON.stringify({ type, params }))}"`;
export const fmtDur = (min) => (min >= 60 ? `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m` : `${min}m`);
export const fmtClock = (sec) => { sec = Math.max(0, Math.floor(sec)); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60; return (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + `:${String(s).padStart(2, '0')}`; };

const byId = (list, id) => list.find((x) => x.id === id);
const chan = (c, n) => c.channels.find((x) => x.number === n);

export function deviceStatus(d) {
  if (!d.connected) return { label: 'No cable detected', tone: 'bad' };
  if (d.power === 'waking') return { label: 'Waking…', tone: 'warn' };
  if (d.power === 'standby') return { label: d.cec ? 'Standby · wakes on select' : 'Standby', tone: 'warn' };
  if (d.power === 'off') return { label: 'Powered off', tone: 'off' };
  if (d.signal === 'lost') return { label: 'Signal lost', tone: 'bad' };
  if (d.signal === 'weak') return { label: 'Weak signal', tone: 'warn' };
  return { label: 'On', tone: 'ok' };
}

// ---------- shared card builders ----------
function card({ key, hue, artKey, title, sub, progress, badge, actAttr, group, variant = 'wide', extraArt = '' }) {
  return `<button class="f card ${variant}" data-fkey="${esc(key)}" data-hue="${hue}" ${actAttr}>
    <div class="card-art">${art(artKey ?? key, hue)}${extraArt}${badge ?? ''}${progress != null ? `<i class="bar"><b style="width:${Math.round(progress * 100)}%"></b></i>` : ''}</div>
    <div class="card-text"><b>${esc(title)}</b><span>${esc(sub)}</span></div></button>`;
}
const liveBadge = '<span class="badge live">LIVE</span>';

function row(title, id, cardsHtml, { hint = '' } = {}) {
  return `<section class="row"><header><h2>${esc(title)}</h2>${hint ? `<span class="hint">${esc(hint)}</span>` : ''}</header>
    <div class="track scroll-x" data-group="${id}">${cardsHtml}</div></section>`;
}

function contentCard(c, ctx, { progress, keyPrefix = 'c' } = {}) {
  const app = byId(ctx.catalog.apps, c.appId);
  const isLive = c.kind === 'live';
  return card({
    key: `${keyPrefix}-${c.id}`, hue: c.hue, artKey: c.id, title: c.title,
    sub: isLive ? `${app?.name} · Live on ${c.channel}` : `${app?.name} · ${c.genres[0]} · ${fmtDur(c.runtime)}`,
    progress, badge: isLive ? liveBadge : '', actAttr: act('PLAY_CONTENT', { contentId: c.id }),
  });
}

// ---------- HOME ----------
let heroIndex = 0;
export const getHeroIndex = () => heroIndex;
export const setHeroIndex = (i, n) => { heroIndex = ((i % n) + n) % n; };

export function heroHtml(ctx) {
  const { catalog, now } = ctx;
  const items = catalog.featured.map((id) => byId(catalog.content, id)).filter(Boolean);
  const c = items[heroIndex % items.length];
  const app = byId(catalog.apps, c.appId);
  let eyebrow;
  if (c.channel) { const ch = chan(catalog, c.channel); const nn = nowNext(ch, now()); eyebrow = `<span class="live-dot"></span>Live now · ${esc(ch.name)} · until ${fmtTime(nn.now?.end ?? now())}`; }
  else eyebrow = `${esc(app.name)} · ${esc(c.genres.join(' · '))}`;
  const meta = [c.year, c.kind === 'series' ? 'Series' : c.kind === 'live' ? 'Live' : fmtDur(c.runtime), c.genres[0]].filter(Boolean).join('  ·  ');
  return `<div class="hero-art" style="background:${artBackground(c.hue)}">${art(c.id + '-hero', c.hue)}</div>
    <div class="hero-shade"></div>
    <div class="hero-copy" data-hue="${c.hue}">
      <p class="eyebrow">${eyebrow}</p>
      <h1>${esc(c.title)}</h1>
      <p class="meta">${esc(meta)}</p>
      <p class="synopsis">${esc(c.synopsis)}</p>
      <div class="hero-actions">
        <button class="f btn primary" data-fkey="hero-play" data-autofocus data-scroll="top" data-hue="${c.hue}" ${act('PLAY_CONTENT', { contentId: c.id })}>${icon('play')}<span>${c.channel ? 'Watch live' : 'Play'}</span></button>
        <button class="f btn" data-fkey="hero-app" data-scroll="top" data-hue="${c.hue}" ${act('OPEN_APP', { appId: app.id })}><span>Open ${esc(app.name)}</span></button>
      </div>
    </div>
    <div class="hero-dots" aria-hidden="true">${items.map((_, i) => `<i class="${i === heroIndex % items.length ? 'on' : ''}"></i>`).join('')}</div>`;
}

export function renderHome(ctx) {
  const { state, catalog, now } = ctx;
  // Continue watching
  const cw = [];
  const np = state.nowPlaying;
  if (np) {
    if (np.kind === 'vod') { const c = byId(catalog.content, np.contentId); cw.push(card({ key: 'np', hue: c.hue, artKey: c.id, title: c.title, sub: np.playing ? 'Now playing' : 'Paused · tap to resume', progress: np.position / np.duration, badge: '<span class="badge now">NOW PLAYING</span>', actAttr: act('NAVIGATE', { target: 'playing' }) })); }
    else if (np.kind === 'live') { const ch = chan(catalog, np.channelNumber); const nn = nowNext(ch, now()); cw.push(card({ key: 'np', hue: ch.hue, artKey: 'ch' + ch.number, title: `${ch.number} · ${ch.name}`, sub: nn.now?.title ?? 'Live TV', badge: '<span class="badge now">NOW PLAYING</span>', actAttr: act('NAVIGATE', { target: 'playing' }) })); }
    else { const d = state.devices[np.deviceId]; cw.push(card({ key: 'np', hue: 210, artKey: 'in' + np.port, title: `HDMI ${np.port} · ${d.name}`, sub: deviceStatus(d).label, badge: '<span class="badge now">NOW PLAYING</span>', actAttr: act('NAVIGATE', { target: 'playing' }) })); }
  }
  for (const r of state.recent) {
    const c = byId(catalog.content, r.contentId);
    if (!c || (np?.kind === 'vod' && np.contentId === c.id)) continue;
    cw.push(contentCard(c, ctx, { progress: r.position / (c.runtime * 60), keyPrefix: 'cw' }));
  }

  const apps = catalog.apps.map((a) => card({ key: `app-${a.id}`, hue: a.hue, artKey: a.id, title: a.name, sub: a.category, variant: 'wide app', actAttr: act('OPEN_APP', { appId: a.id }), extraArt: `<span class="app-word">${esc(a.name)}</span>` })).join('');

  const live = catalog.channels.map((ch) => {
    const nn = nowNext(ch, now()); const p = nn.now;
    const prog = p ? (now() - p.start) / (p.end - p.start) : 0;
    return card({ key: `ch-${ch.number}`, hue: ch.hue, artKey: 'ch' + ch.number, title: `${ch.number}  ${ch.name}`, sub: p ? `${p.title} · until ${fmtTime(p.end)}` : ch.genre, progress: prog, badge: p?.live ? liveBadge : '', actAttr: act('CHANGE_CHANNEL', { number: ch.number }) });
  }).join('');

  const inputs = catalog.hdmiPorts.map((port) => {
    const d = Object.values(state.devices).find((x) => x.hdmi === port); const st = deviceStatus(d);
    return `<button class="f card input" data-fkey="in-${port}" data-hue="210" ${act('SWITCH_HDMI', { port })}>
      <span class="in-ic">${icon(d.type)}</span><span class="in-txt"><b>HDMI ${port}</b><span>${esc(d.name)}</span></span><i class="dot ${st.tone}" title="${esc(st.label)}"></i></button>`;
  }).join('');

  const trending = catalog.content.filter((c) => !np || c.id !== np.contentId).map((c) => contentCard(c, ctx, { keyPrefix: 't' })).join('');

  return `<div class="screen scroll-y" data-screen="home">
    <section class="hero" id="hero">${heroHtml(ctx)}</section>
    <div class="rows">
      ${cw.length ? row('Continue watching', 'g-cw', cw.join('')) : ''}
      ${row('Your apps', 'g-apps', apps)}
      ${row('Live now', 'g-live', live, { hint: 'Cable Box · HDMI 1' })}
      ${row('Inputs', 'g-in', inputs)}
      ${row('Trending today', 'g-tr', trending)}
    </div></div>`;
}

// ---------- APPS ----------
export function renderApps(ctx) {
  const tiles = ctx.catalog.apps.map((a) => `<button class="f app-tile" data-fkey="app-${a.id}" data-hue="${a.hue}" ${act('OPEN_APP', { appId: a.id })}>
      <div class="app-art">${art(a.id, a.hue)}<span class="app-word big">${esc(a.name)}</span></div>
      <div class="app-meta"><b>${esc(a.name)}</b><span>${esc(a.category)}</span></div></button>`).join('');
  return `<div class="screen scroll-y" data-screen="apps">
    <header class="page-head"><h1>Apps</h1><p>${ctx.catalog.apps.length} apps · select to open</p></header>
    <div class="grid apps" data-group="g-apps-grid">${tiles}</div></div>`;
}

// ---------- APP (an opened app) ----------
export function renderApp(ctx) {
  const { state, catalog } = ctx;
  const a = byId(catalog.apps, state.appId);
  const items = catalog.content.filter((c) => c.appId === a.id);
  const rest = [...items].reverse();
  const lead = items.find((c) => c.kind === 'live') ?? items[0];
  return `<div class="screen scroll-y" data-screen="app">
    <section class="app-hero" style="background:${artBackground(a.hue)}">
      ${art(a.id + '-hero', a.hue)}<div class="hero-shade"></div>
      <div class="hero-copy" data-hue="${a.hue}">
        <p class="eyebrow">${esc(a.category)}</p><h1>${esc(a.name)}</h1><p class="synopsis">${esc(a.tagline)}</p>
        <div class="hero-actions"><button class="f btn primary" data-fkey="app-play" data-autofocus data-scroll="top" data-hue="${a.hue}" ${act('PLAY_CONTENT', { contentId: lead.id })}>${icon('play')}<span>${lead.kind === 'live' ? 'Watch live' : 'Play ' + esc(lead.title)}</span></button></div>
      </div></section>
    <div class="rows">
      ${row(`Top picks on ${a.name}`, 'g-app-1', items.map((c) => contentCard(c, ctx, { keyPrefix: 'a1' })).join(''))}
      ${items.length > 2 ? row('More to explore', 'g-app-2', rest.map((c) => contentCard(c, ctx, { keyPrefix: 'a2' })).join('')) : ''}
    </div></div>`;
}

// ---------- CHANNELS (live guide) ----------
const PX_PER_MIN = 8; const LABEL_W = 360; const GUIDE_MIN = 240;
export function renderChannels(ctx) {
  const { state, catalog, now } = ctx;
  const t0 = Math.floor(now() / (30 * 60000)) * 30 * 60000; const tEnd = t0 + GUIDE_MIN * 60000;
  const box = state.devices.cablebox; const st = deviceStatus(box);
  const ticks = Array.from({ length: GUIDE_MIN / 30 }, (_, i) => `<span style="left:${i * 30 * PX_PER_MIN}px">${fmtTime(t0 + i * 30 * 60000)}</span>`).join('');
  const rows = catalog.channels.map((ch) => {
    const progs = getSchedule(ch, now()).filter((p) => p.end > t0 && p.start < tEnd).map((p) => {
      const s = Math.max(p.start, t0); const e = Math.min(p.end, tEnd);
      const left = ((s - t0) / 60000) * PX_PER_MIN; const w = ((e - s) / 60000) * PX_PER_MIN - 6;
      const isNow = p.start <= now() && now() < p.end;
      const action = isNow ? act('CHANGE_CHANNEL', { number: ch.number }) : `data-ui="reminder" data-ui-arg="${esc(p.title)}|${esc(ch.name)}|${esc(fmtTime(p.start))}"`;
      return `<button class="f prog ${isNow ? 'now' : ''} ${p.live ? 'live' : ''}" style="left:${left}px;width:${w}px" data-fkey="p-${ch.number}-${p.start}" data-hue="${ch.hue}" ${action}>
        <b>${p.live ? '<i class="live-dot"></i>' : ''}${esc(p.title)}</b><span>${fmtTime(p.start)} – ${fmtTime(p.end)}${p.start < t0 ? ' · started earlier' : ''}</span>
        ${isNow ? `<i class="bar"><b style="width:${Math.round(((now() - p.start) / (p.end - p.start)) * 100)}%"></b></i>` : ''}</button>`;
    }).join('');
    const tuned = state.nowPlaying?.kind === 'live' && state.nowPlaying.channelNumber === ch.number;
    return `<div class="g-row" data-group="g-ch-${ch.number}">
      <button class="f g-chan ${tuned ? 'tuned' : ''}" data-fkey="chan-${ch.number}" data-hue="${ch.hue}" ${act('CHANGE_CHANNEL', { number: ch.number })}>
        <em>${ch.number}</em><span><b>${esc(ch.name)}</b><i>${esc(ch.genre)}</i></span>${tuned ? '<i class="live-dot"></i>' : ''}</button>
      <div class="g-progs" style="width:${GUIDE_MIN * PX_PER_MIN}px">${progs}</div></div>`;
  }).join('');
  return `<div class="screen scroll-y" data-screen="channels">
    <header class="page-head split"><div><h1>Channels</h1><p>Live TV from your Cable Box on HDMI 1</p></div>
      <div class="chip-status ${st.tone}"><i class="dot ${st.tone}"></i><span>Cable Box · ${esc(st.label)}</span></div></header>
    <div class="guide scroll-x" data-inset-left="${LABEL_W}" style="--label-w:${LABEL_W}px;--guide-w:${LABEL_W + GUIDE_MIN * PX_PER_MIN}px">
      <div class="g-inner"><div class="g-head"><div class="g-corner">Today</div><div class="g-ticks" style="width:${GUIDE_MIN * PX_PER_MIN}px">${ticks}</div></div>${rows}</div>
    </div></div>`;
}

// ---------- HDMI ----------
const PORT_NOTE = { 1: 'Live TV · channels', 2: 'Game · CEC wake', 3: 'Computer · no CEC', 4: 'Disc player · no CEC' };
export function renderHdmi(ctx) {
  const { state, catalog } = ctx;
  const tiles = catalog.hdmiPorts.map((port) => {
    const d = Object.values(state.devices).find((x) => x.hdmi === port); const st = deviceStatus(d);
    const active = state.hdmiPort === port;
    const hue = { cablebox: 200, console: 262, laptop: 190, player: 20 }[d.type];
    return `<button class="f hdmi-tile ${active ? 'active' : ''}" data-fkey="hdmi-${port}" data-hue="${hue}" ${act('SWITCH_HDMI', { port })}>
      <div class="hdmi-screen" style="background:${artBackground(hue)}">${art('hdmi' + port, hue)}
        ${st.tone === 'ok' ? `<span class="hdmi-ic">${icon(d.type)}</span>` : `<span class="hdmi-ic dim">${icon(d.type)}</span><span class="hdmi-off">${st.tone === 'bad' ? 'No signal' : d.power === 'waking' ? 'Starting' : 'Standby'}</span>`}
        ${active ? '<span class="badge now">VIEWING</span>' : ''}</div>
      <div class="hdmi-meta"><div><em>HDMI ${port}</em><b>${esc(d.name)}</b><span>${esc(PORT_NOTE[port])}</span></div>
        <div class="stat ${st.tone}"><i class="dot ${st.tone}"></i>${esc(st.label)}</div></div></button>`;
  }).join('');
  return `<div class="screen scroll-y" data-screen="hdmi">
    <header class="page-head"><h1>HDMI inputs</h1><p>Select an input to switch. Devices on standby are woken automatically when they support CEC.</p></header>
    <div class="grid hdmi" data-group="g-hdmi">${tiles}</div>
    <div class="note-strip">${icon('soundbar')}<span>Audio output: <b>Soundbar</b> via HDMI ARC · volume ${state.muted ? 'muted' : state.volume}</span></div></div>`;
}

// ---------- DEVICE CENTER ----------
let selectedDev = 'cablebox';
export const getSelectedDev = () => selectedDev;
export const setSelectedDev = (id) => { selectedDev = id; };

export function deviceDetail(ctx) {
  const { state } = ctx; const d = state.devices[selectedDev] ?? state.devices.tv; const st = deviceStatus(d);
  const rows = [['Status', `<span class="stat ${st.tone}"><i class="dot ${st.tone}"></i>${esc(st.label)}</span>`], ['Connection', d.connected ? 'Connected' : 'Not connected']];
  if (d.hdmi) rows.push(['Input', `HDMI ${d.hdmi}`]);
  if (d.type === 'cablebox') rows.push(['Tuned channel', `${state.lastChannel} · ${esc(chan(ctx.catalog, state.lastChannel)?.name)}`], ['Signal', d.signal === 'lost' ? 'Lost' : d.signal === 'weak' ? 'Weak' : 'Locked · 98%']);
  if (d.type === 'tv') rows.push(['Volume', state.muted ? 'Muted' : String(state.volume)], ['Source', state.hdmiPort ? `HDMI ${state.hdmiPort}` : 'ONE TV home']);
  if (d.note) rows.push(['Details', esc(d.note)]);
  if (d.type === 'speaker') rows.push(['Voice control', state.voice?.linked ? '<span class="stat ok"><i class="dot ok"></i>Alexa+ linked</span>' : '<span class="stat off"><i class="dot off"></i>Not linked</span>']);
  const btn = (key, ic, label, attrs, cls = '') => `<button class="f btn ${cls}" data-fkey="${key}" ${attrs}>${icon(ic)}<span>${label}</span></button>`;
  const actions = [];
  if (['cablebox', 'console', 'laptop', 'player'].includes(d.type) && d.connected) actions.push(btn('d-power', 'power', d.power === 'on' || d.power === 'waking' ? 'Turn off' : 'Turn on', act('POWER_DEVICE', { deviceId: d.id, power: d.power === 'on' || d.power === 'waking' ? 'off' : 'on' })));
  if (d.hdmi) actions.push(btn('d-switch', 'hdmi', `Switch to HDMI ${d.hdmi}`, act('SWITCH_HDMI', { port: d.hdmi })));
  if (d.type === 'cablebox') actions.push(btn('d-live', 'channels', 'Open channel guide', act('NAVIGATE', { target: 'channels' })));
  if (d.type === 'tv') actions.push(btn('d-inputs', 'hdmi', 'HDMI inputs', act('NAVIGATE', { target: 'hdmi' })));
  const sims = [];
  if (d.hdmi) sims.push(btn('d-plug', 'plug', d.connected ? 'Simulate unplug' : 'Plug cable back in', act('SIMULATE', { deviceId: d.id, condition: d.connected ? 'unplug' : 'plug' }), 'ghost'));
  if (d.type === 'cablebox' && d.connected) sims.push(btn('d-sig', 'signal', d.signal === 'lost' ? 'Restore signal' : 'Simulate signal loss', act('SIMULATE', { deviceId: d.id, condition: d.signal === 'lost' ? 'signal_ok' : 'signal_lost' }), 'ghost'));
  return `<div class="dev-hd"><span class="dev-ic">${icon(d.type)}</span><div><h2>${esc(d.name)}</h2><p>${esc(d.type === 'cablebox' ? 'Set-top box' : d.type === 'tv' ? 'Display' : d.type === 'speaker' ? 'Voice endpoint' : d.type[0].toUpperCase() + d.type.slice(1))}</p></div></div>
    <dl class="kv">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <div class="dev-actions" data-group="g-dev-actions">${actions.join('')}</div>
    ${sims.length ? `<p class="sim-label">Simulation</p><div class="dev-actions" data-group="g-dev-sim">${sims.join('')}</div>` : ''}`;
}

export function renderDevices(ctx) {
  const list = Object.values(ctx.state.devices).map((d) => {
    const st = deviceStatus(d);
    return `<button class="f dev-row ${d.id === selectedDev ? 'sel' : ''}" data-fkey="dev-${d.id}" data-dev="${d.id}" data-hue="210" data-ui="dev-open">
      <span class="dev-ic">${icon(d.type)}</span><span class="dev-name"><b>${esc(d.name)}</b><i>${d.hdmi ? `HDMI ${d.hdmi}` : esc(d.note ?? '')}</i></span><i class="dot ${st.tone}" title="${esc(st.label)}"></i></button>`;
  }).join('');
  return `<div class="screen scroll-y" data-screen="devices">
    <header class="page-head"><h1>Device Center</h1><p>Everything connected to ONE TV</p></header>
    <div class="dev-layout"><div class="dev-list" data-group="g-devs">${list}</div><div class="dev-detail" id="dev-detail">${deviceDetail(ctx)}</div></div></div>`;
}
