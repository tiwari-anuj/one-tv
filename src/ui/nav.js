// Spatial (D-pad) navigation engine.
//
// Any element with class `.f` is focusable. Left/Right move within a visual row,
// Up/Down jump to the nearest row above/below and prefer the item that was last
// focused in that row (`[data-group]`), like a real Fire TV launcher.
// Geometry uses getBoundingClientRect(), so it keeps working while rows scroll
// or while the 1920x1080 stage is scaled to fit the viewport.

export function createNav({ root, getScale = () => 1, onFocus = () => {} }) {
  let current = null;
  const memory = new WeakMap(); // group element -> last focused element

  const visible = (el) => el.isConnected && el.offsetParent !== null && !el.closest('[inert]') && !el.disabled;
  const all = () => [...root.querySelectorAll('.f')].filter(visible);
  const rect = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2, h: r.height, w: r.width }; };
  const scopeOf = (el) => el.closest('[data-scope]');

  function activeScope() {
    // A modal-ish scope (e.g. the voice overlay) traps focus while present.
    const trap = root.querySelector('[data-trap]:not([hidden])');
    return trap ?? root;
  }

  function candidates() {
    const scope = activeScope();
    return [...scope.querySelectorAll('.f')].filter(visible);
  }

  function setFocus(el, { scroll = true, silent = false } = {}) {
    if (!el) return false;
    if (current && current !== el) current.classList.remove('is-focused');
    current = el;
    el.classList.add('is-focused');
    try { el.focus({ preventScroll: true }); } catch { /* noop */ }
    const g = el.closest('[data-group]');
    if (g) memory.set(g, el);
    if (scroll) ensureVisible(el);
    if (!silent) onFocus(el);
    return true;
  }

  function ensureVisible(el) {
    const s = getScale();
    // Horizontal: nearest .scroll-x ancestor
    const sx = el.closest('.scroll-x');
    if (sx) {
      const c = sx.getBoundingClientRect(); const r = el.getBoundingClientRect();
      const inset = Number(sx.dataset.insetLeft || 0) * s;
      const pad = 90 * s;
      let dx = 0;
      if (r.right > c.right - pad) dx = r.right - (c.right - pad);
      else if (r.left < c.left + inset + pad) dx = r.left - (c.left + inset + pad);
      if (dx) sx.scrollTo({ left: sx.scrollLeft + dx / s, behavior: 'smooth' });
    }
    // Vertical: the screen scroller
    const sy = el.closest('.scroll-y');
    if (sy) {
      if (el.dataset.scroll === 'top') { sy.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      const c = sy.getBoundingClientRect(); const r = el.getBoundingClientRect();
      const top = c.top + 150 * s; const bottom = c.bottom - 90 * s;
      let dy = 0;
      if (r.bottom > bottom) dy = r.bottom - bottom;
      else if (r.top < top) dy = r.top - top;
      if (dy) sy.scrollTo({ top: Math.max(0, sy.scrollTop + dy / s), behavior: 'smooth' });
    }
  }

  function move(dir) {
    const cur = current && visible(current) ? current : null;
    const list = candidates();
    if (!cur || !list.includes(cur)) return focusFirst();
    const a = rect(cur);
    const others = list.filter((e) => e !== cur).map((el) => ({ el, r: rect(el) }));
    let pick = null;

    if (dir === 'left' || dir === 'right') {
      const sign = dir === 'right' ? 1 : -1;
      const row = others.filter((o) => Math.abs(o.r.cy - a.cy) < Math.max(a.h, o.r.h) * 0.6 && (o.r.cx - a.cx) * sign > 2);
      if (!row.length) return false;
      pick = row.reduce((m, o) => (Math.abs(o.r.cx - a.cx) < Math.abs(m.r.cx - a.cx) ? o : m));
    } else {
      const sign = dir === 'down' ? 1 : -1;
      const fwd = others.filter((o) => (o.r.cy - a.cy) * sign > Math.min(a.h, o.r.h) * 0.5);
      if (!fwd.length) return false;
      const nearestCy = fwd.reduce((m, o) => (Math.abs(o.r.cy - a.cy) < Math.abs(m - a.cy) ? o.r.cy : m), fwd[0].r.cy);
      const rowItems = fwd.filter((o) => Math.abs(o.r.cy - nearestCy) < 48);
      const remembered = rowItems.find((o) => { const g = o.el.closest('[data-group]'); return g && memory.get(g) === o.el; });
      pick = remembered ?? rowItems.find((o) => o.el.hasAttribute('data-entry')) ?? rowItems.reduce((m, o) => (Math.abs(o.r.cx - a.cx) < Math.abs(m.r.cx - a.cx) ? o : m));
    }
    return setFocus(pick.el);
  }

  function focusFirst(container = activeScope(), preferKey = null) {
    const list = [...container.querySelectorAll('.f')].filter(visible);
    const el = (preferKey && list.find((e) => e.dataset.fkey === preferKey))
      ?? list.find((e) => e.hasAttribute('data-autofocus'))
      ?? list.find((e) => !e.closest('#topbar'))
      ?? list[0];
    return setFocus(el, { scroll: false });
  }

  function focusKey(key, opts) {
    const el = candidates().find((e) => e.dataset.fkey === key);
    return el ? setFocus(el, opts) : false;
  }

  return {
    move, setFocus, focusFirst, focusKey,
    get current() { return current; },
    clear() { current?.classList.remove('is-focused'); current = null; },
  };
}
