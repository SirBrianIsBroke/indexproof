import { randomUUID } from 'node:crypto';
import { hybridSearch } from './retrieval.js';
import type { EvaluationCase, EvaluationCaseResult, EvaluationReport, IndexedChunk } from './types.js';

function ndcg(returned: string[], relevant: Set<string>, limit: number): number {
  let discountedGain = 0;
  for (let index = 0; index < Math.min(returned.length, limit); index += 1) {
    if (relevant.has(returned[index])) discountedGain += 1 / Math.log2(index + 2);
  }
  let ideal = 0;
  for (let index = 0; index < Math.min(relevant.size, limit); index += 1) ideal += 1 / Math.log2(index + 2);
  return ideal === 0 ? 1 : discountedGain / ideal;
}

export function evaluateRetrieval(cases: EvaluationCase[], chunks: IndexedChunk[]): EvaluationReport {
  const results: EvaluationCaseResult[] = cases.map((testCase) => {
    const response = hybridSearch(testCase.query, testCase.context, chunks, 5);
    const returned = [...new Set(response.hits.map((hit) => hit.documentId))];
    const relevant = new Set(testCase.relevantDocumentIds);
    const firstRelevantIndex = returned.findIndex((id) => relevant.has(id));
    const found = returned.filter((id) => relevant.has(id)).length;
    const accessibleOrganizations = new Set(
      chunks
        .filter((chunk) => returned.includes(chunk.documentId))
        .map((chunk) => chunk.organizationId)
    );
    const aclLeaks = [...accessibleOrganizations].filter((organizationId) => organizationId !== testCase.context.organizationId).length;
    const recallAtFive = found / Math.max(relevant.size, 1);
    const ndcgAtFive = ndcg(returned, relevant, 5);
    const reciprocalRank = firstRelevantIndex === -1 ? 0 : 1 / (firstRelevantIndex + 1);
    return {
      id: testCase.id,
      query: testCase.query,
      expected: testCase.relevantDocumentIds,
      returned,
      reciprocalRank: Number(reciprocalRank.toFixed(4)),
      recallAtFive: Number(recallAtFive.toFixed(4)),
      ndcgAtFive: Number(ndcgAtFive.toFixed(4)),
      aclLeaks,
      passed: reciprocalRank >= 0.5 && recallAtFive === 1 && aclLeaks === 0
    };
  });

  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / Math.max(values.length, 1);
  const report: EvaluationReport = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    status: results.every((result) => result.passed) ? 'PASS' : 'HOLD',
    meanReciprocalRank: Number(mean(results.map((result) => result.reciprocalRank)).toFixed(4)),
    recallAtFive: Number(mean(results.map((result) => result.recallAtFive)).toFixed(4)),
    ndcgAtFive: Number(mean(results.map((result) => result.ndcgAtFive)).toFixed(4)),
    aclLeaks: results.reduce((sum, result) => sum + result.aclLeaks, 0),
    cases: results
  };
  return report;
}
