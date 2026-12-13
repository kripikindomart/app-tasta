import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

const contentTypes = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
]);

export function serveBuiltWeb(dist) {
  return async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') return false;

    const path = request.url.split('?', 1)[0];
    const isHome = path === '/' || path === '/index.html';
    const isIllustration = path === '/tasta-documents.svg';
    const asset = /^\/assets\/([A-Za-z0-9_-]+\.(?:css|js))$/.exec(path)?.[1];
    if (!isHome && !isIllustration && !asset) return false;

    const file = isHome ? join(dist, 'index.html')
      : isIllustration ? join(dist, 'tasta-documents.svg')
        : join(dist, 'assets', asset);
    let content;
    try {
      content = await readFile(file);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      if (!isHome) return false;
      response.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end(request.method === 'HEAD' ? undefined : 'Jalankan npm run build sebelum npm start.');
      return true;
    }

    const contentType = isHome ? 'text/html; charset=utf-8'
      : isIllustration ? 'image/svg+xml' : contentTypes.get(extname(asset));
    response.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': content.byteLength,
      'Cache-Control': asset ? 'public, max-age=31536000, immutable' : 'no-cache',
      'Content-Security-Policy': "default-src 'self'; frame-src blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY',
    });
    response.end(request.method === 'HEAD' ? undefined : content);
    return true;
  };
}
