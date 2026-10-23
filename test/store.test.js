import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/core/store.js';

function make() {
  const timers = [];
  const store = createStore({ setTimeout: (fn, ms) => timers.push({ fn, ms }), now: () => Date.UTC(2026, 9, 22, 10, 0, 0) });
  const flush = () => { while (timers.length) timers.shift().fn(); };
  return { store, flush, timers };
}

test('OPEN_APP opens a known app and rejects unknown ones', () => {
  const { store } = make();
  const ok = store.dispatch({ type: 'OPEN_APP', params: { appId: 'lumeo' } });
  assert.equal(ok.status, 'success');
  assert.equal(store.state.screen, 'app');
  assert.equal(store.state.appId, 'lumeo');
  const bad = store.dispatch({ type: 'OPEN_APP', params: { appId: 'nope' } });
  assert.equal(bad.status, 'error');
  assert.equal(bad.code, 'APP_NOT_FOUND');
  assert.equal(store.state.appId, 'lumeo', 'state unchanged on error');
});

test('CHANGE_CHANNEL tunes live TV on HDMI 1 and tracks previous channel', () => {
  const { store } = make();
  const r = store.dispatch({ type: 'CHANGE_CHANNEL', params: { number: 105 } });
  assert.equal(r.status, 'success');
  assert.equal(store.state.nowPlaying.kind, 'live');
  assert.equal(store.state.nowPlaying.channelNumber, 105);
  assert.equal(store.state.hdmiPort, 1);
  store.dispatch({ type: 'CHANGE_CHANNEL', params: { number: 110 } });
  const back = store.dispatch({ type: 'CHANGE_CHANNEL', params: { direction: 'last' } });
  assert.equal(back.status, 'success');
  assert.equal(store.state.nowPlaying.channelNumber, 105);
  assert.equal(store.dispatch({ type: 'CHANGE_CHANNEL', params: { number: 999 } }).code, 'CHANNEL_NOT_FOUND');
});

test('channel up/down wraps around the lineup', () => {
  const { store } = make();
  store.dispatch({ type: 'CHANGE_CHANNEL', params: { number: 135 } });
  store.dispatch({ type: 'CHANGE_CHANNEL', params: { direction: 'up' } });
  assert.equal(store.state.nowPlaying.channelNumber, 101);
  store.dispatch({ type: 'CHANGE_CHANNEL', params: { direction: 'down' } });
  assert.equal(store.state.nowPlaying.channelNumber, 135);
});

test('cable box in standby wakes when a channel is requested', () => {
  const { store, flush } = make();
  store.dispatch({ type: 'POWER_DEVICE', params: { deviceId: 'cablebox', power: 'off' } });
  const r = store.dispatch({ type: 'CHANGE_CHANNEL', params: { number: 102 } });
  assert.equal(r.code, 'WAKING');
  assert.equal(store.inputStatus().status, 'waking');
  flush();
  assert.equal(store.inputStatus().status, 'ok');
});

test('SWITCH_HDMI: standby CEC device wakes; disconnected and powered-off report no signal', () => {
  const { store, flush } = make();
  const wake = store.dispatch({ type: 'SWITCH_HDMI', params: { port: 2 } });
  assert.equal(wake.code, 'WAKING');
  assert.equal(store.state.nowPlaying.kind, 'input');
  flush();
  assert.equal(store.inputStatus().status, 'ok');
  const lap = store.dispatch({ type: 'SWITCH_HDMI', params: { port: 3 } });
  assert.equal(lap.code, 'NO_SIGNAL');
  assert.equal(store.inputStatus().reason, 'disconnected');
  const pl = store.dispatch({ type: 'SWITCH_HDMI', params: { port: 4 } });
  assert.equal(pl.code, 'NO_SIGNAL');
  assert.equal(store.inputStatus().reason, 'powered_off');
  assert.equal(store.dispatch({ type: 'SWITCH_HDMI', params: { port: 7 } }).code, 'INPUT_NOT_FOUND');
});

test('SWITCH_HDMI accepts a deviceId', () => {
  const { store } = make();
  assert.equal(store.dispatch({ type: 'SWITCH_HDMI', params: { deviceId: 'console' } }).details.port, 2);
});

test('PLAY_CONTENT: VOD resumes from recent; live content tunes the channel', () => {
  const { store } = make();
  const r = store.dispatch({ type: 'PLAY_CONTENT', params: { contentId: 'neon-harbor' } });
  assert.equal(r.status, 'success');
  assert.equal(store.state.nowPlaying.kind, 'vod');
  assert.equal(store.state.nowPlaying.position, 1260);
  assert.match(r.message, /Resuming/);
  const live = store.dispatch({ type: 'PLAY_CONTENT', params: { contentId: 'live-cricket' } });
  assert.equal(store.state.nowPlaying.kind, 'live');
  assert.equal(store.state.nowPlaying.channelNumber, 107);
  assert.equal(live.type, 'PLAY_CONTENT');
  assert.equal(live.params.contentId, 'live-cricket');
  assert.equal(live.details.channel, 107);
  assert.equal(store.dispatch({ type: 'PLAY_CONTENT', params: { contentId: 'x' } }).code, 'CONTENT_NOT_FOUND');
});

test('SET_VOLUME: absolute, relative, clamp, mute', () => {
  const { store } = make();
  assert.equal(store.dispatch({ type: 'SET_VOLUME', params: { level: 50 } }).details.volume, 50);
  assert.equal(store.dispatch({ type: 'SET_VOLUME', params: { delta: 10 } }).details.volume, 60);
  assert.equal(store.dispatch({ type: 'SET_VOLUME', params: { level: 250 } }).details.volume, 100);
  const lim = store.dispatch({ type: 'SET_VOLUME', params: { delta: 5 } });
  assert.equal(lim.code, 'AT_LIMIT'); assert.equal(lim.changed, false);
  store.dispatch({ type: 'SET_VOLUME', params: { mute: true } });
  assert.equal(store.state.muted, true);
  store.dispatch({ type: 'SET_VOLUME', params: { delta: -10 } });
  assert.equal(store.state.muted, true, 'turning down does not unmute');
  store.dispatch({ type: 'SET_VOLUME', params: { delta: 10 } });
  assert.equal(store.state.muted, false);
  assert.equal(store.dispatch({ type: 'SET_VOLUME', params: {} }).code, 'BAD_PARAMS');
});

test('PLAYBACK controls VOD, refuses on live and when idle', () => {
  const { store } = make();
  assert.equal(store.dispatch({ type: 'PLAYBACK', params: { command: 'pause' } }).code, 'NOTHING_PLAYING');
  store.dispatch({ type: 'PLAY_CONTENT', params: { contentId: 'glass-orchard' } });
  store.dispatch({ type: 'PLAYBACK', params: { command: 'pause' } });
  assert.equal(store.state.nowPlaying.playing, false);
  store.dispatch({ type: 'PLAYBACK', params: { command: 'seek', seconds: 30 } });
  assert.equal(store.state.nowPlaying.position, 30);
  store.tick(5); // paused => no advance
  assert.equal(store.state.nowPlaying.position, 30);
  store.dispatch({ type: 'PLAYBACK', params: { command: 'play' } });
  store.tick(5);
  assert.equal(store.state.nowPlaying.position, 35);
  store.dispatch({ type: 'CHANGE_CHANNEL', params: { number: 101 } });
  assert.equal(store.dispatch({ type: 'PLAYBACK', params: { command: 'pause' } }).code, 'NOT_SUPPORTED');
});

test('NAVIGATE and back stack', () => {
  const { store } = make();
  store.dispatch({ type: 'NAVIGATE', params: { target: 'apps' } });
  store.dispatch({ type: 'OPEN_APP', params: { appId: 'arena' } });
  assert.equal(store.state.screen, 'app');
  store.goBack();
  assert.equal(store.state.screen, 'apps');
  store.goBack();
  assert.equal(store.state.screen, 'home');
  assert.equal(store.dispatch({ type: 'NAVIGATE', params: { target: 'playing' } }).code, 'NOTHING_PLAYING');
});

test('invalid actions never throw', () => {
  const { store } = make();
  assert.equal(store.dispatch(null).code, 'BAD_ACTION');
  assert.equal(store.dispatch({ type: 'FLY_TO_MOON' }).code, 'UNSUPPORTED_ACTION');
});
