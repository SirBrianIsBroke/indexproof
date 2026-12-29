# Security policy

## Supported version

The latest commit on `main` is the supported demonstration version.

## Reporting a vulnerability

Please do not open a public issue for a suspected access-control bypass, cross-tenant leak, secret exposure, unsafe mutation, or dependency vulnerability. Contact the repository owner privately with:

- the affected route or retrieval stage;
- the caller organization and groups;
- the document or metadata that became visible;
- reproduction steps;
- expected and observed behavior.

## Trust boundaries

Canonical documents supply the access policy, even if the derived index is stale. The server grants the demo operator a fixed organization and group list. Sessions are local to one process. Event streams carry refresh notifications only. Health and evaluation totals describe the shared fictional corpus.

The following are untrusted:

- query text;
- document bodies;
- titles, headings, and paths;
- stored vectors and derived chunks;
- browser requests;
- generated excerpts;
- evaluation output consumed by another system.

Access filters run before lexical statistics, semantic similarity, fusion, snippets, or traces. The test corpus includes a keyword-stuffed document in another tenant specifically to prove that boundary.

## Production hardening

Before using this design in production:

- replace automatic enrollment with verified per-user grants;
- load a rotated operator secret from a managed secret store;
- bind destructive index actions to privileged roles and an approval trail;
- enforce TLS and origin policy at the edge;
- coordinate request budgets across instances;
- validate document type, size, origin, and content before ingestion;
- isolate tenant indexes or enforce equivalent database-level policy;
- encrypt source documents and backups at rest;
- use opaque source identifiers when paths contain sensitive structure;
- add structured security logs without recording protected document bodies;
- review embeddings and snippets for data residency requirements;
- pin dependencies and keep the automated audit green.

The local demo is bound to `127.0.0.1` by default. It is not an internet deployment configuration.
