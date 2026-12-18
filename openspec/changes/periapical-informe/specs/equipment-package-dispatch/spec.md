# Delta for equipment-package-dispatch

## ADDED Requirements

### Requirement: Explicit tipo, no CONVENCIONAL fallback [PR3]

`publicar-informe` and `generar-pre-informe` MUST use the visit's explicit tipo instead of `?? "CONVENCIONAL"`
fallbacks. CONVENCIONAL behavior MUST be unchanged.

#### Scenario: Peri publish
- GIVEN a PERIAPICAL visit
- WHEN the informe is published or generated
- THEN the tipo PERIAPICAL is used, never CONVENCIONAL

#### Scenario: CONVENCIONAL parity
- GIVEN CONVENCIONAL visits
- WHEN generated
- THEN output equals `main`

### Requirement: Missing grupo_pruebas handled [PR3]

A PERIAPICAL visit without a `grupo_pruebas` seed MUST NOT emit a per-visit warning; the behavior MUST be
harmless or documented.

#### Scenario: No seed
- GIVEN a visit with no `grupo_pruebas` rows
- WHEN module statuses load
- THEN no warn is logged per visit and statuses are correct

### Requirement: PERIAPICAL_PORTATIL package object [PR3]

A `PERIAPICAL_PORTATIL` package object MUST exist with the same texts as fixed.

#### Scenario: Package parity
- GIVEN both package objects
- WHEN their catalog and plantilla are compared
- THEN texts are equal

## MODIFIED Requirements

### Requirement: Registry completeness [PR2]

A test MUST assert that every registered package has the required hooks/entries: UI map entry for each declared
module (or intentional fallback) and a PDF adapter. Registered PERIAPICAL and PERIAPICAL_PORTATIL MUST have a
peri adapter.
(Previously: "a PDF adapter or documented legacy path".)

#### Scenario: Incomplete package detected
- GIVEN a registered package with a module lacking a UI entry and not marked fallback
- WHEN the completeness test runs
- THEN it fails naming the tipo and module

#### Scenario: Adapter for every registered tipo
- GIVEN PERIAPICAL and PERIAPICAL_PORTATIL registered
- WHEN the completeness test runs
- THEN each resolves a peri adapter

### Requirement: PERIAPICAL registered [PR4]

`PERIAPICAL` and `PERIAPICAL_PORTATIL` MUST be present in `PACKAGES`. `canCreateVisitFor` MUST be true for both,
`getPackagedEquipmentTypes()` MUST include them, and the three selectors MUST offer them with no selector code
change. The `pre-informe` UI entry for both tipos MUST map to `PreInformePeriModulo`.
(Previously: "PERIAPICAL remains unregistered"; creation blocked, selectors unchanged.)

#### Scenario: Creation allowed
- GIVEN the switch PR
- WHEN `canCreateVisitFor("PERIAPICAL")` is evaluated
- THEN it returns true

#### Scenario: Selectors
- GIVEN registration
- WHEN the equipment form, Plantillas page and Equipos filter derive options
- THEN PERIAPICAL and PERIAPICAL_PORTATIL appear

#### Scenario: pre-informe wiring
- GIVEN a PERIAPICAL visit
- WHEN `componenteDeModulo(tipo, "pre-informe")` resolves
- THEN `PreInformePeriModulo` is returned

### Requirement: UI module map by tipo with fallback [PR2]

The map entries for PERIAPICAL* MAY include `pre-informe` only once registered (PR4); before PR4 they MUST NOT.
Other rules (fallback card, CONVENCIONAL same as `main`, no `components/` import from the package) are unchanged.
(Previously: `pre-informe` MUST NOT be added before phase 5.)

#### Scenario: Before registration
- GIVEN the PR1–PR3 state
- WHEN the map is inspected
- THEN PERIAPICAL* have no `info` or `pre-informe` entry

#### Scenario: After registration
- GIVEN the PR4 state
- WHEN the map is inspected
- THEN PERIAPICAL* `pre-informe` is `PreInformePeriModulo`

## REMOVED Requirements

### Requirement: PERIAPICAL remains unregistered

(Reason: PR4 registers PERIAPICAL and PERIAPICAL_PORTATIL.)
(Migration: replaced by "PERIAPICAL registered".)
