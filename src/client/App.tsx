import { useEffect, useMemo, useState } from 'react';
import type { EvaluationReport, Overview, SearchHit, SearchResponse } from '../core/types.js';

const defaultQuery = 'How do we fail over a regional queue without duplicating customer actions?';

const formatPercent = (value: number) => `${(value * 100).toFixed(1)}%`;
const formatDate = (value: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value));

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: 'Request failed.' })) as { error?: string };
    throw new Error(body.error ?? 'Request failed.');
  }
  return response.json() as Promise<T>;
}

export function App() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [search, setSearch] = useState<SearchResponse | null>(null);
  const [query, setQuery] = useState(defaultQuery);
  const [groups, setGroups] = useState(['engineering', 'support']);
  const [selectedChunkId, setSelectedChunkId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState('Index lanes synchronized.');
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => {
    const next = await requestJson<Overview>('/api/overview');
    setOverview(next);
    setGroups(current => {
      const allowed = current.filter(group => next.groups.includes(group));
      return current.length && !allowed.length ? next.groups : allowed;
    });
    setSearch((current) => current ?? next.defaultSearch);
    setSelectedChunkId((current) => current ?? next.defaultSearch.hits[0]?.chunkId ?? null);
  };

  useEffect(() => {
    let events: EventSource | undefined;
    let disposed = false;
    const reportError = (error: unknown) => setError(error instanceof Error ? error.message : 'Could not load Indexproof.');
    const reload = () => void refresh().catch(reportError);
    void refresh().then(() => {
      if (disposed) return;
      events = new EventSource('/api/stream');
      events.addEventListener('index.degraded', reload);
      events.addEventListener('index.ready', reload);
      events.addEventListener('evaluation.completed', reload);
    }).catch(reportError);
    return () => {
      disposed = true;
      events?.close();
    };
  }, []);

  const selectedHit = useMemo<SearchHit | null>(() => {
    return search?.hits.find((hit) => hit.chunkId === selectedChunkId) ?? search?.hits[0] ?? null;
  }, [search, selectedChunkId]);

  const submitSearch = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (groups.length === 0) return;
    setBusy('search');
    setError(null);
    try {
      const result = await requestJson<SearchResponse>('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, groups })
      });
      setSearch(result);
      setSelectedChunkId(result.hits[0]?.chunkId ?? null);
      setNotice(`${result.hits.length} evidence candidates ranked in ${result.trace.durationMs.toFixed(2)} ms.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Search failed.');
    } finally {
      setBusy(null);
    }
  };

  const toggleGroup = (group: string) => {
    setGroups((current) => current.includes(group) ? current.filter((item) => item !== group) : [...current, group]);
  };

  const runMutation = async (action: 'damage' | 'rebuild' | 'evaluate') => {
    setBusy(action);
    setError(null);
    try {
      const url = action === 'evaluate' ? '/api/evaluations/run' : `/api/index/${action}`;
      const result = await requestJson<EvaluationReport | { evaluation: EvaluationReport }>(url, { method: 'POST' });
      const evaluation = 'evaluation' in result ? result.evaluation : result;
      setNotice(action === 'damage' ? 'A source document vanished from the derived index. The release gate caught it.' : action === 'rebuild' ? 'Index rebuilt from canonical documents. Evidence restored.' : `Evaluation complete: ${evaluation.status}.`);
      await refresh();
      if (action !== 'evaluate') await submitSearch();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Mutation failed.');
    } finally {
      setBusy(null);
    }
  };

  if (!overview || !search) {
    return <main className="loading-screen"><span>INDEXPROOF</span><strong>{error ?? 'Building retrieval lanes…'}</strong></main>;
  }

  const { health, latestEvaluation } = overview;

  return (
    <div id="top" className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Indexproof home">
          <span className="brand-mark">IP</span>
          <span>INDEXPROOF <small>/08</small></span>
        </a>
        <div className="topbar-center">SEARCH QUALITY WORKBENCH</div>
        <div className={`live-state ${health.state === 'READY' ? 'is-ready' : 'is-degraded'}`}>
          <span className="live-dot" /> {health.state}
        </div>
      </header>

      <main>
        <section className="hero section-frame">
          <div className="eyebrow-row">
            <span>CORPUS / OPERATIONS KNOWLEDGE</span>
            <span>INDEX V{health.version.toString().padStart(2, '0')}</span>
            <span>ACCESS FILTER / PRE-RANK</span>
          </div>
          <div className="hero-grid">
            <div className="hero-copy">
              <p className="kicker">RETRIEVAL THAT SHOWS ITS WORK</p>
              <h1>The answer<br />is not enough.</h1>
              <p className="hero-deck">Indexproof finds the right source, explains why it ranked, and fails the release when retrieval stops being trustworthy.</p>
            </div>
            <aside className={`quality-ticket ${latestEvaluation.status === 'PASS' ? 'pass' : 'hold'}`}>
              <div className="ticket-top"><span>RELEASE GATE</span><strong>{latestEvaluation.status}</strong></div>
              <div className="ticket-score">{formatPercent(latestEvaluation.ndcgAtFive)}</div>
              <div className="ticket-label">NDCG @ 5</div>
              <dl>
                <div><dt>MRR</dt><dd>{latestEvaluation.meanReciprocalRank.toFixed(3)}</dd></div>
                <div><dt>RECALL @ 5</dt><dd>{formatPercent(latestEvaluation.recallAtFive)}</dd></div>
                <div><dt>ACL LEAKS</dt><dd>{latestEvaluation.aclLeaks}</dd></div>
              </dl>
              <div className="ticket-cut" />
            </aside>
          </div>
        </section>

        <section className="signal-strip" aria-label="Index signals">
          <article><span>DOCUMENTS</span><strong>{health.documents}</strong><small>2 ORGANIZATIONS</small></article>
          <article><span>INDEXED CHUNKS</span><strong>{health.chunks}</strong><small>CONTENT ADDRESSED</small></article>
          <article><span>QUERY CASES</span><strong>{latestEvaluation.cases.length}</strong><small>VERSIONED CONTRACT</small></article>
          <article><span>FINGERPRINT</span><strong className="fingerprint">{health.fingerprint}</strong><small>SHA-256 / 64 BIT</small></article>
        </section>

        <section className="workbench section-frame">
          <div className="section-heading">
            <div><span>01 / QUERY LAB</span><h2>Find the source.<br />Keep the receipt.</h2></div>
            <p>{notice}</p>
          </div>

          <form className="search-console" onSubmit={submitSearch}>
            <label htmlFor="query">QUESTION</label>
            <div className="search-line">
              <span>?</span>
              <input id="query" value={query} onChange={(event) => setQuery(event.target.value)} autoComplete="off" />
              <button type="submit" disabled={busy === 'search' || groups.length === 0}>{busy === 'search' ? 'RANKING…' : 'SEARCH ↗'}</button>
            </div>
            <div className="scope-row">
              <span>ACCESS LENS</span>
              {overview.groups.map((group) => (
                <button className={groups.includes(group) ? 'scope active' : 'scope'} type="button" key={group} onClick={() => toggleGroup(group)}>{group.toUpperCase()}</button>
              ))}
              <small>{groups.length === 0 ? 'Select at least one group.' : 'Filters execute before retrieval.'}</small>
            </div>
          </form>

          {error && <div className="error-banner" role="alert">{error}</div>}

          <div className="result-layout">
            <div className="result-list">
              <div className="panel-label"><span>RANKED EVIDENCE</span><span>{search.hits.length} HITS</span></div>
              {search.hits.map((hit) => (
                <button className={selectedHit?.chunkId === hit.chunkId ? 'result-card selected' : 'result-card'} key={hit.chunkId} onClick={() => setSelectedChunkId(hit.chunkId)}>
                  <span className="result-rank">{hit.rank.toString().padStart(2, '0')}</span>
                  <span className="result-main">
                    <span className="result-kind">{hit.kind} / {hit.heading}</span>
                    <strong>{hit.title}</strong>
                    <span className="result-path">{hit.path}</span>
                  </span>
                  <span className="result-score">{hit.scores.final.toFixed(3)}<small>FINAL</small></span>
                </button>
              ))}
            </div>

            <article className="evidence-card">
              <div className="panel-label"><span>EVIDENCE RECEIPT</span><span>{selectedHit ? `RANK ${selectedHit.rank}` : 'EMPTY'}</span></div>
              {selectedHit && (
                <>
                  <div className="evidence-stamp">VERIFIED SOURCE</div>
                  <p className="evidence-kind">{selectedHit.kind.toUpperCase()} / UPDATED {formatDate(selectedHit.updatedAt).toUpperCase()}</p>
                  <h3>{selectedHit.heading}</h3>
                  <blockquote>{selectedHit.excerpt}</blockquote>
                  <div className="citation-block"><span>CITATION</span><code>{selectedHit.citation}</code></div>
                  <div className="term-row">{selectedHit.matchedTerms.map((term) => <span key={term}>{term}</span>)}</div>
                  <div className="score-grid">
                    <div><span>LEXICAL</span><strong>{selectedHit.scores.lexical.toFixed(3)}</strong></div>
                    <div><span>SEMANTIC</span><strong>{selectedHit.scores.semantic.toFixed(3)}</strong></div>
                    <div><span>AUTHORITY</span><strong>{selectedHit.scores.authority.toFixed(2)}</strong></div>
                    <div><span>FRESHNESS</span><strong>{selectedHit.scores.freshness.toFixed(2)}</strong></div>
                  </div>
                </>
              )}
            </article>
          </div>

          <div className="trace-ribbon">
            <div><span>TOTAL CHUNKS</span><strong>{search.trace.totalChunks}</strong></div>
            <div className="trace-blocked"><span>ACL EXCLUDED</span><strong>{search.trace.aclExcluded}</strong></div>
            <div><span>LEXICAL LANE</span><strong>{search.trace.lexicalCandidates}</strong></div>
            <div><span>SEMANTIC LANE</span><strong>{search.trace.semanticCandidates}</strong></div>
            <div><span>FUSED SET</span><strong>{search.trace.fusedCandidates}</strong></div>
            <div><span>DURATION</span><strong>{search.trace.durationMs.toFixed(2)} ms</strong></div>
          </div>
        </section>

        <section className="pipeline section-frame">
          <div className="section-heading compact">
            <div><span>02 / RETRIEVAL PIPELINE</span><h2>Private first.<br />Rank second.</h2></div>
            <p>A document that cannot be read never gets to influence a score.</p>
          </div>
          <div className="pipeline-grid">
            {[
              ['01', 'ACCESS FILTER', 'Organization and group policy reduce the corpus before candidate generation.'],
              ['02', 'LEXICAL LANE', 'BM25-style term scoring protects exact names, codes, and operational language.'],
              ['03', 'SEMANTIC LANE', 'Deterministic vectors recover meaning when the wording does not match exactly.'],
              ['04', 'RANK FUSION', 'Reciprocal rank fusion combines independent lanes without pretending their scores are equal.'],
              ['05', 'EVIDENCE', 'Authority, freshness, excerpts, and stable citations create an inspectable receipt.']
            ].map(([number, title, copy], index) => (
              <article key={number}><span>{number}</span><div><strong>{title}</strong><p>{copy}</p></div>{index < 4 && <i>→</i>}</article>
            ))}
          </div>
        </section>

        <section className="evaluation section-frame">
          <div className="section-heading">
            <div><span>03 / RELEVANCE GATE</span><h2>Search quality is<br />a release contract.</h2></div>
            <div className="evaluation-actions">
              <button onClick={() => void runMutation('evaluate')} disabled={busy !== null}>RUN SUITE ↗</button>
              <button className={health.state === 'READY' ? 'danger' : 'repair'} onClick={() => void runMutation(health.state === 'READY' ? 'damage' : 'rebuild')} disabled={busy !== null}>
                {health.state === 'READY' ? 'DROP SOURCE CHUNKS' : 'REBUILD INDEX'} ↗
              </button>
            </div>
          </div>

          <div className="evaluation-grid">
            <aside className={`gate-card ${latestEvaluation.status.toLowerCase()}`}>
              <span>CURRENT VERDICT</span>
              <strong>{latestEvaluation.status}</strong>
              <p>{latestEvaluation.status === 'PASS' ? 'Every known query found its expected evidence without crossing an access boundary.' : 'A known retrieval contract is broken. This index should not ship.'}</p>
              <div><span>BUILT</span><code>{formatDate(health.lastBuiltAt)}</code></div>
            </aside>
            <div className="case-table">
              <div className="case-row case-head"><span>CASE</span><span>MRR</span><span>RECALL</span><span>NDCG</span><span>STATE</span></div>
              {latestEvaluation.cases.map((testCase) => (
                <div className="case-row" key={testCase.id}>
                  <span><strong>{testCase.id.replace('eval_', '').replaceAll('_', ' ')}</strong><small>{testCase.query}</small></span>
                  <span>{testCase.reciprocalRank.toFixed(2)}</span>
                  <span>{formatPercent(testCase.recallAtFive)}</span>
                  <span>{testCase.ndcgAtFive.toFixed(2)}</span>
                  <span className={testCase.passed ? 'case-pass' : 'case-hold'}>{testCase.passed ? 'PASS' : 'HOLD'}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="catalog section-frame">
          <div className="section-heading compact">
            <div><span>04 / SOURCE CATALOG</span><h2>Canonical documents.<br />Disposable index.</h2></div>
            <p>The index can be rebuilt. The authored source remains the authority.</p>
          </div>
          <div className="catalog-grid">
            {overview.documents.map((document, index) => (
              <article key={document.id}>
                <span>{(index + 1).toString().padStart(2, '0')}</span>
                <div><small>{document.kind.toUpperCase()}</small><strong>{document.title}</strong><code>{document.path}</code></div>
                <time>{formatDate(document.updatedAt)}</time>
              </article>
            ))}
          </div>
        </section>

        <section className="audit section-frame">
          <div className="section-heading compact">
            <div><span>05 / CONTROL HISTORY</span><h2>Nothing quietly<br />changes the answer.</h2></div>
            <p>Builds, failures, repairs, and gates leave a durable trail.</p>
          </div>
          <div className="audit-list">
            {overview.audit.map((entry) => (
              <article key={entry.id}><span className="audit-dot" /><strong>{entry.action}</strong><code>{entry.actor}</code><p>{JSON.stringify(entry.detail)}</p><time>{formatDate(entry.createdAt)}</time></article>
            ))}
          </div>
        </section>
      </main>

      <footer>
        <span>INDEXPROOF / SEARCH SYSTEMS / AUG 2026</span>
        <span>REACT · TYPESCRIPT · FASTIFY · SQLITE · HYBRID RETRIEVAL · SSE</span>
      </footer>
    </div>
  );
}
