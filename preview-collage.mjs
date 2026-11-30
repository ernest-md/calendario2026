import { createServer } from 'node:http';
import { readdirSync, statSync, createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const here = fileURLToPath(new URL('.', import.meta.url));
const folder = join(here, 'fotos_background');
const photos = readdirSync(folder, { withFileTypes: true })
  .filter(entry => entry.isFile() && /\.jpe?g$/i.test(entry.name))
  .map(entry => join(folder, entry.name))
  .sort((a, b) => statSync(a).size - statSync(b).size);

const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Vista previa del collage</title><link rel="stylesheet" href="/style.css"><body><div id="photo-collage" aria-hidden="true"></div><main><section class="welcome"><div class="page-heading"><div class="eyebrow">VISTA PREVIA DEL COLLAGE</div><h1>Calendario <em>E&amp;N 2026</em></h1></div><div class="countdown"><span>♡</span><p>Un diciembre para recordar.</p></div></section></main><script type="module">import { mountCollage } from './collage.js'; mountCollage(document.querySelector('#photo-collage'), ${JSON.stringify(photos.map((_, i) => '/photo/' + i))});</script></body></html>`);
  }
  const match = path.match(/^\/photo\/(\d+)$/);
  const asset = { '/style.css': 'text/css', '/collage.js': 'text/javascript' };
  const file = Object.hasOwn(asset, path) ? join(here, 'public', path.slice(1)) : match ? photos[Number(match[1])] : null;
  if (!file) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': match ? 'image/jpeg' : asset[path] + '; charset=utf-8', 'Cache-Control': 'no-store' });
  createReadStream(file).pipe(res);
});
server.listen(3001, '127.0.0.1', () => console.log('Vista previa: http://127.0.0.1:3001/'));
