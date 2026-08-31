import { describe, expect, it } from 'vitest';
import { chunkDocument, cosine, embed, hybridSearch, indexFingerprint, tokenize } from '../src/core/retrieval.js';
import { seedDocuments } from '../src/server/seed.js';

const chunks = seedDocuments.flatMap(chunkDocument);
const engineering = { organizationId: 'org_atlas', groups: ['engineering', 'support'] };

describe('hybrid retrieval', () => {
  it('normalizes useful query terms', () => {
    expect(tokenize('How are deliveries retried without duplicates?')).toEqual(['delivery', 'retry', 'duplicate']);
  });

  it('creates deterministic normalized vectors', () => {
    const first = embed('regional queue failover');
    const second = embed('regional queue failover');
    expect(first).toEqual(second);
    expect(cosine(first, second)).toBeCloseTo(1, 6);
  });

  it('creates one content-addressable chunk per authored section', () => {
    const document = seedDocuments.find((item) => item.id === 'doc_queue_failover')!;
    const documentChunks = chunkDocument(document);
    expect(documentChunks).toHaveLength(3);
    expect(documentChunks[1].heading).toBe('Recovery sequence');
  });

  it('filters inaccessible organizations before either retrieval lane', () => {
    const result = hybridSearch('regional queue failover duplicate customer action', engineering, chunks);
    expect(result.hits[0].documentId).toBe('doc_queue_failover');
    expect(result.hits.some((hit) => hit.documentId === 'doc_foreign_decoy')).toBe(false);
    expect(result.trace.aclExcluded).toBeGreaterThan(0);
  });

  it('diversifies the result set by source document', () => {
    const result = hybridSearch('queue retry failover event customer workflow', engineering, chunks);
    expect(new Set(result.hits.map((hit) => hit.documentId)).size).toBe(result.hits.length);
  });

  it('produces a stable index fingerprint', () => {
    expect(indexFingerprint(chunks)).toMatch(/^[a-f0-9]{16}$/u);
    expect(indexFingerprint(chunks)).toBe(indexFingerprint([...chunks].reverse()));
  });
});
