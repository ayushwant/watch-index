import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { createClient } from '@libsql/client';
import { createApp } from './app.js';
import { runSchemaAndSeed } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');
const DATA_DIR = path.join(REPO_ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'dev.sqlite');

async function start() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const isNew = !fs.existsSync(DB_FILE);
  const db = createClient({ url: `file:${DB_FILE}` });
  if (isNew) {
    const res = await runSchemaAndSeed(db);
    console.log(`[dev-api] Auto-seeded ${res.titles} titles into data/dev.sqlite`);
  }

  const app = createApp({ db });
  const port = Number(process.env.PORT ?? 8787);
  serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, (info) => {
    console.log(`[dev-api] WatchIndex API listening at http://127.0.0.1:${info.port}`);
  });
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
