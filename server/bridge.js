// TV bridge: connects the MCP server / voice layer to the running ONE TV UI.
//   GET  /tv/events   SSE stream of commands for the TV            (TV <- server)
//   POST /tv/state    TV pushes its latest state snapshot          (TV -> server)
//   POST /tv/result   TV reports the results of a command          (TV -> server)
// Single TV (the most recently connected one), local use only.

export function createBridge({ timeoutMs = 8000 } = {}) {
  let sse = null;            // active SSE response
  let state = null;          // last snapshot from the TV
  let seq = 0;
  const pending = new Map(); // id -> {resolve, timer}

  const send = (event, data) => sse?.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  return {
    get connected() { return Boolean(sse); },
    get state() { return state; },

    attach(req, res) {
      if (sse) { try { sse.end(); } catch { /* replaced by a newer TV */ } }
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive' });
      res.write('retry: 2000\n\n');
      sse = res;
      send('hello', { server: 'one-tv-bridge', version: 1 });
      const ka = setInterval(() => res.write(': keepalive\n\n'), 15000);
      req.on('close', () => { clearInterval(ka); if (sse === res) { sse = null; } });
    },

    setState(s) { state = s; },

    resolve(id, payload) {
      const p = pending.get(id);
      if (!p) return false;
      clearTimeout(p.timer); pending.delete(id); p.resolve(payload); return true;
    },

    // Send actions to the TV and wait for its results. Never throws.
    execute(actions, meta = {}) {
      if (!sse) {
        return Promise.resolve(actions.map((a) => ({ id: `offline_${++seq}`, type: a.type, params: a.params, status: 'error', code: 'TV_OFFLINE', message: 'ONE TV isn\'t connected. Open the TV app and try again.', speech: 'ONE TV isn\'t connected right now.', changed: false, details: {}, source: 'voice' })));
      }
      const id = `cmd_${Date.now().toString(36)}_${++seq}`;
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          resolve(actions.map((a) => ({ id: `timeout_${id}`, type: a.type, params: a.params, status: 'error', code: 'TV_TIMEOUT', message: 'The TV didn\'t respond in time.', speech: 'The TV didn\'t respond in time.', changed: false, details: {}, source: 'voice' })));
        }, timeoutMs);
        pending.set(id, { resolve: (p) => resolve(p.results), timer });
        send('command', { id, actions, ...meta });
      });
    },
  };
}
