# Exploration: generalizar-paquetes-equipo

Phase 1 of adding the PERIAPICAL package. Core dispatches via the equipment package
registry instead of assuming `hasPackage == CONVENCIONAL`. Zero functional change for
CONVENCIONAL; PERIAPICAL not registered yet.

## Recommendation (hybrid)

- Light pure-logic optional hooks on `EquipmentPackage` (`src/lib/equipos/types.ts`):
  `getEstadoPruebasPorGrupo(visitaId)`, `evaluarConceptoGeneral(visitaId)`, `plantillaBase()`.
  `undefined` => legacy/generic behavior. CONVENCIONAL bodies move unchanged into
  `src/lib/equipos/convencional/` (`concepto-general.ts`, `plantilla-base.ts`).
- Heavy hooks in separate registries: client UI map `MODULOS_UI_POR_TIPO`
  (`src/lib/equipos/ui-registry.ts`, keyed by `tipo_equipo` first, missing module =>
  fallback card) and PDF adapters (`src/lib/pdf/adapters.ts`, dynamic `import()` per tipo,
  keeps jsPDF lazy). The package object must not import from `components/`.

## Six points

1. `module-completeness.ts` `getModuleStatuses` hardcodes info/grupo-a..e/pre-informe via
   convencional `getEstadoPruebasPorGrupo` -> loop `pkg.modulos`; keep `total === 0 => 0%`
   fail-safe; the `INFO_CAMPOS` CONVENCIONAL check stays.
2. `generar-pre-informe.ts` ~434 `esConv = hasPackage` -> adapter lookup; do NOT move the
   ~600-line conv section loop (~1230-1840); legacy path at ~1843 must stay.
3. `informe-service.ts` `determinarConceptoGeneral` ->
   `getPackage(tipo)?.evaluarConceptoGeneral ?? legacy`.
4. `plantillas/base.ts` `plantillaBase` -> `getPackage(tipo)?.plantillaBase?.() ?? generic`;
   make `resolver.seccionConPlantilla` structurally typed (`{ codigo }`).
5. `visitas/[id]/page.tsx` `MODULO_COMPONENTS` -> per-tipo UI map; static for CONVENCIONAL
   in phase 1 (offline-first: dynamic chunks must be precached by `public/sw.js` — risk for
   `next/dynamic` in a later phase).
6. `pre-informe-modulo.tsx` stays CONVENCIONAL-specific, registered under CONVENCIONAL in
   the UI map; PERIAPICAL gets its own later.

Minor: generic `NoPackageError` message; keep `canCreateVisitFor` guard until a test proves
unified ids; `publicar-informe.ts:48` default left.

## Tests

Rely on: `module-completeness.test.ts` (26), `plantillas/resolver.test.ts` (22),
`informe-equipo-service.test.ts`, `pdf/generar-pre-informe.test.ts`,
`secciones-convencional.test.ts`, `registry.test.ts`, `visitas/[id]/page.test.tsx`,
`modulos-smoke.test.tsx`, `pre-informe-*.test.tsx`.
Gaps: fake-package dispatch test; UI map by tipo + missing-module fallback; completeness
test that every registered package has the required hooks/UI/PDF entries.

## Risks

Impure moves; module id collision (`info`/`pre-informe` shared); circular import
registry -> convencional -> plantillas; PDF tests are contract-level, not byte-level.

## Size

~400-600 changed lines (~150 moved). Split: PR1 logic hooks (1, 3, 4), PR2 UI/PDF (2, 5, 6).
