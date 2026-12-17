# Delta for equipment-package-dispatch

Addition only. CONVENCIONAL behavior and every existing requirement remain unchanged.

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Hook name correction (documentation)

The module-status hook MUST be referred to by its real name, `estadoPruebasPorModulo(visitaId)`
(`src/lib/equipos/types.ts`), replacing the outdated `getEstadoPruebasPorGrupo` wording in the main
spec. `getEstadoPruebasPorGrupo` remains only as the CONVENCIONAL helper behind the hook.

#### Scenario: Spec matches code
- GIVEN the main spec after this change is archived
- WHEN it describes module-status dispatch
- THEN it names `estadoPruebasPorModulo`
