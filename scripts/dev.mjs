// npm run dev: rebuilds dist/sqlize-erd.bundle.esm.js on every change in src/ and serves the repo
// at http://localhost:5173/demo/ (localhost only).
import { context } from 'esbuild';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const port = Number(process.env.PORT) || 5173;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.map': 'application/json' };

const ctx = await context({
  entryPoints: ['src/index.js'], bundle: true, format: 'esm', target: 'es2020', sourcemap: true,
  outfile: 'dist/sqlize-erd.bundle.esm.js', define: { __VERSION__: '"dev"' }, logLevel: 'info',
});
await ctx.watch();

createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/') { res.writeHead(302, { location: '/demo/' }); return res.end(); }
    const file = normalize(join(root, path));
    if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
    const target = (await stat(file)).isDirectory() ? join(file, 'index.html') : file;
    const body = await readFile(target);
    res.writeHead(200, { 'content-type': types[extname(target)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
  }
}).listen(port, 'localhost', () => console.log(`demo: http://localhost:${port}/demo/`));
