# Proposal: Generalize core to dispatch via equipment package registry

## Intent

Phase 1 of 5 toward a PERIAPICAL package. Core paths (module completeness, concepto general, plantilla base, visit page modules, PDF) hardcode CONVENCIONAL or use `hasPackage` as "is CONVENCIONAL". A second tipo cannot be added without touching each. Make them dispatch through the registry with ZERO functional change for CONVENCIONAL.

## Scope

### In Scope
- PR1 (logic): optional hooks on `EquipmentPackage` for module statuses, concepto general, plantilla base; structural typing of `resolver.seccionConPlantilla`; generic `NoPackageError` message; fake-package dispatch tests.
- PR2 (UI/PDF): equipment-type selectors (equipo form, Plantillas page, Equipos list filter) offer only packaged types via `getPackagedEquipmentTypes()`; per-tipo module component map in `visitas/[id]/page.tsx` with missing-module fallback; PDF adapter lookup replacing `esConv = hasPackage` (body untouched); pre-informe module registered under CONVENCIONAL; registry-completeness test.

### Out of Scope
- Registering PERIAPICAL (phases 2-5).
- Extracting/refactoring the PDF body; generalizing pre-informe.
- `next/dynamic` loading.
- Removing `canCreateVisitFor` guard (stays).

## Capabilities

### New Capabilities
- `equipment-package-dispatch`: core resolves per-tipo behavior (completeness, concepto, plantilla, UI modules, PDF adapter) from the registry, with defined fallbacks.

### Modified Capabilities
- None

## Approach

Hybrid from exploration: light optional hooks on `EquipmentPackage` (pure logic); separate client UI registry and lazy PDF adapter registry so server/logic code never imports React or jsPDF. CONVENCIONAL implementations move behind hooks verbatim.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `src/lib/equipos/types.ts`, `registry.ts`, `convencional/` | Modified | Hooks, error message |
| `src/lib/workflow/module-completeness.ts` | Modified | Status dispatch |
| `src/lib/workflow/informe-service.ts` | Modified | Concepto dispatch |
| `src/lib/plantillas/base.ts`, `resolver.ts` | Modified | Plantilla dispatch, typing |
| `src/app/dashboard/visitas/[id]/page.tsx` | Modified | Component map + fallback (PR2) |
| `src/lib/pdf/generar-pre-informe.ts` | Modified | Adapter lookup (PR2) |

## Delivery and Manual Test (each PR)

Manual check on a CONVENCIONAL visit, identical to `main`: capture in all modules, completeness badges/percentages and "enviar a revisión" gate, pre-informe editor conceptos, pre-informe PDF content, publish. PR1 proves logic dispatch (unit tests + badges/concepto/plantilla). PR2 proves UI/PDF dispatch (page renders same modules; PDF byte-equivalent in content).

## Parity Definition (user decision)

"Identical to today" is strict: the same texts and numbers in every section, not just a
visual match. It covers every editable surface of the pre-informe: `incluida`, manual
concepto override (including `No_favorable_no_ejecutada`), análisis, acciones correctivas,
observaciones, metodología no aplica, plus the plantilla texts (published version and v0
base, fijo and portátil variants). Verification: generate the pre-informe PDF of the same
CONVENCIONAL visits (with and without edits) on `main` and on the branch, extract the text,
and diff it — zero differences.

## Two Foundations (user decision)

1. **Plantilla with plain texts**: per-test texts (objetivo, metodología, criterio,
   análisis, acciones…) come from the versioned plantilla, never hardcoded in renderers.
2. **Tests that evaluate correctly**: per-test evaluators are pure and tested.

**Repeated tests must stay congruent across equipment types.** Several tests exist in both
CONVENCIONAL and PERIAPICAL (radiometric survey, visual inspection, exposure time accuracy,
kVp, HVL, air kerma, tube output). The hook design MUST allow a later package to reuse a
shared implementation of a test (evaluator, statistics, capture, texts) instead of copying
it; this phase does not extract shared tests yet, but must not block it.

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Silent CONVENCIONAL regression | Med | Move code verbatim; existing tests + manual parity check |
| Client bundle pulls jsPDF/server code | Low | Separate lazy registries |
| Unregistered module renders blank | Low | Explicit fallback + completeness test |

## Decisions Log

- Legacy visits of non-packaged types: test progress becomes 0% (accepted as the intended
  fail-safe).
- Type selectors show only packaged types (user decision); a new package appears
  automatically once registered.

## Rollback Plan

Each PR is a standalone revert (`git revert` of the merge). No DB, sync, or data migration involved.

## Dependencies

- None.

## Success Criteria

- [ ] CONVENCIONAL flow manually identical after each PR.
- [ ] Fake-package tests show dispatch without CONVENCIONAL branches.
- [ ] No `hasPackage` used as "is CONVENCIONAL" in PDF/informe paths.
- [ ] Pre-informe PDF text diff (`main` vs branch) is empty for CONVENCIONAL visits fijo and
      portátil, with and without edited análisis / acciones / concepto override.
- [ ] Hook contracts allow a package to reuse another package's test implementation.
- [ ] Full test suite, `tsc`, lint, format pass.
