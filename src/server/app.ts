import { protectApi } from './access.js';
import { demoAccess } from './seed.js';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import type { IndexproofStore } from './store.js';

const searchSchema = z.strictObject({
  query: z.string().trim().min(2).max(500),
  groups: z
    .array(z.enum(['engineering', 'support', 'finance']))
    .min(1)
    .max(3),
});

export async function buildApp(
  store: IndexproofStore,
  staticRoot = resolve('dist/client'),
  access = demoAccess,
) {
  const app = Fastify({
    logger: false,
    bodyLimit: 4096,
  });

  const stream = await protectApi(app);
  const canManage =
    access.organizationId === demoAccess.organizationId &&
    demoAccess.groups.every((group) => access.groups.includes(group));
  app.addHook('preHandler', async (request, reply) => {
    if (!canManage && request.method === 'POST' && request.routeOptions.url !== '/api/search') {
      return reply.code(403).send({ error: 'Index management requires full workbench access.' });
    }
  });

  app.get('/api/health', async () => ({ status: 'ok', service: 'indexproof' }));
  app.get('/api/overview', async () => store.getOverview(access));

  app.post('/api/search', async (request, reply) => {
    const parsed = searchSchema.safeParse(request.body);
    if (!parsed.success)
      return reply
        .status(400)
        .send({ error: 'Invalid search request.', issues: parsed.error.issues });
    const { query, groups } = parsed.data;
    if (groups.some((group) => !access.groups.includes(group))) {
      return reply.code(403).send({ error: 'Group outside the search scope.' });
    }
    return store.search(query, { organizationId: access.organizationId, groups });
  });

  app.post('/api/evaluations/run', async () => store.runEvaluation());

  app.post('/api/index/damage', async () => store.damageIndex());

  app.post('/api/index/rebuild', async () => store.rebuild());

  app.get('/api/stream', async (_request, reply) => {
    return stream(reply, (send) => store.subscribe((event) => send(event.type)));
  });

  app.setErrorHandler((error, _request, reply) => {
    const caught = error instanceof Error ? error : new Error('Unknown request failure.');
    const statusCode =
      'statusCode' in caught && typeof caught.statusCode === 'number' ? caught.statusCode : 500;
    reply
      .status(statusCode)
      .send({
        error: statusCode === 500 ? 'Indexproof could not complete the request.' : caught.message,
      });
  });

  if (existsSync(staticRoot)) {
    await app.register(fastifyStatic, { root: staticRoot });
    app.setNotFoundHandler((request, reply) => {
      if (request.raw.url?.startsWith('/api/'))
        return reply.status(404).send({ error: 'Route not found.' });
      return reply.sendFile('index.html');
    });
  }

  return app;
}
