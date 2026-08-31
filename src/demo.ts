import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { IndexproofStore } from './server/store.js';

const artifactsDirectory = resolve('artifacts');
mkdirSync(artifactsDirectory, { recursive: true });
const store = new IndexproofStore(':memory:');
const overview = store.getOverview();
const report = {
  generatedAt: new Date().toISOString(),
  health: overview.health,
  evaluation: overview.latestEvaluation,
  sampleQuery: overview.defaultSearch
};

writeFileSync(resolve(artifactsDirectory, 'latest-report.json'), `${JSON.stringify(report, null, 2)}\n`);

console.log(`Indexproof ${overview.health.state}`);
console.log(`${overview.health.documents} documents / ${overview.health.chunks} chunks`);
console.log(`MRR ${overview.latestEvaluation.meanReciprocalRank.toFixed(3)}`);
console.log(`NDCG@5 ${overview.latestEvaluation.ndcgAtFive.toFixed(3)}`);
console.log(`${overview.latestEvaluation.aclLeaks} access-control leaks`);
console.log(`Release gate ${overview.latestEvaluation.status}`);

store.close();
