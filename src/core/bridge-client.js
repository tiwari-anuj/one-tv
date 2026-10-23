// TV-side client for the bridge (works in browsers and Node 18+; fetch streaming, no EventSource needed).
// Receives commands from the server, executes them on the store, reports results, and keeps the
// server's view of TV state fresh.

export function connectTv({ baseUrl = '', store, onCommand, onStatus = () => {}, fetchImpl = (...a) => fetch(...a), reconnectMs = 2000 }) {
  let stopped = false; let ctrl = null; let timer = null;

  const post = (path, body) => fetchImpl(`${baseUrl}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {});
  const pushState = () => post('/tv/state', store.snapshot());
  const unsub = store.subscribe((evt) => { if (evt.type !== 'tick') { clearTimeout(timer); timer = setTimeout(pushState, 120); } });

  async function handle(event, data) {
    if (event === 'hello') { onStatus({ connected: true }); pushState(); return; }
    if (event !== 'command') return;
    const results = data.actions.map((a) => store.dispatch(a, { source: 'voice' }));
    onCommand?.(data, results);
    await post('/tv/result', { id: data.id, results, state: undefined });
    pushState();
  }

  async function loop() {
    while (!stopped) {
      try {
        ctrl = new AbortController();
        const res = await fetchImpl(`${baseUrl}/tv/events`, { signal: ctrl.signal, headers: { accept: 'text/event-stream' } });
        if (!res.ok || !res.body) throw new Error(`bridge ${res.status}`);
        const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const block = buf.slice(0, i); buf = buf.slice(i + 2);
            let ev = 'message'; let data = '';
            for (const line of block.split('\n')) { if (line.startsWith('event:')) ev = line.slice(6).trim(); else if (line.startsWith('data:')) data += line.slice(5).trim(); }
            if (data) { try { await handle(ev, JSON.parse(data)); } catch { /* ignore malformed frame */ } }
          }
        }
      } catch { /* offline or aborted */ }
      onStatus({ connected: false });
      if (!stopped) await new Promise((r) => setTimeout(r, reconnectMs));
    }
  }
  loop();
  return { stop() { stopped = true; unsub(); ctrl?.abort(); clearTimeout(timer); } };
}
