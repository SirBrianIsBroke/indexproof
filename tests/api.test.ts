import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/server/app.js';
import { IndexproofStore } from '../src/server/store.js';

let store: IndexproofStore;
let app: Awaited<ReturnType<typeof buildApp>>;

async function session(app: Awaited<ReturnType<typeof buildApp>>) {
  const response = await app.inject({ url: '/api/overview' });
  expect(response.statusCode).toBe(200);
  expect(response.headers['cache-control']).toBe('no-store');
  const cookie = String(response.headers['set-cookie']).split(';')[0];
  expect(response.headers['set-cookie']).toContain('HttpOnly');
  return { cookie, origin: 'http://127.0.0.1:3008' };
}

beforeEach(async () => {
  store = new IndexproofStore(':memory:');
  app = await buildApp(store, '/path/that/does/not/exist');
});

afterEach(async () => {
  await app.close();
  store.close();
  vi.unstubAllEnvs();
});

describe('Indexproof API', () => {
  it('reports service health', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok', service: 'indexproof' });
  });

  it('validates search requests', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/search',
      headers: await session(app),
      payload: { query: '', groups: [] },
    });
    expect(response.statusCode).toBe(400);
  });

  it('returns ranked evidence and an access trace', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/search',
      headers: await session(app),
      payload: { query: 'regional queue failover duplicate actions', groups: ['engineering'] },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().hits[0].documentId).toBe('doc_queue_failover');
    expect(response.json().trace.aclExcluded).toBeGreaterThan(0);
  });

  it('protects mutations and supports the failure-repair loop', async () => {
    const unauthorized = await app.inject({ method: 'POST', url: '/api/index/damage' });
    expect(unauthorized.statusCode).toBe(401);

    const headers = await session(app);
    const damaged = await app.inject({
      method: 'POST',
      url: '/api/index/damage',
      headers,
    });
    expect(damaged.json().evaluation.status).toBe('HOLD');

    const repaired = await app.inject({
      method: 'POST',
      url: '/api/index/rebuild',
      headers,
    });
    expect(repaired.json().evaluation.status).toBe('PASS');
  });
  it('restricts search, catalog, evaluations and mutations to the granted scope', async () => {
    await app.close();
    app = await buildApp(store, '/missing', { organizationId: 'org_atlas', groups: ['support'] });
    const headers = await session(app);
    const overview = await app.inject({ url: '/api/overview', headers });
    expect(overview.body).not.toContain('doc_billing_reconcile');
    expect(overview.body).not.toContain('doc_search_ranking');
    expect(overview.body).not.toContain('doc_exec_forecast');
    expect(overview.body).not.toContain('doc_foreign_decoy');
    expect(overview.body).toContain('doc_webhook_signing');
    const query = 'usage invoice reconciliation';
    for (const groups of [['finance'], ['engineering', 'support']]) {
      const denied = await app.inject({
        method: 'POST',
        url: '/api/search',
        headers,
        payload: { query, groups },
      });
      expect(denied.statusCode).toBe(403);
    }
    const allowed = await app.inject({
      method: 'POST',
      url: '/api/search',
      headers,
      payload: { query, groups: ['support'] },
    });
    expect(allowed.statusCode).toBe(200);
    expect(allowed.body).not.toContain('doc_billing_reconcile');
    expect(
      (await app.inject({ method: 'POST', url: '/api/evaluations/run', headers })).statusCode,
    ).toBe(403);
  });

  it('rejects untrusted origins and caller-supplied organizations', async () => {
    const headers = await session(app);
    const payload = { query: 'failover', groups: ['engineering'], organizationId: 'org_velvet' };
    const search = { method: 'POST' as const, url: '/api/search', payload };
    expect((await app.inject({ ...search, headers })).statusCode).toBe(400);
    expect(
      (await app.inject({ ...search, headers: { ...headers, origin: 'https://other.example' } }))
        .statusCode,
    ).toBe(403);
    expect((await app.inject({ url: '/api/stream' })).statusCode).toBe(401);
  });

  it('keeps configured operator credentials on the server', async () => {
    await app.close();
    vi.stubEnv('INDEXPROOF_DEMO_KEY', 'fixture-key');
    app = await buildApp(store, '/missing');
    const action = { method: 'POST' as const, url: '/api/evaluations/run' };
    expect((await app.inject({ ...action, headers: await session(app) })).statusCode).toBe(401);
    expect(
      (await app.inject({ ...action, headers: { 'x-indexproof-key': 'fixture-key' } })).statusCode,
    ).toBe(200);
  });
});
