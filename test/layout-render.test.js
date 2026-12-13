import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalize } from '../src/schema.js';
import { layout, METRICS } from '../src/layout.js';
import { renderSVG, esc } from '../src/render.js';

const load = (f) => normalize(JSON.parse(readFileSync(new URL(`../fixtures/${f}.json`, import.meta.url), 'utf8')));

test('every table is placed and every key gets a path', async () => {
  const s = load('mysql80_sakila');
  const m = await layout(s);
  assert.equal(m.tables.length, 16);
  assert.equal(m.edges.length, 22);
  for (const t of m.tables) {
    assert.ok(t.x >= 0 && t.y >= 0 && t.x + t.w <= m.width + 1 && t.y + t.h <= m.height + 1, t.name);
  }
  for (const e of m.edges) assert.ok(e.points.length >= 2, `edge ${e.fk}`);
});

test('arrows start at the parent column and end at the child column', async () => {
  const s = load('mysql80_sakila');
  const m = await layout(s);
  const fk = s.foreign_keys.findIndex((k) => k.table === 'address' && k.ref_table === 'city');
  const e = m.edges[fk];
  const parent = m.tables[e.from.table], child = m.tables[e.to.table];
  assert.equal(parent.name, 'city');
  assert.equal(child.name, 'address');
  const rowY = (t, col) => t.y + t.rows.find((r) => r.name === col).y + METRICS.rowHeight / 2;
  const [start, end] = [e.points[0], e.points.at(-1)];
  assert.ok(Math.abs(start.y - rowY(parent, 'city_id')) <= 1, 'starts at city.city_id');
  assert.ok(Math.abs(end.y - rowY(child, 'city_id')) <= 1, 'ends at address.city_id');
  assert.ok(Math.abs(start.x - (parent.x + parent.w)) <= 1, 'leaves from the east side');
  assert.ok(Math.abs(end.x - child.x) <= 1, 'enters on the west side');
});

test('rows mark PK and FK columns; showTypes:false drops types', async () => {
  const m = await layout(load('mysql80_sakila'), { showTypes: false });
  const address = m.tables.find((t) => t.name === 'address');
  assert.equal(address.rows.find((r) => r.name === 'address_id').pk, true);
  assert.equal(address.rows.find((r) => r.name === 'city_id').fk, true);
  assert.ok(address.rows.every((r) => r.type === ''));
});

test('schemas without keys and with one table lay out', async () => {
  for (const f of ['sqlite3_data', 'duckdb_data']) {
    const m = await layout(load(f));
    assert.ok(m.width > 0 && m.height > 0, f);
    assert.equal(m.edges.length, 0);
  }
});

test('names are escaped in the SVG', async () => {
  const svg = renderSVG(await layout(load('weird-names')));
  assert.ok(!svg.includes('<script>'));
  assert.ok(svg.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(svg.includes('x&lt;/text&gt;&lt;text&gt;'));
  assert.ok(svg.includes('a&quot;b &amp; c'));
  assert.ok(svg.includes('naïve_ünïcode_名前'));
  // Same number of opening and closing text tags: nothing broke out of a <text>.
  assert.equal(svg.match(/<text\b/g).length, svg.match(/<\/text>/g).length);
});

test('esc covers the five XML specials', () => {
  assert.equal(esc(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
});
