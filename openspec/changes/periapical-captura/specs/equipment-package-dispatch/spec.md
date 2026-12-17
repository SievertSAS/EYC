# Delta for equipment-package-dispatch

## MODIFIED Requirements

### Requirement: UI module map by tipo with fallback [PR2]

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
