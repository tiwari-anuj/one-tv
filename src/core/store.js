// ONE TV state machine (DOM-free, unit-testable).
//
// Single entry point:  store.dispatch({ type, params }, { source }) -> ActionResult
// The remote/D-pad UI and the Alexa+ voice layer both go through dispatch(), so
// a spoken "open Lumeo" and a button press behave identically.
//
// Action types: OPEN_APP, CHANGE_CHANNEL, SWITCH_HDMI, PLAY_CONTENT, SET_VOLUME,
//               PLAYBACK, NAVIGATE, POWER_DEVICE, SIMULATE (demo-only)

import { CATALOG } from './catalog.js';
import { nowNext } from './epg.js';

export const ACTION_TYPES = ['OPEN_APP', 'CHANGE_CHANNEL', 'SWITCH_HDMI', 'PLAY_CONTENT', 'SET_VOLUME', 'PLAYBACK', 'NAVIGATE', 'POWER_DEVICE', 'SIMULATE'];
export const SCREENS = ['home', 'apps', 'channels', 'hdmi', 'devices', 'app', 'playing'];
export const WAKE_MS = 1500;

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

export function createStore(opts = {}) {
  const catalog = opts.catalog ?? CATALOG;
  const now = opts.now ?? Date.now;
  const setT = opts.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const wakeMs = opts.wakeMs ?? WAKE_MS;
  const listeners = new Set();
  let seq = 0;

  const devices = {};
  for (const d of catalog.devices) devices[d.id] = { ...d };

  const state = {
    screen: 'home',
    appId: null,
    history: [],
    hdmiPort: null,
    nowPlaying: null, // {kind:'vod'|'live'|'input', ...}
    volume: 32,
    muted: false,
    lastChannel: 107,
    previousChannel: null,
    devices,
    recent: [
      { contentId: 'neon-harbor', position: 1260 },
      { contentId: 'edge-of-reef', position: 2100 },
      { contentId: 'paper-moons', position: 480 },
    ],
    voice: { linked: false, mode: null, endpoint: null },
    results: [],
  };

  const emit = (type, extra = {}) => { for (const fn of listeners) fn({ type, ...extra }, state); };
  const app = (id) => catalog.apps.find((a) => a.id === id);
  const content = (id) => catalog.content.find((c) => c.id === id);
  const channel = (n) => catalog.channels.find((c) => c.number === Number(n));
  const deviceByPort = (p) => Object.values(devices).find((d) => d.hdmi === Number(p));

  function result(action, status, code, message, extra = {}) {
    const r = {
      id: `act_${++seq}`,
      type: action.type,
      params: action.params ?? {},
      status, // 'success' | 'warning' | 'error'
      code,
      message,
      speech: extra.speech ?? message,
      source: action.__source ?? 'remote',
      changed: extra.changed ?? status !== 'error',
      details: extra.details ?? {},
      at: new Date(now()).toISOString(),
    };
    state.results = [r, ...state.results].slice(0, 20);
    emit('result', { result: r });
    return r;
  }

  // ---------- helpers ----------
  function go(screen, appId = null, { push = true } = {}) {
    if (state.screen === screen && state.appId === appId) return;
    if (push) {
      state.history.push({ screen: state.screen, appId: state.appId });
      if (state.history.length > 20) state.history.shift();
    }
    state.screen = screen;
    state.appId = appId;
    emit('screen', { screen, appId });
  }

  function wake(id, then) {
    const d = devices[id];
    if (!d) return;
    d.power = 'waking';
    emit('devices');
    setT(() => {
      if (d.power === 'waking') { d.power = 'on'; }
      emit('devices');
      then?.();
    }, wakeMs);
  }

  function rememberProgress() {
    const np = state.nowPlaying;
    if (np?.kind === 'vod' && np.position > 5) {
      const i = state.recent.findIndex((r) => r.contentId === np.contentId);
      const entry = { contentId: np.contentId, position: Math.floor(np.position) };
      if (i >= 0) state.recent.splice(i, 1);
      state.recent.unshift(entry);
      state.recent = state.recent.slice(0, 8);
    }
  }

  function stopPlayback() {
    rememberProgress();
    state.nowPlaying = null;
    state.hdmiPort = null;
  }

  // Signal status of whatever is on screen. UI renders slates from this.
  function inputStatus() {
    const np = state.nowPlaying;
    if (!np || np.kind === 'vod') return { status: 'ok' };
    const port = np.kind === 'live' ? 1 : np.port;
    const d = deviceByPort(port);
    if (!d) return { status: 'no_signal', reason: 'no_device' };
    if (!d.connected) return { status: 'no_signal', reason: 'disconnected', device: d };
    if (d.power === 'waking') return { status: 'waking', device: d };
    if (d.power === 'off') return { status: 'no_signal', reason: 'powered_off', device: d };
    if (d.power === 'standby') return { status: 'no_signal', reason: 'standby', device: d };
    if (np.kind === 'live' && d.signal === 'lost') return { status: 'no_signal', reason: 'signal_lost', device: d };
    if (np.kind === 'live' && d.signal === 'weak') return { status: 'weak', device: d };
    return { status: 'ok', device: d };
  }

  // ---------- handlers ----------
  const handlers = {
    OPEN_APP(a) {
      const id = a.params.appId;
      const ap = app(id);
      if (!ap) return result(a, 'error', 'APP_NOT_FOUND', `I couldn't find an app called "${id ?? ''}".`);
      stopPlayback();
      go('app', ap.id);
      return result(a, 'success', 'OK', `Opening ${ap.name}.`, { details: { appId: ap.id, appName: ap.name } });
    },

    CHANGE_CHANNEL(a) {
      const { number, direction } = a.params;
      let target;
      if (direction === 'up' || direction === 'down') {
        const list = [...catalog.channels].sort((x, y) => x.number - y.number);
        const cur = list.findIndex((c) => c.number === state.lastChannel);
        const step = direction === 'up' ? 1 : -1;
        target = list[(cur + step + list.length) % list.length];
      } else if (direction === 'last') {
        target = channel(state.previousChannel ?? state.lastChannel);
        if (!state.previousChannel) return result(a, 'warning', 'NO_PREVIOUS', 'There is no previous channel to return to yet.', { changed: false });
      } else {
        target = channel(number);
      }
      if (!target) return result(a, 'error', 'CHANNEL_NOT_FOUND', `Channel ${number ?? ''} isn't in your lineup.`);

      const box = devices.cablebox;
      if (!box.connected) {
        return result(a, 'error', 'CABLE_DISCONNECTED', 'The cable box is not connected, so live channels are unavailable.', { changed: false, details: { channel: target.number } });
      }
      if (state.nowPlaying?.kind !== 'live' || state.lastChannel !== target.number) state.previousChannel = state.lastChannel;
      state.lastChannel = target.number;
      if (state.nowPlaying?.kind === 'vod') rememberProgress();
      state.hdmiPort = 1;
      state.nowPlaying = { kind: 'live', channelNumber: target.number, startedAt: now() };
      go('playing');
      emit('nowplaying');

      const label = `${target.name} (channel ${target.number})`;
      if (box.power === 'standby' || box.power === 'off') {
        wake('cablebox', () => emit('nowplaying'));
        return result(a, 'warning', 'WAKING', `Tuning to ${label}. The cable box is starting up.`, { details: { channel: target.number, channelName: target.name } });
      }
      if (box.power === 'waking') return result(a, 'warning', 'WAKING', `Tuning to ${label} once the cable box finishes starting.`, { details: { channel: target.number, channelName: target.name } });
      if (box.signal === 'lost') return result(a, 'warning', 'NO_SIGNAL', `Tuned to ${label}, but the cable signal is lost.`, { details: { channel: target.number, channelName: target.name } });
      const nn = nowNext(target, now());
      return result(a, 'success', 'OK', `Now watching ${label}.`, { details: { channel: target.number, channelName: target.name, program: nn.now?.title ?? null } });
    },

    SWITCH_HDMI(a) {
      let port = a.params.port;
      if (!port && a.params.deviceId) port = devices[a.params.deviceId]?.hdmi;
      port = Number(port);
      if (!catalog.hdmiPorts.includes(port)) return result(a, 'error', 'INPUT_NOT_FOUND', `This TV has HDMI 1 to ${catalog.hdmiPorts.length}. "${a.params.port ?? a.params.deviceId ?? ''}" isn't one of them.`, { changed: false });
      const d = deviceByPort(port);
      if (!d) return result(a, 'error', 'INPUT_NOT_FOUND', `Nothing is mapped to HDMI ${port}.`, { changed: false });

      if (state.nowPlaying?.kind === 'vod') rememberProgress();
      state.hdmiPort = port;
      state.nowPlaying = port === 1
        ? { kind: 'live', channelNumber: state.lastChannel, startedAt: now() }
        : { kind: 'input', port, deviceId: d.id, startedAt: now() };
      go('playing');
      emit('nowplaying');
      const label = `HDMI ${port} (${d.name})`;
      const details = { port, deviceId: d.id, deviceName: d.name };

      if (!d.connected) return result(a, 'warning', 'NO_SIGNAL', `Switched to ${label}, but no cable is detected. Check the HDMI connection.`, { details });
      if (d.power === 'off') return result(a, 'warning', 'NO_SIGNAL', `Switched to ${label}, but the ${d.name} is turned off.`, { details });
      if (d.power === 'standby') {
        if (d.cec) {
          wake(d.id, () => emit('nowplaying'));
          return result(a, 'warning', 'WAKING', `Switched to ${label}. Waking the ${d.name}.`, { details });
        }
        return result(a, 'warning', 'NO_SIGNAL', `Switched to ${label}, but the ${d.name} is on standby and can't be woken automatically.`, { details });
      }
      if (d.power === 'waking') return result(a, 'warning', 'WAKING', `Switched to ${label}. The ${d.name} is still starting.`, { details });
      return result(a, 'success', 'OK', `Switched to ${label}.`, { details });
    },

    PLAY_CONTENT(a) {
      const c = content(a.params.contentId);
      if (!c) return result(a, 'error', 'CONTENT_NOT_FOUND', 'I couldn\'t find that title.');
      if (c.channel) {
        const r = handlers.CHANGE_CHANNEL({ ...a, params: { number: c.channel } });
        r.params = a.params; // report the caller's original params, not the inner tune request
        r.details = { ...r.details, contentId: c.id, title: c.title };
        return r; // CHANGE_CHANNEL already recorded the result
      }
      if (state.nowPlaying?.kind === 'vod' && state.nowPlaying.contentId !== c.id) rememberProgress();
      const resume = state.recent.find((r) => r.contentId === c.id);
      const start = a.params.startOver ? 0 : resume?.position ?? 0;
      state.hdmiPort = null;
      state.nowPlaying = { kind: 'vod', contentId: c.id, appId: c.appId, position: start, duration: c.runtime * 60, playing: true };
      go('playing');
      emit('nowplaying');
      const ap = app(c.appId);
      const resumed = start > 30 ? ' Resuming where you left off.' : '';
      return result(a, 'success', 'OK', `Playing ${c.title} on ${ap?.name ?? 'ONE TV'}.${resumed}`, { details: { contentId: c.id, title: c.title, appId: c.appId, resumedAt: start } });
    },

    SET_VOLUME(a) {
      const { level, delta, mute } = a.params;
      const before = state.volume;
      const wasMuted = state.muted;
      if (mute !== undefined) {
        state.muted = mute === 'toggle' ? !state.muted : Boolean(mute);
      } else if (typeof level === 'number' && !Number.isNaN(level)) {
        state.volume = clamp(Math.round(level), 0, 100);
        state.muted = false;
      } else if (typeof delta === 'number' && !Number.isNaN(delta)) {
        state.volume = clamp(state.volume + Math.round(delta), 0, 100);
        if (delta > 0) state.muted = false;
      } else {
        return result(a, 'error', 'BAD_PARAMS', 'Tell me a volume level, or say louder or quieter.', { changed: false });
      }
      const changed = before !== state.volume || wasMuted !== state.muted;
      emit('volume');
      if (mute !== undefined) return result(a, 'success', 'OK', state.muted ? 'Muted.' : `Unmuted. Volume is ${state.volume}.`, { changed, details: { volume: state.volume, muted: state.muted } });
      if (!changed) {
        const edge = state.volume === 100 ? 'maximum' : state.volume === 0 ? 'minimum' : `${state.volume}`;
        return result(a, 'warning', 'AT_LIMIT', `Volume is already at ${edge}.`, { changed: false, details: { volume: state.volume, muted: state.muted } });
      }
      return result(a, 'success', 'OK', `Volume ${state.volume}.`, { details: { volume: state.volume, muted: state.muted, previous: before } });
    },

    PLAYBACK(a) {
      const { command, seconds = 10 } = a.params;
      const np = state.nowPlaying;
      if (!np) return result(a, 'error', 'NOTHING_PLAYING', 'Nothing is playing right now.', { changed: false });
      if (command === 'stop') {
        stopPlayback();
        if (state.screen === 'playing') goBack();
        emit('nowplaying');
        return result(a, 'success', 'OK', 'Stopped.');
      }
      if (np.kind !== 'vod') return result(a, 'warning', 'NOT_SUPPORTED', 'Live TV and HDMI inputs can\'t be paused or skipped. Try changing the channel instead.', { changed: false });
      if (command === 'pause') np.playing = false;
      else if (command === 'play') np.playing = true;
      else if (command === 'toggle') np.playing = !np.playing;
      else if (command === 'seek') np.position = clamp(np.position + seconds, 0, np.duration);
      else return result(a, 'error', 'BAD_PARAMS', `Unknown playback command "${command}".`, { changed: false });
      emit('tick');
      emit('nowplaying', { soft: true });
      const t = content(np.contentId)?.title ?? 'this title';
      const msg = { pause: `Paused ${t}.`, play: `Resumed ${t}.`, toggle: np.playing ? `Resumed ${t}.` : `Paused ${t}.`, seek: `Skipped ${seconds >= 0 ? 'forward' : 'back'} ${Math.abs(seconds)} seconds.` }[command];
      return result(a, 'success', 'OK', msg, { details: { playing: np.playing, position: Math.floor(np.position) } });
    },

    NAVIGATE(a) {
      const t = a.params.target;
      if (t === 'back') return goBack() ? result(a, 'success', 'OK', 'Going back.') : result(a, 'warning', 'AT_ROOT', 'You\'re already at the top.', { changed: false });
      if (t === 'playing' || t === 'nowplaying') {
        if (!state.nowPlaying) return result(a, 'error', 'NOTHING_PLAYING', 'Nothing is playing right now.', { changed: false });
        go('playing');
        return result(a, 'success', 'OK', 'Showing what\'s playing.');
      }
      if (!['home', 'apps', 'channels', 'hdmi', 'devices'].includes(t)) return result(a, 'error', 'BAD_PARAMS', `I don't know the "${t}" screen.`, { changed: false });
      const names = { home: 'Home', apps: 'Apps', channels: 'Channels', hdmi: 'HDMI inputs', devices: 'Device Center' };
      if (t === 'home') state.history = [];
      go(t, null, { push: t !== 'home' });
      return result(a, 'success', 'OK', `Showing ${names[t]}.`);
    },

    POWER_DEVICE(a) {
      const d = devices[a.params.deviceId];
      if (!d) return result(a, 'error', 'DEVICE_NOT_FOUND', 'I couldn\'t find that device.', { changed: false });
      if (d.type === 'tv' || d.type === 'speaker' || d.type === 'soundbar') return result(a, 'warning', 'NOT_SUPPORTED', `${d.name} can't be powered from here.`, { changed: false });
      if (!d.connected) return result(a, 'error', 'DEVICE_DISCONNECTED', `${d.name} isn't connected. Check its HDMI cable.`, { changed: false });
      let target = a.params.power ?? 'toggle';
      if (target === 'toggle') target = d.power === 'on' || d.power === 'waking' ? 'off' : 'on';
      if (target === 'on') {
        if (d.power === 'on') return result(a, 'success', 'OK', `${d.name} is already on.`, { changed: false });
        wake(d.id, () => emit('nowplaying'));
        return result(a, 'warning', 'WAKING', `Turning on ${d.name}. It will be ready in a moment.`, { details: { deviceId: d.id } });
      }
      if (d.power === 'off') return result(a, 'success', 'OK', `${d.name} is already off.`, { changed: false });
      d.power = a.params.power === 'standby' ? 'standby' : 'off';
      emit('devices'); emit('nowplaying', { soft: true });
      return result(a, 'success', 'OK', `${d.name} turned off.`, { details: { deviceId: d.id } });
    },

    // Demo-only switch used by Device Center to show cable/HDMI fault states.
    SIMULATE(a) {
      const d = devices[a.params.deviceId];
      if (!d) return result(a, 'error', 'DEVICE_NOT_FOUND', 'Unknown device.', { changed: false });
      const c = a.params.condition;
      if (c === 'unplug') d.connected = false;
      else if (c === 'plug') d.connected = true;
      else if (c === 'signal_lost') d.signal = 'lost';
      else if (c === 'signal_weak') d.signal = 'weak';
      else if (c === 'signal_ok') d.signal = 'locked';
      else return result(a, 'error', 'BAD_PARAMS', 'Unknown simulation.', { changed: false });
      emit('devices'); emit('nowplaying', { soft: true });
      return result(a, 'success', 'OK', `${d.name}: ${c.replace('_', ' ')}.`);
    },
  };

  function goBack() {
    const prev = state.history.pop();
    if (!prev) {
      if (state.screen !== 'home') { state.screen = 'home'; state.appId = null; emit('screen', { screen: 'home' }); return true; }
      return false;
    }
    state.screen = prev.screen; state.appId = prev.appId;
    // Don't land on a "playing" screen with nothing playing
    if (state.screen === 'playing' && !state.nowPlaying) { state.screen = 'home'; state.appId = null; }
    emit('screen', { screen: state.screen, appId: state.appId });
    return true;
  }

  function dispatch(action, { source = 'remote' } = {}) {
    if (!action || typeof action.type !== 'string') {
      return result({ type: 'UNKNOWN', params: {}, __source: source }, 'error', 'BAD_ACTION', 'That wasn\'t a valid action.', { changed: false });
    }
    const h = handlers[action.type];
    const a = { type: action.type, params: action.params ?? {}, __source: source };
    if (!h) return result(a, 'error', 'UNSUPPORTED_ACTION', `ONE TV doesn't support "${action.type}".`, { changed: false });
    return h(a);
  }

  function tick(dt = 1) {
    const np = state.nowPlaying;
    if (np?.kind === 'vod' && np.playing) {
      np.position = Math.min(np.duration, np.position + dt);
      if (np.position >= np.duration) { np.playing = false; emit('nowplaying', { soft: true }); }
      emit('tick');
    } else if (np) emit('tick');
  }

  return {
    state,
    getState: () => state,
    snapshot: () => JSON.parse(JSON.stringify(state)),
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    dispatch, goBack, tick, inputStatus,
    setVoice(patch) { Object.assign(state.voice, patch); emit('devices'); },
    catalog,
  };
}
