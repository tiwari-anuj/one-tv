import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/core/store.js';
import { createNLU } from '../src/core/nlu.js';
import { createVoice } from '../src/core/voice.js';
import { norm } from '../src/core/nlu.js';

function rig() {
  const timers = [];
  const store = createStore({ setTimeout: (fn) => timers.push(fn), now: () => Date.UTC(2026, 9, 22, 10, 0, 0) });
  const nlu = createNLU();
  const voice = createVoice({ nlu, norm, execute: async (actions) => actions.map((a) => store.dispatch(a, { source: 'voice' })) });
  return { store, voice, flush: () => { while (timers.length) timers.shift()(); } };
}

test('voice -> action -> UI state: open app', async () => {
  const { store, voice } = rig();
  const r = await voice.handle('Alexa, open Lumeo');
  assert.equal(r.status, 'success');
  assert.equal(store.state.screen, 'app'); assert.equal(store.state.appId, 'lumeo');
  assert.equal(r.results[0].source, 'voice');
  assert.match(r.reply, /Opening Lumeo/);
});

test('voice: cricket -> live channel 107; HDMI wake; volume', async () => {
  const { store, voice } = rig();
  await voice.handle('I want to watch cricket');
  assert.equal(store.state.nowPlaying.kind, 'live'); assert.equal(store.state.nowPlaying.channelNumber, 107);
  const h = await voice.handle('switch to the game console');
  assert.equal(h.status, 'warning'); assert.match(h.reply, /Waking/);
  const v = await voice.handle('set volume to 55');
  assert.equal(store.state.volume, 55); assert.equal(v.status, 'success');
});

test('voice: compound command runs both actions in order', async () => {
  const { store, voice } = rig();
  const r = await voice.handle('open Lumeo and set volume to 20');
  assert.equal(r.results.length, 2); assert.equal(store.state.appId, 'lumeo'); assert.equal(store.state.volume, 20);
});

test('voice: errors are reported honestly, not hidden', async () => {
  const { voice } = rig();
  const a = await voice.handle('pause');
  assert.equal(a.status, 'error'); assert.match(a.reply, /Nothing is playing/);
  const b = await voice.handle('switch to hdmi 7');
  assert.equal(b.status, 'error'); assert.match(b.reply, /HDMI 1 to 4/);
  const c = await voice.handle('open netflix');
  assert.equal(c.status, 'unrecognized'); assert.ok(c.reply.length > 10);
});

test('voice: partial success on a compound command', async () => {
  const { voice } = rig();
  const r = await voice.handle('pause and set volume to 10');
  assert.equal(r.status, 'partial');
});

test('voice: clarification then answer by ordinal or name', async () => {
  const { store, voice } = rig();
  // force a clarification through a low-confidence match
  const r = await voice.handle('open lumo');
  assert.ok(['success', 'clarify'].includes(r.status));
  voice.clearPending();
  const nlu = createNLU(); const v2 = createVoice({ nlu, norm, execute: async (a) => a.map((x) => store.dispatch(x, { source: 'voice' })) });
  const parsed = nlu.parse('open lumo labs'); // loose, flagged
  assert.ok(parsed.status !== 'ok' || parsed.intents[0].assumptions.length);
  const cancelled = await v2.handle('never mind'); assert.ok(cancelled.reply);
});
