# sqlize-erd

Interactive ER diagrams from a JSON database schema, in plain JavaScript and SVG.

**[Live demo](https://rozhnev.github.io/sqlize-erd/demo/)** · built for [sqlize.online](https://sqlize.online) and [sqltest.online](https://sqltest.online), usable anywhere.

![Sakila schema in light theme, the film table highlighted with its relations](docs/images/sakila-light.png)

- **Automatic layout** with [ELK](https://eclipse.dev/elk/): arrows go from column to column, not just table to table
- **Interactive**: zoom (wheel, pinch, buttons, keys), pan, drag tables, highlight a table's relations
- **Light and dark themes**, every colour is a CSS variable
- **Export** to a self-contained SVG or a PNG
- **No framework**: works in any page, from one `<script>` tag or a bundler
- **Safe with any names**: table and column names are always treated as text

![Marketplace schema in dark theme](docs/images/marketplace-dark.png)

> Status: version 0.9.0, not on npm yet. It is served from GitHub by jsDelivr:
> `https://cdn.jsdelivr.net/gh/rozhnev/sqlize-erd@v0.9.0/dist/sqlize-erd.bundle.esm.js`
> (also `sqlize-erd.min.js` and `sqlize-erd.css`). The npm snippets below work from 1.0.0.

## Quick start

### From a CDN, as an ES module

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/sqlize-erd@1/dist/sqlize-erd.css">
<div id="erd" style="height: 600px"></div>
<script type="module">
  import { SchemaDiagram } from 'https://cdn.jsdelivr.net/npm/sqlize-erd@1/dist/sqlize-erd.bundle.esm.js';

  const diagram = new SchemaDiagram(document.getElementById('erd'), {
    tables: {
      customer: [{ name: 'id', type: 'int', pk: true }, { name: 'name', type: 'varchar(100)' }],
      orders: [{ name: 'id', type: 'int', pk: true }, { name: 'customer_id', type: 'int' }],
    },
    foreign_keys: [{ table: 'orders', column: 'customer_id', ref_table: 'customer', ref_column: 'id' }],
  });
  await diagram.ready;
</script>
```

### Classic script tag

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/sqlize-erd@1/dist/sqlize-erd.css">
<script src="https://cdn.jsdelivr.net/npm/sqlize-erd@1/dist/sqlize-erd.min.js"></script>
<script>
  const diagram = new SqlizeErd.SchemaDiagram(document.getElementById('erd'), schema, { theme: 'dark' });
</script>
```

### With a bundler

```sh
npm install sqlize-erd
```

```js
import { SchemaDiagram } from 'sqlize-erd';
import 'sqlize-erd/css';
```

The container needs a size (the diagram fills it). Pin an exact version in production URLs,
for example `sqlize-erd@1.0.0`.

## Files

| File | Contents | Use |
|---|---|---|
| `dist/sqlize-erd.esm.js` | ES module, imports `elkjs` (≈33 KB, 11 KB gzip) | bundlers |
| `dist/sqlize-erd.bundle.esm.js` | ES module with elkjs inside, minified (1.5 MB, 460 KB gzip) | `<script type="module">` |
| `dist/sqlize-erd.min.js` | classic script with elkjs inside, global `SqlizeErd` (same size) | `<script>` |
| `dist/sqlize-erd.css` | theme | all |

Almost all of the bundled size is elkjs, the layout engine.

## Input format

The format that sqlize.online's `getSchema()` returns: tables as an object of column lists,
foreign keys as one row per column.

```json
{
  "tables": {
    "customer": [
      { "name": "customer_id", "type": "int", "pk": true },
      { "name": "address_id", "type": "int", "pk": false }
    ],
    "address": [{ "name": "address_id", "type": "int", "pk": true }]
  },
  "foreign_keys": [
    { "table": "customer", "column": "address_id", "ref_table": "address", "ref_column": "address_id" }
  ]
}
```

A fuller form is also accepted, with tables as an array and multi-column keys:

```json
{
  "tables": [
    {
      "name": "order_line",
      "schema": "sales",
      "comment": "One row per product in an order",
      "columns": [
        { "name": "order_id", "type": "int", "pk": true, "nullable": false },
        { "name": "line_no", "type": "int", "pk": true }
      ]
    }
  ],
  "foreign_keys": [
    { "name": "fk_line_order", "table": "order_line", "columns": ["order_id"],
      "ref_table": "orders", "ref_columns": ["id"] }
  ]
}
```

Rules:

- `name` is required for tables and columns; `type` and `pk` are optional.
- Foreign key rows that share a `name` within a table are merged into one multi-column key.
- Exact duplicate keys are dropped.
- A key that points at a missing table or column is dropped and reported in
  `diagram.warnings`, so one bad row does not stop the diagram.
- Broken input throws a `SchemaError` with the location, for example
  `tables[0].name: must be a non-empty string`.
- A JSON string is accepted as well as an object.

## Options

```js
new SchemaDiagram(container, schema, {
  theme: 'auto',        // 'light' | 'dark' | 'auto' (follows prefers-color-scheme)
  showTypes: true,      // show column types
  controls: true,       // + / − / fit buttons in the corner
  title: 'Shop schema', // accessible title, also used in exports
  onTableClick: (name) => {}, // table name, or null when the highlight is cleared
});
```

## Methods and properties

| | |
|---|---|
| `ready` | Promise, resolves when the first drawing is done |
| `setSchema(schema)` | validate, lay out and redraw; returns a Promise |
| `setTheme('light' \| 'dark' \| 'auto')` | switch theme without redrawing |
| `fit()` | fit the whole diagram (never zooms past 100%) |
| `zoomTo(k)`, `zoomBy(factor)` | `k = 1` is 100% |
| `focusTable(name)` | centre a table and highlight it; `false` if there is no such table |
| `select(name)` | highlight a table and its relations; `null` clears |
| `getView()`, `setView({k, x, y})` | read or restore zoom and position |
| `toSVG(opts)` | standalone SVG markup |
| `toPNG(opts)` | Promise of a PNG `Blob` |
| `download('svg' \| 'png', filename, opts)` | save a file |
| `destroy()` | remove the diagram and all listeners |
| `schema` | the normalized schema |
| `warnings` | array of strings (dropped keys) |

Export options: `background` (`'theme'` default, `'transparent'`, or a colour), `margin`
(pixels, default 24), and for PNG `scale` (default 2; reduced automatically for very big
diagrams). Exports keep tables where the user dragged them and leave out the highlight.

## Events

Dispatched on the container:

| Event | `detail` |
|---|---|
| `erd:ready` | `{ warnings }` |
| `erd:select` | `{ table }`: name or `null` |
| `erd:view` | `{ k, x, y }` after zoom or pan |

## Mouse, touch and keyboard

| Action | Result |
|---|---|
| Wheel, trackpad pinch, two-finger pinch | zoom around the pointer |
| Trackpad two-finger scroll | pan |
| Drag the background | pan |
| Drag a table | move it; its arrows follow |
| Hover a table | highlight it, its keys and the tables they connect |
| Click a table | keep the highlight; click the background to clear |
| Double-click the background | zoom in (Shift: out) |
| `+` `-` `0` arrows `Esc` | zoom, fit, pan, clear (when the diagram has focus) |

## Theming

Override the variables on `.sqlize-erd` or on your container:

```css
.sqlize-erd {
  --erd-bg: transparent;      /* behind the diagram */
  --erd-paper: #ffffff;       /* export background */
  --erd-card: #ffffff;
  --erd-card-border: #d0d7de;
  --erd-header: #eef1f5;
  --erd-header-text: #1f2328;
  --erd-text: #1f2328;
  --erd-muted: #6e7781;       /* types, FK marks */
  --erd-edge: #8c959f;
  --erd-accent: #0069e6;      /* PK marks, highlight */
}
.sqlize-erd[data-theme="dark"] { /* dark values */ }
```

## Without a browser

`normalize`, `layout` and `exportSVG` run in Node, for example to build SVG files at deploy time:

```js
import { normalize, layout, exportSVG } from 'sqlize-erd';
import { readFileSync, writeFileSync } from 'node:fs';

const schema = normalize(JSON.parse(readFileSync('schema.json', 'utf8')));
const model = await layout(schema);
writeFileSync('schema.svg', exportSVG(model, { colors: { accent: '#0069e6' } }));
```

In Node, text widths are estimated, not measured, so boxes can be slightly wider or narrower
than in a browser.

## Browser support

Current Chrome and Firefox are tested (ES2020, Pointer Events, ResizeObserver). Edge uses the
same engine as Chrome.
Safari is expected to work but is not tested yet.

## Known limitations

- A multi-column foreign key is drawn as one arrow, between its first columns.
- After a drag, a table's arrows take a simple route that can cross other tables;
  the automatic layout is not run again.
- Exported files use system fonts; on a machine without them, text can shift slightly.

## Development

```sh
npm install
npm run dev     # demo at http://localhost:5173/demo/, rebuilds on change
npm test        # node --test
npm run check   # lint + tests + build
```

`fixtures/` holds real schemas from sqlize.online sample databases, plus edge cases.

## License

MIT. The bundled builds include [elkjs](https://github.com/kieler/elkjs) (EPL-2.0), see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
