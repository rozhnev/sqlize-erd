// Positioned model -> SVG markup (a string, so it works in Node for tests and the CLI).
// Every name goes through esc(): names are data, never markup.
import { METRICS } from './layout.js';
import { FONT_FAMILY } from './measure.js';
import { pathData } from './route.js';

/** @param {unknown} s */
export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const r1 = (n) => Math.round(n * 10) / 10;
let seq = 0;

/** Box around every table and edge point (tables may have been dragged anywhere). */
export function modelBounds(model) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const t of model.tables) { x1 = Math.min(x1, t.x); y1 = Math.min(y1, t.y); x2 = Math.max(x2, t.x + t.w); y2 = Math.max(y2, t.y + t.h); }
  for (const e of model.edges) for (const p of e.points) { x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y); }
  return x1 === Infinity ? { x: 0, y: 0, w: 0, h: 0 } : { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** Header shape: rounded top corners only. */
function headerPath(x, y, w, h, r) {
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/**
 * @param {import('./layout.js').Model} model
 * @param {{margin?: number, title?: string, idPrefix?: string, style?: string, background?: string}} [opts]
 *   idPrefix keeps marker ids unique when a page has several diagrams; style is CSS put in a
 *   <style> element (export); background is a colour for a full-size rect behind everything.
 * @returns {string} an <svg> element as markup
 */
export function renderSVG(model, opts = {}) {
  const m = METRICS;
  const pad = opts.margin ?? 20;
  const b = modelBounds(model);
  const W = Math.ceil(b.w + 2 * pad), H = Math.ceil(b.h + 2 * pad);
  const vx = r1(b.x - pad), vy = r1(b.y - pad);
  const id = opts.idPrefix || `erd${++seq}`;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" class="erd-svg" viewBox="${vx} ${vy} ${W} ${H}" width="${W}" height="${H}" font-family="${esc(FONT_FAMILY)}" font-size="${m.fontSize}" role="img">`);
  out.push(`<title>${esc(opts.title || 'Database diagram')}</title>`);
  // The caller builds style from checked colour values only (export.js): no '<' or '&' inside
  if (opts.style) out.push(`<style>${opts.style}</style>`);
  if (opts.background) out.push(`<rect class="erd-paper" x="${vx}" y="${vy}" width="${W}" height="${H}" fill="${esc(opts.background)}"/>`);
  const marker = (mid, cls) => `<marker id="${mid}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0,0L10,5L0,10z" class="${cls}"/></marker>`;
  out.push(`<defs>${marker(`${id}-arrow`, 'erd-arrowhead')}${marker(`${id}-arrow-on`, 'erd-arrowhead erd-arrowhead-on')}</defs>`);
  out.push('<g class="erd-viewport">');

  out.push('<g class="erd-edges">');
  for (const e of model.edges) {
    if (e.points.length < 2) continue;
    // Arrow points at the referenced (parent) column: the path's start.
    out.push(`<path class="erd-edge" data-fk="${e.fk}" data-from="${e.from.table}" data-to="${e.to.table}" d="${pathData(e.points)}" marker-start="url(#${id}-arrow)" data-marker="${id}-arrow"/>`);
  }
  out.push('</g>');

  out.push('<g class="erd-tables">');
  model.tables.forEach((t, ti) => {
    out.push(`<g class="erd-table" data-table="${ti}" transform="translate(${r1(t.x)},${r1(t.y)})">`);
    out.push(`<title>${esc(t.name)}</title>`);
    out.push(`<rect class="erd-card" width="${t.w}" height="${t.h}" rx="6"/>`);
    out.push(`<path class="erd-header" d="${headerPath(0, 0, t.w, m.headerHeight, 6)}"/>`);
    out.push(`<text class="erd-table-name" x="${m.padX}" y="${m.headerHeight / 2}" dominant-baseline="central" font-weight="bold">${esc(t.name)}</text>`);
    t.rows.forEach((r, ci) => {
      const cy = r.y + m.rowHeight / 2;
      if (ci) out.push(`<line class="erd-sep" x1="0" x2="${t.w}" y1="${r.y}" y2="${r.y}"/>`);
      const mark = r.pk ? 'PK' : r.fk ? 'FK' : '';
      if (mark) out.push(`<text class="erd-mark erd-mark-${mark.toLowerCase()}" x="${m.padX}" y="${cy}" dominant-baseline="central" font-size="9" font-weight="bold">${mark}</text>`);
      out.push(`<text class="erd-col${r.pk ? ' erd-col-pk' : ''}" x="${m.padX + m.badgeWidth}" y="${cy}" dominant-baseline="central">${esc(r.name)}</text>`);
      if (r.type) out.push(`<text class="erd-type" x="${t.w - m.padX}" y="${cy}" dominant-baseline="central" text-anchor="end" font-size="${m.fontSize - 1}">${esc(r.type)}</text>`);
    });
    // Outline last, so the header fill cannot cover it (same border all around the card)
    out.push(`<rect class="erd-outline" width="${t.w}" height="${t.h}" rx="6" fill="none"/>`);
    out.push('</g>');
  });
  out.push('</g></g></svg>');
  return out.join('');
}
