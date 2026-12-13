import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { VERSION } from '../src/index.js';

test('entry point loads', () => {
  assert.equal(typeof VERSION, 'string');
});

test('fixtures are valid getSchema() output', () => {
  const dir = new URL('../fixtures/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  assert.ok(files.length >= 10);
  for (const f of files) {
    const d = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    assert.equal(typeof d.tables, 'object', f);
    assert.ok(Array.isArray(d.foreign_keys), f);
    for (const [name, cols] of Object.entries(d.tables)) {
      assert.ok(Array.isArray(cols) && cols.length > 0, `${f}: ${name} has columns`);
      for (const c of cols) assert.equal(typeof c.name, 'string', `${f}: ${name}`);
    }
  }
});
