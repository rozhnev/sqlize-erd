import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalize } from '../src/schema.js';
import { layout } from '../src/layout.js';
import { exportSVG, checkColors, exportCSS } from '../src/export.js';
import { modelBounds } from '../src/render.js';

const load = (f) => normalize(JSON.parse(readFileSync(new URL(`../fixtures/${f}.json`, import.meta.url), 'utf8')));

test('exported SVG is self-contained: resolved colours, no CSS variables', async () => {
  const svg = exportSVG(await layout(load('mysql80_sakila')), { colors: { card: '#123456', accent: 'rgb(1, 2, 3)' } });
  assert.ok(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(!svg.includes('var(--'));
  assert.ok(svg.includes('.erd-card{fill:#123456}'));
  assert.ok(svg.includes('.erd-mark-pk{fill:rgb(1, 2, 3)}'));
  assert.match(svg, /<rect class="erd-paper"[^>]* fill="#ffffff"\/>/);
});

test('background: transparent drops the paper rect; a colour is checked', async () => {
  const m = await layout(load('duckdb_data'));
  assert.ok(!exportSVG(m, { background: 'transparent' }).includes('erd-paper'));
  assert.match(exportSVG(m, { background: '#000' }), /class="erd-paper"[^>]* fill="#000"/);
  assert.match(exportSVG(m, { background: '"/><script>' }), /class="erd-paper"[^>]* fill="#ffffff"/);
});

test('unsafe colour values fall back to defaults', () => {
  const c = checkColors({ card: 'red;}</style><script>alert(1)</script>', text: 'url(x)', edge: ' #abc ' });
  assert.equal(c.card, '#ffffff');
  assert.equal(c.text, '#1f2328');
  assert.equal(c.edge, '#abc');
  assert.ok(!exportCSS(c).includes('<'));
});

test('viewBox covers tables dragged to negative coordinates', async () => {
  const m = await layout(load('weird-names'));
  m.tables[0].x = -500; m.tables[0].y = -300;
  const b = modelBounds(m);
  assert.equal(b.x, -500);
  const svg = exportSVG(m, { margin: 10 });
  const [vx, vy, w, h] = /viewBox="([^"]+)"/.exec(svg)[1].split(' ').map(Number);
  assert.equal(vx, -510); assert.equal(vy, -310);
  assert.ok(w >= b.w + 20 && h >= b.h + 20);
});

test('names stay escaped in the export', async () => {
  const svg = exportSVG(await layout(load('weird-names')));
  assert.ok(!svg.includes('<script>'));
  assert.equal(svg.match(/<text\b/g).length, svg.match(/<\/text>/g).length);
});
