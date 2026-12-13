// Input schema -> one internal model. Accepts two shapes:
//  1. sqlize getSchema(): { tables: { name: [ {name, type, pk} ] },
//                           foreign_keys: [ {table, column, ref_table, ref_column, name?} ] }
//  2. v1:                 { tables: [ {name, schema?, comment?, columns: [...]} ],
//                           foreign_keys: [ {name?, table, columns: [], ref_table, ref_columns: []} ] }
// Structural problems throw SchemaError (with a path). Foreign keys that point at a missing
// table or column are dropped and reported in `warnings`, so one bad row never blocks the diagram.

export class SchemaError extends Error {
  /** @param {string} path @param {string} message */
  constructor(path, message) {
    super(path ? `${path}: ${message}` : message);
    this.name = 'SchemaError';
    this.path = path;
  }
}

/**
 * @typedef {{name: string, type: string, pk: boolean, nullable?: boolean, unique?: boolean, comment?: string}} Column
 * @typedef {{name: string, schema?: string, comment?: string, columns: Column[]}} Table
 * @typedef {{name?: string, table: string, columns: string[], ref_table: string, ref_columns: string[]}} ForeignKey
 * @typedef {{tables: Table[], foreign_keys: ForeignKey[], warnings: string[]}} Schema
 */

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** @param {unknown} v @param {string} path */
function str(v, path) {
  if (typeof v === 'number') return String(v);
  if (typeof v !== 'string' || v === '') throw new SchemaError(path, 'must be a non-empty string');
  return v;
}

/** @param {unknown} v @param {string} path */
function optStr(v, path) {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string') throw new SchemaError(path, 'must be a string');
  return v;
}

/** @param {unknown} v @param {string} path */
function optBool(v, path) {
  if (v === undefined || v === null) return undefined;
  if (typeof v === 'boolean') return v;
  if (v === 0 || v === 1) return v === 1;
  throw new SchemaError(path, 'must be a boolean');
}

/** @param {unknown} c @param {string} path @returns {Column} */
function normColumn(c, path) {
  if (!isObj(c)) throw new SchemaError(path, 'must be an object');
  /** @type {Column} */
  const col = {
    name: str(c.name, `${path}.name`),
    type: optStr(c.type, `${path}.type`) ?? '',
    pk: optBool(c.pk, `${path}.pk`) ?? false,
  };
  const nullable = optBool(c.nullable, `${path}.nullable`);
  const unique = optBool(c.unique, `${path}.unique`);
  const comment = optStr(c.comment, `${path}.comment`);
  if (nullable !== undefined) col.nullable = nullable;
  if (unique !== undefined) col.unique = unique;
  if (comment !== undefined) col.comment = comment;
  return col;
}

/** @param {string} name @param {unknown} cols @param {string} path @param {object} [extra] @returns {Table} */
function normTable(name, cols, path, extra = {}) {
  if (!Array.isArray(cols)) throw new SchemaError(`${path}.columns`, 'must be an array');
  const columns = cols.map((c, i) => normColumn(c, `${path}.columns[${i}]`));
  const seen = new Set();
  for (const [i, c] of columns.entries()) {
    if (seen.has(c.name)) throw new SchemaError(`${path}.columns[${i}].name`, `duplicate column "${c.name}"`);
    seen.add(c.name);
  }
  return { name, ...extra, columns };
}

/** @param {unknown} tables @returns {Table[]} */
function normTables(tables) {
  let list;
  if (Array.isArray(tables)) {
    list = tables.map((t, i) => {
      const path = `tables[${i}]`;
      if (!isObj(t)) throw new SchemaError(path, 'must be an object');
      const extra = {};
      const schema = optStr(t.schema, `${path}.schema`);
      const comment = optStr(t.comment, `${path}.comment`);
      if (schema !== undefined) extra.schema = schema;
      if (comment !== undefined) extra.comment = comment;
      return normTable(str(t.name, `${path}.name`), t.columns, path, extra);
    });
  } else if (isObj(tables)) {
    list = Object.entries(tables).map(([name, cols]) => normTable(name, cols, `tables[${JSON.stringify(name)}]`));
  } else {
    throw new SchemaError('tables', 'must be an array or an object');
  }
  const seen = new Set();
  for (const [i, t] of list.entries()) {
    if (seen.has(t.name)) throw new SchemaError(`tables[${i}].name`, `duplicate table "${t.name}"`);
    seen.add(t.name);
  }
  return list;
}

/** @param {unknown} v @param {string} path @returns {string[]} */
function strList(v, path) {
  const a = Array.isArray(v) ? v : [v];
  if (a.length === 0) throw new SchemaError(path, 'must not be empty');
  return a.map((x, i) => str(x, Array.isArray(v) ? `${path}[${i}]` : path));
}

/** @param {unknown} fks @param {Table[]} tables @param {string[]} warnings @returns {ForeignKey[]} */
function normForeignKeys(fks, tables, warnings) {
  if (fks === undefined || fks === null) return [];
  if (!Array.isArray(fks)) throw new SchemaError('foreign_keys', 'must be an array');

  // Rows -> keys. getSchema rows (one column each) that share a constraint name are one composite key.
  /** @type {ForeignKey[]} */
  const keys = [];
  /** @type {Map<string, ForeignKey>} */
  const byName = new Map();
  for (const [i, fk] of fks.entries()) {
    const path = `foreign_keys[${i}]`;
    if (!isObj(fk)) throw new SchemaError(path, 'must be an object');
    const name = optStr(fk.name, `${path}.name`);
    const table = str(fk.table, `${path}.table`);
    const ref_table = str(fk.ref_table, `${path}.ref_table`);
    const columns = strList(fk.columns ?? fk.column, `${path}.${'columns' in fk ? 'columns' : 'column'}`);
    const ref_columns = strList(fk.ref_columns ?? fk.ref_column, `${path}.${'ref_columns' in fk ? 'ref_columns' : 'ref_column'}`);
    if (columns.length !== ref_columns.length) {
      throw new SchemaError(path, `${columns.length} column(s) but ${ref_columns.length} referenced column(s)`);
    }
    const groupKey = name !== undefined ? JSON.stringify([table, name]) : null;
    const prev = groupKey && byName.get(groupKey);
    if (prev && 'column' in fk) {
      if (prev.ref_table !== ref_table) throw new SchemaError(path, `constraint "${name}" references two tables`);
      prev.columns.push(...columns);
      prev.ref_columns.push(...ref_columns);
      continue;
    }
    /** @type {ForeignKey} */
    const key = name !== undefined ? { name, table, columns, ref_table, ref_columns } : { table, columns, ref_table, ref_columns };
    keys.push(key);
    if (groupKey) byName.set(groupKey, key);
  }

  // Drop exact duplicates and keys that point at something missing.
  const cols = new Map(tables.map((t) => [t.name, new Set(t.columns.map((c) => c.name))]));
  const seen = new Set();
  return keys.filter((k) => {
    const label = `${k.table}(${k.columns.join(', ')}) -> ${k.ref_table}(${k.ref_columns.join(', ')})`;
    const id = JSON.stringify([k.table, k.columns, k.ref_table, k.ref_columns]);
    if (seen.has(id)) return false;
    seen.add(id);
    for (const [t, list] of [[k.table, k.columns], [k.ref_table, k.ref_columns]]) {
      const have = cols.get(t);
      if (!have) { warnings.push(`foreign key ${label}: no table "${t}"`); return false; }
      const missing = list.find((c) => !have.has(c));
      if (missing !== undefined) { warnings.push(`foreign key ${label}: no column "${t}.${missing}"`); return false; }
    }
    return true;
  });
}

/**
 * Validates and converts an input schema (getSchema or v1 shape) to the internal model.
 * @param {unknown} input
 * @returns {Schema}
 */
export function normalize(input) {
  if (typeof input === 'string') {
    try { input = JSON.parse(input); } catch (e) { throw new SchemaError('', `not valid JSON: ${e.message}`); }
  }
  if (!isObj(input)) throw new SchemaError('', 'schema must be an object');
  /** @type {string[]} */
  const warnings = [];
  const tables = normTables(input.tables);
  const foreign_keys = normForeignKeys(input.foreign_keys, tables, warnings);
  return { tables, foreign_keys, warnings };
}
