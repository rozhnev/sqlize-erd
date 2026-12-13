// Pan, zoom, fit, drag tables, highlight. Works on the SVG that SchemaDiagram renders.
// All listeners use one AbortController, so destroy() removes them in one call.
import { METRICS } from './layout.js';
import { routeEdge, pathData } from './route.js';
import { modelBounds } from './render.js';

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 4;
const FIT_MARGIN = 24;
const CLICK_SLOP = 4; // px of movement before a press becomes a drag

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * @param {import('./diagram.js').SchemaDiagram} d
 * @returns {{fit: Function, zoomBy: Function, zoomTo: Function, focusTable: Function,
 *            getView: Function, setView: Function, select: Function, abort: Function}}
 */
export function attachInteraction(d) {
  const { container, svg, model } = d;
  const ac = new AbortController();
  const on = (el, type, fn, opts = {}) => el.addEventListener(type, fn, { ...opts, signal: ac.signal });

  const viewport = svg.querySelector('.erd-viewport');
  const tableEls = [...svg.querySelectorAll('.erd-table')];
  const edgeEls = [...svg.querySelectorAll('.erd-edge')];
  const edgesOf = model.tables.map(() => []);
  model.edges.forEach((e, i) => {
    edgesOf[e.from.table].push(i);
    if (e.to.table !== e.from.table) edgesOf[e.to.table].push(i);
  });

  const view = { k: 1, x: 0, y: 0 };
  let touched = false; // user moved the view: stop auto-fitting on resize

  const apply = () => viewport.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`);
  const size = () => { const r = svg.getBoundingClientRect(); return { w: r.width, h: r.height, left: r.left, top: r.top }; };

  /** Fits everything; never enlarges past 100%. */
  function fit() {
    const { w, h } = size();
    const b = modelBounds(model);
    if (!w || !h) return;
    const k = clamp(Math.min(1, (w - 2 * FIT_MARGIN) / (b.w || 1), (h - 2 * FIT_MARGIN) / (b.h || 1)), MIN_ZOOM, MAX_ZOOM);
    view.k = k;
    view.x = (w - b.w * k) / 2 - b.x * k;
    view.y = (h - b.h * k) / 2 - b.y * k;
    apply();
    emitView();
  }

  /** Zoom to k around a point in container pixels (default: centre). */
  function zoomTo(k, cx, cy) {
    const { w, h } = size();
    cx ??= w / 2; cy ??= h / 2;
    k = clamp(k, MIN_ZOOM, MAX_ZOOM);
    view.x = cx - ((cx - view.x) / view.k) * k;
    view.y = cy - ((cy - view.y) / view.k) * k;
    view.k = k;
    apply();
    emitView();
  }
  const zoomBy = (f, cx, cy) => zoomTo(view.k * f, cx, cy);

  function panBy(dx, dy) { view.x += dx; view.y += dy; apply(); emitView(); }

  function focusTable(name) {
    const i = model.tables.findIndex((t) => t.name === name);
    if (i < 0) return false;
    const t = model.tables[i];
    const { w, h } = size();
    const k = Math.max(view.k, 0.8);
    view.k = clamp(k, MIN_ZOOM, MAX_ZOOM);
    view.x = w / 2 - (t.x + t.w / 2) * view.k;
    view.y = h / 2 - (t.y + Math.min(t.h, h / view.k - 40) / 2) * view.k;
    apply();
    select(i);
    touched = true;
    emitView();
    return true;
  }

  let viewTimer;
  function emitView() {
    clearTimeout(viewTimer);
    viewTimer = setTimeout(() => container.dispatchEvent(new CustomEvent('erd:view', { detail: { ...view } })), 50);
  }

  // ---- highlight ----
  let selected = -1, hovered = -1;
  function highlight(ti) {
    container.classList.toggle('erd-focus', ti >= 0);
    const onT = new Set(ti >= 0 ? [ti] : []);
    const onE = new Set(ti >= 0 ? edgesOf[ti] : []);
    for (const i of onE) { onT.add(model.edges[i].from.table); onT.add(model.edges[i].to.table); }
    tableEls.forEach((el, i) => { el.classList.toggle('erd-on', onT.has(i)); el.classList.toggle('erd-current', i === ti); });
    edgeEls.forEach((el) => {
      const on = onE.has(Number(el.dataset.fk));
      el.classList.toggle('erd-on', on);
      el.setAttribute('marker-start', `url(#${el.dataset.marker}${on ? '-on' : ''})`);
    });
  }
  const refresh = () => highlight(selected >= 0 ? selected : hovered);
  function select(ti) {
    selected = ti;
    refresh();
    const name = ti >= 0 ? model.tables[ti].name : null;
    container.dispatchEvent(new CustomEvent('erd:select', { detail: { table: name } }));
    d.options.onTableClick?.(name);
  }

  // ---- drag a table ----
  const rowY = (ti, ci) => model.tables[ti].y + model.tables[ti].rows[ci].y + METRICS.rowHeight / 2;
  function moveTable(ti, dx, dy) {
    const t = model.tables[ti];
    t.x += dx; t.y += dy;
    tableEls[ti].setAttribute('transform', `translate(${t.x},${t.y})`);
    for (const i of edgesOf[ti]) {
      const e = model.edges[i];
      e.points = routeEdge(model.tables[e.from.table], rowY(e.from.table, e.from.column), model.tables[e.to.table], rowY(e.to.table, e.to.column));
      edgeEls[i].setAttribute('d', pathData(e.points));
    }
  }

  // ---- pointers: pan, drag, pinch, click ----
  const pointers = new Map();
  let gesture = null; // {kind: 'pan'|'drag'|'pinch', ...}

  on(svg, 'pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    svg.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      gesture = { kind: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), k: view.k };
      return;
    }
    const tEl = e.target.closest?.('.erd-table');
    gesture = { kind: tEl ? 'drag' : 'pan', table: tEl ? Number(tEl.dataset.table) : -1,
      sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, moved: false };
    if (gesture.kind === 'drag') tEl.parentNode.appendChild(tEl); // bring to front
  }, { passive: true });

  on(svg, 'pointermove', (e) => {
    if (!gesture) {
      const tEl = e.target.closest?.('.erd-table');
      const ti = tEl ? Number(tEl.dataset.table) : -1;
      if (ti !== hovered) { hovered = ti; if (selected < 0) refresh(); }
      return;
    }
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gesture.kind === 'pinch') {
      if (pointers.size < 2) return;
      const [a, b] = [...pointers.values()];
      const s = size();
      zoomTo(gesture.k * Math.hypot(a.x - b.x, a.y - b.y) / (gesture.dist || 1), (a.x + b.x) / 2 - s.left, (a.y + b.y) / 2 - s.top);
      touched = true;
      return;
    }
    const dx = e.clientX - gesture.lx, dy = e.clientY - gesture.ly;
    gesture.lx = e.clientX; gesture.ly = e.clientY;
    if (!gesture.moved && Math.hypot(e.clientX - gesture.sx, e.clientY - gesture.sy) < CLICK_SLOP) return;
    if (!gesture.moved) { gesture.moved = true; container.classList.add(gesture.kind === 'pan' ? 'erd-panning' : 'erd-dragging'); }
    touched = true;
    if (gesture.kind === 'pan') panBy(dx, dy);
    else moveTable(gesture.table, dx / view.k, dy / view.k);
  });

  const end = (e) => {
    pointers.delete(e.pointerId);
    if (!gesture) return;
    if (gesture.kind === 'pinch') { if (pointers.size === 0) gesture = null; return; }
    if (!gesture.moved && e.type === 'pointerup') select(gesture.kind === 'drag' && gesture.table !== selected ? gesture.table : -1);
    container.classList.remove('erd-panning', 'erd-dragging');
    gesture = null;
  };
  on(svg, 'pointerup', end);
  on(svg, 'pointercancel', end);
  on(svg, 'pointerleave', () => { if (!gesture && hovered >= 0) { hovered = -1; if (selected < 0) refresh(); } });

  // Wheel: zoom around the cursor. A horizontal component without Ctrl is a trackpad
  // two-finger scroll: pan instead. Pinch on a trackpad arrives as Ctrl+wheel: zoom.
  on(svg, 'wheel', (e) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const dx = e.deltaX * unit, dy = e.deltaY * unit;
    const s = size();
    if (!e.ctrlKey && e.deltaMode === 0 && Math.abs(dx) > 0) panBy(-dx, -dy);
    else zoomBy(Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - s.left, e.clientY - s.top);
    touched = true;
  }, { passive: false });

  on(svg, 'dblclick', (e) => {
    if (e.target.closest?.('.erd-table')) return;
    const s = size();
    zoomBy(e.shiftKey ? 1 / 1.6 : 1.6, e.clientX - s.left, e.clientY - s.top);
    touched = true;
  });

  // Keyboard on the focused container
  on(container, 'keydown', (e) => {
    if (e.target !== container || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = 60;
    const keys = {
      '+': () => zoomBy(1.25), '=': () => zoomBy(1.25), '-': () => zoomBy(0.8), '_': () => zoomBy(0.8),
      '0': () => { fit(); touched = false; }, Escape: () => select(-1),
      ArrowLeft: () => panBy(step, 0), ArrowRight: () => panBy(-step, 0), ArrowUp: () => panBy(0, step), ArrowDown: () => panBy(0, -step),
    };
    const fn = keys[e.key];
    if (!fn) return;
    e.preventDefault();
    fn();
    if (e.key !== '0') touched = true;
  });

  // Refit on resize until the user takes over the view
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => { if (!touched) fit(); });
    ro.observe(container);
    ac.signal.addEventListener('abort', () => ro.disconnect());
  }

  return {
    fit: () => { touched = false; fit(); },
    zoomTo: (k) => { touched = true; zoomTo(k); },
    zoomBy: (f) => { touched = true; zoomBy(f); },
    focusTable,
    getView: () => ({ ...view }),
    setView: (v) => { Object.assign(view, v); view.k = clamp(view.k, MIN_ZOOM, MAX_ZOOM); touched = true; apply(); emitView(); },
    select: (name) => select(name == null ? -1 : model.tables.findIndex((t) => t.name === name)),
    abort: () => { clearTimeout(viewTimer); ac.abort(); },
  };
}
