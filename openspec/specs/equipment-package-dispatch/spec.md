# Spec: equipment-package-dispatch (new capability)

Core resolves per-tipo behavior from the equipment package registry with defined fallbacks.
CONVENCIONAL behavior is strictly unchanged. PERIAPICAL is NOT registered in this change.
Keywords MUST/SHOULD/MAY per RFC 2119. Each requirement is tagged PR1 (logic) or PR2 (UI/PDF).

## Requirements

### Requirement: Module status dispatch via registry [PR1]

`getModuleStatuses` MUST obtain per-group test status from the package hook
`estadoPruebasPorModulo(visitaId)` and MUST iterate the modules declared in `pkg.modulos`,
without hardcoded CONVENCIONAL group ids. The shared `info` and `pre-informe` module logic
(including the `INFO_CAMPOS` CONVENCIONAL check) MUST remain as today. A package without the
hook, or a tipo without a package, MUST get the legacy/generic behavior.

#### Scenario: Package with hook
- GIVEN a fake package with modulos `info`, `grupo-x` and an `estadoPruebasPorModulo` hook
- WHEN `getModuleStatuses` runs for a visit of that tipo
- THEN `grupo-x` status and percentage come from the hook result and no CONVENCIONAL branch is executed

#### Scenario: Package without hook
- GIVEN a registered package that omits `estadoPruebasPorModulo`
- WHEN `getModuleStatuses` runs
- THEN the legacy/generic status behavior is used and no error is thrown

#### Scenario: Tipo without package
- GIVEN a visit whose tipo_equipo has no registered package
- WHEN `getModuleStatuses` runs
- THEN the legacy path is used, identical to `main`

### Requirement: Completeness fail-safe preserved [PR1]

A module group with zero tests (`total === 0`) MUST report 0% and MUST NOT be reported as
complete. CONVENCIONAL statuses and percentages MUST be identical to `main` for every group
and state.

#### Scenario: Group with no tests
- GIVEN a package whose hook returns a group with `total = 0`
- WHEN completeness is computed
- THEN percentage is 0 and the module is not complete

#### Scenario: CONVENCIONAL unchanged
- GIVEN the existing `module-completeness.test.ts` cases (20 pre-existing, unmodified)
- WHEN run against the branch
- THEN all pass without modification of expectations

### Requirement: Concepto general dispatch [PR1]

`determinarConceptoGeneral` MUST use `getPackage(tipo)?.evaluarConceptoGeneral` when present,
otherwise the legacy evaluation. The CONVENCIONAL implementation MUST be moved behind the hook
with unchanged logic and outputs, including manual override and `No_favorable_no_ejecutada`.

#### Scenario: Package with hook
- GIVEN a fake package whose `evaluarConceptoGeneral` returns a known concepto
- WHEN `determinarConceptoGeneral` runs for its tipo
- THEN that concepto is returned

#### Scenario: Package without hook or tipo without package
- GIVEN a package with no `evaluarConceptoGeneral`, or a tipo with no package
- WHEN `determinarConceptoGeneral` runs
- THEN the legacy result is returned

#### Scenario: CONVENCIONAL concepto parity
- GIVEN CONVENCIONAL visits covering favorable, no favorable, and `No_favorable_no_ejecutada`
- WHEN the concepto is computed on the branch
- THEN every result equals `main`

### Requirement: Plantilla base dispatch [PR1]

`plantillaBase` MUST use `getPackage(tipo)?.plantillaBase?.()` when present, otherwise the
generic base plantilla. `resolver.seccionConPlantilla` MUST be structurally typed (accepting
any object with `codigo`), so it does not depend on CONVENCIONAL section types. CONVENCIONAL
plantilla texts (v0 base, fijo and portátil variants) MUST be unchanged.

#### Scenario: Package with hook
- GIVEN a fake package whose `plantillaBase` returns a distinctive plantilla
- WHEN `plantillaBase(tipo)` is called
- THEN that plantilla is returned

#### Scenario: Package without hook
- GIVEN a registered package without `plantillaBase`
- WHEN `plantillaBase(tipo)` is called
- THEN the generic base is returned

#### Scenario: Tipo without package
- GIVEN a tipo with no package
- WHEN `plantillaBase(tipo)` is called
- THEN the legacy base is returned

#### Scenario: Structural typing
- GIVEN a section object `{ codigo }` not of the CONVENCIONAL section type
- WHEN passed to `resolver.seccionConPlantilla`
- THEN it type-checks and resolves without casts

### Requirement: Generic NoPackageError and creation guard [PR1]

`NoPackageError` message MUST NOT name CONVENCIONAL (generic wording including the offending
tipo). `canCreateVisitFor` MUST remain unchanged: tipos without a creatable package (e.g.
PERIAPICAL) still cannot create visits.

#### Scenario: Error message
- GIVEN a tipo with no package
- WHEN `NoPackageError` is raised
- THEN the message is generic and contains the tipo, with no CONVENCIONAL-specific text

#### Scenario: PERIAPICAL still blocked
- GIVEN PERIAPICAL is not registered
- WHEN `canCreateVisitFor("PERIAPICAL")` is evaluated
- THEN it returns false, as on `main`

### Requirement: Hook contracts enable shared test reuse [PR1]

The optional hook signatures on `EquipmentPackage` MUST permit a package to reuse another
package's test implementation (evaluator, statistics, capture, texts) by direct reference,
with no copy and no CONVENCIONAL-only types in the contract, so repeated tests (radiometric
survey, visual inspection, exposure time accuracy, kVp, HVL, air kerma, tube output) stay
congruent across tipos. This phase MUST NOT extract shared tests, but MUST NOT block it.

#### Scenario: Fake package reuses CONVENCIONAL hooks
- GIVEN a fake package of another tipo whose hooks reference the CONVENCIONAL `estadoPruebasPorModulo` / `evaluarConceptoGeneral` implementations
- WHEN dispatch tests run for the fake tipo
- THEN it compiles under `tsc` strict and produces the same outputs as CONVENCIONAL for equal inputs

### Requirement: UI module map by tipo with fallback [PR2]

<!-- Modified by periapical-captura (archived 2026-12-18) -->

The visit page MUST resolve module components from a client UI registry keyed by
`tipo_equipo` first, then module id. A module declared by the package but missing from the
map MUST render an explicit fallback card, never a blank area. CONVENCIONAL MUST render the
same modules, in the same order, as `main`. The package object MUST NOT import from
`components/`, and logic/server code MUST NOT import the UI registry.
The map MAY hold entries for an unregistered tipo (PERIAPICAL, PERIAPICAL_PORTATIL) only for module
ids NOT in `MODULOS_DEFAULT` (`grupo-a`, `grupo-b`, `grupo-c` [PR1]). The `pre-informe` entry for
those tipos MUST NOT be added before phase 5, because `componenteDeModulo` resolves the map
regardless of registration.
(Previously: the map was described only for registered tipos; `pre-informe` was CONVENCIONAL only.)

#### Scenario: CONVENCIONAL page
- GIVEN a CONVENCIONAL visit
- WHEN the page renders
- THEN the same module components appear as on `main` (existing page and `modulos-smoke` tests pass)

#### Scenario: Missing module
- GIVEN a package declaring a module id absent from its UI map
- WHEN the page renders that module
- THEN a fallback card is shown and the rest of the page is unaffected

#### Scenario: Pre-informe registered under CONVENCIONAL
- GIVEN the pre-informe module
- WHEN the UI map is inspected
- THEN it is registered under CONVENCIONAL only; shared ids (`info`, `pre-informe`) do not collide across tipos

#### Scenario: Unregistered tipo entries limited
- GIVEN PERIAPICAL and PERIAPICAL_PORTATIL entries in the map
- WHEN the map is inspected
- THEN they contain only `grupo-a`, `grupo-b`, `grupo-c`, and neither `info` nor `pre-informe`

#### Scenario: Existing PERIAPICAL visit pre-informe unchanged
- GIVEN an existing PERIAPICAL or PERIAPICAL_PORTATIL visit
- WHEN `componenteDeModulo(tipo, "pre-informe")` resolves
- THEN the result is exactly what it was before this change (the legacy fallback)

### Requirement: Registry completeness [PR2]

A test MUST assert that every registered package has the required hooks/entries: UI map
entry for each declared module (or intentional fallback) and a PDF adapter or documented
legacy path.

#### Scenario: Incomplete package detected
- GIVEN a registered package with a module lacking a UI entry and not marked fallback
- WHEN the completeness test runs
- THEN it fails naming the tipo and module

### Requirement: PDF adapter lookup with legacy path [PR2]

`generar-pre-informe` MUST select the rendering path by adapter lookup per tipo (lazy
`import()` keeping jsPDF out of the main bundle), not by `esConv = hasPackage`. Tipos with a
package and adapter use it; tipos without a package MUST use the legacy path. The
CONVENCIONAL section rendering body MUST remain untouched.

#### Scenario: Tipo with adapter
- GIVEN a CONVENCIONAL visit
- WHEN the pre-informe PDF is generated
- THEN the CONVENCIONAL adapter is resolved and used

#### Scenario: Tipo without package
- GIVEN a tipo with no package
- WHEN the PDF is generated
- THEN the legacy path runs as on `main`

#### Scenario: No hasPackage-as-CONVENCIONAL
- GIVEN the PDF and informe code paths
- WHEN searched for `hasPackage` used to mean "is CONVENCIONAL"
- THEN none remain

### Requirement: Strict pre-informe PDF text parity [PR1 and PR2]

For CONVENCIONAL visits, the text extracted from the pre-informe PDF on the branch MUST be
identical to `main` (zero diff) for fijo and portátil variants, across: `incluida` edited and
unedited, manual concepto override (including `No_favorable_no_ejecutada`), análisis, acciones
correctivas, observaciones, metodología no aplica, and plantilla published version vs v0 base.
Verification is per PR: PR1 proves plantilla/concepto/completeness inputs are unchanged; PR2
proves the full PDF text diff is empty.

#### Scenario: Unedited visits
- GIVEN CONVENCIONAL fijo and portátil visits with no edits
- WHEN the PDF is generated on `main` and on the branch and text is extracted
- THEN the diff is empty

#### Scenario: Edited visits
- GIVEN the same visits with edited `incluida`, concepto override (incl. `No_favorable_no_ejecutada`), análisis, acciones correctivas, observaciones, and metodología no aplica
- WHEN PDFs are generated and text extracted on both
- THEN the diff is empty

#### Scenario: Plantilla versions
- GIVEN one visit using a published plantilla and one using the v0 base
- WHEN PDFs are generated on both
- THEN each text diff is empty

### Requirement: Equipment-type selectors offer only packaged types (PR2)

The equipment form "Tipo de equipo" selector, the Plantillas page type selector, and the
Equipos list type filter MUST derive their options from `getPackagedEquipmentTypes()`
instead of `TIPOS_EQUIPO`. Display-only derived types MUST be preserved (the CONVENCIONAL
portable shown as `RX_PORTATIL` via `tipoEquipoVisible`).

#### Scenario: Creating an equipment
- GIVEN only CONVENCIONAL is registered
- WHEN the user opens the new-equipment form
- THEN the type selector offers only CONVENCIONAL

#### Scenario: Editing an equipment whose type has no package
- GIVEN an existing equipment with tipo `VARIOS_RX`
- WHEN the user edits it
- THEN the selector still shows `VARIOS_RX` as its current value (same rule as retired types)
- AND does not offer other non-packaged types

#### Scenario: Plantillas page
- GIVEN only CONVENCIONAL is registered
- WHEN a coordinator opens Plantillas
- THEN only CONVENCIONAL is selectable

#### Scenario: Equipos list filter
- GIVEN fijo and portable CONVENCIONAL equipment exist
- WHEN the user opens the type filter
- THEN it offers Convencional and Rayos X Portátil only
- AND equipment of non-packaged types still appears in the unfiltered list

#### Scenario: A package is registered later
- GIVEN PERIAPICAL gets registered in a later phase
- THEN it appears in all three selectors with no selector code change

## Decision Notes

### Non-packaged visits' pre-informe behavior change (W3)

Non-packaged equipment types (such as VARIOS_RX) previously displayed the pre-informe module with
a rendered form. After this change, legacy visits of non-packaged types show "Módulo no disponible"
(fallback card) for the pre-informe module, as the pre-informe module is now registered only under
CONVENCIONAL in the UI module map. This is an intentional behavior change per the spec design and
was accepted at proposal time. No visits of non-packaged types are known to remain in production.

<!-- Added by periapical-catalogo (archived 2026-12-17) -->

### Requirement: Optional catalogoSecciones hook [PR4]

`EquipmentPackage` MUST accept an optional `catalogoSecciones` hook returning the package's section
catalog (generic `SeccionInfoCatalogo` shape, no CONVENCIONAL-only types). Core MUST treat absence
as "use the legacy catalog". CONVENCIONAL MUST NOT be required to implement it and its behavior
MUST be unchanged. PERIAPICAL implements it (see `periapical-evaluation`).

#### Scenario: Package without hook
- GIVEN a registered package that omits `catalogoSecciones`
- WHEN a consumer asks for its catalog through the package
- THEN the legacy catalog path is used and no error is thrown

#### Scenario: Package with hook
- GIVEN a fake package whose `catalogoSecciones` returns a known catalog
- WHEN the hook is read
- THEN that catalog is returned

#### Scenario: CONVENCIONAL unchanged
- GIVEN the CONVENCIONAL package
- WHEN `registry.test.ts`, `registry-completitud.test.ts` and `module-completeness.test.ts` run unmodified
- THEN all pass

### Requirement: PERIAPICAL remains unregistered [PR4]

`PERIAPICAL` MUST NOT be present in `PACKAGES`. `canCreateVisitFor("PERIAPICAL")` MUST stay false,
`getPackagedEquipmentTypes()` MUST NOT include it, and the registry guard tests MUST pass without
modification.

#### Scenario: Visit creation blocked
- GIVEN `PERIAPICAL_PACKAGE` exists as an exported object
- WHEN `canCreateVisitFor("PERIAPICAL")` is evaluated
- THEN it returns false

#### Scenario: Selectors unchanged
- GIVEN only CONVENCIONAL is registered
- WHEN the equipment form, Plantillas page and Equipos filter derive options
- THEN PERIAPICAL is absent from all three

### Note: hook naming

The module-status hook is `estadoPruebasPorModulo(visitaId)` (`src/lib/equipos/types.ts`); `getEstadoPruebasPorGrupo` / `getEstadoPruebasPorGrupoPeri` are only the per-package helpers behind it (corrected by periapical-catalogo).
