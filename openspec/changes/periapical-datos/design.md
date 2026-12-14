# Design: PERIAPICAL data layer (phase 2 of 5)

## Technical Approach

PERIAPICAL is a closed module. It reuses the shared test tables as they are and owns three `peri_*` tables. Migration 058 is written out table by table, following the newest self-contained pattern (050: `IF NOT EXISTS`, then `DROP ... IF EXISTS` and `CREATE` for every policy and trigger, explicit GRANTs). Dexie v27 adds the stores and nothing else. Sync registers the tables. Static Vitest guards run in CI, and a SQL harness that is not part of CI checks the migration against a live database.

## Architecture Decisions

| Decision | Choice | Rejected | Rationale |
|---|---|---|---|
| Migration template | 050 shape, written inline per table | `FOREACH` loops (010/016/048) | The proposal asks for explicit SQL. The drift test can read it. |
| Numeric CHECKs | None. Only `resultado` gets an enum CHECK | `> 0` checks | Offline-first: a rejected row stays `failed` forever. Values are validated in the UI with Zod, the same as `conv_*`. |
| Equipment-type guard in RLS | None | Allow `peri_*` rows only when `equipos.tipo_equipo='PERIAPICAL'` | Matches `conv_*`. The registry already scopes the loaders. |
| Baseline reset (assumption 11) | `BEFORE UPDATE` trigger `peri_valores_base_solo_coordinador` (050 form). A non-coordinador may set the baseline only while it is NULL. Changing a non-null baseline or `deleted_at` raises 42501. | A coordinator-only UPDATE policy | Technicians must still create the baseline on the first visit (assumption 4). RLS cannot compare OLD and NEW; a trigger can. |
| `visita_origen_id` FK | `ON DELETE SET NULL` | CASCADE | The baseline must survive if the visit is deleted. |
| GRANTs | `SELECT, INSERT, UPDATE, DELETE` to authenticated, `ALL` to service_role | Rely on the seed's blanket GRANT | Newer Supabase images do not grant these on new tables (docs/entorno-local.md). 050 grants explicitly. |
| Shared-table compliance | Vitest parses migrations numbered `>= 058` | Column snapshot | `types.ts` is stale and cannot serve as the reference for a snapshot. A parser runs in CI with no database and fails at PR time. |
| Live DB test | `supabase/tests/058_periapical_datos.sql` against the local Supabase stack (`supabase_db_eyc`). Run manually, not in CI. | Stub auth schema on bare Postgres | The local stack has real `auth.uid()`, the 001–056 schema, and seeded tecnico/coordinador users. CI has no DB, and adding one is out of scope. |

## Migration 058 (`supabase/migrations/058_periapical_datos.sql`)

All three tables share these columns: `id uuid PK DEFAULT gen_random_uuid()`, `deleted_at timestamptz`, `sync_status text NOT NULL DEFAULT 'synced'`, `last_modified timestamptz NOT NULL DEFAULT now()`, `creado_en timestamptz NOT NULL DEFAULT now()`.

```
peri_colimacion     visita_id uuid NOT NULL UNIQUE → visitas ON DELETE CASCADE
  distancia_foco_piel_min_cm, tecnica_kv, tecnica_ma, tecnica_tiempo_s, tecnica_mas,
  diametro_cono_interno_nominal_cm, diametro_cono_externo_nominal_cm,
  diametro_campo_medido_cm                                    -- all numeric
peri_procesamiento  visita_id uuid NOT NULL UNIQUE → visitas ON DELETE CASCADE
  tecnica_kv, tecnica_ma, tecnica_tiempo_s, tecnica_mas, distancia_foco_pelicula_cm (numeric),
  resultado text CHECK (resultado IN ('Visible','No_visible','No_aplica'))
peri_valores_base   equipo_id uuid NOT NULL UNIQUE → equipos ON DELETE CASCADE
  kerma_base_mgy, tecnica_kv, tecnica_ma, tecnica_tiempo_s, tecnica_mas,
  distancia_foco_sensor_cm (numeric),
  visita_origen_id uuid → visitas ON DELETE SET NULL
```

Each table gets the following:
- Index `<t>_sync_idx (sync_status)`.
- Trigger `trg_<t>_modified BEFORE INSERT OR UPDATE ... update_last_modified()`, in the 016 form.
- RLS enabled, with `"Lectura autenticada"` (SELECT `true`).
- `<t>_coordinador_delete` and `<t>_delete_solo_coordinador AS RESTRICTIVE`, both using `is_coordinador()` (048).
- No 017-style `_auth_*` policies and no audit triggers.

Write policies differ by table:
- Visit tables: `"Escritura propio o admin"` FOR ALL. The visit's `tecnico_id = get_usuario_id()` OR `is_admin()` (010).
- `peri_valores_base`:
  - `"Escritura admin"` FOR ALL `is_admin()`.
  - `_escritura_tecnico_insert` and `_escritura_tecnico_update` via `tecnico_asignado_equipo(equipo_id)` (048).
  - The reset trigger above.
- The migration ends with `NOTIFY pgrst, 'reload schema'`.

Every helper it uses was checked and exists: `get_usuario_id` (004/009), `is_admin` (002/004/009), `is_coordinador` (046), `tecnico_asignado_equipo` and `tiene_cargo` (048), `update_last_modified` (001/016).

**Rollback** (in the header comment; the repo has no down files): `DROP TABLE IF EXISTS public.peri_colimacion, public.peri_procesamiento, public.peri_valores_base CASCADE; DROP FUNCTION IF EXISTS public.peri_valores_base_solo_coordinador(); NOTIFY pgrst, 'reload schema';`

## Client Data Flow

    Dexie v27 (peri_* stores) ──push upsert(id)──→ PostgREST ──RLS/trigger──→ peri_* tables
            ↑                                                                    │
            └──────────────── pull (last_modified watermark) ──────────────────────┘

- Dexie v27 adds `peri_colimacion: "id, &visita_id, sync_status"`, `peri_procesamiento: "id, &visita_id, sync_status"` and `peri_valores_base: "id, &equipo_id, sync_status"`. There is no `.upgrade()`. `EyCDatabase` gets the three typed `EntityTable` fields.
- `SYNC_TABLES` gets a new `// ─── Periapical ───` block after `conv_evidencias`. All parents (`equipos`, `visitas`) come earlier in the list, so the FK order holds. `TABLE_LABELS` gets the three labels. `IMAGE_BLOB_TABLES` and `LOCAL_ONLY_FIELDS` are not changed.
- `src/lib/equipos/periapical/db/types.ts` defines the interfaces `PeriColimacion`, `PeriProcesamiento` and `PeriValoresBase` (each `extends Partial<SyncFields>`), the type `ResultadoProcesamiento`, and aliases for the shared tables (`PeriLevantamientoSetup = ConvLevantamientoSetup`, and so on).
- `src/lib/equipos/tablas-compartidas.ts` exports `TABLAS_COMPARTIDAS` with 9 tables: `conv_levantamiento_setup`, `conv_mediciones`, `conv_inspeccion_items`, `conv_elementos_proteccion`, `conv_raysafe_setup`, `conv_raysafe_mediciones`, `conv_informe_secciones`, `conv_resultados_prueba`, `conv_evidencias`.
- The header of `convencional/db/types.ts` changes to: "the shared test tables (`TABLAS_COMPARTIDAS`) follow the `shared-test-tables` spec; the rest are CONVENCIONAL-only."

## File Changes (estimated changed lines; budget 800)

| File | Action | ~Lines |
|---|---|---|
| `supabase/migrations/058_periapical_datos.sql` | Create | 210 |
| `src/lib/supabase/types.ts` | Modify: Row/Insert/Update/Relationships for the 3 tables | 190 |
| `src/lib/equipos/periapical/db/types.ts` | Create | 60 |
| `src/lib/equipos/tablas-compartidas.ts` | Create | 25 |
| `src/lib/db/index.ts` | Modify: imports, fields, v27 | 25 |
| `src/lib/supabase/sync-engine.ts` | Modify | 10 |
| `src/lib/equipos/convencional/db/types.ts` | Header only | 6 |
| `src/lib/db/migrations.test.ts` | Expect 27 and the 3 stores | 12 |
| `src/lib/supabase/sync-columns.test.ts` | Add the 3 tables to `SEEDED` plus representative rows | 40 |
| `src/lib/supabase/migracion-058.test.ts` | Create | 80 |
| `src/lib/supabase/tablas-compartidas.test.ts` | Create | 70 |
| `supabase/tests/058_periapical_datos.sql` | Create (manual harness) | 70 |
| **Total** | | **~800** |

## Testing Strategy (Strict TDD: RED first)

| Layer | What | How |
|---|---|---|
| Unit (CI) | Drift in 058 | Parse the SQL. For each table, assert: `deleted_at`, the UNIQUE key, the `BEFORE INSERT OR UPDATE` trigger, ENABLE RLS, both read and write policies, `delete_solo_coordinador AS RESTRICTIVE`, the GRANTs, and no `_auth_insert`. Also assert the reset trigger and `NOTIFY pgrst`. |
| Unit (CI) | Shared-table rules 1 and 2 | Scan migrations numbered `>= 058`, with comments stripped. Flag `ALTER TABLE <shared> ... ADD COLUMN`, any `EXECUTE format(` containing `ADD COLUMN`, and `UPDATE`/`DELETE FROM <shared>` without `tipo_equipo`. Each of these fails unless it is in `PERMITIDAS` with a justification. Fixture cases check the parser itself. |
| Unit (CI) | Dexie, classification, columns | `verno === 27` and the stores' indexes. `sync-classification.test.ts` passes unchanged. `sync-columns` catches drift between pushed columns and `types.ts`. |
| Integration (manual) | Migration on a live DB | Use `docker exec -i supabase_db_eyc psql -v ON_ERROR_STOP=1`. Apply 058 twice. Run a `BEGIN … ROLLBACK` script as `authenticated` with `request.jwt.claims.sub` set to the seeded tecnico and then the coordinador. It checks the CHECK constraint, the trigger advancing `last_modified`, technician insert, technician reset rejected (42501), coordinador reset allowed, and DELETE denied to the technician. |

## Threat Matrix

N/A. This change has no routing, shell, subprocess, VCS/PR automation, executable-file classification, or process-integration boundary.

## Migration / Rollout

1. Apply 058 in production through the SQL Editor before deploying the app. Verify it with `pg_policies` and `pg_trigger`.
2. Deploy the app, which opens Dexie v27.

If the app ships first, nothing is lost: pull errors are isolated per table and recorded, and nothing writes `peri_*` until phase 4. Rollback is the SQL above. The Dexie stores are left in place.

## Open Questions

- [ ] Nothing blocks this phase. Assumptions 9–11 (which kVp the baseline uses, one baseline per equipment, coordinador reset) still need the physicist's validation.
- [ ] Pre-existing and out of scope: `conv_equipo_valores_base` has no `last_modified` trigger, because 034 came after 016's list. Its edits may not reach other devices. Track it as a follow-up.

## Note: migration number (2026-12-14)

The PERIAPICAL migration is **058**. Number 057 is taken by an independent fix shipped first:
`057_conv_equipo_valores_base_last_modified.sql` adds the missing `trg_conv_equipo_valores_base_modified`
(BEFORE INSERT OR UPDATE → `update_last_modified()`) that 016 never created for that table (034 came
later). Apply order in production: 057, then 058. The shared-tables migration scan starts at 058.
