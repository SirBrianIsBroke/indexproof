import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildApp } from './app.js';
import { IndexproofStore } from './store.js';

const dataDirectory = resolve('.data');
mkdirSync(dataDirectory, { recursive: true });

const store = new IndexproofStore(resolve(dataDirectory, 'indexproof.db'));
const app = await buildApp(store);
const port = Number.parseInt(process.env.PORT ?? '3008', 10);
const host = process.env.HOST ?? '127.0.0.1';

await app.listen({ host, port });

const shutdown = async () => {
  await app.close();
  store.close();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
