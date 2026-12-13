// Normalized schema -> ELK graph -> positioned model (plain data, no DOM).
// Each column row gets a WEST and an EAST port, so arrows start and end at the column.
// Edges run from the referenced (parent) column to the referencing (child) column, which
// puts parents to the left with direction RIGHT.
import ELK from 'elkjs/lib/elk.bundled.js';
import { createMeasure } from './measure.js';

export const METRICS = {
  fontSize: 13,
  headerHeight: 30,
  rowHeight: 22,
  padX: 10,
  badgeWidth: 24,   // room for the PK / FK mark
  typeGap: 16,      // between column name and type
  minWidth: 120,
};

/**
 * @typedef {{name: string, type: string, pk: boolean, fk: boolean, y: number}} Row
 * @typedef {{name: string, x: number, y: number, w: number, h: number, rows: Row[]}} TableBox
 * @typedef {{fk: number, from: {table: number, column: number}, to: {table: number, column: number},
 *            points: {x: number, y: number}[]}} EdgePath
 * @typedef {{tables: TableBox[], edges: EdgePath[], width: number, height: number}} Model
 */

let elk;

/**
 * @param {import('./schema.js').Schema} schema normalized schema
 * @param {{direction?: string, showTypes?: boolean, measure?: Function}} [opts]
 * @returns {Promise<Model>}
 */
export async function layout(schema, opts = {}) {
  const m = METRICS;
  const measure = opts.measure || createMeasure();
  const showTypes = opts.showTypes !== false;
  const index = new Map(schema.tables.map((t, i) => [t.name, i]));
  const fkCols = new Set();
  for (const k of schema.foreign_keys) for (const c of k.columns) fkCols.add(`${index.get(k.table)}|${c}`);

  const boxes = schema.tables.map((t, ti) => {
    let w = measure(t.name, m.fontSize, true) + 2 * m.padX;
    const rows = t.columns.map((c, ci) => {
      const nameW = measure(c.name, m.fontSize);
      const typeW = showTypes && c.type ? m.typeGap + measure(c.type, m.fontSize - 1) : 0;
      w = Math.max(w, m.padX + m.badgeWidth + nameW + typeW + m.padX);
      return { name: c.name, type: showTypes ? c.type : '', pk: c.pk, fk: fkCols.has(`${ti}|${c.name}`), y: m.headerHeight + ci * m.rowHeight };
    });
    w = Math.ceil(Math.max(w, m.minWidth));
    return { name: t.name, x: 0, y: 0, w, h: m.headerHeight + rows.length * m.rowHeight, rows };
  });

  const colIndex = schema.tables.map((t) => new Map(t.columns.map((c, i) => [c.name, i])));
  const edges = schema.foreign_keys.map((k, i) => {
    const child = index.get(k.table), parent = index.get(k.ref_table);
    // Composite keys: one arrow, between the first column pair.
    return { fk: i, from: { table: parent, column: colIndex[parent].get(k.ref_columns[0]) },
      to: { table: child, column: colIndex[child].get(k.columns[0]) } };
  });

  const portId = (t, c, side) => `t${t}c${c}${side}`;
  const graph = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': opts.direction || 'RIGHT',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.layered.spacing.nodeNodeBetweenLayers': '70',
      'elk.spacing.nodeNode': '40',
      'elk.spacing.edgeNode': '20',
      'elk.spacing.edgeEdge': '10',
      'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
      'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
      'elk.separateConnectedComponents': 'true',
      'elk.spacing.componentComponent': '60',
      'elk.aspectRatio': '1.6',
    },
    children: boxes.map((b, ti) => ({
      id: `t${ti}`,
      width: b.w,
      height: b.h,
      layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
      ports: b.rows.flatMap((r, ci) => {
        const y = r.y + m.rowHeight / 2;
        return [
          { id: portId(ti, ci, 'w'), x: -1, y, width: 1, height: 1, layoutOptions: { 'elk.port.side': 'WEST' } },
          { id: portId(ti, ci, 'e'), x: b.w, y, width: 1, height: 1, layoutOptions: { 'elk.port.side': 'EAST' } },
        ];
      }),
    })),
    edges: edges.map((e, i) => ({
      id: `e${i}`,
      sources: [portId(e.from.table, e.from.column, 'e')],
      targets: [portId(e.to.table, e.to.column, 'w')],
    })),
  };

  elk ||= new ELK();
  const out = await elk.layout(graph);

  const pos = new Map(out.children.map((n) => [n.id, n]));
  boxes.forEach((b, ti) => { const n = pos.get(`t${ti}`); b.x = n.x; b.y = n.y; });
  const outEdges = new Map((out.edges || []).map((e) => [e.id, e]));
  /** @type {EdgePath[]} */
  const paths = edges.map((e, i) => {
    const s = outEdges.get(`e${i}`)?.sections?.[0];
    const points = s ? [s.startPoint, ...(s.bendPoints || []), s.endPoint].map((p) => ({ x: p.x, y: p.y })) : [];
    return { ...e, points };
  });

  return { tables: boxes, edges: paths, width: Math.ceil(out.width || 0), height: Math.ceil(out.height || 0) };
}
