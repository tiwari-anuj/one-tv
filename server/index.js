// ONE TV server: static TV UI + TV bridge + MCP endpoint (Streamable HTTP, MCP 2025-11-25).
//   node server/index.js            -> http://127.0.0.1:8787  (UI at /, MCP at /mcp)
// Env: PORT, HOST (default 127.0.0.1), ONETV_TOKEN (optional bearer token for /mcp and /api),
//      ONETV_DEMO_ALIASES=1 (load examples/brand-aliases.example.json for private testing)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createBridge } from './bridge.js';
import { buildMcpServer, SERVER_INFO } from './mcp.js';
import { createNLU, norm } from '../src/core/nlu.js';
import { createVoice } from '../src/core/voice.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };

export function createApp({ token = process.env.ONETV_TOKEN, demoAliases = process.env.ONETV_DEMO_ALIASES === '1', bridgeTimeoutMs } = {}) {
  const aliases = demoAliases ? JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/brand-aliases.example.json'), 'utf8')) : {};
  const bridge = createBridge({ timeoutMs: bridgeTimeoutMs });
  const nlu = createNLU({ aliases });
  const voice = createVoice({ nlu, norm, execute: (actions, meta) => bridge.execute(actions, meta) });

  const json = (res, code, body, headers = {}) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', ...headers }); res.end(JSON.stringify(body)); };
  const readBody = (req, limit = 262144) => new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error('payload too large'), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined); } catch { reject(Object.assign(new Error('invalid JSON'), { code: 400 })); } });
    req.on('error', reject);
  });

  // DNS-rebinding protection (MCP transport requirement): only local Host / Origin values.
  const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
  const allowedHost = (h) => !h || LOCAL.test(h) || (process.env.ONETV_ALLOWED_HOSTS ?? '').split(',').filter(Boolean).includes(h);
  const allowedOrigin = (o) => { if (!o) return true; try { return allowedHost(new URL(o).host); } catch { return false; } };
  const authorized = (req) => !token || req.headers.authorization === `Bearer ${token}`;

  async function handleMcp(req, res) {
    if (req.method !== 'POST') return json(res, 405, { jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed. This server is stateless: POST JSON-RPC to /mcp.' }, id: null }, { allow: 'POST' });
    let body; try { body = await readBody(req); } catch (e) { return json(res, e.code ?? 400, { jsonrpc: '2.0', error: { code: -32700, message: e.message }, id: null }); }
    const server = buildMcpServer({ bridge, nlu, voice });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  }

  async function handleTv(req, res, url) {
    if (url.pathname === '/tv/events' && req.method === 'GET') return bridge.attach(req, res);
    if (url.pathname === '/tv/ping') return json(res, 200, { ok: true, connected: bridge.connected, server: SERVER_INFO });
    if (req.method !== 'POST') return json(res, 405, { error: 'method not allowed' });
    let b; try { b = await readBody(req); } catch (e) { return json(res, e.code ?? 400, { error: e.message }); }
    if (url.pathname === '/tv/state') { bridge.setState(b); return json(res, 204, {}); }
    if (url.pathname === '/tv/result') return json(res, bridge.resolve(b?.id, b) ? 200 : 404, { ok: true });
    return json(res, 404, { error: 'not found' });
  }

  function serveStatic(req, res, url) {
    let rel = decodeURIComponent(url.pathname); if (rel === '/') rel = '/index.html';
    const base = rel.startsWith('/examples/') ? ROOT : path.join(ROOT, 'src');
    const file = path.normalize(path.join(base, rel));
    const okRoot = file.startsWith(path.join(ROOT, 'src')) || file.startsWith(path.join(ROOT, 'examples'));
    if (!okRoot || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
    fs.createReadStream(file).pipe(res);
  }

  const httpServer = http.createServer(async (req, res) => {
    try {
      if (!allowedHost(req.headers.host) || !allowedOrigin(req.headers.origin)) return json(res, 403, { error: 'forbidden host or origin' });
      const url = new URL(req.url, 'http://local');
      if (url.pathname === '/healthz') return json(res, 200, { ok: true, tvConnected: bridge.connected });
      if (url.pathname === '/mcp') { if (!authorized(req)) return json(res, 401, { error: 'unauthorized' }); return await handleMcp(req, res); }
      if (url.pathname === '/api/command' && req.method === 'POST') {
        if (!authorized(req)) return json(res, 401, { error: 'unauthorized' });
        const b = await readBody(req).catch((e) => ({ __err: e }));
        if (b?.__err || typeof b?.utterance !== 'string') return json(res, 400, { error: 'send {"utterance": "..."}' });
        return json(res, 200, await voice.handle(b.utterance));
      }
      // The TV bridge and the UI are for the local machine. Requests that arrive through a tunnel/reverse proxy
      // (forwarding headers present) may only reach /mcp, /api/command and /healthz unless ONETV_EXPOSE_LOCAL=1.
      const viaProxy = ['x-forwarded-for', 'x-forwarded-host', 'cf-connecting-ip', 'forwarded'].some((h) => req.headers[h]);
      if (viaProxy && process.env.ONETV_EXPOSE_LOCAL !== '1') return json(res, 403, { error: 'this route is local-only; only /mcp and /api/command are reachable through a tunnel' });
      if (url.pathname.startsWith('/tv/')) return await handleTv(req, res, url);
      return serveStatic(req, res, url);
    } catch (e) {
      if (!res.headersSent) json(res, 500, { error: 'internal error' });
      console.error('[one-tv] request failed:', e?.message);
    }
  });

  return { httpServer, bridge, nlu, voice };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8787); const host = process.env.HOST || '127.0.0.1';
  const { httpServer } = createApp();
  httpServer.listen(port, host, () => {
    console.log(`ONE TV  http://${host}:${port}        (TV UI)`);
    console.log(`MCP     http://${host}:${port}/mcp   (Streamable HTTP, MCP 2025-11-25${process.env.ONETV_TOKEN ? ', bearer token required' : ''})`);
    if (host !== '127.0.0.1' && host !== 'localhost') console.warn('WARNING: listening beyond localhost. Set ONETV_TOKEN and put TLS in front of this.');
  });
}
