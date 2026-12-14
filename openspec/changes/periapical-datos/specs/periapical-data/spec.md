# Spec: periapical-data (new capability)

Storage for PERIAPICAL-only data: tables, cardinality, migration 058, Dexie v27, sync, types.
Keywords MUST/SHOULD/MAY per RFC 2119. No evaluators, UI or PDF here (phases 3-5).

## Requirements

### Requirement: peri_colimacion (3.A.3), one row per visit

The system MUST provide `peri_colimacion` with a UNIQUE `visita_id`, storing: focus-skin
distance, technique (kV, mA, time), inner cone diameter, outer cone diameter and measured
field diameter. Rows MUST be soft-deletable (`deleted_at`).

#### Scenario: One row per visit
- GIVEN a visit that already has a `peri_colimacion` row
- WHEN a second row for the same `visita_id` is inserted
- THEN the insert is rejected by the UNIQUE constraint (an upsert on `visita_id` updates the existing row)

#### Scenario: Empty is valid
- GIVEN a visit with no 3.A.3 data
- WHEN no `peri_colimacion` row exists
- THEN nothing fails; absence means "pending" for later phases

### Requirement: peri_procesamiento (3.A.9), one row per visit

The system MUST provide `peri_procesamiento` with a UNIQUE `visita_id`, storing technique,
focus-film distance and `resultado`. `resultado` MUST be CHECK-constrained to
`Visible`, `No_visible`, `No_aplica`.

#### Scenario: Valid resultado
- WHEN a row is saved with `resultado = 'No_aplica'`
- THEN it is accepted

#### Scenario: Invalid resultado
- WHEN a row is saved with `resultado = 'Otro'`
- THEN it is rejected by the CHECK constraint

### Requirement: peri_valores_base, one baseline per equipment

The system MUST provide `peri_valores_base` with a UNIQUE `equipo_id` holding
`kerma_base_mgy`, the technique it was measured with (kV, mA, time, focus-sensor distance)
and `visita_origen_id` (the visit that produced it). It MUST NOT add columns to
`conv_equipo_valores_base`. Per assumption 10 the baseline is per equipment, not per kVp;
per assumption 9 it comes from the clinical kVp series.

#### Scenario: Single baseline per equipment
- GIVEN an equipment with a baseline row
- WHEN another row for the same `equipo_id` is inserted
- THEN it is rejected; the existing row is updated instead

#### Scenario: Origin and technique recorded
- WHEN a baseline is stored
- THEN `visita_origen_id` and the technique fields describe how and where it was measured

### Requirement: Baseline reset is coordinador-only

The data layer MUST allow expressing a baseline reset (assumption 11, e.g. after a tube
change) as an update or soft-delete of the `peri_valores_base` row, and that operation MUST
be permitted only to the coordinador role. Non-coordinador users MAY create the first
baseline but MUST NOT overwrite or delete an existing one by reset.
Enforcement detail (RLS) is a design decision.

#### Scenario: Coordinador resets
- GIVEN an equipment with a baseline and a coordinador user
- WHEN the coordinador soft-deletes or replaces the baseline
- THEN the operation succeeds

#### Scenario: Non-coordinador resets
- GIVEN the same baseline and a non-coordinador user
- WHEN the user tries to delete or reset it
- THEN the operation is denied

### Requirement: Migration 058 properties

`supabase/migrations/058_periapical_datos.sql` MUST:
- be idempotent (applying it twice succeeds with no error and no duplicated objects);
- give each of the 3 tables a `deleted_at` column;
- install a `last_modified` trigger `BEFORE INSERT OR UPDATE` on each table;
- enable RLS: SELECT for `authenticated`; for the two visit tables, write only if the user
  owns the visit or is admin (010 pattern); for `peri_valores_base`, the equipment-level
  policies of 034/048;
- restrict DELETE to coordinador, including a RESTRICTIVE delete policy (048 pattern);
- NOT attach audit triggers to these tables;
- end with `NOTIFY pgrst, 'reload schema'`;
- NOT alter or backfill any existing table.

#### Scenario: Double apply
- WHEN 058 is applied twice
- THEN the second run completes without error

#### Scenario: Drift guard
- WHEN the test suite parses 058
- THEN for each of the 3 tables it finds RLS enabled, the trigger, `deleted_at`, the RESTRICTIVE delete policy, no audit trigger, and the final NOTIFY

#### Scenario: Visit-table write access
- GIVEN a non-admin user who does not own visit V
- WHEN they insert a `peri_colimacion` row for V
- THEN RLS denies it; the owner and admin succeed

#### Scenario: Delete restriction
- GIVEN a non-coordinador user
- WHEN they hard-delete a row of any of the 3 tables
- THEN it is denied

### Requirement: Dexie v27 is additive

`src/lib/db/index.ts` MUST declare version 27 adding three stores: `peri_colimacion`
(`&visita_id`), `peri_procesamiento` (`&visita_id`), `peri_valores_base` (`&equipo_id`).
It MUST NOT add an `upgrade()` function, and MUST NOT modify or drop any existing store.

#### Scenario: Upgrade from v26 with pending data
- GIVEN a device on v26 with unsynced offline rows in existing stores
- WHEN the app opens and Dexie upgrades to v27
- THEN all pending rows are intact and still sync

#### Scenario: Version guard
- WHEN `migrations.test.ts` runs
- THEN it asserts version 27 and the three new store schemas

### Requirement: Sync registration

The three tables MUST be registered in `SYNC_TABLES` and `TABLE_LABELS` of the sync engine,
with the same push/pull behavior as other visit/equipment tables, including `deleted_at`
(soft delete) propagation. Existing registrations MUST NOT change.

#### Scenario: Round trip
- GIVEN a locally created row in each new table
- WHEN sync runs push then pull on another device
- THEN the row appears with equal field values

#### Scenario: Soft delete propagation
- GIVEN a synced row
- WHEN `deleted_at` is set on one device and synced
- THEN the other device receives the deletion after pull and treats the row as deleted

#### Scenario: Sync column guard
- WHEN `sync-columns.test.ts` runs
- THEN the 3 tables are in `SEEDED` and their column sets match `types.ts`

### Requirement: Types

`src/lib/supabase/types.ts` MUST be hand-patched for exactly the 3 tables (Row/Insert/Update
including `deleted_at`). `src/lib/equipos/periapical/db/types.ts` MUST export interfaces for
the 3 tables and PERIAPICAL aliases for the shared `conv_*` types it reuses. The header of
`convencional/db/types.ts` MUST point to the `shared-test-tables` spec instead of claiming
"0 dependencia".

#### Scenario: Type check
- WHEN `npx tsc --noEmit` runs
- THEN it passes, and the aliases resolve to the shared types without redefining columns

### Requirement: No behavior change outside the data layer

PERIAPICAL MUST still be unable to create visits (`canCreateVisitFor` false) and MUST NOT
be registered as a package. CONVENCIONAL behavior MUST be unchanged, including parity
goldens 6/6 and its existing sync.

#### Scenario: Parity and gates
- WHEN the full test suite, `tsc`, lint and format checks run
- THEN they pass and the CONVENCIONAL parity goldens still match 6/6

#### Scenario: Visit creation
- WHEN `canCreateVisitFor` is evaluated for PERIAPICAL
- THEN it returns false
