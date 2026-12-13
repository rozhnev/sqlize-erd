/*! sqlize-erd 0.9.0 | MIT | https://github.com/rozhnev/sqlize-erd */

// src/schema.js
var SchemaError = class extends Error {
  /** @param {string} path @param {string} message */
  constructor(path, message) {
    super(path ? `${path}: ${message}` : message);
    this.name = "SchemaError";
    this.path = path;
  }
};
var isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
function str(v, path) {
  if (typeof v === "number") return String(v);
  if (typeof v !== "string" || v === "") throw new SchemaError(path, "must be a non-empty string");
  return v;
}
function optStr(v, path) {
  if (v === void 0 || v === null || v === "") return void 0;
  if (typeof v !== "string") throw new SchemaError(path, "must be a string");
  return v;
}
function optBool(v, path) {
  if (v === void 0 || v === null) return void 0;
  if (typeof v === "boolean") return v;
  if (v === 0 || v === 1) return v === 1;
  throw new SchemaError(path, "must be a boolean");
}
function normColumn(c, path) {
  if (!isObj(c)) throw new SchemaError(path, "must be an object");
  const col = {
    name: str(c.name, `${path}.name`),
    type: optStr(c.type, `${path}.type`) ?? "",
    pk: optBool(c.pk, `${path}.pk`) ?? false
  };
  const nullable = optBool(c.nullable, `${path}.nullable`);
  const unique = optBool(c.unique, `${path}.unique`);
  const comment = optStr(c.comment, `${path}.comment`);
  if (nullable !== void 0) col.nullable = nullable;
  if (unique !== void 0) col.unique = unique;
  if (comment !== void 0) col.comment = comment;
  return col;
}
function normTable(name, cols, path, extra = {}) {
  if (!Array.isArray(cols)) throw new SchemaError(`${path}.columns`, "must be an array");
  const columns = cols.map((c, i) => normColumn(c, `${path}.columns[${i}]`));
  const seen = /* @__PURE__ */ new Set();
  for (const [i, c] of columns.entries()) {
    if (seen.has(c.name)) throw new SchemaError(`${path}.columns[${i}].name`, `duplicate column "${c.name}"`);
    seen.add(c.name);
  }
  return { name, ...extra, columns };
}
function normTables(tables) {
  let list;
  if (Array.isArray(tables)) {
    list = tables.map((t, i) => {
      const path = `tables[${i}]`;
      if (!isObj(t)) throw new SchemaError(path, "must be an object");
      const extra = {};
      const schema = optStr(t.schema, `${path}.schema`);
      const comment = optStr(t.comment, `${path}.comment`);
      if (schema !== void 0) extra.schema = schema;
      if (comment !== void 0) extra.comment = comment;
      return normTable(str(t.name, `${path}.name`), t.columns, path, extra);
    });
  } else if (isObj(tables)) {
    list = Object.entries(tables).map(([name, cols]) => normTable(name, cols, `tables[${JSON.stringify(name)}]`));
  } else {
    throw new SchemaError("tables", "must be an array or an object");
  }
  const seen = /* @__PURE__ */ new Set();
  for (const [i, t] of list.entries()) {
    if (seen.has(t.name)) throw new SchemaError(`tables[${i}].name`, `duplicate table "${t.name}"`);
    seen.add(t.name);
  }
  return list;
}
function strList(v, path) {
  const a = Array.isArray(v) ? v : [v];
  if (a.length === 0) throw new SchemaError(path, "must not be empty");
  return a.map((x, i) => str(x, Array.isArray(v) ? `${path}[${i}]` : path));
}
function normForeignKeys(fks, tables, warnings) {
  if (fks === void 0 || fks === null) return [];
  if (!Array.isArray(fks)) throw new SchemaError("foreign_keys", "must be an array");
  const keys = [];
  const byName = /* @__PURE__ */ new Map();
  for (const [i, fk] of fks.entries()) {
    const path = `foreign_keys[${i}]`;
    if (!isObj(fk)) throw new SchemaError(path, "must be an object");
    const name = optStr(fk.name, `${path}.name`);
    const table = str(fk.table, `${path}.table`);
    const ref_table = str(fk.ref_table, `${path}.ref_table`);
    const columns = strList(fk.columns ?? fk.column, `${path}.${"columns" in fk ? "columns" : "column"}`);
    const ref_columns = strList(fk.ref_columns ?? fk.ref_column, `${path}.${"ref_columns" in fk ? "ref_columns" : "ref_column"}`);
    if (columns.length !== ref_columns.length) {
      throw new SchemaError(path, `${columns.length} column(s) but ${ref_columns.length} referenced column(s)`);
    }
    const groupKey = name !== void 0 ? JSON.stringify([table, name]) : null;
    const prev = groupKey && byName.get(groupKey);
    if (prev && "column" in fk) {
      if (prev.ref_table !== ref_table) throw new SchemaError(path, `constraint "${name}" references two tables`);
      prev.columns.push(...columns);
      prev.ref_columns.push(...ref_columns);
      continue;
    }
    const key = name !== void 0 ? { name, table, columns, ref_table, ref_columns } : { table, columns, ref_table, ref_columns };
    keys.push(key);
    if (groupKey) byName.set(groupKey, key);
  }
  const cols = new Map(tables.map((t) => [t.name, new Set(t.columns.map((c) => c.name))]));
  const seen = /* @__PURE__ */ new Set();
  return keys.filter((k) => {
    const label = `${k.table}(${k.columns.join(", ")}) -> ${k.ref_table}(${k.ref_columns.join(", ")})`;
    const id = JSON.stringify([k.table, k.columns, k.ref_table, k.ref_columns]);
    if (seen.has(id)) return false;
    seen.add(id);
    for (const [t, list] of [[k.table, k.columns], [k.ref_table, k.ref_columns]]) {
      const have = cols.get(t);
      if (!have) {
        warnings.push(`foreign key ${label}: no table "${t}"`);
        return false;
      }
      const missing = list.find((c) => !have.has(c));
      if (missing !== void 0) {
        warnings.push(`foreign key ${label}: no column "${t}.${missing}"`);
        return false;
      }
    }
    return true;
  });
}
function normalize(input) {
  if (typeof input === "string") {
    try {
      input = JSON.parse(input);
    } catch (e) {
      throw new SchemaError("", `not valid JSON: ${e.message}`);
    }
  }
  if (!isObj(input)) throw new SchemaError("", "schema must be an object");
  const warnings = [];
  const tables = normTables(input.tables);
  const foreign_keys = normForeignKeys(input.foreign_keys, tables, warnings);
  return { tables, foreign_keys, warnings };
}

// src/layout.js
import ELK from "elkjs/lib/elk.bundled.js";

// src/measure.js
var FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
function createMeasure() {
  const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  const ctx = canvas && canvas.getContext ? canvas.getContext("2d") : null;
  const cache = /* @__PURE__ */ new Map();
  return (text, size, bold = false) => {
    const key = `${bold ? "b" : ""}${size}|${text}`;
    let w = cache.get(key);
    if (w === void 0) {
      if (ctx) {
        ctx.font = `${bold ? "bold " : ""}${size}px ${FONT_FAMILY}`;
        w = ctx.measureText(text).width;
      } else {
        w = estimate(text, size, bold);
      }
      cache.set(key, w);
    }
    return w;
  };
}
function estimate(text, size, bold = false) {
  let em = 0;
  for (const ch of text) {
    if (/[iljtf.,:;'|!() ]/.test(ch)) em += 0.3;
    else if (/[mwMW@]/.test(ch)) em += 0.85;
    else if (/[A-Z0-9_]/.test(ch)) em += 0.65;
    else if (ch.codePointAt(0) > 11904) em += 1;
    else em += 0.55;
  }
  return em * size * (bold ? 1.06 : 1);
}

// src/layout.js
var METRICS = {
  fontSize: 13,
  headerHeight: 30,
  rowHeight: 22,
  padX: 10,
  badgeWidth: 24,
  // room for the PK / FK mark
  typeGap: 16,
  // between column name and type
  minWidth: 120
};
var elk;
async function layout(schema, opts = {}) {
  const m = METRICS;
  const measure = opts.measure || createMeasure();
  const showTypes = opts.showTypes !== false;
  const index = new Map(schema.tables.map((t, i) => [t.name, i]));
  const fkCols = /* @__PURE__ */ new Set();
  for (const k of schema.foreign_keys) for (const c of k.columns) fkCols.add(`${index.get(k.table)}|${c}`);
  const boxes = schema.tables.map((t, ti) => {
    let w = measure(t.name, m.fontSize, true) + 2 * m.padX;
    const rows = t.columns.map((c, ci) => {
      const nameW = measure(c.name, m.fontSize);
      const typeW = showTypes && c.type ? m.typeGap + measure(c.type, m.fontSize - 1) : 0;
      w = Math.max(w, m.padX + m.badgeWidth + nameW + typeW + m.padX);
      return { name: c.name, type: showTypes ? c.type : "", pk: c.pk, fk: fkCols.has(`${ti}|${c.name}`), y: m.headerHeight + ci * m.rowHeight };
    });
    w = Math.ceil(Math.max(w, m.minWidth));
    return { name: t.name, x: 0, y: 0, w, h: m.headerHeight + rows.length * m.rowHeight, rows };
  });
  const colIndex = schema.tables.map((t) => new Map(t.columns.map((c, i) => [c.name, i])));
  const edges = schema.foreign_keys.map((k, i) => {
    const child = index.get(k.table), parent = index.get(k.ref_table);
    return {
      fk: i,
      from: { table: parent, column: colIndex[parent].get(k.ref_columns[0]) },
      to: { table: child, column: colIndex[child].get(k.columns[0]) }
    };
  });
  const portId = (t, c, side) => `t${t}c${c}${side}`;
  const graph = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": opts.direction || "RIGHT",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.layered.spacing.nodeNodeBetweenLayers": "70",
      "elk.spacing.nodeNode": "40",
      "elk.spacing.edgeNode": "20",
      "elk.spacing.edgeEdge": "10",
      "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
      "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
      "elk.separateConnectedComponents": "true",
      "elk.spacing.componentComponent": "60",
      "elk.aspectRatio": "1.6"
    },
    children: boxes.map((b, ti) => ({
      id: `t${ti}`,
      width: b.w,
      height: b.h,
      layoutOptions: { "elk.portConstraints": "FIXED_POS" },
      ports: b.rows.flatMap((r, ci) => {
        const y = r.y + m.rowHeight / 2;
        return [
          { id: portId(ti, ci, "w"), x: -1, y, width: 1, height: 1, layoutOptions: { "elk.port.side": "WEST" } },
          { id: portId(ti, ci, "e"), x: b.w, y, width: 1, height: 1, layoutOptions: { "elk.port.side": "EAST" } }
        ];
      })
    })),
    edges: edges.map((e, i) => ({
      id: `e${i}`,
      sources: [portId(e.from.table, e.from.column, "e")],
      targets: [portId(e.to.table, e.to.column, "w")]
    }))
  };
  elk || (elk = new ELK());
  const out = await elk.layout(graph);
  const pos = new Map(out.children.map((n) => [n.id, n]));
  boxes.forEach((b, ti) => {
    const n = pos.get(`t${ti}`);
    b.x = n.x;
    b.y = n.y;
  });
  const outEdges = new Map((out.edges || []).map((e) => [e.id, e]));
  const paths = edges.map((e, i) => {
    const s = outEdges.get(`e${i}`)?.sections?.[0];
    const points = s ? [s.startPoint, ...s.bendPoints || [], s.endPoint].map((p) => ({ x: p.x, y: p.y })) : [];
    return { ...e, points };
  });
  return { tables: boxes, edges: paths, width: Math.ceil(out.width || 0), height: Math.ceil(out.height || 0) };
}

// src/route.js
var GAP = 20;
function routeEdge(parent, py, child, cy) {
  const pr = parent.x + parent.w, cr = child.x + child.w;
  if (parent !== child && child.x >= pr + GAP) {
    const mx = (pr + child.x) / 2;
    return [{ x: pr, y: py }, { x: mx, y: py }, { x: mx, y: cy }, { x: child.x, y: cy }];
  }
  if (parent !== child && cr + GAP <= parent.x) {
    const mx = (cr + parent.x) / 2;
    return [{ x: parent.x, y: py }, { x: mx, y: py }, { x: mx, y: cy }, { x: cr, y: cy }];
  }
  const ox = Math.max(pr, cr) + GAP;
  return [{ x: pr, y: py }, { x: ox, y: py }, { x: ox, y: cy }, { x: cr, y: cy }];
}
function pathData(points) {
  return points.map((p, i) => `${i ? "L" : "M"}${Math.round(p.x * 10) / 10},${Math.round(p.y * 10) / 10}`).join("");
}

// src/render.js
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
var r1 = (n) => Math.round(n * 10) / 10;
var seq = 0;
function modelBounds(model) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const t of model.tables) {
    x1 = Math.min(x1, t.x);
    y1 = Math.min(y1, t.y);
    x2 = Math.max(x2, t.x + t.w);
    y2 = Math.max(y2, t.y + t.h);
  }
  for (const e of model.edges) for (const p of e.points) {
    x1 = Math.min(x1, p.x);
    y1 = Math.min(y1, p.y);
    x2 = Math.max(x2, p.x);
    y2 = Math.max(y2, p.y);
  }
  return x1 === Infinity ? { x: 0, y: 0, w: 0, h: 0 } : { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}
function headerPath(x, y, w, h, r) {
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
function renderSVG(model, opts = {}) {
  const m = METRICS;
  const pad = opts.margin ?? 20;
  const b = modelBounds(model);
  const W = Math.ceil(b.w + 2 * pad), H = Math.ceil(b.h + 2 * pad);
  const vx = r1(b.x - pad), vy = r1(b.y - pad);
  const id = opts.idPrefix || `erd${++seq}`;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" class="erd-svg" viewBox="${vx} ${vy} ${W} ${H}" width="${W}" height="${H}" font-family="${esc(FONT_FAMILY)}" font-size="${m.fontSize}" role="img">`);
  out.push(`<title>${esc(opts.title || "Database diagram")}</title>`);
  if (opts.style) out.push(`<style>${opts.style}</style>`);
  if (opts.background) out.push(`<rect class="erd-paper" x="${vx}" y="${vy}" width="${W}" height="${H}" fill="${esc(opts.background)}"/>`);
  const marker = (mid, cls) => `<marker id="${mid}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0,0L10,5L0,10z" class="${cls}"/></marker>`;
  out.push(`<defs>${marker(`${id}-arrow`, "erd-arrowhead")}${marker(`${id}-arrow-on`, "erd-arrowhead erd-arrowhead-on")}</defs>`);
  out.push('<g class="erd-viewport">');
  out.push('<g class="erd-edges">');
  for (const e of model.edges) {
    if (e.points.length < 2) continue;
    out.push(`<path class="erd-edge" data-fk="${e.fk}" data-from="${e.from.table}" data-to="${e.to.table}" d="${pathData(e.points)}" marker-start="url(#${id}-arrow)" data-marker="${id}-arrow"/>`);
  }
  out.push("</g>");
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
      const mark = r.pk ? "PK" : r.fk ? "FK" : "";
      if (mark) out.push(`<text class="erd-mark erd-mark-${mark.toLowerCase()}" x="${m.padX}" y="${cy}" dominant-baseline="central" font-size="9" font-weight="bold">${mark}</text>`);
      out.push(`<text class="erd-col${r.pk ? " erd-col-pk" : ""}" x="${m.padX + m.badgeWidth}" y="${cy}" dominant-baseline="central">${esc(r.name)}</text>`);
      if (r.type) out.push(`<text class="erd-type" x="${t.w - m.padX}" y="${cy}" dominant-baseline="central" text-anchor="end" font-size="${m.fontSize - 1}">${esc(r.type)}</text>`);
    });
    out.push(`<rect class="erd-outline" width="${t.w}" height="${t.h}" rx="6" fill="none"/>`);
    out.push("</g>");
  });
  out.push("</g></g></svg>");
  return out.join("");
}

// src/interact.js
var MIN_ZOOM = 0.05;
var MAX_ZOOM = 4;
var FIT_MARGIN = 24;
var CLICK_SLOP = 4;
var clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function attachInteraction(d) {
  const { container, svg, model } = d;
  const ac = new AbortController();
  const on = (el, type, fn, opts = {}) => el.addEventListener(type, fn, { ...opts, signal: ac.signal });
  const viewport = svg.querySelector(".erd-viewport");
  const tableEls = [...svg.querySelectorAll(".erd-table")];
  const edgeEls = [...svg.querySelectorAll(".erd-edge")];
  const edgesOf = model.tables.map(() => []);
  model.edges.forEach((e, i) => {
    edgesOf[e.from.table].push(i);
    if (e.to.table !== e.from.table) edgesOf[e.to.table].push(i);
  });
  const view = { k: 1, x: 0, y: 0 };
  let touched = false;
  const apply = () => viewport.setAttribute("transform", `translate(${view.x},${view.y}) scale(${view.k})`);
  const size = () => {
    const r = svg.getBoundingClientRect();
    return { w: r.width, h: r.height, left: r.left, top: r.top };
  };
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
  function zoomTo(k, cx, cy) {
    const { w, h } = size();
    cx ?? (cx = w / 2);
    cy ?? (cy = h / 2);
    k = clamp(k, MIN_ZOOM, MAX_ZOOM);
    view.x = cx - (cx - view.x) / view.k * k;
    view.y = cy - (cy - view.y) / view.k * k;
    view.k = k;
    apply();
    emitView();
  }
  const zoomBy = (f, cx, cy) => zoomTo(view.k * f, cx, cy);
  function panBy(dx, dy) {
    view.x += dx;
    view.y += dy;
    apply();
    emitView();
  }
  function focusTable(name) {
    const i = model.tables.findIndex((t2) => t2.name === name);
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
    viewTimer = setTimeout(() => container.dispatchEvent(new CustomEvent("erd:view", { detail: { ...view } })), 50);
  }
  let selected = -1, hovered = -1;
  function highlight(ti) {
    container.classList.toggle("erd-focus", ti >= 0);
    const onT = new Set(ti >= 0 ? [ti] : []);
    const onE = new Set(ti >= 0 ? edgesOf[ti] : []);
    for (const i of onE) {
      onT.add(model.edges[i].from.table);
      onT.add(model.edges[i].to.table);
    }
    tableEls.forEach((el, i) => {
      el.classList.toggle("erd-on", onT.has(i));
      el.classList.toggle("erd-current", i === ti);
    });
    edgeEls.forEach((el) => {
      const on2 = onE.has(Number(el.dataset.fk));
      el.classList.toggle("erd-on", on2);
      el.setAttribute("marker-start", `url(#${el.dataset.marker}${on2 ? "-on" : ""})`);
    });
  }
  const refresh = () => highlight(selected >= 0 ? selected : hovered);
  function select(ti) {
    selected = ti;
    refresh();
    const name = ti >= 0 ? model.tables[ti].name : null;
    container.dispatchEvent(new CustomEvent("erd:select", { detail: { table: name } }));
    d.options.onTableClick?.(name);
  }
  const rowY = (ti, ci) => model.tables[ti].y + model.tables[ti].rows[ci].y + METRICS.rowHeight / 2;
  function moveTable(ti, dx, dy) {
    const t = model.tables[ti];
    t.x += dx;
    t.y += dy;
    tableEls[ti].setAttribute("transform", `translate(${t.x},${t.y})`);
    for (const i of edgesOf[ti]) {
      const e = model.edges[i];
      e.points = routeEdge(model.tables[e.from.table], rowY(e.from.table, e.from.column), model.tables[e.to.table], rowY(e.to.table, e.to.column));
      edgeEls[i].setAttribute("d", pathData(e.points));
    }
  }
  const pointers = /* @__PURE__ */ new Map();
  let gesture = null;
  on(svg, "pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    svg.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      gesture = { kind: "pinch", dist: Math.hypot(a.x - b.x, a.y - b.y), k: view.k };
      return;
    }
    const tEl = e.target.closest?.(".erd-table");
    gesture = {
      kind: tEl ? "drag" : "pan",
      table: tEl ? Number(tEl.dataset.table) : -1,
      sx: e.clientX,
      sy: e.clientY,
      lx: e.clientX,
      ly: e.clientY,
      moved: false
    };
    if (gesture.kind === "drag") tEl.parentNode.appendChild(tEl);
  }, { passive: true });
  on(svg, "pointermove", (e) => {
    if (!gesture) {
      const tEl = e.target.closest?.(".erd-table");
      const ti = tEl ? Number(tEl.dataset.table) : -1;
      if (ti !== hovered) {
        hovered = ti;
        if (selected < 0) refresh();
      }
      return;
    }
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gesture.kind === "pinch") {
      if (pointers.size < 2) return;
      const [a, b] = [...pointers.values()];
      const s = size();
      zoomTo(gesture.k * Math.hypot(a.x - b.x, a.y - b.y) / (gesture.dist || 1), (a.x + b.x) / 2 - s.left, (a.y + b.y) / 2 - s.top);
      touched = true;
      return;
    }
    const dx = e.clientX - gesture.lx, dy = e.clientY - gesture.ly;
    gesture.lx = e.clientX;
    gesture.ly = e.clientY;
    if (!gesture.moved && Math.hypot(e.clientX - gesture.sx, e.clientY - gesture.sy) < CLICK_SLOP) return;
    if (!gesture.moved) {
      gesture.moved = true;
      container.classList.add(gesture.kind === "pan" ? "erd-panning" : "erd-dragging");
    }
    touched = true;
    if (gesture.kind === "pan") panBy(dx, dy);
    else moveTable(gesture.table, dx / view.k, dy / view.k);
  });
  const end = (e) => {
    pointers.delete(e.pointerId);
    if (!gesture) return;
    if (gesture.kind === "pinch") {
      if (pointers.size === 0) gesture = null;
      return;
    }
    if (!gesture.moved && e.type === "pointerup") select(gesture.kind === "drag" && gesture.table !== selected ? gesture.table : -1);
    container.classList.remove("erd-panning", "erd-dragging");
    gesture = null;
  };
  on(svg, "pointerup", end);
  on(svg, "pointercancel", end);
  on(svg, "pointerleave", () => {
    if (!gesture && hovered >= 0) {
      hovered = -1;
      if (selected < 0) refresh();
    }
  });
  on(svg, "wheel", (e) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const dx = e.deltaX * unit, dy = e.deltaY * unit;
    const s = size();
    if (!e.ctrlKey && e.deltaMode === 0 && Math.abs(dx) > 0) panBy(-dx, -dy);
    else zoomBy(Math.exp(-dy * (e.ctrlKey ? 0.01 : 15e-4)), e.clientX - s.left, e.clientY - s.top);
    touched = true;
  }, { passive: false });
  on(svg, "dblclick", (e) => {
    if (e.target.closest?.(".erd-table")) return;
    const s = size();
    zoomBy(e.shiftKey ? 1 / 1.6 : 1.6, e.clientX - s.left, e.clientY - s.top);
    touched = true;
  });
  on(container, "keydown", (e) => {
    if (e.target !== container || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = 60;
    const keys = {
      "+": () => zoomBy(1.25),
      "=": () => zoomBy(1.25),
      "-": () => zoomBy(0.8),
      "_": () => zoomBy(0.8),
      "0": () => {
        fit();
        touched = false;
      },
      Escape: () => select(-1),
      ArrowLeft: () => panBy(step, 0),
      ArrowRight: () => panBy(-step, 0),
      ArrowUp: () => panBy(0, step),
      ArrowDown: () => panBy(0, -step)
    };
    const fn = keys[e.key];
    if (!fn) return;
    e.preventDefault();
    fn();
    if (e.key !== "0") touched = true;
  });
  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => {
      if (!touched) fit();
    });
    ro.observe(container);
    ac.signal.addEventListener("abort", () => ro.disconnect());
  }
  return {
    fit: () => {
      touched = false;
      fit();
    },
    zoomTo: (k) => {
      touched = true;
      zoomTo(k);
    },
    zoomBy: (f) => {
      touched = true;
      zoomBy(f);
    },
    focusTable,
    getView: () => ({ ...view }),
    setView: (v) => {
      Object.assign(view, v);
      view.k = clamp(view.k, MIN_ZOOM, MAX_ZOOM);
      touched = true;
      apply();
      emitView();
    },
    select: (name) => select(name == null ? -1 : model.tables.findIndex((t) => t.name === name)),
    abort: () => {
      clearTimeout(viewTimer);
      ac.abort();
    }
  };
}

// src/export.js
var THEME_VARS = {
  paper: ["--erd-paper", "#ffffff"],
  card: ["--erd-card", "#ffffff"],
  cardBorder: ["--erd-card-border", "#d0d7de"],
  header: ["--erd-header", "#eef1f5"],
  headerText: ["--erd-header-text", "#1f2328"],
  text: ["--erd-text", "#1f2328"],
  muted: ["--erd-muted", "#6e7781"],
  edge: ["--erd-edge", "#8c959f"],
  accent: ["--erd-accent", "#0069e6"]
};
var SAFE_COLOR = /^(#[0-9a-f]{3,8}|[a-z]+|(rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|color)\([0-9a-z.,%/\s+-]+\))$/i;
function checkColors(given = {}) {
  const out = {};
  for (const [key, [, fallback]] of Object.entries(THEME_VARS)) {
    const v = String(given[key] ?? "").trim();
    out[key] = SAFE_COLOR.test(v) ? v : fallback;
  }
  return out;
}
function readColors(container) {
  const cs = getComputedStyle(container);
  const out = {};
  for (const [key, [name]] of Object.entries(THEME_VARS)) out[key] = cs.getPropertyValue(name).trim();
  return checkColors(out);
}
function exportCSS(c) {
  return [
    `.erd-card{fill:${c.card}}`,
    `.erd-outline{fill:none;stroke:${c.cardBorder}}`,
    `.erd-header{fill:${c.header}}`,
    `.erd-table-name{fill:${c.headerText}}`,
    `.erd-sep{stroke:${c.cardBorder};stroke-opacity:.5}`,
    `.erd-col{fill:${c.text}}`,
    ".erd-col-pk{font-weight:bold}",
    `.erd-type{fill:${c.muted}}`,
    `.erd-mark-pk{fill:${c.accent}}`,
    `.erd-mark-fk{fill:${c.muted}}`,
    `.erd-edge{fill:none;stroke:${c.edge};stroke-width:1.3}`,
    `.erd-arrowhead{fill:${c.edge}}`
  ].join("");
}
function exportSVG(model, opts = {}) {
  const c = checkColors(opts.colors);
  const bg = opts.background ?? "theme";
  const background = bg === "transparent" ? void 0 : bg === "theme" ? c.paper : checkColors({ paper: bg }).paper;
  const svg = renderSVG(model, { margin: opts.margin ?? 24, title: opts.title, idPrefix: "erd-export", style: exportCSS(c), background });
  return `<?xml version="1.0" encoding="UTF-8"?>
${svg}
`;
}
var MAX_CANVAS = 16384;
var MAX_AREA = 12e7;
async function svgToPNG(svg, opts = {}) {
  const w = Number(/\swidth="([\d.]+)"/.exec(svg)?.[1]) || 1;
  const h = Number(/\sheight="([\d.]+)"/.exec(svg)?.[1]) || 1;
  let scale = opts.scale ?? 2;
  scale = Math.min(scale, MAX_CANVAS / w, MAX_CANVAS / h, Math.sqrt(MAX_AREA / (w * h)));
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error("sqlize-erd: the browser could not render the SVG for PNG export"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob((b) => b ? resolve(b) : reject(new Error("sqlize-erd: PNG encoding failed")), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}
function saveFile(data, filename, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1e3);
}

// src/diagram.js
var instances = 0;
var SchemaDiagram = class {
  /**
   * @param {HTMLElement} container element with a size (the diagram fills it)
   * @param {unknown} schema getSchema() or v1 shape, object or JSON string
   * @param {{theme?: 'light'|'dark'|'auto', direction?: string, showTypes?: boolean, title?: string,
   *          controls?: boolean, onTableClick?: (name: string|null) => void}} [options]
   */
  constructor(container, schema, options = {}) {
    if (!container || !container.ownerDocument) throw new TypeError("SchemaDiagram: container must be a DOM element");
    this.container = container;
    this.options = { theme: "auto", controls: true, ...options };
    this.id = `erd${++instances}`;
    container.classList.add("sqlize-erd");
    if (!container.hasAttribute("tabindex")) container.tabIndex = 0;
    this.setTheme(this.options.theme);
    this.warnings = [];
    this.ready = this.setSchema(schema);
  }
  /** @param {'light'|'dark'|'auto'} theme */
  setTheme(theme) {
    this.options.theme = theme;
    const dark = theme === "dark" || theme === "auto" && globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches;
    this.container.dataset.theme = dark ? "dark" : "light";
  }
  /** Re-validates, re-lays out and redraws. Resolves when drawn. */
  async setSchema(schema) {
    const s = normalize(schema);
    const token = this._token = {};
    const model = await layout(s, this.options);
    if (token !== this._token || this._destroyed) return this;
    this.schema = s;
    this.warnings = s.warnings;
    this.model = model;
    this._ui?.abort();
    this.container.innerHTML = renderSVG(model, { title: this.options.title, idPrefix: this.id });
    this.svg = this.container.querySelector("svg");
    this.svg.removeAttribute("viewBox");
    this.svg.setAttribute("width", "100%");
    this.svg.setAttribute("height", "100%");
    if (this.options.controls) this.container.append(this._controls());
    this._ui = attachInteraction(this);
    this._ui.fit();
    this.container.dispatchEvent(new CustomEvent("erd:ready", { detail: { warnings: this.warnings } }));
    return this;
  }
  _controls() {
    const doc = this.container.ownerDocument;
    const bar = doc.createElement("div");
    bar.className = "erd-controls";
    const btn = (label, title, fn) => {
      const b = doc.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.title = title;
      b.setAttribute("aria-label", title);
      b.addEventListener("click", fn);
      bar.append(b);
    };
    btn("+", "Zoom in (+)", () => this.zoomBy(1.25));
    btn("\u2212", "Zoom out (-)", () => this.zoomBy(0.8));
    btn("\u2922", "Fit to screen (0)", () => this.fit());
    return bar;
  }
  fit() {
    this._ui?.fit();
  }
  /** @param {number} k zoom factor, 1 = 100% */
  zoomTo(k) {
    this._ui?.zoomTo(k);
  }
  zoomBy(f) {
    this._ui?.zoomBy(f);
  }
  /** Centres a table and highlights it. @returns {boolean} false when there is no such table */
  focusTable(name) {
    return this._ui ? this._ui.focusTable(name) : false;
  }
  /** Highlights a table and its relations; null clears. */
  select(name) {
    this._ui?.select(name);
  }
  /** @returns {{k: number, x: number, y: number}} */
  getView() {
    return this._ui ? this._ui.getView() : { k: 1, x: 0, y: 0 };
  }
  setView(v) {
    this._ui?.setView(v);
  }
  /**
   * Self-contained SVG of the current diagram (dragged positions kept, highlight not included).
   * @param {{background?: 'transparent'|'theme'|string, margin?: number}} [opts]
   * @returns {string}
   */
  toSVG(opts = {}) {
    if (!this.model) throw new Error("sqlize-erd: not drawn yet, await diagram.ready");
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
  async download(format = "svg", filename, opts = {}) {
    const name = filename || `diagram.${format}`;
    if (format === "png") saveFile(await this.toPNG(opts), name);
    else saveFile(this.toSVG(opts), name, "image/svg+xml");
  }
  destroy() {
    this._destroyed = true;
    this._ui?.abort();
    this.container.innerHTML = "";
    this.container.classList.remove("sqlize-erd", "erd-focus", "erd-panning", "erd-dragging");
    delete this.container.dataset.theme;
  }
};

// src/index.js
var VERSION = true ? "0.9.0" : "dev";
export {
  SchemaDiagram,
  SchemaError,
  VERSION,
  exportSVG,
  layout,
  normalize,
  renderSVG
};
