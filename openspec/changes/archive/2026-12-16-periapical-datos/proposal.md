# Proposal: PERIAPICAL data layer (phase 2 of 5)

## Intent

PERIAPICAL needs storage before evaluators, capture UI and the PDF can be built (phases 3–5). Each equipment type is a closed module: repeated tests reuse the existing shared tables (the `conv_*` ones), while data that only PERIAPICAL uses lives in `peri_*` tables. Shared-table ownership is written down so later equipment types follow the same rules.

## Scope

### In Scope
- `supabase/migrations/058_periapical_datos.sql` (idempotent). New tables:
  - `peri_colimacion` (3.A.3, `visita_id` UNIQUE): focus-skin distance, technique kV/mA/time, inner/outer cone diameter, measured field diameter.
  - `peri_procesamiento` (3.A.9, `visita_id` UNIQUE): technique, focus-film distance, `resultado` CHECK (Visible / No_visible / No_aplica).
  - `peri_valores_base` (`equipo_id` UNIQUE): `kerma_base_mgy` plus the technique it was measured with (kV, mA, time, focus-sensor distance) and `visita_origen_id`.
  - Visit tables copy the 010 DDL/RLS, the 016 trigger form, `deleted_at`, and the 048 coordinador + RESTRICTIVE delete policies. `peri_valores_base` copies the equipment-level RLS from 034/048. No audit triggers. Ends with `NOTIFY pgrst`.
- Dexie v27, additive only: 3 stores (`&visita_id` / `&equipo_id`).
- Sync: `SYNC_TABLES` and `TABLE_LABELS`.
- Hand-patch `src/lib/supabase/types.ts` for the 3 tables only and add them to `SEEDED`.
- `src/lib/equipos/periapical/db/types.ts`: new interfaces, plus aliases for the shared tables PERIAPICAL reuses.
- Ownership rules as an openspec spec (decision below). Update the "0 dependencia" header in `convencional/db/types.ts` to point to it.

### Out of Scope
- Evaluators, catalog, thresholds (phase 3); UI (4); PDF and package registration (5). `canCreateVisitFor` stays false.
- Renaming `conv_*` to neutral names. Recorded as debt for a future change.
- Any change to existing `conv_*` columns, or any data backfill.

### 3.A.1 workload decision
No new columns are needed. NR/week (`visitas.radiografias_por_semana`, plus `pacientes_por_semana`) and max clinical mAs (`visitas.mas_maximo_usado`) are already visit-level fields that do not depend on equipment type. CONVENCIONAL 2.1 already reads them (`grupo-a-modulo.tsx:743`). `conv_levantamiento_setup` already holds W, U and working weeks. 3.A.1 reuses all of this as is, which is consistent with rule 1.

## Capabilities

### New Capabilities
- `periapical-data`: the PERIAPICAL-owned tables, their per-visit and per-equipment cardinality, sync and offline behavior, and RLS.
- `shared-test-tables`: which tables are shared test-module infrastructure, who owns them, and rules 1–3 (no equipment-specific columns; migrations filter by equipment type; per-equipment differences go in package config).

### Modified Capabilities
- None. `equipment-package-dispatch` is unchanged.

## Approach

Write the migration explicitly, one table at a time, following the existing patterns; do not loop over a list. Add tests that guard against drift:
- RLS/trigger/`deleted_at` present in 058
- Dexie version 27
- sync classification
- `SEEDED` columns

Follow Strict TDD.

## Affected Areas

| Area | Impact |
|---|---|
| `supabase/migrations/058_periapical_datos.sql` | New |
| `src/lib/equipos/periapical/db/types.ts` | New |
| `src/lib/db/index.ts`, `migrations.test.ts` | Modified |
| `src/lib/supabase/sync-engine.ts` | Modified |
| `src/lib/supabase/types.ts`, `sync-columns.test.ts` | Modified |
| `src/lib/equipos/convencional/db/types.ts` | Header comment only |

## Delivery
Single PR, about 500–600 lines (budget 800). No split needed.

## Manual Test
1. Apply 058 on a Supabase branch or non-prod project. Re-run it to confirm it is idempotent. Verify policies and triggers via SQL.
2. Sync a CONVENCIONAL visit end to end. Nothing should change.
3. Open the app on a device that has pending offline data. Dexie upgrades to v27, the pending rows are intact, and they sync.

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| App shipped before 058 is applied | Med | Apply 058 first (documented deploy order); the new tables stay empty until phase 4 |
| RLS drift from 010/048 | Med | Test that parses the migration |
| `&visita_id` seed race across devices | Low | Deterministic upsert in phase 4 |
| Kerma reference kVp undecided | Med | Store technique context; physicist decides in phase 3 |

## Rollback Plan
Down: `DROP TABLE IF EXISTS peri_colimacion, peri_procesamiento, peri_valores_base CASCADE`; existing tables are not touched. The Dexie stores are additive: if the app is reverted they are ignored, and they are never dropped.

## Dependencies
- Phase 1 is archived (`equipment-package-dispatch`).

## Success Criteria
- [ ] 058 applies twice without errors; the 3 tables carry the expected RLS, trigger and `deleted_at`.
- [ ] CONVENCIONAL sync and tests unchanged; all gates are green.
- [ ] Dexie v27 upgrade keeps pending data.
- [ ] The `shared-test-tables` spec states rules 1–3.

## Proposal question round (for user review)
1. Kerma baseline: is it one per equipment, or one per kVp when a visit uses several nominal kVp?
2. Should `peri_valores_base` allow a coordinador to reset or override the baseline, e.g. after a tube change?
3. 3.A.1 "patients or shots per week": is it enough to reuse `radiografias_por_semana`, or does the template need both values?
