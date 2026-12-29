import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { canRead, chunkDocument, hybridSearch, indexFingerprint } from '../core/retrieval.js';
import { evaluateRetrieval } from '../core/evaluation.js';
import type {
  AuditEntry,
  EvaluationReport,
  IndexedChunk,
  IndexHealth,
  Overview,
  SearchContext,
  SearchResponse,
  SourceDocument
} from '../core/types.js';
import { demoAccess, evaluationCases, seedDocuments } from './seed.js';

type Listener = (event: { type: string; payload: unknown }) => void;

export class IndexproofStore {
  private readonly db: Database.Database;
  private readonly listeners = new Set<Listener>();

  constructor(filename: string) {
    this.db = new Database(filename);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.createSchema();
    this.seed();
  }

  private createSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL,
        title TEXT NOT NULL,
        path TEXT NOT NULL,
        kind TEXT NOT NULL,
        authority REAL NOT NULL,
        updated_at TEXT NOT NULL,
        allowed_groups_json TEXT NOT NULL,
        body TEXT NOT NULL,
        version INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS chunks (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        organization_id TEXT NOT NULL,
        title TEXT NOT NULL,
        path TEXT NOT NULL,
        kind TEXT NOT NULL,
        authority REAL NOT NULL,
        updated_at TEXT NOT NULL,
        allowed_groups_json TEXT NOT NULL,
        heading TEXT NOT NULL,
        body TEXT NOT NULL,
        ordinal INTEGER NOT NULL,
        vector_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS chunks_scope_idx ON chunks(organization_id, document_id);

      CREATE TABLE IF NOT EXISTS evaluations (
        id TEXT PRIMARY KEY,
        report_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit (
        id TEXT PRIMARY KEY,
        action TEXT NOT NULL,
        actor TEXT NOT NULL,
        detail_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS metadata (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
  }

  private seed(): void {
    const count = this.db.prepare('SELECT COUNT(*) AS count FROM documents').get() as { count: number };
    if (count.count > 0) return;
    const insertDocument = this.db.prepare(`
      INSERT INTO documents (
        id, organization_id, title, path, kind, authority, updated_at,
        allowed_groups_json, body, version
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const transaction = this.db.transaction(() => {
      for (const document of seedDocuments) {
        insertDocument.run(
          document.id,
          document.organizationId,
          document.title,
          document.path,
          document.kind,
          document.authority,
          document.updatedAt,
          JSON.stringify(document.allowedGroups),
          document.body,
          document.version
        );
      }
      this.rebuildIndexRows();
      this.setMetadata('index_version', '1');
      this.setMetadata('index_state', 'READY');
      this.setMetadata('last_built_at', '2026-08-30T17:42:00.000Z');
      this.insertAudit('index.built', 'indexproof-worker', { documents: seedDocuments.length, reason: 'initial seed' }, '2026-08-30T17:42:00.000Z');
      this.insertAudit('evaluation.passed', 'release-gate', { cases: evaluationCases.length, aclLeaks: 0 }, '2026-08-30T17:45:00.000Z');
      this.insertAudit('corpus.versioned', 'search@atlas', { collection: 'operations-knowledge', version: 18 }, '2026-08-28T12:20:00.000Z');
    });
    transaction();
    this.runEvaluation(false);
  }

  private setMetadata(key: string, value: string): void {
    this.db.prepare(`
      INSERT INTO metadata (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(key, value);
  }

  private getMetadata(key: string): string {
    const row = this.db.prepare('SELECT value FROM metadata WHERE key = ?').get(key) as { value: string } | undefined;
    return row?.value ?? '';
  }

  private getDocuments(): SourceDocument[] {
    const rows = this.db.prepare('SELECT * FROM documents ORDER BY updated_at DESC').all() as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id),
      organizationId: String(row.organization_id),
      title: String(row.title),
      path: String(row.path),
      kind: row.kind as SourceDocument['kind'],
      authority: Number(row.authority),
      updatedAt: String(row.updated_at),
      allowedGroups: JSON.parse(String(row.allowed_groups_json)) as string[],
      body: String(row.body),
      version: Number(row.version)
    }));
  }

  private getChunks(): IndexedChunk[] {
    const rows = this.db.prepare(`
      SELECT c.*, d.organization_id AS source_org, d.allowed_groups_json AS source_groups
      FROM chunks c JOIN documents d ON d.id = c.document_id
      ORDER BY c.document_id, c.ordinal
    `).all() as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id),
      documentId: String(row.document_id),
      organizationId: String(row.source_org),
      title: String(row.title),
      path: String(row.path),
      kind: row.kind as IndexedChunk['kind'],
      authority: Number(row.authority),
      updatedAt: String(row.updated_at),
      allowedGroups: JSON.parse(String(row.source_groups)) as string[],
      heading: String(row.heading),
      body: String(row.body),
      ordinal: Number(row.ordinal),
      vector: JSON.parse(String(row.vector_json)) as number[]
    }));
  }

  private rebuildIndexRows(): void {
    const documents = this.getDocuments();
    const insert = this.db.prepare(`
      INSERT INTO chunks (
        id, document_id, organization_id, title, path, kind, authority,
        updated_at, allowed_groups_json, heading, body, ordinal, vector_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    this.db.prepare('DELETE FROM chunks').run();
    for (const document of documents) {
      for (const chunk of chunkDocument(document)) {
        insert.run(
          chunk.id,
          chunk.documentId,
          chunk.organizationId,
          chunk.title,
          chunk.path,
          chunk.kind,
          chunk.authority,
          chunk.updatedAt,
          JSON.stringify(chunk.allowedGroups),
          chunk.heading,
          chunk.body,
          chunk.ordinal,
          JSON.stringify(chunk.vector)
        );
      }
    }
  }

  private insertAudit(action: string, actor: string, detail: Record<string, unknown>, createdAt = new Date().toISOString()): AuditEntry {
    const entry = { id: randomUUID(), action, actor, detail, createdAt };
    this.db.prepare('INSERT INTO audit (id, action, actor, detail_json, created_at) VALUES (?, ?, ?, ?, ?)').run(
      entry.id,
      entry.action,
      entry.actor,
      JSON.stringify(entry.detail),
      entry.createdAt
    );
    return entry;
  }

  private getAudit(): AuditEntry[] {
    const rows = this.db.prepare('SELECT * FROM audit ORDER BY created_at DESC LIMIT 8').all() as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id),
      action: String(row.action),
      actor: String(row.actor),
      detail: JSON.parse(String(row.detail_json)) as Record<string, unknown>,
      createdAt: String(row.created_at)
    }));
  }

  getHealth(): IndexHealth {
    const chunks = this.getChunks();
    const documents = this.getDocuments();
    return {
      state: this.getMetadata('index_state') as IndexHealth['state'],
      version: Number(this.getMetadata('index_version')),
      documents: documents.length,
      chunks: chunks.length,
      organizations: new Set(documents.map((document) => document.organizationId)).size,
      lastBuiltAt: this.getMetadata('last_built_at'),
      fingerprint: indexFingerprint(chunks)
    };
  }

  search(query: string, context: SearchContext): SearchResponse {
    return hybridSearch(query, context, this.getChunks());
  }

  runEvaluation(emit = true): EvaluationReport {
    const report = evaluateRetrieval(evaluationCases, this.getChunks());
    this.db.prepare('INSERT INTO evaluations (id, report_json, created_at) VALUES (?, ?, ?)').run(
      report.id,
      JSON.stringify(report),
      report.createdAt
    );
    if (emit) {
      this.insertAudit(`evaluation.${report.status.toLowerCase()}`, 'release-gate', {
        cases: report.cases.length,
        ndcgAtFive: report.ndcgAtFive,
        aclLeaks: report.aclLeaks
      });
      this.emit('evaluation.completed', report);
    }
    return report;
  }

  getLatestEvaluation(): EvaluationReport {
    const row = this.db.prepare('SELECT report_json FROM evaluations ORDER BY created_at DESC LIMIT 1').get() as { report_json: string } | undefined;
    return row ? JSON.parse(row.report_json) as EvaluationReport : this.runEvaluation(false);
  }

  damageIndex(): { health: IndexHealth; evaluation: EvaluationReport } {
    const transaction = this.db.transaction(() => {
      this.db.prepare('DELETE FROM chunks WHERE document_id = ?').run('doc_queue_failover');
      this.setMetadata('index_state', 'DEGRADED');
      this.insertAudit('index.chunk_loss_injected', 'demo-operator', { documentId: 'doc_queue_failover' });
    });
    transaction();
    const evaluation = this.runEvaluation();
    const health = this.getHealth();
    this.emit('index.degraded', { health, evaluation });
    return { health, evaluation };
  }

  rebuild(): { health: IndexHealth; evaluation: EvaluationReport } {
    const transaction = this.db.transaction(() => {
      this.rebuildIndexRows();
      this.setMetadata('index_state', 'READY');
      this.setMetadata('index_version', String(Number(this.getMetadata('index_version')) + 1));
      this.setMetadata('last_built_at', new Date().toISOString());
      this.insertAudit('index.rebuilt', 'indexproof-worker', { reason: 'integrity repair' });
    });
    transaction();
    const evaluation = this.runEvaluation();
    const health = this.getHealth();
    this.emit('index.ready', { health, evaluation });
    return { health, evaluation };
  }

  getOverview(access: SearchContext = demoAccess): Overview {
    const documents = this.getDocuments()
      .filter((document) => canRead(document, access))
      .map(({ id, title, path, kind, updatedAt, allowedGroups }) => ({ id, title, path, kind, updatedAt, allowedGroups }));
    const visibleIds = new Set(documents.map(document => document.id));
    const report = this.getLatestEvaluation();
    const cases = report.cases.filter(item =>
      [...item.expected, ...item.returned].every(id => visibleIds.has(id))
    );
    const groups = access.groups.filter(group => ['engineering', 'support'].includes(group));
    return {
      groups: access.groups,
      health: this.getHealth(),
      latestEvaluation: { ...report, cases },
      documents,
      audit: this.getAudit().filter(entry =>
        !entry.detail.documentId || visibleIds.has(String(entry.detail.documentId))
      ),
      defaultSearch: this.search(
        'How do we fail over a regional queue without duplicating customer actions?',
        { ...access, groups: groups.length ? groups : access.groups }
      )
    };
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(type: string, payload: unknown): void {
    for (const listener of this.listeners) listener({ type, payload });
  }

  close(): void {
    this.db.close();
  }
}
