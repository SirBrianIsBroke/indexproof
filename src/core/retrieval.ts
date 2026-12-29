import { createHash, randomUUID } from 'node:crypto';
import type { IndexedChunk, SearchContext, SearchHit, SearchResponse, SourceDocument } from './types.js';

const dimensions = 96;
const stopWords = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'how', 'in', 'is', 'it', 'of', 'on', 'or', 'that', 'the', 'this', 'to', 'we', 'what', 'when', 'with', 'without'
]);

export function tokenize(value: string): string[] {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .map((term) => {
      if (term.endsWith('ies') || term.endsWith('ied')) return `${term.slice(0, -3)}y`;
      if (term.length > 5 && term.endsWith('ing')) {
        const base = term.slice(0, -3);
        return base.endsWith('at') ? `${base}e` : base;
      }
      if (term.length > 4 && term.endsWith('ed')) return term.slice(0, -2);
      if (term.length > 3 && term.endsWith('s') && !term.endsWith('ss')) return term.slice(0, -1);
      return term;
    })
    .filter((term) => term.length > 1 && !stopWords.has(term));
}

function hashTerm(term: string): number {
  let hash = 2166136261;
  for (const character of term) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function embed(value: string): number[] {
  const vector = Array.from({ length: dimensions }, () => 0);
  const terms = tokenize(value);
  for (let index = 0; index < terms.length; index += 1) {
    const term = terms[index];
    const termHash = hashTerm(term);
    const slot = termHash % dimensions;
    const sign = (termHash & 1) === 0 ? 1 : -1;
    vector[slot] += sign;
    if (index < terms.length - 1) {
      const bigramHash = hashTerm(`${term}:${terms[index + 1]}`);
      vector[bigramHash % dimensions] += (bigramHash & 1) === 0 ? 0.65 : -0.65;
    }
  }
  const magnitude = Math.sqrt(vector.reduce((sum, valueAtIndex) => sum + valueAtIndex ** 2, 0));
  return magnitude === 0 ? vector : vector.map((valueAtIndex) => valueAtIndex / magnitude);
}

export function cosine(left: number[], right: number[]): number {
  const length = Math.min(left.length, right.length);
  let score = 0;
  for (let index = 0; index < length; index += 1) score += left[index] * right[index];
  return Math.max(0, score);
}

export function chunkDocument(document: SourceDocument): IndexedChunk[] {
  const sections = document.body
    .split(/\n(?=## )/u)
    .map((section) => section.trim())
    .filter(Boolean);

  return sections.map((section, ordinal) => {
    const lines = section.split('\n');
    const firstLine = lines[0].replace(/^##\s*/u, '').trim();
    const heading = firstLine || document.title;
    const body = lines.slice(1).join(' ').replace(/\s+/g, ' ').trim() || section.replace(/\s+/g, ' ');
    return {
      id: `${document.id}:${ordinal + 1}`,
      documentId: document.id,
      organizationId: document.organizationId,
      title: document.title,
      path: document.path,
      kind: document.kind,
      authority: document.authority,
      updatedAt: document.updatedAt,
      allowedGroups: document.allowedGroups,
      heading,
      body,
      ordinal,
      vector: embed(`${document.title} ${heading} ${body}`)
    };
  });
}

export function canRead(chunk: Pick<SourceDocument, 'organizationId' | 'allowedGroups'>, context: SearchContext): boolean {
  if (chunk.organizationId !== context.organizationId) return false;
  if (chunk.allowedGroups.length === 0) return true;
  return chunk.allowedGroups.some((group) => context.groups.includes(group));
}

function lexicalScores(queryTerms: string[], chunks: IndexedChunk[]): Map<string, number> {
  const scores = new Map<string, number>();
  const documentFrequency = new Map<string, number>();
  const chunkTokens = new Map<string, string[]>();

  for (const chunk of chunks) {
    const tokens = tokenize(`${chunk.title} ${chunk.heading} ${chunk.body}`);
    chunkTokens.set(chunk.id, tokens);
    for (const term of new Set(tokens)) {
      documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
    }
  }

  const averageLength = chunks.reduce((sum, chunk) => sum + (chunkTokens.get(chunk.id)?.length ?? 0), 0) / Math.max(chunks.length, 1);
  for (const chunk of chunks) {
    const tokens = chunkTokens.get(chunk.id) ?? [];
    const frequencies = new Map<string, number>();
    for (const token of tokens) frequencies.set(token, (frequencies.get(token) ?? 0) + 1);
    let score = 0;
    for (const term of queryTerms) {
      const frequency = frequencies.get(term) ?? 0;
      if (frequency === 0) continue;
      const df = documentFrequency.get(term) ?? 0;
      const idf = Math.log(1 + (chunks.length - df + 0.5) / (df + 0.5));
      const denominator = frequency + 1.2 * (1 - 0.75 + 0.75 * (tokens.length / Math.max(averageLength, 1)));
      score += idf * ((frequency * 2.2) / denominator);
    }
    if (score > 0) scores.set(chunk.id, score);
  }
  return scores;
}

function rankMap(scores: Map<string, number>, limit: number): Map<string, number> {
  return new Map(
    [...scores.entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(0, limit)
      .map(([id], index) => [id, index + 1])
  );
}

function excerpt(chunk: IndexedChunk, terms: string[]): string {
  const sentences = chunk.body.split(/(?<=[.!?])\s+/u);
  const ranked = sentences
    .map((sentence, index) => ({
      sentence,
      index,
      matches: terms.filter((term) => tokenize(sentence).includes(term)).length
    }))
    .sort((left, right) => right.matches - left.matches || left.index - right.index);
  return (ranked[0]?.sentence ?? chunk.body).slice(0, 280);
}

export function hybridSearch(query: string, context: SearchContext, chunks: IndexedChunk[], limit = 5): SearchResponse {
  const startedAt = performance.now();
  const terms = [...new Set(tokenize(query))];
  const eligible = chunks.filter((chunk) => canRead(chunk, context));
  const lexical = lexicalScores(terms, eligible);
  const queryVector = embed(query);
  const semantic = new Map(eligible.map((chunk) => [chunk.id, cosine(queryVector, chunk.vector)]));
  const lexicalRanks = rankMap(lexical, 20);
  const semanticRanks = rankMap(semantic, 20);
  const byId = new Map(eligible.map((chunk) => [chunk.id, chunk]));
  const candidateIds = new Set([...lexicalRanks.keys(), ...semanticRanks.keys()]);
  const now = new Date('2026-08-30T12:00:00.000Z').getTime();

  const scored = [...candidateIds].map((id) => {
    const chunk = byId.get(id)!;
    const reciprocalRank = (lexicalRanks.has(id) ? 1 / (60 + lexicalRanks.get(id)!) : 0) + (semanticRanks.has(id) ? 1 / (60 + semanticRanks.get(id)!) : 0);
    const normalizedRrf = reciprocalRank / (2 / 61);
    const lexicalScore = lexical.get(id) ?? 0;
    const semanticScore = semantic.get(id) ?? 0;
    const freshness = Math.max(0, 1 - (now - new Date(chunk.updatedAt).getTime()) / (1000 * 60 * 60 * 24 * 730));
    const headingTerms = new Set(tokenize(chunk.heading));
    const headingMatch = terms.length === 0 ? 0 : terms.filter((term) => headingTerms.has(term)).length / terms.length;
    const final = normalizedRrf * 0.58 + chunk.authority * 0.17 + freshness * 0.1 + headingMatch * 0.15;
    return { chunk, lexicalScore, semanticScore, reciprocalRank, freshness, final };
  });

  const sorted = scored.sort((left, right) => right.final - left.final || right.semanticScore - left.semanticScore);
  const diversified = [] as typeof sorted;
  const seenDocuments = new Set<string>();
  for (const candidate of sorted) {
    if (seenDocuments.has(candidate.chunk.documentId)) continue;
    diversified.push(candidate);
    seenDocuments.add(candidate.chunk.documentId);
    if (diversified.length === limit) break;
  }

  const hits: SearchHit[] = diversified
    .map((result, index) => {
      const matchedTerms = terms.filter((term) => tokenize(`${result.chunk.heading} ${result.chunk.body}`).includes(term));
      return {
        rank: index + 1,
        chunkId: result.chunk.id,
        documentId: result.chunk.documentId,
        title: result.chunk.title,
        path: result.chunk.path,
        kind: result.chunk.kind,
        heading: result.chunk.heading,
        excerpt: excerpt(result.chunk, terms),
        citation: `${result.chunk.path}#${result.chunk.heading.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        updatedAt: result.chunk.updatedAt,
        scores: {
          lexical: Number(result.lexicalScore.toFixed(4)),
          semantic: Number(result.semanticScore.toFixed(4)),
          reciprocalRank: Number(result.reciprocalRank.toFixed(4)),
          authority: result.chunk.authority,
          freshness: Number(result.freshness.toFixed(4)),
          final: Number(result.final.toFixed(4))
        },
        matchedTerms
      };
    });

  return {
    queryId: randomUUID(),
    hits,
    trace: {
      query,
      normalizedTerms: terms,
      totalChunks: chunks.length,
      aclExcluded: chunks.length - eligible.length,
      eligibleChunks: eligible.length,
      lexicalCandidates: lexicalRanks.size,
      semanticCandidates: semanticRanks.size,
      fusedCandidates: candidateIds.size,
      durationMs: Number((performance.now() - startedAt).toFixed(2))
    }
  };
}

export function indexFingerprint(chunks: IndexedChunk[]): string {
  const material = chunks
    .map((chunk) => `${chunk.id}:${chunk.body}:${chunk.vector.join(',')}`)
    .sort()
    .join('|');
  return createHash('sha256').update(material).digest('hex').slice(0, 16);
}
