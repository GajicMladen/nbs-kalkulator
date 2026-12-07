// Lokalni statički server za docs/ (ES moduli ne rade kada se index.html otvori direktno iz fajla).
// Na GitHub Pages ovaj fajl se ne koristi: tamo se docs/ servira direktno.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'docs');

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const server = http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, 'http://localhost');
    const relative = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).slice(1);
    const file = path.resolve(ROOT, relative);
    if (!file.startsWith(ROOT + path.sep)) throw Object.assign(new Error('outside root'), { code: 'ENOENT' });

    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': CONTENT_TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch (error) {
    if (!['ENOENT', 'EISDIR'].includes(error.code) && !(error instanceof URIError)) console.error(error);
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Nije pronađeno');
  }
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} je zauzet. Pokreni na drugom portu, npr: PORT=3001 npm start`);
    process.exit(1);
  }
  throw error;
});

server.listen(PORT, HOST, () => {
  console.log(`Kalkulator radi na http://localhost:${PORT}`);
});
