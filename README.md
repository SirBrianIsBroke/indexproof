# Indexproof

[![Verify](https://github.com/SirBrianIsBroke/indexproof/actions/workflows/ci.yml/badge.svg)](https://github.com/SirBrianIsBroke/indexproof/actions/workflows/ci.yml)

Indexproof is a secure hybrid retrieval and search quality workbench.

I built it around a problem that gets hidden behind a lot of confident AI demos: finding *an* answer is easy. Proving that the right source was eligible, retrieved, ranked, and cited is the actual engineering work.

Indexproof filters access before retrieval, runs independent lexical and semantic candidate lanes, fuses their ranks, attaches inspectable evidence receipts, and holds the release when a known query stops finding its canonical source.

![Indexproof search quality workbench](docs/indexproof-dashboard.png)

**Project started:** August 2026  
**Current status:** Working MVP

## What it proves

- Organization and group policy execute before either retrieval lane.
- A keyword-stuffed document from another tenant cannot enter candidates, scores or citations. The trace includes aggregate exclusion counts.
- BM25-style lexical ranking protects exact operational language.
- Deterministic semantic vectors recover related meaning without an external model dependency.
- Reciprocal rank fusion combines lanes without pretending their raw scores share one scale.
- Authority, freshness, and heading coverage rerank fused evidence.
- Results are diversified by source document and include stable citation receipts.
- A versioned query suite tracks MRR, recall at five, NDCG at five, and access-control leakage.
- Canonical documents can rebuild a damaged derived index.
- Search, evaluation, index state, and recovery are exposed through a responsive React operations surface.

The seeded corpus contains twelve operational documents, including a deliberately irresistible cross-tenant decoy. The healthy deterministic run produces:

| Signal | Result |
| --- | ---: |
| Documents | 12 |
| Indexed chunks | 32 |
| Evaluation cases | 6 |
| Mean reciprocal rank | 1.000 |
| Recall @ 5 | 100% |
| NDCG @ 5 | 1.000 |
| ACL leaks | 0 |
| Release gate | `PASS` |

## Run it locally

Requirements:

- Node.js 22.12 or newer
- npm 10 or newer

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:5177](http://127.0.0.1:5177).

The API runs on `http://127.0.0.1:3008`. SQLite data is created in `.data/` and ignored by git.

## Try the retrieval path

The workbench opens with this question:

> How do we fail over a regional queue without duplicating customer actions?

The top result should be the recovery section from the regional queue failover runbook. The evidence receipt shows the excerpt, citation, matched terms, lexical score, semantic score, authority, and freshness.

Change the access lens and search for:

- `How should support roll over a SAML certificate with a rollback window?`
- `What is the safe sequence for rotating webhook signing secrets?`
- `An invoice does not match usage rollups. What should finance rebuild?`

The billing runbook is visible to finance and engineering, but not support. An executive-only document and the foreign tenant decoy are excluded before candidate generation.

## Try the failure path

Select **Drop source chunks** in the relevance gate.

Indexproof removes the failover runbook's derived chunks without changing its canonical document. The next evaluation changes from `PASS` to `HOLD`, the failover case falls to zero recall, the index fingerprint changes, and the workbench reports a degraded index.

Select **Rebuild index** to regenerate every chunk and vector from canonical source documents. The gate returns to `PASS` and the recovery is appended to the audit trail.

The overview opens an eight-hour demo session. The server grants Atlas engineering, support and finance access. Group buttons narrow those grants. Search, index actions and event streams require the cookie. Browser writes require an allowed origin. Set `INDEXPROOF_DEMO_KEY` to restrict index actions to an operator sending `x-indexproof-key`. The browser can still search. Set `INDEXPROOF_ORIGIN` for an HTTPS proxy.

## Architecture

```mermaid
flowchart LR
  D[Canonical documents] --> C[Section chunker]
  C --> V[Deterministic vectors]
  C --> I[(SQLite derived index)]
  V --> I

  Q[Query + access context] --> A[Pre-retrieval ACL]
  I --> A
  A --> L[Lexical lane]
  A --> S[Semantic lane]
  L --> F[Reciprocal rank fusion]
  S --> F
  F --> R[Authority + freshness rerank]
  R --> E[Evidence receipts]

  T[Versioned query cases] --> G[Relevance gate]
  E --> G
  G --> O[React workbench + SSE]
```

The authored document is the source of truth. Chunks, vectors, scores, evaluation reports, and UI projections are derived state.

## Retrieval contract

### Access first

Every query carries an organization and one or more groups. A chunk is eligible only when its organization matches and either its group list is empty or the caller shares an allowed group.

That filter runs before document frequency, lexical scoring, vector similarity, or rank fusion. Post-filtering would still let private documents change public ranks and traces.

### Independent candidate lanes

The lexical lane uses term frequency, document frequency, document length normalization, and inverse document frequency. The semantic lane uses normalized hashed term and bigram vectors with cosine similarity.

The local vector implementation is intentionally deterministic. It makes the ranking contract reproducible and keeps CI offline. A production adapter could replace it with managed embeddings without changing the access, fusion, evaluation, or evidence boundaries.

### Rank fusion and evidence

Reciprocal rank fusion rewards agreement between independent lanes while remaining stable when their score distributions differ. Authority, source freshness, and heading coverage apply after fusion.

The final list allows one best chunk per source document. Every hit includes the selected section, excerpt, stable source path, score components, and normalized matching terms.

### Release gate

Six versioned cases represent operational questions across engineering, support, and finance. A case passes only when:

- its first relevant result appears in the top two;
- every expected document is present in the first five diversified sources;
- no result crosses the requested organization boundary.

The full gate passes only when every case passes.

## API surface

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service liveness |
| `GET` | `/api/overview` | Index health, documents, latest gate, audit, and default query |
| `POST` | `/api/search` | Hybrid retrieval with an explicit group context |
| `POST` | `/api/evaluations/run` | Execute the versioned relevance suite |
| `POST` | `/api/index/damage` | Remove one canonical source's derived chunks for the demo |
| `POST` | `/api/index/rebuild` | Rebuild the complete derived index |
| `GET` | `/api/stream` | Server-sent index and evaluation events |

Example search:

```bash
cookies=$(mktemp)
curl -c "$cookies" http://127.0.0.1:3008/api/overview
curl -b "$cookies" -H 'Origin: http://127.0.0.1:3008' -X POST http://127.0.0.1:3008/api/search \
  -H 'content-type: application/json' \
  -d '{
    "query": "safe webhook signing secret rotation",
    "groups": ["engineering"]
  }'
```

## Engineering decisions

- **Pre-rank authorization:** inaccessible content never participates in retrieval.
- **Deterministic offline embeddings:** CI proves ranking behavior without an API key or network variance.
- **Integer rank positions for fusion:** lexical and semantic lanes remain independently understandable.
- **Canonical-source rebuilds:** index repair cannot quietly invent missing content.
- **Evaluation over anecdotes:** relevance is a versioned contract, not one impressive screenshot.
- **SQLite WAL mode:** local writes, reads, audit history, and index recovery remain durable without infrastructure theater.
- **Bounded API inputs:** search bodies are schema validated and capped at 4 KiB.
- **Minimal code commentary:** names, types, tests, and docs carry the explanation without turning every line into narration.

## Tests

The suite covers:

- token normalization and deterministic vectors;
- section chunking and stable index fingerprints;
- cross-tenant and group access exclusion;
- expected ranking and result diversification;
- full relevance-gate pass and missing-source failure;
- SQLite seed, damage, and rebuild behavior;
- API validation, retrieval traces, mutation authorization, and recovery.

```bash
npm test
npm run verify
```

`npm run verify` runs linting, sixteen tests, the deterministic report, type checking, the Vite client build, and the compiled server build.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the API and Vite workbench |
| `npm test` | Run the deterministic test suite |
| `npm run demo` | Write `artifacts/latest-report.json` |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Check TypeScript without output |
| `npm run build` | Build the client and server |
| `npm start` | Run the compiled production server |
| `npm run verify` | Run the complete release check |

## Current limits

- The semantic lane uses a deterministic local embedding rather than a hosted model.
- The seeded corpus is intentionally small enough to inspect in one sitting.
- Document ingestion is represented by canonical seeded records instead of a crawler or file connector.
- Group policy demonstrates retrieval isolation but is not connected to an identity provider.
- Search evaluation uses binary document relevance rather than human-graded relevance levels.
- SQLite is the correct local boundary; a production deployment would move the index to a search engine or vector store selected from measured scale requirements.

Those are visible boundaries, not disguised production claims.

## Security

See [SECURITY.md](SECURITY.md) for the trust boundaries, reporting process, and production hardening notes.

## License

MIT
