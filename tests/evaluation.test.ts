import { describe, expect, it } from 'vitest';
import { evaluateRetrieval } from '../src/core/evaluation.js';
import { chunkDocument } from '../src/core/retrieval.js';
import { evaluationCases, seedDocuments } from '../src/server/seed.js';

describe('retrieval evaluation', () => {
  it('passes the complete seeded relevance contract', () => {
    const report = evaluateRetrieval(evaluationCases, seedDocuments.flatMap(chunkDocument));
    expect(report.status).toBe('PASS');
    expect(report.meanReciprocalRank).toBe(1);
    expect(report.recallAtFive).toBe(1);
    expect(report.aclLeaks).toBe(0);
  });

  it('holds a release when a canonical failover source disappears', () => {
    const chunks = seedDocuments.flatMap(chunkDocument).filter((chunk) => chunk.documentId !== 'doc_queue_failover');
    const report = evaluateRetrieval(evaluationCases, chunks);
    expect(report.status).toBe('HOLD');
    expect(report.cases.find((item) => item.id === 'eval_failover')?.passed).toBe(false);
  });
});
