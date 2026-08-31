import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import type { IndexproofStore } from './store.js';

const searchSchema = z.object({
  query: z.string().trim().min(2).max(500),
  groups: z.array(z.enum(['engineering', 'support', 'finance'])).min(1).max(3)
});

function requireDemoKey(headers: Record<string, unknown>): void {
  const expected = process.env.INDEXPROOF_DEMO_KEY ?? 'local-indexproof';
  if (headers['x-indexproof-key'] !== expected) {
    const error = new Error('A valid demo key is required for index mutations.') as Error & { statusCode: number };
    error.statusCode = 401;
    throw error;
  }
}

export function buildApp(store: IndexproofStore, staticRoot = resolve('dist/client')) {
  const app = Fastify({
    logger: false,
    bodyLimit: 128 * 1024
  });

  app.get('/api/health', async () => ({ status: 'ok', service: 'indexproof' }));
  app.get('/api/overview', async () => store.getOverview());

  app.post('/api/search', async (request, reply) => {
    const parsed = searchSchema.safeParse(request.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Invalid search request.', issues: parsed.error.issues });
    return store.search(parsed.data.query, { organizationId: 'org_atlas', groups: parsed.data.groups });
  });

  app.post('/api/evaluations/run', async (request) => {
    requireDemoKey(request.headers);
    return store.runEvaluation();
  });

  app.post('/api/index/damage', async (request) => {
    requireDemoKey(request.headers);
    return store.damageIndex();
  });

  app.post('/api/index/rebuild', async (request) => {
    requireDemoKey(request.headers);
    return store.rebuild();
  });

  app.get('/api/stream', async (request, reply) => {
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive'
    });
    reply.raw.write(`event: ready\ndata: ${JSON.stringify({ connectedAt: new Date().toISOString() })}\n\n`);
    const unsubscribe = store.subscribe((event) => {
      reply.raw.write(`event: ${event.type}\ndata: ${JSON.stringify(event.payload)}\n\n`);
    });
    request.raw.on('close', unsubscribe);
    return reply;
  });

  app.setErrorHandler((error, _request, reply) => {
    const caught = error instanceof Error ? error : new Error('Unknown request failure.');
    const statusCode = 'statusCode' in caught && typeof caught.statusCode === 'number' ? caught.statusCode : 500;
    reply.status(statusCode).send({ error: statusCode === 500 ? 'Indexproof could not complete the request.' : caught.message });
  });

  if (existsSync(staticRoot)) {
    void app.register(fastifyStatic, { root: staticRoot });
    app.setNotFoundHandler((request, reply) => {
      if (request.raw.url?.startsWith('/api/')) return reply.status(404).send({ error: 'Route not found.' });
      return reply.sendFile('index.html');
    });
  }

  return app;
}
