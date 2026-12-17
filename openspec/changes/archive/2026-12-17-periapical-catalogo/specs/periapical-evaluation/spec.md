# Spec: periapical-evaluation (new capability)

PERIAPICAL (FT-LEC-6a, TECDOC-1958 ch. 3.A) catalog, config, plantilla base, pure evaluators,
hooks and an unregistered package object. Values come from `periapical-datos/supuestos.md`
(1-22). Keywords per RFC 2119. Numeric cases derive from the template formulas.
PR tags: PR3 catalog/config/manual/items/plantilla base; PR4 evaluators/loader/hooks/package.
General rule: an evaluator MUST return `undefined` (pending) when required data is missing, never
No conforme / NO FAVORABLE. Concepto vocabulary: Conforme, No conforme, No aplica, pending.

## Requirements

### Requirement: Section catalog 3.A.1-3.A.9 [PR3]

`periapical/informe-secciones.ts` MUST define nine sections with codes `3.A.1` to `3.A.9`, titles
as in CE_NIT A48-A56, and for each the sub-sections Objetivo, Instrumentación, Metodología,
Resultados, Análisis, Criterio de aceptación, Evidencia gráfica, Concepto, Acciones correctivas
(Manual de redacción section 2). v0 texts MUST be taken from CE_NIT adapted to the Manual de
redacción (past tense, describe behavior, never diagnose cause). App-side texts absent from the
template (e.g. `metodologiaNoAplica`, No aplica justification) MUST be authored by us in the same
register. No text MUST be hardcoded in evaluators; texts are plantilla data.

#### Scenario: Nine sections
- GIVEN the PERIAPICAL catalog
- WHEN listed
- THEN it has exactly `3.A.1` to `3.A.9` in order with the CE_NIT titles

#### Scenario: Structure per test
- GIVEN any section
- WHEN its sub-sections are listed
- THEN the nine standard sub-sections are present in manual order

#### Scenario: Authored fallback text
- GIVEN section 3.A.9 marked No aplica
- WHEN its `metodologiaNoAplica` is read
- THEN a non-empty app-authored text exists

### Requirement: Groups, modules and manual [PR3]

`grupos.ts`, `modulos.ts` and `manual.ts` MUST exist for PERIAPICAL. Each of the nine tests MUST
belong to exactly one group; every group MUST contain at least one test. Module ids MUST be
unique within the package and compatible with the by-tipo UI module map (resolvable later by
phase 4 without renaming); `info` and `pre-informe` ids MUST follow the shared convention.

#### Scenario: Partition
- GIVEN the groups
- WHEN tests are collected across groups
- THEN every code `3.A.1`-`3.A.9` appears exactly once

#### Scenario: No empty group
- GIVEN any group
- WHEN its test count is read
- THEN it is greater than 0

### Requirement: Inspection item lists [PR3]

`inspeccion-items.ts` MUST define 6 equipment items (Tabla 3, CE_NIT B359-B375) and 12 operating
condition items (Tabla 4, B381-B399), plus protection elements (Tabla 5), with the CE_NIT
descriptions.

#### Scenario: Item counts
- GIVEN the item lists
- WHEN counted
- THEN equipment = 6 and operating conditions = 12

### Requirement: Per-package config values [PR3]

`periapical/config-pruebas.ts` MUST encode: 3.A.1 controlada ≤ 5 and supervisada ≤ 0.5 mSv/year,
semanas default 50, W standard 4 mA·min/week; 3.A.3 distance ≥ 20 cm and field ≤ 6 cm; 3.A.4
exactitud ≤ 10 %, CV ≤ 5 % (intentionally different from CONVENCIONAL 10 %, supuesto 2b); 3.A.5
exactitud ≤ 10 %, CV ≤ 5 % (supuesto 22, printed in CE_NIT K672); 3.A.6 CHR minimum 1.5 mmAl at
≤ 70 kVp and 2.1 mmAl above (supuesto 3); 3.A.7 tolerance ± 20 % against base; 3.A.8 yield ≥ 25
µGy/mAs at 1 m, CV ≤ 10 %, linearity ≤ 10 %; kV grouping per supuesto 13. `PERIAPICAL_PORTATIL`
MUST use the same catalog and config (supuesto 19).

#### Scenario: Config constants
- GIVEN the PERIAPICAL config
- WHEN read
- THEN each value above is present, and the 3.A.4 CV limit (5) differs from CONVENCIONAL's (10)

#### Scenario: Portátil shares config
- GIVEN tipo `PERIAPICAL_PORTATIL`
- WHEN the package/config is resolved
- THEN it is the same catalog and config object as PERIAPICAL

### Requirement: Plantilla base FT-LEC-6a [PR3 and PR4]

The `plantillaBase` hook MUST return a plantilla with `codigo` `FT-LEC-6a`, title from CE_NIT A11
("CONTROL DE CALIDAD Y ESTUDIO AMBIENTAL EN UNIDADES DE RADIOGRAFÍA INTRAORAL") and introduction
from CE_NIT A148, `pruebas` from the PERIAPICAL catalog, and no fijo/portátil variants. It MUST NOT
reuse the CONVENCIONAL "radiografía general" wording. The texts MUST validate against the
plantilla schema (codes like `3.A.1`).

#### Scenario: Base plantilla
- GIVEN `PERIAPICAL_PACKAGE.plantillaBase()`
- WHEN called
- THEN codigo is `FT-LEC-6a`, the title mentions radiografía intraoral, it has 9 pruebas and no variants

#### Scenario: Schema valid
- GIVEN that plantilla
- WHEN parsed by the plantilla Zod schema
- THEN parsing succeeds

### Requirement: 3.A.1 Radiometric survey evaluator [PR4]

Per point, dose = `msvH * (1/60) * T * U * W * semanas / I` with W = max(estimated W, standard 4),
estimated W = NR × mAs / 60. Controlada ≤ 5 mSv/year and supervisada ≤ 0.5 mSv/year are
Conforme (inclusive). The test concepto rolls up the points exactly like CONVENCIONAL 2.1
(`evaluar21`, same shared function): no points → pending; any point No conforme → No conforme;
otherwise → Conforme (a point without a persisted concepto does not make the test pending).
Phase 4 requirement (recorded here): the capture UI MUST compute each point's dose and concepto with
the shared `pruebas/levantamiento.ts` function and the PERIAPICAL config (W estándar 4), so the
concepto shown on screen is the one rolled up into the report. Background is treated as in 2.1 (supuesto 1).
Inputs: `conv_levantamiento_setup`, `conv_mediciones`, `visitas.radiografias_por_semana`,
`mas_maximo_usado` (supuesto 12).

#### Scenario: Worked case
- GIVEN 1500 µSv/h (1.5 mSv/h), T = U = 1, NR = 100, mAs = 1.2 (W = max(2, 4) = 4), I = 8 mA, 50 weeks
- WHEN the dose is computed
- THEN it is 0.625 mSv/year, supervisada gives No conforme and controlada gives Conforme

#### Scenario: Boundary supervisada
- GIVEN a point whose dose is exactly 0.5 mSv/year
- WHEN supervisada is evaluated
- THEN it is Conforme

#### Scenario: Rollup with one failure
- GIVEN two points, one Conforme and one No conforme
- WHEN the test concepto is derived
- THEN it is No conforme

#### Scenario: No data
- GIVEN no measurement points
- WHEN evaluated
- THEN pending

### Requirement: 3.A.2 Visual inspection evaluator [PR4]

All inspection items and all protection elements MUST be evaluated (supuesto 7), rollup exactly
like CONVENCIONAL 2.2 (`evaluar22`, same shared function): not started (no item with a concepto
and no protection element) → pending; any item or element No conforme → No conforme; otherwise →
Conforme (unanswered items do not make the test pending).

#### Scenario: All conforme
- GIVEN 6 + 12 items Conforme except 2 No aplica, and all protection elements Conforme
- WHEN evaluated
- THEN Conforme

#### Scenario: Failure in a protection element
- GIVEN every item Conforme but the third protection element No conforme
- WHEN evaluated
- THEN No conforme (the template's 2-element check is not reproduced)

#### Scenario: Partially answered (congruent with 2.2)
- GIVEN 17 of 18 items answered Conforme, one unanswered, no No conforme
- WHEN evaluated
- THEN Conforme

#### Scenario: Not started
- GIVEN no item with a concepto and no protection element
- WHEN evaluated
- THEN pending

### Requirement: 3.A.3 Collimation evaluator [PR4]

Conforme requires distance foco-piel ≥ 20 cm AND field diameter ≤ 6 cm. With partial data any
present value failing → No conforme; both present and passing → Conforme; otherwise pending
(supuesto 20). Source `peri_colimacion`.

#### Scenario: Conforme
- GIVEN distance 20 cm and diameter 6.0 cm
- WHEN evaluated
- THEN Conforme (boundaries inclusive)

#### Scenario: Short distance
- GIVEN distance 19.9 cm and diameter 6.0 cm
- WHEN evaluated
- THEN No conforme

#### Scenario: Wide field
- GIVEN distance 20 cm and diameter 6.1 cm
- WHEN evaluated
- THEN No conforme

#### Scenario: Partial failing
- GIVEN distance 19.9 cm and no diameter
- WHEN evaluated
- THEN No conforme

#### Scenario: Partial passing
- GIVEN distance 25 cm and no diameter
- WHEN evaluated
- THEN pending

#### Scenario: No data
- GIVEN neither value
- WHEN evaluated
- THEN pending

### Requirement: 3.A.4 Exposure time evaluator [PR4]

Shots MUST be grouped by (kV nominal, t nominal) (supuesto 13). Per group: desviación =
|mean measured − nominal| / nominal (supuesto 2), CV = sd / mean. Conforme when desviación ≤ 10 %
AND CV ≤ 5 %. Every group is evaluated; any No conforme group → No conforme. Shots without nominal
time are excluded (No aplica per row) and, if no group remains, the test is pending.

#### Scenario: Conforme
- GIVEN nominal 0.2 s and measured 0.21, 0.20, 0.22
- WHEN evaluated
- THEN desviación 5 %, CV 4.76 %, Conforme

#### Scenario: CV above PERIAPICAL limit
- GIVEN nominal 0.2 s and measured 0.20, 0.20, 0.23
- WHEN evaluated
- THEN desviación 5 %, CV 8.25 %, No conforme (it would pass under the CONVENCIONAL 10 % limit)

#### Scenario: Accuracy boundary
- GIVEN nominal 0.2 s and a mean of 0.22 s with CV ≤ 5 %
- WHEN evaluated
- THEN desviación 10 % and the accuracy criterion passes

#### Scenario: Two groups
- GIVEN one Conforme group and one No conforme group
- WHEN evaluated
- THEN No conforme

#### Scenario: No data
- GIVEN no shots
- WHEN evaluated
- THEN pending

### Requirement: 3.A.5 Tube voltage evaluator [PR4]

Shots grouped by kV nominal. Desviación = |mean − nominal| / nominal ≤ 10 % and CV ≤ 5 %
(supuesto 22) for Conforme; every nominal group evaluated; any failing group → No conforme.

#### Scenario: Conforme
- GIVEN nominal 70 kVp and measured 66, 67, 68
- WHEN evaluated
- THEN desviación 4.29 %, CV 1.49 %, Conforme

#### Scenario: Accuracy failure
- GIVEN nominal 70 kVp and measured 61, 62, 63
- WHEN evaluated
- THEN desviación 11.43 %, No conforme

#### Scenario: CV failure
- GIVEN nominal 70 kVp and measured 67, 70, 73 (mean 70, sd 3, CV 4.29 %) and then 66, 70, 74 (CV 5.71 %)
- WHEN each is evaluated
- THEN the first is Conforme and the second No conforme

#### Scenario: Two kVp groups
- GIVEN a passing 60 kVp group and a failing 70 kVp group
- WHEN evaluated
- THEN No conforme

#### Scenario: No data
- GIVEN no readings
- WHEN evaluated
- THEN pending

### Requirement: 3.A.6 Half-value layer evaluator [PR4]

Mean CHR per kV vs minimum: ≤ 70 kVp → 1.5 mmAl, > 70 kVp → 2.1 mmAl (inclusive ≥). Reading
rule as in 2.6. Any kV failing → No conforme.

#### Scenario: Conforme
- GIVEN 60 kV with CHR 1.5
- WHEN evaluated
- THEN Conforme (boundary)

#### Scenario: Below minimum
- GIVEN 60 kV with CHR 1.4
- WHEN evaluated
- THEN No conforme

#### Scenario: Above 70 kVp
- GIVEN 75 kV with CHR 2.0
- WHEN evaluated
- THEN No conforme (minimum 2.1)

#### Scenario: Step boundary
- GIVEN 70 kV with CHR 1.5 and 70.1 kV with CHR 1.5
- WHEN evaluated
- THEN the first is Conforme (minimum 1.5) and the second No conforme (minimum 2.1)

#### Scenario: No data
- GIVEN no CHR reading
- WHEN evaluated
- THEN pending

### Requirement: 3.A.7 Incident air kerma evaluator [PR4]

Source: molar-superior block (block 3) at the clinical kVp (supuestos 9, 14). Difference =
|mean − base| / base; Conforme when ≤ 20 % (inclusive). No `peri_valores_base` → Conforme and the
measured value is the baseline (supuesto 4; persistence is phase 4). If the baseline technique
(kV, mAs or distance) differs from the current one → pending with a motive, no normalization
(supuesto 17).

#### Scenario: Within tolerance
- GIVEN mean 1.1 mGy and base 1.0 mGy
- WHEN evaluated
- THEN difference 10 %, Conforme

#### Scenario: Outside tolerance
- GIVEN mean 1.1 mGy and base 0.9 mGy
- WHEN evaluated
- THEN difference 22.2 %, No conforme

#### Scenario: Tolerance boundary
- GIVEN mean 1.2 mGy and base 1.0 mGy
- WHEN evaluated
- THEN difference 20 %, Conforme

#### Scenario: First visit without base
- GIVEN mean 1.1 mGy and no `peri_valores_base`
- WHEN evaluated
- THEN Conforme and the evaluation reports the measured value as baseline candidate

#### Scenario: Different technique
- GIVEN a base measured at 70 kV and a current measurement at 60 kV
- WHEN evaluated
- THEN pending with a technique-mismatch motive, never No conforme

#### Scenario: No measurement
- GIVEN a base but no kerma readings in block 3
- WHEN evaluated
- THEN pending

### Requirement: 3.A.8 Tube output, repeatability and linearity evaluator [PR4]

All blocks at the clinical kVp are used (supuesto 14); no kV normalization (supuesto 15).
Y = mean kerma / (mean measured t × mA) × (d/100)², expressed in µGy/mAs. Repeatability is the
REAL CV = sd / mean of the kerma readings per block (supuesto 5); this deliberately diverges from
the template, whose "CV" cell is the plain standard deviation, and the worst block CV governs.
Linearity = max over consecutive blocks of |Yi − Yj| / (Yi + Yj) (supuesto 16). Conforme requires
every Y ≥ 25 µGy/mAs, worst CV ≤ 10 % and linearity ≤ 10 %; the concepto is derived from the
three, never fixed. A single block yields no linearity: it is pending.

#### Scenario: Conforme
- GIVEN d = 20 cm, 8 mA, measured t equal to nominal; block t = 0.2 s with kerma 1.5, 1.6, 1.7 mGy and block t = 0.4 s with kerma 3.0, 3.0, 3.0 mGy
- WHEN evaluated
- THEN Y1 = 40 µGy/mAs, Y2 = 37.5 µGy/mAs, worst CV = 6.25 %, linearity = 3.23 %, Conforme

#### Scenario: Low yield
- GIVEN the same setup with block 1 kerma 0.9, 0.9, 0.9 mGy
- WHEN evaluated
- THEN Y1 = 22.5 µGy/mAs and the concepto is No conforme

#### Scenario: Yield boundary
- GIVEN a block whose Y is exactly 25 µGy/mAs and other criteria satisfied
- WHEN evaluated
- THEN the yield criterion passes

#### Scenario: Real CV not SD
- GIVEN kerma 1.5, 1.6, 1.7 mGy in a block
- WHEN repeatability is computed
- THEN it is 6.25 %, not 0.1

#### Scenario: Linearity failure
- GIVEN two blocks with Y 40 and 30 µGy/mAs
- WHEN evaluated
- THEN linearity = 14.29 % and the concepto is No conforme

#### Scenario: Single block
- GIVEN only one block
- WHEN evaluated
- THEN pending

### Requirement: 3.A.9 Film processing evaluator [PR4]

Only the film (Análogo) system is evaluated. `No_visible` → Conforme, `Visible` → No conforme
(supuesto 21; acceptable when the radiopaque object is NOT seen, CE_NIT A942). Digital systems and
"Digitalizado" (CR) → No aplica (supuesto 18); No aplica does not count toward concepto general.
Unset result on a film system → pending.

#### Scenario: Not visible
- GIVEN analog system and result `No_visible`
- WHEN evaluated
- THEN Conforme

#### Scenario: Visible
- GIVEN analog system and result `Visible`
- WHEN evaluated
- THEN No conforme

#### Scenario: Digital
- GIVEN a digital system
- WHEN evaluated
- THEN No aplica

#### Scenario: Digitalizado
- GIVEN a "Digitalizado" (CR) system
- WHEN evaluated
- THEN No aplica

#### Scenario: Analog without result
- GIVEN analog system and result null
- WHEN evaluated
- THEN pending

### Requirement: cargarTablasPeri loader [PR4]

`cargarTablasPeri` MUST be the only Dexie-touching function of PERIAPICAL evaluation. It MUST load
the shared tables plus `peri_colimacion`, `peri_procesamiento` and `peri_valores_base` and the
RaySafe shots for a visit, and return the evaluator input data. Evaluators MUST remain pure and
consume only that data. Missing tables yield empty data (pending), not errors.

#### Scenario: Loads peri tables
- GIVEN a visit with rows in `peri_colimacion` and `peri_procesamiento`
- WHEN `cargarTablasPeri(visitaId)` runs
- THEN the returned data contains them

#### Scenario: Empty visit
- GIVEN a visit with no rows
- WHEN loaded and evaluated
- THEN every test is pending

### Requirement: Concepto general and module status hooks [PR4]

`evaluarConceptoGeneral` MUST derive the concepto from the results of the nine tests
(supuesto 8), reusing the shared `concepto` kind: any No conforme → No favorable; No aplica tests
excluded; pending tests never produce No favorable. `getEstadoPruebasPorGrupo(visitaId)` MUST
return per-group `{ total, completas, ... }` consistent with the dispatch fail-safe (`total === 0`
→ not complete) and treat No aplica as complete. Both hooks MUST be callable directly on
`PERIAPICAL_PACKAGE`.

#### Scenario: Favorable
- GIVEN 3.A.1-3.A.8 Conforme and 3.A.9 No aplica
- WHEN `evaluarConceptoGeneral` runs
- THEN favorable

#### Scenario: One failing test
- GIVEN 3.A.4 No conforme and the rest Conforme
- WHEN run
- THEN no favorable

#### Scenario: Pending is not failure
- GIVEN 3.A.3, 3.A.6 and 3.A.9 without data
- WHEN run
- THEN the result is not no favorable on their account (the template's fixed NO FAVORABLE is not reproduced)

#### Scenario: Group status
- GIVEN a group with 3 tests, 2 Conforme and 1 pending
- WHEN `getEstadoPruebasPorGrupo` runs
- THEN the group reports 2 of 3 complete and is not complete

### Requirement: PERIAPICAL_PACKAGE unregistered [PR4]

A `PERIAPICAL_PACKAGE` object MUST exist with `modulos`, `catalogoSecciones`, `plantillaBase`,
`getEstadoPruebasPorGrupo`, `evaluarConceptoGeneral` and a `generarInforme` stub (throws or
returns a not-implemented result until phase 5). It MUST NOT be added to `PACKAGES`. Tests MUST
call hooks on the object directly, not through the dispatcher.

#### Scenario: Not registered
- GIVEN the registry
- WHEN `getPackage("PERIAPICAL")` and `canCreateVisitFor("PERIAPICAL")` are evaluated
- THEN no package is found and creation is false

#### Scenario: Guard tests unchanged
- GIVEN `registry.test.ts` and `registry-completitud.test.ts`
- WHEN run unmodified
- THEN they pass

#### Scenario: Stub
- GIVEN `PERIAPICAL_PACKAGE.generarInforme`
- WHEN invoked
- THEN it signals not-implemented without producing a document

#### Scenario: catalogoSecciones hook
- GIVEN `PERIAPICAL_PACKAGE.catalogoSecciones()`
- WHEN called
- THEN it returns the nine-section catalog
