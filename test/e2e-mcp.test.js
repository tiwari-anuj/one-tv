// End-to-end: real MCP client -> /mcp (Streamable HTTP) -> bridge -> TV store, and back.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from '../server/index.js';
import { createStore } from '../src/core/store.js';
import { connectTv } from '../src/core/bridge-client.js';

let app, base, client, store, tv, timers;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const call = (name, args = {}) => client.callTool({ name, arguments: args });

before(async () => {
  app = createApp({ bridgeTimeoutMs: 1500 });
  await new Promise((r) => app.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.httpServer.address().port}`;
  timers = [];
  store = createStore({ setTimeout: (fn) => timers.push(fn) });
  tv = connectTv({ baseUrl: base, store, reconnectMs: 100 });
  for (let i = 0; i < 50 && !app.bridge.connected; i++) await wait(50);
  client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
});
after(async () => { tv?.stop(); await client?.close(); app.httpServer.closeAllConnections?.(); await new Promise((r) => app.httpServer.close(r)); });

test('negotiates MCP 2025-11-25 and lists the TV tools with annotations + output schemas', async () => {
  assert.equal(client.getServerVersion().name, 'one-tv');
  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name);
  for (const n of ['onetv_open_app', 'onetv_change_channel', 'onetv_switch_hdmi', 'onetv_play_content', 'onetv_set_volume', 'onetv_process_command', 'onetv_get_state']) assert.ok(names.includes(n), n);
  assert.ok(tools.every((t) => t.outputSchema && t.annotations), 'every tool has outputSchema + annotations');
  assert.equal(tools.find((t) => t.name === 'onetv_get_state').annotations.readOnlyHint, true);
});

test('onetv_open_app drives the TV and returns the TV\'s real result', async () => {
  const r = await call('onetv_open_app', { app: 'the music app' });
  assert.equal(r.isError, false);
  assert.equal(r.structuredContent.results[0].type, 'OPEN_APP');
  assert.equal(r.structuredContent.results[0].source, 'voice');
  assert.equal(store.state.screen, 'app'); assert.equal(store.state.appId, 'tunebox');
});

test('onetv_play_content: "cricket" tunes the live channel', async () => {
  const r = await call('onetv_play_content', { query: 'cricket' });
  assert.equal(r.isError, false);
  assert.equal(store.state.nowPlaying.kind, 'live'); assert.equal(store.state.nowPlaying.channelNumber, 107);
  assert.ok(r.structuredContent.alternatives?.length);
});

test('onetv_switch_hdmi by name wakes a standby device and reports the warning', async () => {
  const r = await call('onetv_switch_hdmi', { input: 'game console' });
  assert.equal(r.structuredContent.status, 'warning'); assert.equal(r.structuredContent.results[0].code, 'WAKING');
  assert.equal(store.state.hdmiPort, 2);
  const bad = await call('onetv_switch_hdmi', { input: 9 });
  assert.equal(bad.isError, true); assert.match(bad.structuredContent.message, /HDMI 1 to 4/);
});

test('onetv_change_channel + onetv_set_volume + playback errors are honest', async () => {
  assert.equal((await call('onetv_change_channel', { channel: 'Stadium Sports 2' })).structuredContent.results[0].details.channel, 106);
  assert.equal((await call('onetv_change_channel', { direction: 'up' })).isError, false);
  const v = await call('onetv_set_volume', { level: 61 }); assert.equal(store.state.volume, 61); assert.equal(v.isError, false);
  const p = await call('onetv_playback', { command: 'pause' });
  assert.equal(p.structuredContent.results[0].code, 'NOT_SUPPORTED');
  assert.equal((await call('onetv_open_app', { app: 'definitely not an app' })).isError, true);
  assert.equal((await call('onetv_set_volume', {})).isError, true);
});

test('onetv_process_command handles natural language, including compound and refusals', async () => {
  const a = await call('onetv_process_command', { utterance: 'Alexa, open Lumeo and set volume to 20' });
  assert.equal(a.structuredContent.results.length, 2); assert.equal(store.state.appId, 'lumeo'); assert.equal(store.state.volume, 20);
  const b = await call('onetv_process_command', { utterance: 'open netflix' });
  assert.equal(b.isError, true); assert.equal(b.structuredContent.status, 'unrecognized');
});

test('onetv_get_state reflects the TV after state sync', async () => {
  await wait(300);
  const r = await call('onetv_get_state');
  assert.ok(!r.isError);
  assert.equal(r.structuredContent.results[0].volume, 20);
  assert.equal(r.structuredContent.results[0].appId, 'lumeo');
});

test('REST /api/command mirrors process_command', async () => {
  const res = await fetch(`${base}/api/command`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ utterance: 'mute' }) });
  const j = await res.json(); assert.equal(j.status, 'success'); assert.equal(store.state.muted, true);
});

test('security: rejects foreign Host/Origin, enforces bearer token when configured', async () => {
  const evil = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: '{}' });
  assert.equal(evil.status, 403);
  const guarded = createApp({ token: 's3cret' });
  await new Promise((r) => guarded.httpServer.listen(0, '127.0.0.1', r));
  const gb = `http://127.0.0.1:${guarded.httpServer.address().port}`;
  const no = await fetch(`${gb}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{}' });
  assert.equal(no.status, 401);
  await new Promise((r) => guarded.httpServer.close(r));
});

test('TV offline: tools fail cleanly instead of hanging', async () => {
  const lone = createApp({ bridgeTimeoutMs: 300 });
  await new Promise((r) => lone.httpServer.listen(0, '127.0.0.1', r));
  const c = new Client({ name: 'x', version: '1' });
  await c.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${lone.httpServer.address().port}/mcp`)));
  const r = await c.callTool({ name: 'onetv_open_app', arguments: { app: 'lumeo' } });
  assert.equal(r.isError, true); assert.equal(r.structuredContent.results[0].code, 'TV_OFFLINE');
  await c.close(); lone.httpServer.closeAllConnections?.(); await new Promise((r2) => lone.httpServer.close(r2));
});

test('tunnel-forwarded requests cannot reach the TV bridge or UI, but can reach /healthz', async () => {
  const { createApp } = await import('../server/index.js');
  const { httpServer } = createApp();
  await new Promise((r) => httpServer.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${httpServer.address().port}`;
  try {
    const fwd = { 'x-forwarded-for': '203.0.113.9' };
    assert.equal((await fetch(`${base}/tv/ping`, { headers: fwd })).status, 403);
    assert.equal((await fetch(`${base}/`, { headers: fwd })).status, 403);
    assert.equal((await fetch(`${base}/healthz`, { headers: fwd })).status, 200);
    assert.equal((await fetch(`${base}/tv/ping`)).status, 200);
  } finally { await new Promise((r) => httpServer.close(r)); }
});
