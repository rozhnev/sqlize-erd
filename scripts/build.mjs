// Builds dist/: ESM for bundlers, minified IIFE (global SqlizeErd) for <script> tags, and the CSS.
import { build } from 'esbuild';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const banner = { js: `/*! ${pkg.name} ${pkg.version} | MIT | bundles elkjs (EPL-2.0), see THIRD_PARTY_NOTICES.md */` };
const common = { entryPoints: ['src/index.js'], bundle: true, target: 'es2020', banner, define: { __VERSION__: JSON.stringify(pkg.version) } };

await mkdir('dist', { recursive: true });
await build({ ...common, format: 'esm', outfile: 'dist/sqlize-erd.esm.js' });
await build({ ...common, format: 'iife', globalName: 'SqlizeErd', minify: true, outfile: 'dist/sqlize-erd.min.js' });
await copyFile('src/theme.css', 'dist/sqlize-erd.css');
await writeFile('dist/.build-info.json', JSON.stringify({ version: pkg.version, built: new Date().toISOString() }) + '\n');
console.log('built dist/ for', pkg.name, pkg.version);
