# TOFSY archive check · 03B and 03D preparation

Run in this directory using the project's dependencies, Chrome, Node 20+, the pg 8 client available to Node and PG_BIN pointing to a local PostgreSQL bin directory. The Windows run used PostgreSQL 18.4, pg 8.16.3 and React 18.3.1.

```sh
node run.cjs --fixtures
node build.cjs
node ui.cjs
```

The runner creates its own temporary PostgreSQL cluster on loopback with a random password. It uses a reduced synthetic schema, representative order policies, the existing lookup and number allocator, and a deny-all document stub. It runs the proposed read SQL, verifies scope and role restrictions, runs the draft model, verifies the rollback and shuts down the cluster. No hosted database credentials are needed. Never run the fixture files in a shared database.

The offline page uses the tested React views with local routing and synthetic RPC responses. Auth, unrelated actions and clients are stubbed. The browser test checks 320, 390 and 1280 px, linked drafts, collisions and leading zeroes, archive isolation, source sections, fees, keyboard controls, missing values and role gates. Archive promotion is absent from the UI for every role. Draft simulation is restricted to the disposable SQL tests. No network requests or order mutations are expected.

## Deployment boundary

- `supabase/review/arch_03b_reported_installation.sql` corresponds to deployed read migration `20261222231247` on kairi-os. Do not reapply it. The user-facing projection returns an ID map for visible orders. Archive metadata is limited to authorized detail requests. Keep the private schemas outside the exposed API schemas.
- The proposal targets the pre-03B function at migration 20261222205944. Check for changes to the function, policies, grants and feature flags before approval. Confirm the deployed RPC definitions and permissions before enabling the UI. For rollback restore the old frontend and then use `arch_03b_rollback.sql`.
- `draft.sql` exists only in the disposable test schema. It models closed permits, a source-scoped transaction lock, an immutable archive, explicit approval, required draft fields and a single allocation. The concurrency test holds the first transaction open until the second connection is observed waiting. A forced failure on the final link checks rollback after allocation.
- The draft model covers the synthetic curtain examples and zero accessories. Production triggers, accessory conversion, multi-height corrections, identity/hash compatibility with the pilot receiver, agent assignment, final field rules and role policy still require review. No live promotion function or listener is added.
