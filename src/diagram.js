// SchemaDiagram: the browser-facing class.
import { normalize } from './schema.js';
import { layout } from './layout.js';
import { renderSVG } from './render.js';
import { attachInteraction } from './interact.js';
import { exportSVG, readColors, svgToPNG, saveFile } from './export.js';

let instances = 0;

export class SchemaDiagram {
  /**
   * @param {HTMLElement} container element with a size (the diagram fills it)
   * @param {unknown} schema getSchema() or v1 shape, object or JSON string
   * @param {{theme?: 'light'|'dark'|'auto', direction?: string, showTypes?: boolean, title?: string,
   *          controls?: boolean, onTableClick?: (name: string|null) => void}} [options]
   */
  constructor(container, schema, options = {}) {
    if (!container || !container.ownerDocument) throw new TypeError('SchemaDiagram: container must be a DOM element');
    this.container = container;
    this.options = { theme: 'auto', controls: true, ...options };
    this.id = `erd${++instances}`;
    container.classList.add('sqlize-erd');
    if (!container.hasAttribute('tabindex')) container.tabIndex = 0;
    this.setTheme(this.options.theme);
    /** @type {string[]} */
    this.warnings = [];
    this.ready = this.setSchema(schema);
  }

  /** @param {'light'|'dark'|'auto'} theme */
  setTheme(theme) {
    this.options.theme = theme;
    const dark = theme === 'dark' || (theme === 'auto' && globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches);
    this.container.dataset.theme = dark ? 'dark' : 'light';
  }

  /** Re-validates, re-lays out and redraws. Resolves when drawn. */
  async setSchema(schema) {
    const s = normalize(schema);
    const token = (this._token = {});
    const model = await layout(s, this.options);
    if (token !== this._token || this._destroyed) return this; // a newer call won
    this.schema = s;
    this.warnings = s.warnings;
    this.model = model;
    this._ui?.abort();
    this.container.innerHTML = renderSVG(model, { title: this.options.title, idPrefix: this.id });
    this.svg = this.container.querySelector('svg');
    // Interactive mode: the SVG fills the container; the view is a transform on .erd-viewport.
    this.svg.removeAttribute('viewBox');
    this.svg.setAttribute('width', '100%');
    this.svg.setAttribute('height', '100%');
    if (this.options.controls) this.container.append(this._controls());
    this._ui = attachInteraction(this);
    this._ui.fit();
    this.container.dispatchEvent(new CustomEvent('erd:ready', { detail: { warnings: this.warnings } }));
    return this;
  }

  _controls() {
    const doc = this.container.ownerDocument;
    const bar = doc.createElement('div');
    bar.className = 'erd-controls';
    const btn = (label, title, fn) => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.title = title;
      b.setAttribute('aria-label', title);
      b.addEventListener('click', fn);
      bar.append(b);
    };
    btn('+', 'Zoom in (+)', () => this.zoomBy(1.25));
    btn('−', 'Zoom out (-)', () => this.zoomBy(0.8));
    btn('⤢', 'Fit to screen (0)', () => this.fit());
    return bar;
  }

  fit() { this._ui?.fit(); }
  /** @param {number} k zoom factor, 1 = 100% */
  zoomTo(k) { this._ui?.zoomTo(k); }
  zoomBy(f) { this._ui?.zoomBy(f); }
  /** Centres a table and highlights it. @returns {boolean} false when there is no such table */
  focusTable(name) { return this._ui ? this._ui.focusTable(name) : false; }
  /** Highlights a table and its relations; null clears. */
  select(name) { this._ui?.select(name); }
  /** @returns {{k: number, x: number, y: number}} */
  getView() { return this._ui ? this._ui.getView() : { k: 1, x: 0, y: 0 }; }
  setView(v) { this._ui?.setView(v); }

  /**
   * Self-contained SVG of the current diagram (dragged positions kept, highlight not included).
   * @param {{background?: 'transparent'|'theme'|string, margin?: number}} [opts]
   * @returns {string}
   */
  toSVG(opts = {}) {
    if (!this.model) throw new Error('sqlize-erd: not drawn yet, await diagram.ready');
    return exportSVG(this.model, { colors: readColors(this.container), title: this.options.title, ...opts });
  }

  /**
   * PNG of the current diagram. scale 2 = twice the 100% size (reduced for very big diagrams).
   * @param {{scale?: number, background?: 'transparent'|'theme'|string, margin?: number}} [opts]
   * @returns {Promise<Blob>}
   */
  toPNG(opts = {}) {
    return svgToPNG(this.toSVG(opts), opts);
  }

  /**
   * Saves the diagram as a file.
   * @param {'svg'|'png'} format
   * @param {string} [filename] default "diagram.svg" / "diagram.png"
   * @param {object} [opts] same as toSVG / toPNG
   */
  async download(format = 'svg', filename, opts = {}) {
    const name = filename || `diagram.${format}`;
    if (format === 'png') saveFile(await this.toPNG(opts), name);
    else saveFile(this.toSVG(opts), name, 'image/svg+xml');
  }

  destroy() {
    this._destroyed = true;
    this._ui?.abort();
    this.container.innerHTML = '';
    this.container.classList.remove('sqlize-erd', 'erd-focus', 'erd-panning', 'erd-dragging');
    delete this.container.dataset.theme;
  }
}
