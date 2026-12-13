import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const dataDirectory = new URL('../data/', import.meta.url);
mkdirSync(dataDirectory, { recursive: true });

const server = createApp({
  databasePath: fileURLToPath(new URL('tasta.sqlite', dataDirectory)),
  secureCookies: process.env.TASTA_SECURE_COOKIES === 'true',
  trustedOrigin: process.env.TASTA_TRUSTED_ORIGIN,
});
server.listen(3001, '127.0.0.1', () => {
  console.log('Tasta API berjalan di http://127.0.0.1:3001');
});
