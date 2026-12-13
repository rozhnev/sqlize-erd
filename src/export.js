// Export: a self-contained SVG (theme colours resolved into a <style> element, no CSS variables,
// no page stylesheet needed) and a PNG drawn from that SVG on a canvas.
import { renderSVG } from './render.js';

/** Theme variables used by the drawing, with light-theme fallbacks. */
export const THEME_VARS = {
  paper: ['--erd-paper', '#ffffff'],
  card: ['--erd-card', '#ffffff'],
  cardBorder: ['--erd-card-border', '#d0d7de'],
  header: ['--erd-header', '#eef1f5'],
  headerText: ['--erd-header-text', '#1f2328'],
  text: ['--erd-text', '#1f2328'],
  muted: ['--erd-muted', '#6e7781'],
  edge: ['--erd-edge', '#8c959f'],
  accent: ['--erd-accent', '#0069e6'],
};

// Colour values go into a <style> element, so only plain colour syntax is accepted.
const SAFE_COLOR = /^(#[0-9a-f]{3,8}|[a-z]+|(rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|color)\([0-9a-z.,%/\s+-]+\))$/i;

/** @param {Record<string, string>} [given] @returns {Record<string, string>} */
export function checkColors(given = {}) {
  const out = {};
  for (const [key, [, fallback]] of Object.entries(THEME_VARS)) {
    const v = String(given[key] ?? '').trim();
    out[key] = SAFE_COLOR.test(v) ? v : fallback;
  }
  return out;
}

/** Reads the resolved theme colours from the diagram container. */
export function readColors(container) {
  const cs = getComputedStyle(container);
  const out = {};
  for (const [key, [name]] of Object.entries(THEME_VARS)) out[key] = cs.getPropertyValue(name).trim();
  return checkColors(out);
}

/** CSS for an exported SVG: the theme.css rules with colours filled in. */
export function exportCSS(c) {
  return [
    `.erd-card{fill:${c.card}}`,
    `.erd-outline{fill:none;stroke:${c.cardBorder}}`,
    `.erd-header{fill:${c.header}}`,
    `.erd-table-name{fill:${c.headerText}}`,
    `.erd-sep{stroke:${c.cardBorder};stroke-opacity:.5}`,
    `.erd-col{fill:${c.text}}`,
    '.erd-col-pk{font-weight:bold}',
    `.erd-type{fill:${c.muted}}`,
    `.erd-mark-pk{fill:${c.accent}}`,
    `.erd-mark-fk{fill:${c.muted}}`,
    `.erd-edge{fill:none;stroke:${c.edge};stroke-width:1.3}`,
    `.erd-arrowhead{fill:${c.edge}}`,
  ].join('');
}

/**
 * Self-contained SVG markup for a positioned model. Works in Node (pass colours) and the browser.
 * @param {import('./layout.js').Model} model
 * @param {{colors?: Record<string, string>, background?: 'transparent'|'theme'|string, margin?: number,
 *          title?: string}} [opts] background: 'theme' (default) uses the paper colour
 * @returns {string}
 */
export function exportSVG(model, opts = {}) {
  const c = checkColors(opts.colors);
  const bg = opts.background ?? 'theme';
  const background = bg === 'transparent' ? undefined : bg === 'theme' ? c.paper : checkColors({ paper: bg }).paper;
  const svg = renderSVG(model, { margin: opts.margin ?? 24, title: opts.title, idPrefix: 'erd-export', style: exportCSS(c), background });
  return `<?xml version="1.0" encoding="UTF-8"?>\n${svg}\n`;
}

/** Biggest canvas side browsers reliably allow. */
export const MAX_CANVAS = 16384;
const MAX_AREA = 120e6; // pixels

/**
 * PNG from SVG markup (browser only).
 * @param {string} svg markup from exportSVG
 * @param {{scale?: number}} [opts]
 * @returns {Promise<Blob>}
 */
export async function svgToPNG(svg, opts = {}) {
  const w = Number(/\swidth="([\d.]+)"/.exec(svg)?.[1]) || 1;
  const h = Number(/\sheight="([\d.]+)"/.exec(svg)?.[1]) || 1;
  let scale = opts.scale ?? 2;
  scale = Math.min(scale, MAX_CANVAS / w, MAX_CANVAS / h, Math.sqrt(MAX_AREA / (w * h)));
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('sqlize-erd: the browser could not render the SVG for PNG export'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('sqlize-erd: PNG encoding failed'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Saves a Blob or string as a file (browser only). */
export function saveFile(data, filename, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
