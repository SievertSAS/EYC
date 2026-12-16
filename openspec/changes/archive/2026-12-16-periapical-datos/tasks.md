# Tasks: PERIAPICAL data layer (phase 2 of 5)

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | ~800-900 code/test/SQL (design 800 + Docker harness runner ~50-100), excluding the docs commit |
| 800-line budget risk | High (at or over the limit; harness pushes past it) |
| Chained PRs recommended | Yes |
| Suggested split | PR 1 (DB: 058 + guards + harness, ~500) -> PR 2 (client: types, Dexie v27, sync, ~350) |
| Delivery strategy | ask-on-risk |
| Chain strategy | stacked-to-main (proposed, awaiting user) |

Decision needed before apply: Yes
Chained PRs recommended: Yes
Chain strategy: pending
400-line budget risk: High

Note: the repo budget is 800 (review_budget_lines); the skill's 400 guard line is kept for the literal guard contract. Against 800 the risk is High-borderline; against 400 it is certain.

### Suggested Work Units

| Unit | Goal | Likely PR | Focused test command | Runtime harness | Rollback boundary |
|------|------|-----------|----------------------|-----------------|-------------------|
| 0 | Commit pending openspec artifacts (docs only) | PR 1 (first commit) | N/A (docs) | N/A, no code | `git revert` of one docs commit |
| 1 | Migration 058, drift guard, shared-tables compliance, Docker DB harness | PR 1 (base main) | `npx vitest run src/lib/supabase/migracion-058.test.ts src/lib/supabase/tablas-compartidas.test.ts` | `bash supabase/tests/run-058.sh` (postgres:16-alpine, manual) | Revert PR 1; prod rollback = DROP SQL in 058 header |
| 2 | Types, Dexie v27, sync registration, aliases, header | PR 2 (base main, after PR 1 merged) | `npx vitest run src/lib/db/migrations.test.ts src/lib/supabase/sync-columns.test.ts src/lib/supabase/sync-classification.test.ts` | Manual checklist: v26 -> v27 with pending data | Revert PR 2 alone; Dexie stores stay inert |

Precondition: migration 057 (conv_equipo_valores_base last_modified trigger) is an independent change applied first. It is NOT in the repo yet (latest is 056); confirm it is merged before PR 1, otherwise 058 is still valid (no dependency) but numbering and prod order must hold.

## Phase 0: Housekeeping

- [x] 0.1 Docs commit `docs(sdd): archive generalizar-paquetes-equipo and plan periapical-datos`: stage only `openspec/` (archive, `openspec/specs/equipment-package-dispatch`, `openspec/changes/periapical-datos/*`) plus the staged deletions. Leave `docs/plantilla-informe/`, `docs/pruebas.docx`, `supabase/scripts/diagnostico_visita_cambio_cliente.sql` out (unrelated; ask owner). Spec: process.

## Phase 1: DB layer (PR 1) - RED first

- [x] 1.1 RED `src/lib/supabase/migracion-058.test.ts`: read the SQL file; per table assert `deleted_at`, UNIQUE key, `BEFORE INSERT OR UPDATE` trigger, ENABLE RLS, read+write policies, `delete_solo_coordinador AS RESTRICTIVE`, GRANTs, no `_auth_insert`/audit trigger, reset trigger, final `NOTIFY pgrst`, resultado CHECK. Fails (file missing). Spec: Migration 058 properties.
- [x] 1.2 GREEN `supabase/migrations/058_periapical_datos.sql` per design (050 shape, inline per table, rollback in header). Files: that file. Acceptance: 1.1 passes.
- [x] 1.3 RED `src/lib/supabase/tablas-compartidas.test.ts`: parser fixtures (ALTER ADD COLUMN on shared table, `EXECUTE format(... ADD COLUMN`, UPDATE/DELETE without `tipo_equipo`) must be flagged; real scan of migrations >= 058 (comments stripped) must pass; every `PERMITIDAS` entry needs a non-empty reason; also snapshot of shared-table columns from `types.ts`. Spec: Rule 1, Rule 2, Compliance, Violation caught.
- [x] 1.4 GREEN `src/lib/equipos/tablas-compartidas.ts`: export `TABLAS_COMPARTIDAS` (9 tables), `PERMITIDAS` (empty, documented). Acceptance: 1.3 passes; 058 contains no shared-table change.
- [x] 1.5 Harness `supabase/tests/058_periapical_datos.test.sql` + `supabase/tests/run-058.sh`: container `postgres:16-alpine`, stub `auth` schema (`auth.uid()`/`auth.role()` from `request.jwt.claims`, `nullif` for empty claims) and minimal stubs (usuarios, equipos, visitas, helpers `get_usuario_id`, `is_admin`, `is_coordinador`, `tecnico_asignado_equipo`, `update_last_modified`), modelled on the 055/056 approach. Apply 058 twice (idempotency) then assert: CHECK rejects `'Otro'`, UNIQUE per key, trigger advances `last_modified`, non-owner insert denied, owner/admin ok, tecnico creates baseline, tecnico reset/soft-delete -> 42501, coordinador reset ok, tecnico hard DELETE denied. Manual, not CI. If PR 1 exceeds 800 lines, move 1.5 to a follow-up PR.
- [x] 1.6 Run 1.5 and record output in the PR description. Acceptance: exit 0, second apply clean.

## Phase 2: Client layer (PR 2) - RED first

- [x] 2.1 RED `src/lib/db/migrations.test.ts`: expect `verno === 27` and three stores (`peri_colimacion: id, &visita_id, sync_status`; `peri_procesamiento` same; `peri_valores_base: id, &equipo_id, sync_status`), existing stores unchanged. Spec: Dexie v27.
- [x] 2.2 GREEN `src/lib/equipos/periapical/db/types.ts` (interfaces extend `Partial<SyncFields>`, `ResultadoProcesamiento`, aliases to shared conv types) and `src/lib/db/index.ts` (imports, 3 `EntityTable` fields, `version(27).stores(...)`, no `.upgrade()`). Acceptance: 2.1 and `npx tsc --noEmit` pass.
- [x] 2.3 Hand-patch `src/lib/supabase/types.ts` Row/Insert/Update/Relationships for the 3 tables only (include `deleted_at`). Acceptance: tsc passes; no other table touched.
- [x] 2.4 RED then GREEN `src/lib/supabase/sync-columns.test.ts`: add 3 tables to `SEEDED` with representative rows (fails until 2.3 matches). Spec: Sync column guard.
- [x] 2.5 RED then GREEN `src/lib/supabase/sync-engine.ts`: add `// --- Periapical ---` block after `conv_evidencias` in `SYNC_TABLES`, 3 `TABLE_LABELS`; leave `IMAGE_BLOB_TABLES`, `LOCAL_ONLY_FIELDS`. Assert via `sync-classification.test.ts` (unchanged, must pass) and an order check (parents before children). Spec: Sync registration.
- [x] 2.6 `src/lib/equipos/convencional/db/types.ts`: replace "0 dependencia" header with the pointer to the `shared-test-tables` spec / `TABLAS_COMPARTIDAS`. Header only.

## Phase 3: Verification (each PR)

- [ ] 3.1 `CI=true npx vitest run src/lib/pdf/pre-informe-paridad.test.ts` -> goldens 6/6 (never without `CI=true`).
- [ ] 3.2 `npm run test:coverage` (per-file thresholds), `npx tsc --noEmit`, `npm run lint`, `npm run format:check` all green. Confirm `canCreateVisitFor('PERIAPICAL')` is still false (existing test) and PERIAPICAL still not registered as a package.

## Manual checklist (before deploy)

- [ ] Apply 057, then 058, in Supabase SQL Editor (production order), before deploying the app.
- [ ] Verify via SQL: `pg_policies` and `pg_trigger` for the 3 tables, `deleted_at` columns, RESTRICTIVE delete policies, `peri_valores_base_solo_coordinador` trigger, absence of audit triggers.
- [ ] CONVENCIONAL visit: create, edit and sync unchanged.
- [ ] Device with pending offline data on v26 opens the app, upgrades to v27, rows intact and sync. — **pendiente (usuario, 2026-12-16)**: archivado con esta verificación abierta por decisión del usuario.

## Risks

- 057 is not in the repo yet; verify it before PR 1.
- Harness stubs can drift from real helpers (048/046); real-stack check is a manual post-apply SQL verification.
- Assumptions 9-11 (baseline kVp, one per equipment, coordinador reset) still await physicist validation.
