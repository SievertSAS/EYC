# Exploration: periapical-datos (phase 2 of 5 — data layer)

Scope: Supabase migration 058, Dexie v27, sync registration, TS types for PERIAPICAL.
No evaluators, UI, PDF or package registration (phases 3–5).

## Recommendation: hybrid

Reuse existing `conv_*` tables for every repeated test, adding a few nullable columns;
create only two new tables: `peri_colimacion` (3.A.3) and `peri_procesamiento` (3.A.9).
Estimated 500–650 lines (budget 800). A full `peri_*` mirror would be ~1,400+ and need a split.

## Current patterns (verified)

- Next migration: **058**. DDL reference `010_fix_conv_schema_drift.sql`: uuid pk, `visita_id`
  FK `ON DELETE CASCADE`, `sync_status`, `last_modified`, `creado_en`, `sync_status` index,
  concepto CHECKs, RLS "Lectura autenticada" + "Escritura propio o admin", `NOTIFY pgrst`.
- Must be repeated inline in 058 (later migrations loop fixed lists): `deleted_at` (015/023);
  `trg_%I_modified BEFORE INSERT OR UPDATE` (016 form); 048 `{t}_coordinador_delete` +
  RESTRICTIVE `{t}_delete_solo_coordinador`; do NOT create 017-style `{t}_auth_*` policies.
- Audit triggers 055/056 exclude `conv_*`; new tables likewise excluded.
- Storage 046 policies are per visita folder — reusing `conv_evidencias` needs no change.
- Dexie current version 26 (`migrations.test.ts:22` asserts it → bump to 27). New stores can
  declare `&visita_id` from the start; no `.upgrade()`/dedupe needed. New non-indexed columns
  on existing tables need no Dexie change.
- Sync: add to `SYNC_TABLES` (after conv block) and `TABLE_LABELS`; `IMAGE_BLOB_TABLES`,
  `LOCAL_ONLY_FIELDS`, `EXTRA_LOCAL_FIELDS`, `evidenciaPath` unchanged.
- Gates: `sync-classification.test.ts` (every Dexie table classified); `sync-columns.test.ts`
  checks only the `SEEDED` list from `src/lib/supabase/types.ts`.
- `src/lib/supabase/types.ts` is hand-patched and stale (e.g. `deleted_at` missing on most
  conv tables). Do NOT regenerate; hand-add only what this change touches (+ `deleted_at`),
  optionally add new tables to `SEEDED`, optionally a test parsing 058 columns.

## Reuse vs new

| Need | Structure | Verdict |
|---|---|---|
| 3.A.1 setup | `conv_levantamiento_setup` | Reuse + 2 nullable cols (NR patients/shots per week, max clinical mAs) |
| 3.A.1 points | `conv_mediciones` | Reuse as is |
| Diagram / photos | `conv_evidencias` | Reuse as is |
| 3.A.2 checklists | `conv_inspeccion_items` (seccion equipo / condiciones_operacion) | Reuse as is |
| 3.A.2 protection elements | `conv_elementos_proteccion` | Reuse; vocabulary in phase 3 catalog |
| 3.A.3 collimation | `conv_colimacion` is a different measurement | **New `peri_colimacion`** (`&visita_id`) |
| 3.A.4–8 setup / shots | `conv_raysafe_setup` / `conv_raysafe_mediciones` | Reuse |
| 3.A.9 film processing | none | **New `peri_procesamiento`** (`&visita_id`; Visible / No_visible / No_aplica) |
| Sections / results | `conv_informe_secciones`, `conv_resultados_prueba` (`prueba_codigo` free text) | Reuse |
| Kerma baseline | `conv_equipo_valores_base` | Reuse + columns |
| Tube limits, film vs digital | `Tubo.*`, `Equipo.sistema_adquisicion` | No change |

Evaluator reuse in phase 3 is independent of storage: conv pure functions take
`ConvRaysafeMedicion[]` but hardcode conv groups/thresholds → phase 3 parametrizes them.
Loaders are keyed by `visita_id` → no cross-contamination. Renaming `conv_*` is out of scope;
mitigate with TS aliases in `src/lib/equipos/periapical/db/types.ts` and a docs note. The
"0 dependency between equipment types" header principle is consciously relaxed for repeated
tests (user requirement: congruence).

## Kerma baseline (3.A.7)

Equipment level in `conv_equipo_valores_base` (`equipo_id UNIQUE`), reusing the MTF 2.16
"first measurement becomes the baseline" mechanics (`upsertValoresBaseEquipo`,
`calcularPrecarga`). Add nullable `kerma_base_periapical_mgy` plus technique context
(`kerma_base_kv`, `kerma_base_mas`). RLS/sync already in place (048 technician insert/update).

## RaySafe shots / multiple kVp

`conv_raysafe_mediciones` fits: `tipo_medicion='principal'`, `grupo_numero` = time block 1–3,
`toma_numero` 1–9 (Dexie-unique per visit); extra kVp series = more rows with another
`kv_nominal` and next `toma_numero`. Optional nullable `serie_numero` if needed later.
Open: with several kVp, which block-3 series is the kerma reference (physicist).

## Risks

1. Deploy order: apply 058 before shipping the app (pushes of new columns/tables fail
   otherwise). Migration must be idempotent.
2. Dexie v27 additive only — pending offline data untouched.
3. New columns on conv tables: NULL default, no backfill, no CONVENCIONAL behavior change.
4. `&visita_id` single-row auto-seed race across devices → deterministic upsert in phase 4.
5. `types.ts` staleness; guard covers only `SEEDED`.
6. Pre-existing: no remote unique on `conv_raysafe_mediciones (visita_id, toma_numero)`.
7. RLS drift: 058 must repeat 010/016/023/048 patterns — add a cheap test asserting it.
8. Kerma baseline technique context / which kVp — open physicist decision.

## Affected areas

New: `supabase/migrations/058_periapical_datos.sql`, `src/lib/equipos/periapical/db/types.ts`.
Modified: `src/lib/db/index.ts` (+ `migrations.test.ts`), `src/lib/supabase/sync-engine.ts`,
`src/lib/supabase/types.ts` (+ `sync-columns.test.ts`), `src/lib/equipos/convencional/db/types.ts`.
Unchanged: storage, `IMAGE_BLOB_TABLES`, `evidenciaPath`, registry, UI.

## Architecture decision (user, 2026-12-14) — supersedes the "hybrid" recommendation above

Goal: every equipment type is a **closed module**. Sharing happens per **test kind**, never
per equipment.

- **Shared test modules** own the tables of tests repeated across equipment (radiometric
  survey, inspection + protection elements, RaySafe shots/setup, report sections, results,
  evidence). Today these are the existing `conv_*` tables (option A — pragmatic): they are
  declared shared infrastructure in docs, with written ownership and rules. Renaming them to
  neutral names is recorded as debt for a future SDD change (option B rejected for now:
  touches production data, Dexie on every device, sync, RLS, ~92 usages).
- **Rule 1**: equipment-specific data NEVER goes into a shared table as a new column; it goes
  into the equipment's own table. A column may be added to a shared table only if it is
  meaningful for that test kind on any equipment.
- **Rule 2**: data migrations/backfills on shared tables MUST filter by equipment type.
- **Rule 3**: per-equipment differences in thresholds, groups and texts are package
  configuration in code (phase 3), not columns.
- **Closed PERIAPICAL tables**: `peri_colimacion` (3.A.3), `peri_procesamiento` (3.A.9) and
  the kerma baseline in its own equipment-level table (e.g. `peri_valores_base`), NOT new
  columns in `conv_equipo_valores_base`.
