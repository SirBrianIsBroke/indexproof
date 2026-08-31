# Contributing

Indexproof is a focused reference implementation. Changes should make retrieval behavior easier to trust, inspect, or operate.

## Local checks

```bash
npm install
npm run verify
```

Pull requests should include:

- the user or operator problem being solved;
- the retrieval, access, or data boundary affected;
- tests that prove the intended behavior and its failure case;
- screenshots when the workbench changes;
- documentation updates when an API or contract changes.

Avoid introducing a hosted dependency when a deterministic fixture proves the same contract. If a provider adapter is added, keep the offline path working so CI remains reproducible.

## Retrieval changes

Ranking changes must run against the complete evaluation suite. Do not improve one query by removing or weakening another case. New corpus behavior should arrive with a versioned query and explicit expected source.

## Security changes

Authorization must remain ahead of candidate generation. A design that retrieves private content and filters it later is not acceptable, even when the final result looks correct.
