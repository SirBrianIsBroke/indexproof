export type DocumentKind = 'runbook' | 'architecture' | 'api' | 'policy' | 'postmortem';

export type SearchContext = {
  organizationId: string;
  groups: string[];
};

export type SourceDocument = {
  id: string;
  organizationId: string;
  title: string;
  path: string;
  kind: DocumentKind;
  authority: number;
  updatedAt: string;
  allowedGroups: string[];
  body: string;
  version: number;
};

export type IndexedChunk = {
  id: string;
  documentId: string;
  organizationId: string;
  title: string;
  path: string;
  kind: DocumentKind;
  authority: number;
  updatedAt: string;
  allowedGroups: string[];
  heading: string;
  body: string;
  ordinal: number;
  vector: number[];
};

export type SearchScores = {
  lexical: number;
  semantic: number;
  reciprocalRank: number;
  authority: number;
  freshness: number;
  final: number;
};

export type SearchHit = {
  rank: number;
  chunkId: string;
  documentId: string;
  title: string;
  path: string;
  kind: DocumentKind;
  heading: string;
  excerpt: string;
  citation: string;
  updatedAt: string;
  scores: SearchScores;
  matchedTerms: string[];
};

export type QueryTrace = {
  query: string;
  normalizedTerms: string[];
  totalChunks: number;
  aclExcluded: number;
  eligibleChunks: number;
  lexicalCandidates: number;
  semanticCandidates: number;
  fusedCandidates: number;
  durationMs: number;
};

export type SearchResponse = {
  queryId: string;
  hits: SearchHit[];
  trace: QueryTrace;
};

export type EvaluationCase = {
  id: string;
  query: string;
  context: SearchContext;
  relevantDocumentIds: string[];
};

export type EvaluationCaseResult = {
  id: string;
  query: string;
  expected: string[];
  returned: string[];
  reciprocalRank: number;
  recallAtFive: number;
  ndcgAtFive: number;
  aclLeaks: number;
  passed: boolean;
};

export type EvaluationReport = {
  id: string;
  createdAt: string;
  status: 'PASS' | 'HOLD';
  meanReciprocalRank: number;
  recallAtFive: number;
  ndcgAtFive: number;
  aclLeaks: number;
  cases: EvaluationCaseResult[];
};

export type IndexHealth = {
  state: 'READY' | 'DEGRADED';
  version: number;
  documents: number;
  chunks: number;
  organizations: number;
  lastBuiltAt: string;
  fingerprint: string;
};

export type AuditEntry = {
  id: string;
  action: string;
  actor: string;
  detail: Record<string, unknown>;
  createdAt: string;
};

export type Overview = {
  groups: string[];
  health: IndexHealth;
  latestEvaluation: EvaluationReport;
  documents: Array<Pick<SourceDocument, 'id' | 'title' | 'path' | 'kind' | 'updatedAt' | 'allowedGroups'>>;
  audit: AuditEntry[];
  defaultSearch: SearchResponse;
};
