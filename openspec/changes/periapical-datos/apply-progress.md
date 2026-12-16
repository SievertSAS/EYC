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
