import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/server/app.js';
import { IndexproofStore } from '../src/server/store.js';

let store: IndexproofStore;
let app: ReturnType<typeof buildApp>;

beforeEach(() => {
  store = new IndexproofStore(':memory:');
  app = buildApp(store, '/path/that/does/not/exist');
});

afterEach(async () => {
  await app.close();
  store.close();
});

describe('Indexproof API', () => {
  it('reports service health', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok', service: 'indexproof' });
  });

  it('validates search requests', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/search', payload: { query: '', groups: [] } });
    expect(response.statusCode).toBe(400);
  });

  it('returns ranked evidence and an access trace', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/search',
      payload: { query: 'regional queue failover duplicate actions', groups: ['engineering'] }
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().hits[0].documentId).toBe('doc_queue_failover');
    expect(response.json().trace.aclExcluded).toBeGreaterThan(0);
  });

  it('protects mutations and supports the failure-repair loop', async () => {
    const unauthorized = await app.inject({ method: 'POST', url: '/api/index/damage' });
    expect(unauthorized.statusCode).toBe(401);

    const damaged = await app.inject({
      method: 'POST',
      url: '/api/index/damage',
      headers: { 'x-indexproof-key': 'local-indexproof' }
    });
    expect(damaged.json().evaluation.status).toBe('HOLD');

    const repaired = await app.inject({
      method: 'POST',
      url: '/api/index/rebuild',
      headers: { 'x-indexproof-key': 'local-indexproof' }
    });
    expect(repaired.json().evaluation.status).toBe('PASS');
  });
});
