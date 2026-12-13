# Changelog

## 0.9.0 - 2026-12-13

First public build, served from GitHub through jsDelivr (not on npm yet) for the
sqlize.online integration. 1.0.0 goes to npm after that integration.

- `SchemaDiagram`: interactive ER diagram in any element
  - automatic layout with elkjs; arrows go column to column
  - zoom (wheel, pinch, buttons, keys), pan, fit, drag tables, highlight relations
  - light, dark and auto themes through CSS variables
  - `toSVG()`, `toPNG()`, `download()`: self-contained exports
  - events `erd:ready`, `erd:select`, `erd:view`
- `normalize()`: accepts the sqlize.online `getSchema()` format and a fuller format with
  multi-column keys; clear `SchemaError` messages; warnings for keys to missing tables
- `layout()` and `exportSVG()` also run in Node
- Builds: ES module for bundlers (elkjs as a dependency), ES module and classic script with
  elkjs included
