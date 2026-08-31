import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { IndexproofStore } from '../src/server/store.js';

let store: IndexproofStore;

beforeEach(() => {
  store = new IndexproofStore(':memory:');
});

afterEach(() => {
  store.close();
});

describe('IndexproofStore', () => {
  it('seeds a ready index and passing evaluation', () => {
    const overview = store.getOverview();
    expect(overview.health.state).toBe('READY');
    expect(overview.health.documents).toBe(12);
    expect(overview.health.chunks).toBe(32);
    expect(overview.latestEvaluation.status).toBe('PASS');
  });

  it('keeps finance-only content out of support search', () => {
    const result = store.search('usage invoice reconciliation integer micros', {
      organizationId: 'org_atlas',
      groups: ['support']
    });
    expect(result.hits.some((hit) => hit.documentId === 'doc_billing_reconcile')).toBe(false);
  });

  it('lets finance retrieve the billing runbook', () => {
    const result = store.search('usage invoice reconciliation integer micros', {
      organizationId: 'org_atlas',
      groups: ['finance']
    });
    expect(result.hits[0].documentId).toBe('doc_billing_reconcile');
  });

  it('detects index damage and repairs from canonical documents', () => {
    const damaged = store.damageIndex();
    expect(damaged.health.state).toBe('DEGRADED');
    expect(damaged.evaluation.status).toBe('HOLD');
    expect(damaged.health.chunks).toBeLessThan(32);

    const repaired = store.rebuild();
    expect(repaired.health.state).toBe('READY');
    expect(repaired.health.chunks).toBe(32);
    expect(repaired.health.version).toBe(2);
    expect(repaired.evaluation.status).toBe('PASS');
  });
});
