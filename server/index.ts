import fs from 'node:fs';
import path from 'node:path';
import { createApiApp } from './app.js';
import { SERVER_CONFIG, isAdminAuthConfigured } from './config.js';
import { getPersistenceInfo } from './db.js';

const app = createApiApp();
const distDir = path.resolve(process.cwd(), 'dist');

const listenPort =
  SERVER_CONFIG.nodeEnv === 'development' && !fs.existsSync(distDir)
    ? SERVER_CONFIG.apiPort
    : SERVER_CONFIG.port;

app.listen(listenPort, '127.0.0.1', () => {
  const persistence = getPersistenceInfo();
  console.log(
    `Kopiqo server listening on http://127.0.0.1:${listenPort} (auth: ${isAdminAuthConfigured()}, persistence: ${persistence.mode})`
  );
});
