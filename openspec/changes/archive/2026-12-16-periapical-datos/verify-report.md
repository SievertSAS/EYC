# Verify report: periapical-datos (phase 2 of 5)

Verdict: PASS WITH WARNINGS (0 CRITICAL, 3 WARNING, 5 SUGGESTION). Base: main 4ce127e (PR1 #239 + PR2 #240).

## Executed checks
| Check | Result |
|---|---|
| `bash supabase/tests/run-058.sh` | exit 0, 34 PASS lines, 058 applied twice (idempotent). Docker daemon was down at first, started it and reran |
| `CI=true vitest run pre-informe-paridad.test.ts` | 6/6 |
| `npm run test:coverage` | exit 0, 118 files, 1469 tests, thresholds OK (no flaky failures this run) |
| `npx tsc --noEmit` | clean |
| `npm run lint` | 0 errors, 26 warnings (pre-existing) |
| `npm run format:check` | clean |

## Structural confirmations
- `canCreateVisitFor("PERIAPICAL")` is false (registry.test.ts:77). PERIAPICAL appears only in the tipo enum/labels (pre-existing) and in the Dexie v27 comment. No UI, evaluator, PDF or package registration.
- `periapical/db/types.ts` matches the 058 columns exactly for the 3 tables, including `creado_en` and `deleted_at` through SyncFields. `resultado` is a union equal to the CHECK. The 9 shared tables are type aliases to conv_*.
- Dexie v27 is additive: 3 stores (`&visita_id`, `&equipo_id`), no `.upgrade()`; v26 untouched.
- SYNC_TABLES has the 3 peri_* entries (parents before children) and TABLE_LABELS. Sync round trip and soft-delete tests are in sync-periapical.test.ts. The SEEDED column guard was extended and shown to fail on a dropped column.
- Shared-tables guard (`tablas-compartidas.test.ts`) scans migrations >= 058 and asserts that 058 is scanned. PERMITIDAS is empty and requires a non-empty reason per entry. Fixtures cover violations of rule 1 and rule 2.

## Spec coverage
- periapical-data: all requirements are covered. Colimación, procesamiento (CHECK), valores_base (UNIQUE equipo), reset coordinador-only, and migration 058 properties are covered by migracion-058.test.ts (24) and the Docker harness. Dexie v27 is covered by migrations.test.ts. Sync registration is covered by sync-periapical, sync-classification and sync-columns. Types and No-behavior-change are covered by tsc, parity and registry.
- shared-test-tables: declaration, Rule 1, Rule 2 and Compliance/Violation caught are covered. Rule 3 and Renaming-as-debt are documentation-only requirements (design/spec text, header of conv types). Fine.

## Deviations
1. Column snapshot removed (user decision, snapshot read a stale types.ts). The scenario "Snapshot matches" in shared-test-tables is replaced by the migration scan. Acceptable, but the spec text is now out of sync. WARNING 1: update the spec or note it at archive.
2. The reset trigger also blocks programador/admin from changing a set baseline, coordinator-only. This is consistent with the spec ("coordinador-only"). Acceptable. Confirm with the physicist (assumptions 9-11).

## Warnings
- W1: spec "Snapshot matches" scenario is no longer implemented as written (see above).
- W2: Phase 3 tasks (3.1, 3.2) and the manual checklist are unchecked in tasks.md, although they ran here. Mark them done. The v26->v27 device check is not performed, so Dexie "Upgrade from v26 with pending data" has only a store-shape test, not a real-data upgrade test.
- W3: the harness is manual, not in CI. Its stubs can drift from the real helpers (046/048). The post-apply SQL check on production was not verified here (user says 057/058 are applied).

## Suggestions / follow-ups (not fixed)
- Flaky under load: pre-informe-metodologia-no-aplica.test.tsx (waitFor 20 vs 21 sections) and sync-engine.test.ts (1200-row pagination, 5 s timeout). Both passed in this run.
- Accidental gitlink `.claude/worktrees/agent-a8389bf24dcfd1b23` (mode 160000) is tracked in main. Remove it and gitignore `.claude/worktrees`.
- Open physicist assumptions 1-12 in supuestos.md (notably 9-11: baseline kVp, one baseline per equipment, coordinator reset).
- Manual check: a device with pending offline data on v26 upgrading to v27.
- Untracked, unrelated files remain out of scope: docs/plantilla-informe/, docs/pruebas.docx, supabase/scripts/diagnostico_visita_cambio_cliente.sql.
