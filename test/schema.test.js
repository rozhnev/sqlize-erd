import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { normalize, SchemaError } from '../src/schema.js';

const fixture = (f) => JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), 'utf8'));

test('getSchema shape: tables map and one-column FK rows', () => {
  const s = normalize(fixture('mysql80_sakila.json'));
  assert.equal(s.tables.length, 16);
  assert.equal(s.foreign_keys.length, 22);
  assert.deepEqual(s.warnings, []);
  const address = s.tables.find((t) => t.name === 'address');
  assert.deepEqual(address.columns[0], { name: 'address_id', type: 'int unsigned', pk: true });
  assert.deepEqual(s.foreign_keys[0], { table: 'address', columns: ['city_id'], ref_table: 'city', ref_columns: ['city_id'] });
});

test('every fixture normalizes', () => {
  for (const f of readdirSync(new URL('../fixtures/', import.meta.url)).filter((x) => x.endsWith('.json'))) {
    const s = normalize(fixture(f));
    assert.ok(s.tables.length > 0, f);
  }
});

test('v1 shape keeps optional fields', () => {
  const s = normalize({
    tables: [
      { name: 'a', schema: 'public', comment: 'A', columns: [{ name: 'id', type: 'int', pk: true, nullable: false, unique: true, comment: 'key' }] },
      { name: 'b', columns: [{ name: 'x' }, { name: 'y' }] },
    ],
    foreign_keys: [{ name: 'fk', table: 'b', columns: ['x'], ref_table: 'a', ref_columns: ['id'] }],
  });
  assert.deepEqual(s.tables[0], { name: 'a', schema: 'public', comment: 'A', columns: [{ name: 'id', type: 'int', pk: true, nullable: false, unique: true, comment: 'key' }] });
  assert.deepEqual(s.tables[1].columns[1], { name: 'y', type: '', pk: false });
  assert.equal(s.foreign_keys[0].name, 'fk');
});

test('getSchema rows with the same constraint name become one composite key', () => {
  const s = normalize({
    tables: { p: [{ name: 'a', pk: true }, { name: 'b', pk: true }], c: [{ name: 'pa' }, { name: 'pb' }] },
    foreign_keys: [
      { name: 'fk_p', table: 'c', column: 'pa', ref_table: 'p', ref_column: 'a' },
      { name: 'fk_p', table: 'c', column: 'pb', ref_table: 'p', ref_column: 'b' },
    ],
  });
  assert.deepEqual(s.foreign_keys, [{ name: 'fk_p', table: 'c', columns: ['pa', 'pb'], ref_table: 'p', ref_columns: ['a', 'b'] }]);
});

test('exact duplicate keys are dropped', () => {
  const fk = { table: 'c', column: 'p', ref_table: 'p', ref_column: 'id' };
  const s = normalize({ tables: { p: [{ name: 'id' }], c: [{ name: 'p' }] }, foreign_keys: [fk, { ...fk }] });
  assert.equal(s.foreign_keys.length, 1);
});

test('keys to missing tables or columns become warnings', () => {
  const s = normalize({
    tables: { a: [{ name: 'id' }] },
    foreign_keys: [
      { table: 'a', column: 'id', ref_table: 'gone', ref_column: 'id' },
      { table: 'a', column: 'nope', ref_table: 'a', ref_column: 'id' },
    ],
  });
  assert.equal(s.foreign_keys.length, 0);
  assert.equal(s.warnings.length, 2);
  assert.match(s.warnings[0], /no table "gone"/);
  assert.match(s.warnings[1], /no column "a\.nope"/);
});

test('self reference is kept', () => {
  const s = normalize(fixture('weird-names.json'));
  assert.ok(s.foreign_keys.some((k) => k.table === k.ref_table));
  assert.ok(s.tables.some((t) => t.name === '<script>alert(1)</script>'));
});

test('JSON string input', () => {
  assert.equal(normalize('{"tables":{"t":[{"name":"c"}]}}').tables[0].name, 't');
  assert.throws(() => normalize('{'), /not valid JSON/);
});

test('structural errors throw SchemaError with a path', () => {
  const cases = [
    [null, /schema must be an object/],
    [{}, /^tables: must be an array or an object/],
    [{ tables: [{ columns: [] }] }, /^tables\[0\]\.name: must be a non-empty string/],
    [{ tables: { t: 'x' } }, /^tables\["t"\]\.columns: must be an array/],
    [{ tables: { t: [{ name: 'a' }, { name: 'a' }] } }, /duplicate column "a"/],
    [{ tables: [{ name: 't', columns: [] }, { name: 't', columns: [] }] }, /duplicate table "t"/],
    [{ tables: { t: [{ name: 'a', pk: 'yes' }] } }, /\.pk: must be a boolean/],
    [{ tables: { t: [] }, foreign_keys: {} }, /^foreign_keys: must be an array/],
    [{ tables: { t: [] }, foreign_keys: [{ table: 't', columns: ['a', 'b'], ref_table: 't', ref_columns: ['a'] }] }, /2 column\(s\) but 1/],
  ];
  for (const [input, re] of cases) {
    assert.throws(() => normalize(input), (e) => e instanceof SchemaError && re.test(e.message), JSON.stringify(input));
  }
});
