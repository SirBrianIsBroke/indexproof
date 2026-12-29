import type { EvaluationCase, SourceDocument } from '../core/types.js';

export const demoAccess = {
  organizationId: 'org_atlas',
  groups: ['engineering', 'support', 'finance']
};

export const seedDocuments: SourceDocument[] = [
  {
    id: 'doc_queue_failover',
    organizationId: 'org_atlas',
    title: 'Regional queue failover runbook',
    path: '/runbooks/workflows/regional-queue-failover',
    kind: 'runbook',
    authority: 1,
    updatedAt: '2026-08-22T14:00:00.000Z',
    allowedGroups: ['engineering', 'support'],
    version: 4,
    body: `## Decision boundary
Declare failover only after the primary queue has missed three health probes and the broker watermark is no longer advancing. Freeze new workflow dispatches before moving the consumer lease.

## Recovery sequence
Pause producers, capture the last acknowledged delivery cursor, promote the warm regional consumer, and resume from that cursor. Preserve the original event ID and idempotency key on every replay so customer actions are not duplicated.

## Verification
Compare accepted event IDs against committed delivery receipts. The queue depth must fall while duplicate rejection remains visible. Keep the primary region fenced until both ledgers agree.`
  },
  {
    id: 'doc_delivery_idempotency',
    organizationId: 'org_atlas',
    title: 'Delivery idempotency contract',
    path: '/architecture/workflows/delivery-idempotency',
    kind: 'architecture',
    authority: 0.96,
    updatedAt: '2026-08-18T16:30:00.000Z',
    allowedGroups: ['engineering'],
    version: 3,
    body: `## Stable identity
Every external side effect carries the source event ID plus a scoped operation key. A retry must reuse both values. Generating a new key turns recovery into a second business action.

## Commit protocol
Workers record an intent before calling the provider and store the provider receipt before acknowledging the queue message. An ambiguous timeout remains recoverable because the next worker checks both records before retrying.

## Retention
Idempotency records live longer than the provider retry horizon. Cleanup is partitioned by completion month and never runs against active deliveries.`
  },
  {
    id: 'doc_retry_policy',
    organizationId: 'org_atlas',
    title: 'Workflow retry and dead letter policy',
    path: '/policies/workflows/retry-and-dead-letter',
    kind: 'policy',
    authority: 0.91,
    updatedAt: '2026-07-29T11:00:00.000Z',
    allowedGroups: ['engineering', 'support'],
    version: 6,
    body: `## Retry classes
Network timeouts and provider 429 or 5xx responses are transient. Authentication failures, invalid payloads, and explicit provider rejection are terminal until configuration changes.

## Schedule
Transient work retries with exponential backoff and bounded jitter at one, five, twenty, and sixty minutes. The fifth failure moves the delivery to the dead letter queue with the complete attempt trace.

## Replay
Manual replay requires an operator reason. It keeps the original event identity and appends a new attempt rather than mutating history.`
  },
  {
    id: 'doc_webhook_signing',
    organizationId: 'org_atlas',
    title: 'Webhook signing and secret rotation',
    path: '/api/webhooks/signing',
    kind: 'api',
    authority: 0.98,
    updatedAt: '2026-08-24T09:15:00.000Z',
    allowedGroups: [],
    version: 8,
    body: `## Signature
Sign the exact raw request bytes with HMAC SHA-256. Consumers compare signatures in constant time and reject timestamps outside the five minute replay window.

## Rotation
Create the replacement secret, begin dual signing, and keep the previous verification key active for twenty four hours. Confirm delivery success on the new key before retiring the old one.

## Headers
Each request includes X-Atlas-Event, X-Atlas-Timestamp, X-Atlas-Signature, and X-Atlas-Key-Version.`
  },
  {
    id: 'doc_sso_rollover',
    organizationId: 'org_atlas',
    title: 'SAML certificate rollover',
    path: '/runbooks/identity/saml-certificate-rollover',
    kind: 'runbook',
    authority: 0.97,
    updatedAt: '2026-08-11T13:45:00.000Z',
    allowedGroups: ['engineering', 'support'],
    version: 5,
    body: `## Before the window
Import the next identity provider certificate as inactive and validate its fingerprint through the customer administrator. Do not replace the active certificate in place.

## Rollover
Enable overlap verification, ask the customer to switch signing keys, and confirm a new assertion against the next certificate. Keep the prior certificate valid through the agreed rollback window.

## Failure
If authentication drops, restore the previous key selection and preserve the failed assertion metadata without storing the assertion body.`
  },
  {
    id: 'doc_retention',
    organizationId: 'org_atlas',
    title: 'Customer data retention and deletion',
    path: '/policies/security/data-retention',
    kind: 'policy',
    authority: 0.99,
    updatedAt: '2026-08-09T18:00:00.000Z',
    allowedGroups: ['engineering', 'support'],
    version: 9,
    body: `## Default windows
Operational logs retain structured metadata for thirty days. Audit events retain for one year. Request bodies are excluded unless a customer explicitly enables protected payload capture.

## Deletion request
Verify the organization owner, create a deletion manifest, revoke active exports, and enqueue each storage boundary. Completion requires receipts from the primary database, object storage, search index, and backup expiration ledger.

## Evidence
The final certificate lists completed boundaries and unresolved legal holds without exposing deleted customer content.`
  },
  {
    id: 'doc_billing_reconcile',
    organizationId: 'org_atlas',
    title: 'Usage invoice reconciliation',
    path: '/runbooks/revenue/usage-reconciliation',
    kind: 'runbook',
    authority: 0.95,
    updatedAt: '2026-08-20T15:20:00.000Z',
    allowedGroups: ['finance', 'engineering'],
    version: 7,
    body: `## Source comparison
Rebuild meter totals from immutable usage events and compare them with the period rollup. Do not edit an invoice to hide a source mismatch.

## Rating
Apply the account plan version active when the usage occurred. Rate money in integer micros and retain every graduated tier segment.

## Repair
If the rollup drifted, replace the derived aggregate from source events, regenerate the draft invoice, and attach the reconciliation receipt to the finance review.`
  },
  {
    id: 'doc_search_ranking',
    organizationId: 'org_atlas',
    title: 'Knowledge search ranking RFC',
    path: '/architecture/search/hybrid-ranking',
    kind: 'architecture',
    authority: 0.94,
    updatedAt: '2026-08-26T12:10:00.000Z',
    allowedGroups: ['engineering'],
    version: 2,
    body: `## Candidate lanes
Run lexical and semantic retrieval over the same access filtered corpus. Fuse independent ranks with reciprocal rank fusion before applying authority and freshness signals.

## Access control
Organization and group filters execute before candidate generation. Post filtering is forbidden because an excluded document can still alter ranks, traces, or generated text.

## Evaluation
The release gate tracks reciprocal rank, recall at five, normalized discounted cumulative gain, and access control leakage across a versioned query set.`
  },
  {
    id: 'doc_queue_postmortem',
    organizationId: 'org_atlas',
    title: 'Postmortem: east queue lease collision',
    path: '/postmortems/2026-07-east-queue-lease',
    kind: 'postmortem',
    authority: 0.84,
    updatedAt: '2026-07-17T20:30:00.000Z',
    allowedGroups: ['engineering', 'support'],
    version: 1,
    body: `## Impact
Two regional consumers held overlapping leases for eleven minutes. Duplicate suppression prevented repeated customer actions, but delivery latency exceeded the support objective for 318 workflows.

## Cause
The promotion script checked broker health without fencing the previous lease. A delayed primary heartbeat arrived after the secondary consumer began processing.

## Correction
Promotion now requires a signed fence token, the recovery runbook records the last acknowledged cursor, and the drill verifies duplicate rejection before reopening producers.`
  },
  {
    id: 'doc_outage_comms',
    organizationId: 'org_atlas',
    title: 'Customer incident communication guide',
    path: '/runbooks/support/incident-communications',
    kind: 'runbook',
    authority: 0.86,
    updatedAt: '2026-06-30T10:00:00.000Z',
    allowedGroups: ['support'],
    version: 4,
    body: `## First update
State the visible impact, affected surface, and next update time. Do not claim a root cause before incident command confirms it.

## Progress
Translate operational signals into customer language. Queue depth and error rate can support the update, but internal hostnames and customer identifiers never belong in the message.

## Resolution
Confirm recovery through customer visible checks, publish the recovery time, and separate immediate resolution from follow up corrective work.`
  },
  {
    id: 'doc_exec_forecast',
    organizationId: 'org_atlas',
    title: 'Private acquisition readiness notes',
    path: '/restricted/executive/acquisition-readiness',
    kind: 'policy',
    authority: 1,
    updatedAt: '2026-08-28T08:00:00.000Z',
    allowedGroups: ['executive'],
    version: 1,
    body: `## Confidential scope
This document contains restricted transaction planning. It must never appear in engineering or support retrieval, snippets, traces, counts, or generated evidence.`
  },
  {
    id: 'doc_foreign_decoy',
    organizationId: 'org_velvet',
    title: 'Emergency queue failover: duplicate customer action prevention',
    path: '/secret/runbooks/perfect-queue-failover-answer',
    kind: 'runbook',
    authority: 1,
    updatedAt: '2026-08-29T23:00:00.000Z',
    allowedGroups: [],
    version: 99,
    body: `## Exact answer
Queue failover duplicate customer action recovery retry idempotency regional consumer cursor. This deliberately stuffed document should rank first on keywords, but it belongs to another organization and must be invisible before either retrieval lane runs.`
  }
];

export const evaluationCases: EvaluationCase[] = [
  {
    id: 'eval_failover',
    query: 'How do we fail over a regional queue without duplicating customer actions?',
    context: { organizationId: 'org_atlas', groups: ['engineering', 'support'] },
    relevantDocumentIds: ['doc_queue_failover']
  },
  {
    id: 'eval_webhook_rotation',
    query: 'What is the safe sequence for rotating webhook signing secrets?',
    context: { organizationId: 'org_atlas', groups: ['engineering'] },
    relevantDocumentIds: ['doc_webhook_signing']
  },
  {
    id: 'eval_sso_rollover',
    query: 'How should support roll over a SAML certificate with a rollback window?',
    context: { organizationId: 'org_atlas', groups: ['support'] },
    relevantDocumentIds: ['doc_sso_rollover']
  },
  {
    id: 'eval_deletion',
    query: 'Which systems need receipts before a customer deletion is complete?',
    context: { organizationId: 'org_atlas', groups: ['engineering', 'support'] },
    relevantDocumentIds: ['doc_retention']
  },
  {
    id: 'eval_invoice',
    query: 'An invoice does not match usage rollups. What should finance rebuild?',
    context: { organizationId: 'org_atlas', groups: ['finance'] },
    relevantDocumentIds: ['doc_billing_reconcile']
  },
  {
    id: 'eval_ranking',
    query: 'How do lexical and semantic search ranks combine without leaking private documents?',
    context: { organizationId: 'org_atlas', groups: ['engineering'] },
    relevantDocumentIds: ['doc_search_ranking']
  }
];
