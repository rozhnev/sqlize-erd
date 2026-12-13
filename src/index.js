/* global __VERSION__ */
// Public entry point (inner-docs/DEVELOPMENT_PLAN.md, section 4).

/** Library version, replaced at build time; 'dev' when running from src/. */
export const VERSION = typeof __VERSION__ === 'string' ? __VERSION__ : 'dev';

export { normalize, SchemaError } from './schema.js';
export { layout } from './layout.js';
export { renderSVG } from './render.js';
export { SchemaDiagram } from './diagram.js';
export { exportSVG } from './export.js';
