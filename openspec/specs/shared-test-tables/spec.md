# Spec: shared-test-tables (new capability)

Ownership and rules for tables shared across equipment types. Each equipment type is a
closed module; sharing happens per test kind, never per equipment.
Keywords MUST/SHOULD/MAY per RFC 2119.

## Requirements

### Requirement: Shared test-module tables are declared

The following `conv_*` tables MUST be declared shared test-module infrastructure, reused by
any equipment type that performs that test kind (names are legacy; renaming is debt):

| Table | Test kind |
|---|---|
| `conv_levantamiento_setup`, `conv_mediciones` | radiometric survey |
| `conv_inspeccion_items`, `conv_elementos_proteccion` | visual inspection + protection elements |
| `conv_raysafe_setup`, `conv_raysafe_mediciones` | RaySafe shots/setup |
| `conv_informe_secciones` | report sections |
| `conv_resultados_prueba` | per-test results |
| `conv_evidencias` | evidence |

All other `conv_*` tables (e.g. `conv_cae_*`, `conv_ddi_mediciones`, `conv_cassette_inspeccion`,
`conv_uniformidad_*`, `conv_resolucion`, `conv_bajo_contraste`, `conv_mtf`, `conv_colimacion`,
`conv_equipo_valores_base`) remain CONVENCIONAL-owned. Equipment-specific tables use their
own prefix (`peri_*`). The list lives in one documented location that the compliance test reads.

#### Scenario: Reuse
- GIVEN PERIAPICAL needs an inspection test
- WHEN its data is stored
- THEN it uses `conv_inspeccion_items` through a type alias, not a new table

### Requirement: Rule 1, no equipment-specific columns

A shared table MUST NOT gain a column that is meaningful for only one equipment type. A
column MAY be added only if it is meaningful for that test kind on any equipment. Equipment-specific
data MUST go in the equipment's own table.

#### Scenario: Peri-only data
- GIVEN kerma baseline data used only by PERIAPICAL
- WHEN storage is designed
- THEN it goes in `peri_valores_base`, not in `conv_equipo_valores_base`

#### Scenario: Column added to shared table
- GIVEN a change adding a column to a shared table
- WHEN the compliance check runs
- THEN it fails until an allow-list entry (`PERMITIDAS` in `src/lib/equipos/tablas-compartidas.ts`) records a justification that the column is equipment-neutral

### Requirement: Rule 2, data migrations filter by equipment type

Any data migration or backfill touching a shared table MUST filter by equipment type (e.g.
join to `visitas.tipo_equipo`) so rows of other equipment types are untouched.

#### Scenario: Backfill
- GIVEN a migration that updates a shared table
- WHEN it is reviewed
- THEN its UPDATE/DELETE/INSERT-SELECT contains an equipment-type predicate; 058 itself contains no data change to shared tables

### Requirement: Rule 3, per-equipment differences are package configuration

Per-equipment thresholds, groups and texts MUST be package configuration in code (phase 3),
not columns or rows in shared tables.

#### Scenario: Different threshold
- GIVEN PERIAPICAL uses CV <= 5 % where CONVENCIONAL uses 10 %
- WHEN it is implemented
- THEN the value lives in each package's configuration and no shared-table column encodes it

### Requirement: Compliance is verifiable

The repo MUST include an automated test (`src/lib/supabase/tablas-compartidas.test.ts`) that
scans migrations numbered 058 and later and fails if (a) an ALTER TABLE ... ADD COLUMN targets
a shared table, or (b) an UPDATE/DELETE on a shared table lacks an equipment-type filter —
unless an allow-list entry carries a justification. Rule 3, and any Rule 2 case the scan
cannot detect, MUST be covered by a review checklist item.

Note (user decision, 2026-12-14): a column-set snapshot read from `src/lib/supabase/types.ts`
was dropped — that file is hand-patched and stale versus the database, so it cannot serve as
the reference. The migration scan is the authoritative check.

#### Scenario: Scan passes on this change
- GIVEN migration 058
- WHEN the test runs
- THEN it passes (058 adds no column to and changes no data in any shared table)

#### Scenario: Violation caught
- GIVEN a later migration adds `peri_x` to `conv_mediciones`
- WHEN the test runs
- THEN it fails and names the table and column

### Requirement: Renaming recorded as debt

The neutral renaming of shared `conv_*` tables MUST be recorded as future debt (a separate
change touching production data, Dexie, sync, RLS and usages). It MUST NOT be done here.

#### Scenario: Debt documented
- WHEN this spec is read
- THEN the rename is stated as deferred, and no existing table, column or store is renamed by this change
