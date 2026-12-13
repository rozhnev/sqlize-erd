# sqlize-erd

Interactive ER diagrams from a JSON database schema, in plain JavaScript and SVG.

> Work in progress: not published yet. Built for [sqlize.online](https://sqlize.online)
> and [sqltest.online](https://sqltest.online), usable anywhere.

## Planned features

- Automatic layout with [ELK](https://eclipse.dev/elk/); arrows go from column to column
- Light and dark themes through CSS variables
- Pan, zoom, fit, drag tables, highlight relations on hover
- Export to SVG and PNG
- No framework, one `<script>` tag

## Input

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

## Development

```sh
npm install
npm test        # node --test
npm run lint
npm run build   # dist/
```

## License

MIT. The bundled build includes elkjs (EPL-2.0), see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
