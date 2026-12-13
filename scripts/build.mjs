// Builds dist/:
//   sqlize-erd.esm.js         ES module for bundlers; elkjs stays an import (npm dependency)
//   sqlize-erd.bundle.esm.js  ES module with elkjs inside, minified: <script type="module"> from a CDN
//   sqlize-erd.min.js         classic script with elkjs inside, global SqlizeErd
//   sqlize-erd.css            theme
import { build } from 'esbuild';
import { copyFile, mkdir, readFile, rm } from 'node:fs/promises';

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const note = (bundled) => `/*! ${pkg.name} ${pkg.version} | MIT | https://github.com/rozhnev/sqlize-erd${bundled ? ' | bundles elkjs (EPL-2.0), see THIRD_PARTY_NOTICES.md' : ''} */`;
const common = { entryPoints: ['src/index.js'], bundle: true, target: 'es2020', define: { __VERSION__: JSON.stringify(pkg.version) }, legalComments: 'none' };

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
await build({ ...common, format: 'esm', external: ['elkjs', 'elkjs/*'], banner: { js: note(false) }, outfile: 'dist/sqlize-erd.esm.js' });
await build({ ...common, format: 'esm', minify: true, banner: { js: note(true) }, outfile: 'dist/sqlize-erd.bundle.esm.js' });
await build({ ...common, format: 'iife', globalName: 'SqlizeErd', minify: true, banner: { js: note(true) }, outfile: 'dist/sqlize-erd.min.js' });
await copyFile('src/theme.css', 'dist/sqlize-erd.css');
console.log('built dist/ for', pkg.name, pkg.version);
