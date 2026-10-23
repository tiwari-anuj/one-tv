// ONE TV as an MCP server (Alexa+ "self-hosted MCP server" path).
// Tools map 1:1 onto the structured TV actions: OPEN_APP, CHANGE_CHANNEL, SWITCH_HDMI,
// PLAY_CONTENT, SET_VOLUME (+ PLAYBACK, NAVIGATE, POWER_DEVICE), and every tool returns the
// TV's real ActionResult so the agent can tell the user exactly what happened.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { summarize } from '../src/core/voice.js';

export const SERVER_INFO = { name: 'one-tv', title: 'ONE TV', version: '1.0.0' };

const OutputShape = {
  status: z.enum(['success', 'warning', 'partial', 'error', 'clarify', 'unrecognized', 'cancelled']).describe('Overall outcome'),
  message: z.string().describe('Plain-language result suitable for speaking to the user'),
  results: z.array(z.record(z.string(), z.any())).describe('Per-action results reported by the TV (type, params, status, code, message, details)'),
  alternatives: z.array(z.string()).optional().describe('Other matching titles the user could ask for instead'),
};

export function buildMcpServer({ bridge, nlu, voice }) {
  const server = new McpServer(SERVER_INFO, {
    instructions:
      'Controls a ONE TV (a simulated Fire TV experience). Prefer the specific tools (open_app, change_channel, switch_hdmi, play_content, set_volume) when the intent is clear; ' +
      'use process_command for free-form phrases. Always relay the returned `message` to the user. If a result has status "warning" the action ran but with a caveat (e.g. a device is waking or has no signal). ' +
      'Use get_state or list_catalog to discover what exists before guessing names.',
  });

  const reply = (status, message, results = [], isError = status === 'error' || status === 'unrecognized') => ({
    content: [{ type: 'text', text: message }],
    structuredContent: { status, message, results },
    isError,
  });
  const run = async (actions, meta) => {
    const results = await bridge.execute(actions, { via: 'mcp', ...meta });
    const status = summarize(results);
    const message = results.map((r) => r.speech ?? r.message).join(' ');
    return reply(status, message, results);
  };
  const notFound = (what, text, hits, hint) => reply('error', `I couldn't find ${what} "${text}".${hints(hits, hint)}`, [], true);
  const hints = (hits, hint) => (hint?.length ? ` Try: ${hint.join(', ')}.` : '');

  const tool = (name, cfg, handler) => server.registerTool(name, { ...cfg, outputSchema: OutputShape }, handler);
  const RW = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

  tool('onetv_process_command', {
    title: 'Process a spoken command',
    description: 'Understand a natural-language TV command (e.g. "open Lumeo", "change to Stadium Sports", "switch to the game console", "I want to watch cricket", "volume 30") and run it on the TV.',
    inputSchema: { utterance: z.string().min(1).max(300).describe('What the user said') },
    annotations: { ...RW, idempotentHint: false },
  }, async ({ utterance }) => {
    const r = await voice.handle(utterance);
    return reply(r.status, r.reply ?? '', r.results ?? [], ['error', 'unrecognized'].includes(r.status));
  });

  tool('onetv_open_app', {
    title: 'Open an app',
    description: 'Open an app on the TV by name (action OPEN_APP). Names are fuzzy-matched, e.g. "Lumeo", "the music app".',
    inputSchema: { app: z.string().min(1).describe('App name') },
    annotations: { ...RW, idempotentHint: true },
  }, async ({ app }) => {
    const hit = nlu.find('app', app)[0];
    if (!hit) return notFound('an app called', app, [], nlu.index.apps.map((a) => a.label));
    return run([{ type: 'OPEN_APP', params: { appId: hit.entity.id } }]);
  });

  tool('onetv_change_channel', {
    title: 'Change channel',
    description: 'Tune live TV (action CHANGE_CHANNEL). Give a channel name or number, or a direction (up, down, last).',
    inputSchema: {
      channel: z.union([z.string(), z.number()]).optional().describe('Channel name ("Stadium Sports 2") or number (105)'),
      direction: z.enum(['up', 'down', 'last']).optional().describe('Relative change instead of a channel'),
    },
    annotations: { ...RW, idempotentHint: true },
  }, async ({ channel, direction }) => {
    if (direction) return run([{ type: 'CHANGE_CHANNEL', params: { direction } }]);
    if (channel === undefined) return reply('error', 'Tell me which channel, or say up, down or last.', [], true);
    const n = /^\d{1,3}$/.test(String(channel)) ? Number(channel) : nlu.find('channel', channel)[0]?.entity.number;
    if (!n) return notFound('a channel called', channel, [], nlu.index.catalog.channels.map((c) => c.name));
    return run([{ type: 'CHANGE_CHANNEL', params: { number: n } }]);
  });

  tool('onetv_switch_hdmi', {
    title: 'Switch HDMI input',
    description: 'Switch the TV to an HDMI input (action SWITCH_HDMI) by port number (1-4), "HDMI 2", or device name ("game console"). Sleeping devices that support CEC are woken.',
    inputSchema: { input: z.union([z.string(), z.number()]).describe('Port number or device name') },
    annotations: { ...RW, idempotentHint: true },
  }, async ({ input }) => {
    const m = String(input).match(/^(?:hdmi\s*)?(\d)$/i);
    if (m) return run([{ type: 'SWITCH_HDMI', params: { port: Number(m[1]) } }]);
    const hit = nlu.find('device', input)[0];
    if (!hit) return notFound('an input called', input, [], nlu.index.devices.filter((d) => d.port).map((d) => `HDMI ${d.port} (${d.label})`));
    return run([{ type: 'SWITCH_HDMI', params: { port: hit.entity.port, deviceId: hit.entity.id } }]);
  });

  tool('onetv_play_content', {
    title: 'Play content',
    description: 'Play a title or a topic (action PLAY_CONTENT), e.g. "Neon Harbor", "cricket", "something funny". Live matches tune the channel; on-demand titles resume where the user left off.',
    inputSchema: { query: z.string().min(1).describe('Title or topic'), app: z.string().optional().describe('Restrict to one app') },
    annotations: { ...RW, idempotentHint: false },
  }, async ({ query, app }) => {
    const appHit = app ? nlu.find('app', app)[0] : null;
    const hits = nlu.find('content', query, { app: appHit?.entity.id });
    if (!hits.length) return notFound('anything to play for', query, [], ['a title', 'cricket', 'news', 'music', 'kids', 'workout']);
    const r = await run([{ type: 'PLAY_CONTENT', params: { contentId: hits[0].entity.id } }]);
    const alts = hits.slice(1, 4).map((h) => h.entity.label);
    if (alts.length) { r.structuredContent.alternatives = alts; r.content[0].text += ` Also available: ${alts.join(', ')}.`; r.structuredContent.message = r.content[0].text; }
    return r;
  });

  tool('onetv_set_volume', {
    title: 'Set volume',
    description: 'Change the TV volume (action SET_VOLUME): an absolute `level` (0-100), a relative `delta`, or `mute`.',
    inputSchema: { level: z.number().int().min(0).max(100).optional(), delta: z.number().int().min(-100).max(100).optional(), mute: z.boolean().optional() },
    annotations: { ...RW, idempotentHint: true },
  }, async (p) => {
    const params = p.mute !== undefined ? { mute: p.mute } : p.level !== undefined ? { level: p.level } : p.delta !== undefined ? { delta: p.delta } : null;
    if (!params) return reply('error', 'Give a level, a delta, or mute.', [], true);
    return run([{ type: 'SET_VOLUME', params }]);
  });

  tool('onetv_playback', {
    title: 'Playback control',
    description: 'Pause, resume, stop or skip within on-demand playback (action PLAYBACK). Live TV cannot be paused.',
    inputSchema: { command: z.enum(['pause', 'play', 'stop', 'seek']), seconds: z.number().int().min(-3600).max(3600).optional().describe('For seek: seconds, negative to rewind') },
    annotations: { ...RW, idempotentHint: false },
  }, async ({ command, seconds }) => run([{ type: 'PLAYBACK', params: { command, ...(seconds !== undefined ? { seconds } : {}) } }]));

  tool('onetv_navigate', {
    title: 'Navigate the TV UI',
    description: 'Show a screen (action NAVIGATE): home, apps, channels, hdmi, devices, playing, or back.',
    inputSchema: { screen: z.enum(['home', 'apps', 'channels', 'hdmi', 'devices', 'playing', 'back']) },
    annotations: { ...RW, idempotentHint: true },
  }, async ({ screen }) => run([{ type: 'NAVIGATE', params: { target: screen } }]));

  tool('onetv_power_device', {
    title: 'Power a connected device',
    description: 'Turn a connected HDMI device on or off (action POWER_DEVICE): cable box, game console, media player.',
    inputSchema: { device: z.string().min(1), power: z.enum(['on', 'off']) },
    annotations: { ...RW, idempotentHint: true },
  }, async ({ device, power }) => {
    const hit = nlu.find('device', device)[0];
    if (!hit) return notFound('a device called', device, [], nlu.index.devices.filter((d) => d.port).map((d) => d.label));
    return run([{ type: 'POWER_DEVICE', params: { deviceId: hit.entity.id, power } }]);
  });

  tool('onetv_get_state', {
    title: 'Get TV state',
    description: 'Read what the TV is doing right now: screen, what is playing, volume, HDMI input and device power states.',
    inputSchema: {},
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    const s = bridge.state;
    if (!bridge.connected || !s) return reply('error', 'ONE TV isn\'t connected.', [], true);
    const np = s.nowPlaying;
    const playing = !np ? 'nothing' : np.kind === 'vod' ? `${nlu.index.catalog.content.find((c) => c.id === np.contentId)?.title} (${np.playing ? 'playing' : 'paused'})` : np.kind === 'live' ? `channel ${np.channelNumber}` : `HDMI ${np.port}`;
    const message = `Screen: ${s.screen}. Playing: ${playing}. Volume ${s.muted ? 'muted' : s.volume}.`;
    return { content: [{ type: 'text', text: message }], structuredContent: { status: 'success', message, results: [{ screen: s.screen, appId: s.appId, nowPlaying: np, volume: s.volume, muted: s.muted, hdmiPort: s.hdmiPort, devices: Object.values(s.devices).map((d) => ({ id: d.id, name: d.name, power: d.power, connected: d.connected, hdmi: d.hdmi })) }] } };
  });

  tool('onetv_list_catalog', {
    title: 'List what is available',
    description: 'List apps, channels, HDMI inputs or content titles so names can be chosen accurately.',
    inputSchema: { kind: z.enum(['apps', 'channels', 'inputs', 'content']) },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ kind }) => {
    const c = nlu.index.catalog;
    const items = kind === 'apps' ? c.apps.map((a) => ({ id: a.id, name: a.name, category: a.category }))
      : kind === 'channels' ? c.channels.map((x) => ({ number: x.number, name: x.name, genre: x.genre }))
      : kind === 'inputs' ? c.devices.filter((d) => d.hdmi).map((d) => ({ port: d.hdmi, device: d.name }))
      : c.content.map((x) => ({ id: x.id, title: x.title, app: x.appId, genres: x.genres, live: x.kind === 'live' }));
    const message = `${items.length} ${kind}: ${items.map((i) => i.name ?? i.title ?? `HDMI ${i.port} ${i.device}`).join(', ')}.`;
    return { content: [{ type: 'text', text: message }], structuredContent: { status: 'success', message, results: items } };
  });

  return server;
}
