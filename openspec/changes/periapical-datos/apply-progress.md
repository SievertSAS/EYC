# Apply progress: periapical-datos

## PR1 (tasks 0.1, 1.1-1.6) - done locally, not pushed

Commits: 6326dec docs, a9e0c44 migration 058 + drift guard, b5f1f37 shared-tables guard, f007885 Docker harness.
TDD: 1.1 RED (file missing) -> 1.2 GREEN 24/24; 1.3 RED (module missing) -> 1.4 GREEN 11/11; 1.5 RED (empty migration, exit 3) -> GREEN (exit 0, 33 PASS, 058 applied twice).
Deviation: 058 reset trigger also blocks a non-coordinator admin (programador) from changing a set baseline (design: coordinator-only).
Authored lines vs origin/main...HEAD (excl. openspec): 934 (813 without the snapshot file; 700 without the harness commit).
Note: origin/main now has 057 (PR #238 merged); branch needs merge/rebase of main.
PR2 (2.x) not started.

## Orchestrator follow-up (2026-12-14)

- Merged origin/main (includes 057 trigger fix, PR #238) into the branch.
- Removed the column snapshot test (`tablas-compartidas.test.ts` + `__snapshots__`): it read the
  stale `src/lib/supabase/types.ts`, and design.md had chosen the migration scan instead
  (user decision, size: ~813 authored lines with the Docker harness kept).
- Pre-existing flaky tests under load (not caused by this change; follow-up):
  `pre-informe-metodologia-no-aplica.test.tsx` (waitFor 20 vs 21 sections) and
  `sync-engine.test.ts` (1200-row pagination, 5 s timeout). Both pass isolated and on rerun.

## PR2 (tasks 2.1-2.6, 3.x) - done locally, not pushed

TDD: 2.1 RED (verno 26, no peri_* stores; `sync-periapical.test.ts` db.peri_* undefined) -> 2.2 GREEN (types.ts + Dexie v27, no `.upgrade()`).
2.3 hand-patched `supabase/types.ts` (3 tables only, +175 lines). 2.4 SEEDED guard extended; negative check (dropping `kerma_base_mgy` from Insert) makes it fail, restored. 2.5 SYNC_TABLES/TABLE_LABELS block after conv_evidencias; round-trip + soft-delete propagation tests with the fake supabase in `src/lib/supabase/sync-periapical.test.ts`; sync-classification unchanged and passing. 2.6 header of convencional types.
Extra: `recovery.test.ts` expected verno 26 -> 27 (found by test:coverage).
Checks: parity 6/6 twice (CI=true), coverage 118 files / 1469 tests green, tsc, eslint, format:check clean. No UI/evaluator/PDF/package registration; `canCreateVisitFor("PERIAPICAL")` untouched.
