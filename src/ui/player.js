// Now Playing: simulated VOD player, live cable channel, and HDMI source views.
import { art, artBackground } from './art.js';
import { icon } from './icons.js';
import { esc, act, fmtClock, fmtDur, deviceStatus } from './screens.js';
import { nowNext, fmtTime } from '../core/epg.js';

const byId = (list, id) => list.find((x) => x.id === id);

function scoreboard(ch, program, now) {
  if (!program?.live) return '';
  const el = Math.max(0, (now - program.start) / 60000);
  if (ch.number === 107) {
    const ov = Math.min(19.5, el / 8.5); const runs = Math.floor(34 + el * 1.62); const wk = Math.min(8, Math.floor(el / 21));
    return `<div class="score"><b>HBR</b><span>${runs}/${wk}</span><em>${Math.floor(ov)}.${Math.floor((ov % 1) * 6)} ov</em><i></i><b class="dim">HLD</b><span class="dim">yet to bat</span></div>`;
  }
  if (ch.number === 106) {
    const m = Math.min(90, Math.floor(el)); const h = Math.floor(m / 38); const a = Math.floor(m / 61);
    return `<div class="score"><b>RFC</b><span>${h}</span><em>${m}'</em><span>${a}</span><b>NGU</b></div>`;
  }
  return '';
}

function consoleScreen() {
  const t = ['Library', 'Store', 'Party', 'Media', 'Settings'];
  return `<div class="src src-console"><div class="src-bar"><span>Player One</span><span>${fmtTime(Date.now())}</span></div>
    <div class="src-tiles">${t.map((x, i) => `<div class="src-tile t${i}"><b>${x}</b></div>`).join('')}</div></div>`;
}
function laptopScreen() {
  return `<div class="src src-laptop"><div class="win"><header><i></i><i></i><i></i><span>Quarterly review.pdf</span></header><div class="slide"><h3>Q3 at a glance</h3><div class="bars"><i style="height:40%"></i><i style="height:62%"></i><i style="height:55%"></i><i style="height:84%"></i></div></div></div><div class="taskbar"></div></div>`;
}
function playerScreen() {
  return `<div class="src src-player"><h3>Disc menu</h3><ul><li class="on">Play movie</li><li>Scenes</li><li>Audio</li><li>Setup</li></ul></div>`;
}

function slate(stat, np, ctx) {
  if (!stat || stat.status === 'ok' || stat.status === 'weak') return '';
  const d = stat.device; const name = d?.name ?? 'device';
  if (stat.status === 'waking') return `<div class="slate"><div class="spinner"></div><h2>Waking ${esc(name)}…</h2><p>Switching on via HDMI-CEC. This takes a few seconds.</p></div>`;
  const why = {
    disconnected: ['No HDMI cable detected', `Check the cable between ${name} and HDMI ${d?.hdmi ?? ''}. Plug it back in from Device Center.`],
    powered_off: [`${name} is turned off`, 'Turn it on from Device Center, or say “turn on the ' + name.toLowerCase() + '”.'],
    standby: [`${name} is on standby`, 'This device does not support CEC wake. Press its power button.'],
    signal_lost: ['Cable signal lost', 'The cable box reports no signal from the provider. Try again shortly.'],
    no_device: ['Nothing connected', 'No device is mapped to this input.'],
  }[stat.reason] ?? ['No signal', 'Check your connection.'];
  return `<div class="slate bad"><div class="slate-ic">${icon('plug')}</div><h2>No signal</h2><p class="why">${esc(why[0])}</p><p>${esc(why[1])}</p>
    <div class="slate-actions"><button class="f btn primary" data-fkey="slate-dc" data-autofocus data-ui="goto-devices">${icon('devices')}<span>Open Device Center</span></button><button class="f btn" data-fkey="slate-hdmi" ${act('NAVIGATE', { target: 'hdmi' })}><span>Choose another input</span></button></div></div>`;
}

const ctl = (key, ic, label, attrs) => `<button class="f ctl" data-fkey="${key}" aria-label="${label}" title="${label}" ${attrs}>${icon(ic)}</button>`;

export function renderPlaying(ctx) {
  const { state, catalog, store, now } = ctx;
  const np = state.nowPlaying;
  if (!np) return `<div class="screen np empty" data-screen="playing"><div class="slate"><h2>Nothing playing</h2><p>Pick something from Home.</p><button class="f btn primary" data-fkey="np-home" data-autofocus ${act('NAVIGATE', { target: 'home' })}><span>Go Home</span></button></div></div>`;
  const stat = store.inputStatus();
  const vol = [ctl('v-down', 'voldown', 'Volume down', act('SET_VOLUME', { delta: -5 })), ctl('v-up', 'volup', 'Volume up', act('SET_VOLUME', { delta: 5 })), ctl('v-mute', state.muted ? 'mute' : 'vol', 'Mute', act('SET_VOLUME', { mute: 'toggle' }))].join('');
  let bg, kindClass, top, bottom, extra = '';

  if (np.kind === 'vod') {
    const c = byId(catalog.content, np.contentId); const app = byId(catalog.apps, c.appId);
    kindClass = 'np-vod'; bg = c.hue;
    top = `<span class="chip">${esc(app.name)}</span>`;
    bottom = `<div class="np-title"><h1>${esc(c.title)}</h1><p>${esc([c.year, c.genres.join(' · '), fmtDur(c.runtime)].join('  ·  '))}</p></div>
      <button class="f np-progress" data-fkey="np-seek" data-autofocus data-slider="seek" aria-label="Seek" role="slider"><span class="t cur">${fmtClock(np.position)}</span><span class="track"><i class="fill" style="width:${(np.position / np.duration) * 100}%"></i><i class="knob" style="left:${(np.position / np.duration) * 100}%"></i></span><span class="t dur">${fmtClock(np.duration)}</span></button>
      <div class="ctl-row" data-group="g-ctl">${ctl('c-back', 'back10', 'Back 10 seconds', act('PLAYBACK', { command: 'seek', seconds: -10 }))}${ctl('c-play', np.playing ? 'pause' : 'play', 'Play or pause', act('PLAYBACK', { command: 'toggle' }) + ' data-entry')}${ctl('c-fwd', 'fwd10', 'Forward 10 seconds', act('PLAYBACK', { command: 'seek', seconds: 10 }))}<i class="sep"></i>${ctl('c-cc', 'cc', 'Subtitles', 'data-ui="cc"')}${ctl('c-audio', 'audio', 'Audio', 'data-ui="audio"')}<i class="sep"></i>${vol}<i class="sep"></i>${ctl('c-stop', 'stop', 'Stop', act('PLAYBACK', { command: 'stop' }))}</div>`;
  } else if (np.kind === 'live') {
    const ch = byId(catalog.channels.map((x) => ({ ...x, id: x.number })), np.channelNumber);
    const nn = nowNext(ch, now()); const p = nn.now;
    kindClass = 'np-live'; bg = ch.hue;
    top = `<span class="chip live"><i class="live-dot"></i>LIVE</span><span class="chip">HDMI 1 · Cable Box</span>`;
    extra = `${scoreboard(ch, p, now())}<div class="ch-bug"><b>${ch.number}</b><span>${esc(ch.name)}</span></div>`;
    const prog = p ? ((now() - p.start) / (p.end - p.start)) * 100 : 0;
    bottom = `<div class="np-title"><h1>${esc(p?.title ?? ch.name)}</h1><p>${esc(ch.number + ' · ' + ch.name)}${p ? `  ·  ${fmtTime(p.start)} – ${fmtTime(p.end)}` : ''}</p></div>
      <div class="live-prog"><span class="track"><i class="fill" style="width:${prog}%"></i></span>${nn.next ? `<span class="next">Next · ${esc(nn.next.title)} ${fmtTime(nn.next.start)}</span>` : ''}</div>
      <div class="ctl-row" data-group="g-ctl">${ctl('c-chd', 'chdown', 'Channel down', act('CHANGE_CHANNEL', { direction: 'down' }))}${ctl('c-chu', 'chup', 'Channel up', act('CHANGE_CHANNEL', { direction: 'up' }) + ' data-entry')}${ctl('c-guide', 'guide', 'Guide', act('NAVIGATE', { target: 'channels' }))}<i class="sep"></i>${vol}<i class="sep"></i>${ctl('c-in', 'hdmi', 'Inputs', act('NAVIGATE', { target: 'hdmi' }))}</div>`;
  } else {
    const d = state.devices[np.deviceId]; const st = deviceStatus(d);
    kindClass = 'np-input'; bg = 220;
    top = `<span class="chip">HDMI ${np.port}</span><span class="chip ${st.tone}"><i class="dot ${st.tone}"></i>${esc(d.name)} · ${esc(st.label)}</span>`;
    extra = stat.status === 'ok' ? ({ console: consoleScreen, laptop: laptopScreen, player: playerScreen }[d.type]?.() ?? '') : '';
    bottom = `<div class="np-title"><h1>${esc(d.name)}</h1><p>HDMI ${np.port} · external source</p></div>
      <div class="ctl-row" data-group="g-ctl">${ctl('c-in', 'hdmi', 'Inputs', act('NAVIGATE', { target: 'hdmi' }))}${d.type !== 'laptop' ? ctl('c-pw', 'power', 'Power', act('POWER_DEVICE', { deviceId: d.id, power: d.power === 'on' ? 'off' : 'on' })) : ''}<i class="sep"></i>${vol}</div>`;
  }

  const showBg = stat.status === 'ok' || stat.status === 'weak';
  return `<div class="screen np ${kindClass} ${stat.status !== 'ok' && stat.status !== 'weak' ? 'blocked' : ''}" data-screen="playing" data-hue="${bg}">
    <div class="np-bg" style="background:${artBackground(bg)}">${showBg && np.kind !== 'input' ? art('np-' + (np.contentId ?? np.channelNumber), bg) : ''}<div class="np-motion"></div></div>
    ${np.kind === 'vod' ? '<div class="lbx t"></div><div class="lbx b"></div>' : ''}
    ${extra}
    ${stat.status === 'weak' ? `<div class="weak-banner">${icon('signal')}<span>Weak signal · picture may break up</span></div>` : ''}
    <div class="caption" id="caption">♪ Ambient score swells ♪</div>
    ${slate(stat, np, ctx)}
    <div class="np-osd" id="osd"><div class="np-top">${top}</div><div class="np-bottom">${bottom}</div></div></div>`;
}

// Cheap in-place update used by the 1s tick (no re-render, focus untouched).
export function updatePlaying(root, state) {
  const np = state.nowPlaying; if (!root || !np || np.kind !== 'vod') return;
  const pct = (np.position / np.duration) * 100;
  const fill = root.querySelector('.np-progress .fill'); const knob = root.querySelector('.np-progress .knob');
  if (fill) fill.style.width = `${pct}%`; if (knob) knob.style.left = `${pct}%`;
  const cur = root.querySelector('.np-progress .cur'); if (cur) cur.textContent = fmtClock(np.position);
  const play = root.querySelector('[data-fkey="c-play"]');
  if (play) { const want = np.playing ? 'pause' : 'play'; if (play.dataset.state !== want) { play.innerHTML = icon(want); play.dataset.state = want; } }
  root.classList.toggle('paused', !np.playing);
}
