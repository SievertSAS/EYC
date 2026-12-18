# periapical-capture Specification

## Purpose

PERIAPICAL capture modules and persistence rules on shared `pruebas/*` kinds. PERIAPICAL stays
UNREGISTERED: nothing is user-visible before phase 5. Tags: PR1 foundation, PR2 PeriGrupoA,
PR3 PeriGrupoB, PR4 PeriGrupoC+Info, PR5 PreInformePeri. Baseline behaves identically for
`PERIAPICAL` and `PERIAPICAL_PORTATIL`.

## Requirements

### Requirement: Shared atoms and seeding helpers [PR1]

Presentational atoms (`Alert`, `Tip`, `StepHeader`, `CollapsibleSection`, `ImageSlot`, `ConceptoSelect`)
MUST live in `visita-modulos/compartido/` and be used only by PERIAPICAL modules. Deterministic
single-row `peri_*` seeding MUST use a fixed id per visit, tolerate Dexie `ConstraintError`, and be
guarded by a synchronous ref so concurrent mounts create one row.

#### Scenario: Double mount seeds once
- GIVEN a visit with no `peri_*` row
- WHEN the module mounts twice concurrently (StrictMode)
- THEN exactly one row exists and no error is surfaced

#### Scenario: Row already seeded
- GIVEN the row exists (e.g. synced earlier)
- WHEN seeding runs and Dexie raises `ConstraintError`
- THEN it is ignored and the existing row is not overwritten

### Requirement: 3.A.1 radiometric survey [PR2]

`PeriGrupoAModulo` MUST compute dose and punto concepto via `pruebas/levantamiento` with
`CONFIG_PERI.levantamiento` (W 4, 50 weeks, limits 5 / 0.5 mSv). It MUST NOT use W 160. The
per-point concepto MUST be persisted. 3.A.2 inspection items MUST render in template order.

#### Scenario: Dose with PERIAPICAL config
- GIVEN msvH 1.5, T 1, U 1, I 8 for an occupied point
- WHEN the point is saved
- THEN dose is 0.625 mSv/year, concepto matches the 5/0.5 limits, and the concepto is stored on the row

#### Scenario: Never W 160
- GIVEN any 3.A.1 point
- WHEN W is resolved
- THEN it equals 4 and no `W_ESTANDAR` of 160 is read

#### Scenario: Inspection order
- GIVEN the PERIAPICAL template for 3.A.2
- WHEN the module renders
- THEN items appear in template order

### Requirement: RaySafe capture 3.A.4–3.A.8 [PR3]

`PeriGrupoBModulo` MUST write RaySafe rows with `tipo_medicion "principal"` and `grupo_numero` 1–3.
`toma_numero` MUST be unique per visit across all blocks (next = max + 1), including when parser
imports are renumbered. The parser MUST be the pure one from `pruebas/raysafe/`.

#### Scenario: Cross-block numbering
- GIVEN block 1 holds tomas 1–3
- WHEN a row is added in block 2
- THEN its `toma_numero` is 4 and `[visita_id+toma_numero]` never conflicts

#### Scenario: Parser import renumbering
- GIVEN existing tomas 1–5 and an imported file with 3 rows numbered 1–3
- WHEN imported
- THEN stored rows get 6–8, with `tipo_medicion "principal"` and the chosen `grupo_numero`

### Requirement: Kerma baseline [PR3]

The baseline MUST be read-only once `kerma_base_mgy` is set. The first visit MUST write it with
technique and `visita_origen_id`. A trigger rejection MUST show a non-blocking notice and be logged
via `@/lib/logger`; it MUST NOT block capture.

#### Scenario: First visit writes baseline
- GIVEN the equipo has no baseline
- WHEN the physicist saves a baseline
- THEN `kerma_base_mgy`, technique and `visita_origen_id` are persisted

#### Scenario: Baseline already set
- GIVEN `kerma_base_mgy` is set
- WHEN the module renders
- THEN baseline inputs are read-only

#### Scenario: Trigger conflict
- GIVEN a second first-visit save is rejected by the trigger
- WHEN the rejection is received
- THEN a non-blocking notice shows, the error is logged, and the rest of the module remains usable

### Requirement: 3.A.3 and 3.A.9 [PR4]

`PeriGrupoCModulo` MUST capture 3.A.3 and 3.A.9. 3.A.9 MUST use `CONFIG_PERI.sistemasSinPelicula`
("Digital", "Digitalizado"), which MUST match the `sistema_adquisicion` dropdown values exactly.
Info tweaks MUST be limited to what 3.A.9 needs.

#### Scenario: Vocabulary match
- GIVEN the `sistema_adquisicion` options
- WHEN compared with `sistemasSinPelicula`
- THEN every entry equals an option string exactly

#### Scenario: Film-less system
- GIVEN `sistema_adquisicion` is "Digital" or "Digitalizado"
- WHEN 3.A.9 renders
- THEN the result selector (Visible / No visible) is disabled, a notice explains that 3.A.9 does not
  apply to systems without film, and the live result shows No aplica (same rule as
  `evaluar3A9` in `periapical/evaluacion.ts`)
- AND no `peri_procesamiento.resultado` is written by the screen in this case

#### Scenario: Film system
- GIVEN `sistema_adquisicion` is any other value (or undefined, treated as film)
- WHEN the physicist selects "No visible"
- THEN `peri_procesamiento.resultado` is persisted as `No_visible` and the live result shows Conforme
  (supuesto 21); selecting "Visible" shows No conforme

### Requirement: Pre-informe editor without PDF [PR5]

`PreInformePeriModulo` MUST use `CATALOGO_SECCIONES_PERI`, peri tables, peri concepto evaluation and
the PERIAPICAL plantilla (peri `plantillaBase` as v0), and MUST seed `conv_informe_secciones`
one row at a time ignoring the unique error. It MUST NOT render a PDF button. CONVENCIONAL
`pre-informe-modulo.tsx` MUST NOT be modified.

#### Scenario: Seeding tolerance
- GIVEN some sections already exist
- WHEN the module mounts
- THEN missing sections are created and unique errors are ignored

#### Scenario: No PDF
- GIVEN the module renders
- THEN no PDF action is present

### Requirement: Isolation, offline wiring and testing [PR1–PR5]

Modules MUST be statically imported (no `next/dynamic`). CONVENCIONAL screens MUST be untouched,
goldens 6/6 (`CI=true`) and characterization 79/79 green on every PR. No dev route, no new env var.
Verification MUST be component tests with seeded Dexie (mocks as `modulos-smoke.test.tsx`).
Deferred to phase 5: real browser, offline service worker, real sync and DB trigger behavior.

#### Scenario: Unregistered
- GIVEN `PERIAPICAL` absent from `PACKAGES`
- WHEN guard tests run
- THEN they pass unmodified and no new route or env var exists

#### Scenario: Component test per requirement
- GIVEN seeded Dexie
- WHEN each module is rendered and exercised
- THEN each requirement above has an automated test
