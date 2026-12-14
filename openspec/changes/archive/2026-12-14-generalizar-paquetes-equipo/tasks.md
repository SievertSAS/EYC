# Tasks: Generalize core to dispatch via equipment package registry

## Review Workload Forecast

| Field | PR1 (logic hooks) | PR2 (UI/PDF + selectors) |
|-------|-------------------|--------------------------|
| Estimated changed lines (authored, goldens excluded) | ~690 (range 600-800) | ~330 (range 280-400) |
| Budget risk | 800-line: Medium (400-line: High) | 800: Low |
| Fallback | If PR1 > 800 at the commit-4 checkpoint, split harness as PR0 | none |

Delivery strategy: ask-on-risk (user already chose 2 chained PRs)
Chain strategy: stacked-to-main (PR2 branches from main only after PR1 is merged and manually tested)

PR1
Decision needed before apply: No (re-ask only if the PR0 trigger fires)
Chained PRs recommended: Yes
Chain strategy: stacked-to-main
400-line budget risk: High (800-line budget: Medium)

PR2
Decision needed before apply: No
Chained PRs recommended: Yes
Chain strategy: stacked-to-main
400-line budget risk: Medium (800-line budget: Low)

Note: the golden files (`__paridad__/F*.txt`) are excluded from the authored count but are part of the PR diff.

### Suggested Work Units

| Unit | Goal | Likely PR | Focused test command | Runtime harness | Rollback boundary |
|------|------|-----------|----------------------|-----------------|-------------------|
| 1 | Parity harness + goldens (code == main) | PR1 (or PR0) | `npx vitest run src/lib/pdf/pre-informe-paridad.test.ts` | Same, run twice; CI missing-golden check | harness, `src/test/pdf-text.ts`, goldens |
| 2 | Hook types + leaf extraction (no behavior change) | PR1 | `npx vitest run src/lib/plantillas src/lib/equipos` + paridad | paridad | types.ts, textos-base.ts |
| 3 | Completeness dispatch | PR1 | `npx vitest run src/lib/workflow/module-completeness` + paridad | manual badges | module-completeness.ts, estado-modulos.ts |
| 4 | Concepto + plantilla dispatch, generic error | PR1 | `npx vitest run src/lib/workflow src/lib/plantillas src/lib/equipos` + paridad | manual pre-informe | informe-service.ts, base.ts, resolver.ts, registry.ts |
| 5 | UI module map + fallback | PR2 | `npx vitest run src/app/dashboard/visitas src/components/visita-modulos` | manual page | modulos-por-tipo.ts, page.tsx |
| 6 | PDF adapter lookup + completeness test | PR2 | `npx vitest run src/lib/pdf src/lib/equipos/registry-completitud.test.ts` + paridad | manual PDF | adaptadores-pdf.ts, generar-pre-informe.ts |
| 7 | Packaged-type selectors | PR2 | `npx vitest run src/lib/db src/components/equipo-form-dialog` | manual selectors | 3 selector files + helper |

Global gate for EVERY task: `npm run test:run` (goldens never with `-u`), `npx tsc --noEmit`, `npm run lint`, `npm run format:check`.

---

# PR1 — Logic hooks (branch feat/generalizar-paquetes-equipo)

## Phase 1: Parity golden harness (code == main, NO refactor)

- [x] 1.1 RED/GREEN: move `pdfText` helper to `src/test/pdf-text.ts` (extract only `Tj`/`TJ` operands from inflated streams; no `/CreationDate`, `/ID`; scrub UUIDs); re-point existing importers. Test: existing suites stay green. Spec: Strict parity.
- [x] 1.2 Create `src/lib/pdf/pre-informe-paridad.test.ts` with fixtures F1 fijo v0, F2 portátil v0, F3 fijo edited (`incluida=false`, override `No_favorable_no_ejecutada`, análisis, acciones, observaciones, metodología no aplica, 2.4 data), F4 portátil edited, F5 fijo published plantilla (marker texts), F6 portátil published (variant markers). `vi.useFakeTimers({ toFake: ["Date"] })`, fixed dates. Failing test first: golden files absent. Spec: Strict parity (unedited/edited/plantilla versions).
- [x] 1.3 Generate goldens `src/lib/pdf/__paridad__/F1..F6.txt` ONCE on unmodified code (first `-u`-equivalent run allowed only here). Acceptance: second run passes; two consecutive runs byte-identical (determinism); manual sanity read of F3/F5.
- [x] 1.4 Missing-golden behavior (toMatchFileSnapshot is unused in repo): temporarily delete one golden and run with `CI=true npx vitest run`; verify it FAILS (not silently writes). If it writes, add `update: "none"` to vitest config or run tests with `--update=false`/CI env guard and document in the harness header. Restore golden. Acceptance: `git status` clean after CI-mode run. Spec: Strict parity.
- [x] 1.5 Checkpoint: count authored lines on the branch. If projected PR1 total > 800, stop and open this commit as PR0 (harness only), then rebase PR1 on it.

Commit 1: `test(pdf): add pre-informe text parity golden harness` (harness + helper + goldens; code == main).

## Phase 2: Contract types and leaf extraction (verbatim moves)

- [x] 2.1 RED: `src/lib/equipos/dispatch.test.ts` with a fake package using the three hooks (+ reuse-CONVENCIONAL-hooks case, strict tsc). Fails to compile. Spec: Hook contracts enable shared reuse.
- [x] 2.2 Add `EstadoPruebasModulo`, `ConceptoGeneral`, optional hooks `estadoPruebasPorModulo`, `evaluarConceptoGeneral`, `plantillaBase` in `src/lib/equipos/types.ts` (type-only imports). Acceptance: 2.1 compiles. 
- [x] 2.3 Create leaf `src/lib/plantillas/textos-base.ts` (constants, `soloTextos`, `PruebaBase`, `PlantillaBase`, intro texts); `base.ts` re-exports. Test: existing plantillas tests + goldens pass; no import cycle (registry graph has no `plantillas/base`).

Commit 2: `refactor(equipos): add optional dispatch hooks and textos-base leaf`.

## Phase 3: Completeness dispatch

- [x] 3.1 RED in `module-completeness.test.ts` (new describe, existing 26 untouched): fake package with `info`, `grupo-x` + hook gives status/pct from hook; package w/o hook and tipo w/o package use legacy 0%; hook group `total=0` is 0% and not complete. Spec: Module status dispatch; Fail-safe.
- [x] 3.2 Create `src/lib/equipos/convencional/estado-modulos.ts` (wraps `getEstadoPruebasPorGrupo`, maps `A`→`grupo-a`); register hook in `convencional/index.ts`.
- [x] 3.3 Refactor `src/lib/workflow/module-completeness.ts`: local `estadoPruebasDeVisita`, loop `pkg.modulos` (≠ pre-informe), `pre-informe` from sums, `getVisitCompleteness` via same helper; `INFO_CAMPOS` untouched. Acceptance: 26 existing tests pass unmodified; goldens pass. Spec: CONVENCIONAL unchanged.

Commit 3: `refactor(workflow): dispatch module completeness through package hook`.

## Phase 4: Concepto, plantilla, error

- [x] 4.1 RED: dispatch tests for `determinarConceptoGeneral` (hook used / absent → legacy / no package → legacy) and `plantillaBase` (hook / absent → generic / no package → legacy); CONVENCIONAL concepto parity cases (favorable, no favorable, `No_favorable_no_ejecutada`). Spec: Concepto dispatch; Plantilla dispatch.
- [x] 4.2 Move conv branch of `informe-service.ts` to `convencional/concepto-general.ts`; dispatch `pkg?.evaluarConceptoGeneral?.(id) ?? legacy`. Acceptance: `informe-equipo-service` suite + goldens green.
- [x] 4.3 Move conv plantilla to `convencional/plantilla-base.ts`; `base.ts` → `getPackage(tipo)?.plantillaBase?.() ?? generic`. Acceptance: resolver suite + F1,F2,F5,F6 goldens unchanged.
- [x] 4.4 RED then GREEN: `resolver.seccionConPlantilla<T extends { codigo: string }>` with a type test (`{codigo}` object compiles, no casts). Spec: Structural typing.
- [x] 4.5 RED then GREEN: `NoPackageError` message generic (contains tipo, not "CONVENCIONAL", keeps #7 reference); test `canCreateVisitFor("PERIAPICAL") === false`. Spec: Generic NoPackageError.
- [x] 4.6 Registered-packages test: CONVENCIONAL defines all three hooks.
- [x] 4.7 Full gate + goldens (no `-u`). Verify with `rg "CONVENCIONAL|grupo-[a-e]" src/lib/workflow src/lib/plantillas/base.ts` that core has no residual hardcoding.

Commit 4: `refactor(core): dispatch concepto general and plantilla base via package hooks`.
Commit 5 (only if needed): `fix(equipos): generic NoPackageError message` (may merge into 4).

## PR1 Manual Test Checklist (CONVENCIONAL fijo AND portátil)

- [x] Capture in modules grupo A-E and info (confirmed by user, 2026-12-14)
- [x] Completeness badges/percentages match main; "enviar a revisión" gate blocks/allows as before (confirmed by user, 2026-12-14)
- [x] Pre-informe editor: incluida, concepto override, análisis, acciones, observaciones, metodología (confirmed by user, 2026-12-14)
- [x] Generate pre-informe PDF; text equals main (confirmed by user, 2026-12-14)
- [x] Publish (confirmed by user, 2026-12-14)
- [x] Legacy non-package visit (VARIOS_RX) shows 0% without errors (accepted) (confirmed by user, 2026-12-14)

PR1 merged and manually tested BEFORE creating PR2 branch from main.

---

# PR2 — UI/PDF dispatch + selectors (new branch from main after PR1 merge)

## Phase 5: UI module map

- [x] 5.1 RED: test `modulos-por-tipo.test.ts`: `componenteDeModulo("CONVENCIONAL","grupo-a")` defined, `pre-informe` only under CONVENCIONAL, unknown module → undefined. Spec: UI module map.
- [x] 5.2 Create `src/components/visita-modulos/modulos-por-tipo.ts` (`info`; CONVENCIONAL: grupo-a..e, pre-informe).
- [x] 5.3 RED: page test, package declaring a module absent from map renders `ModuloNoDisponible` and rest of page works. Create `ModuloNoDisponible` card; update `visitas/[id]/page.tsx` to `componenteDeModulo(equipo?.tipo_equipo, moduloParam)`. Acceptance: existing `page.test.tsx` and `modulos-smoke` pass unmodified.

Commit 6: `feat(visitas): resolve visit modules from per-tipo UI map with fallback`.

## Phase 6: PDF adapter + registry completeness

- [x] 6.1 RED: `adaptadores-pdf.test.ts`: `cargarAdaptadorPdf("CONVENCIONAL")` → `formato: "convencional"`; no package → null. Spec: PDF adapter lookup.
- [x] 6.2 Create `src/lib/pdf/adaptadores-pdf.ts` + `adaptadores/convencional.ts` (lazy `import()`; `recopilarDatosConv` + `inyectarDatosEquipo`).
- [x] 6.3 `generar-pre-informe.ts:434`: replace `esConv = hasPackage` with adapter lookup; body 1230-1840 and legacy path untouched. Acceptance: all 6 goldens pass without `-u` (full PDF text diff empty); `rg "hasPackage" src/lib/pdf src/lib/workflow` finds none as "is CONVENCIONAL". Spec: No hasPackage-as-CONVENCIONAL; Strict parity.
- [x] 6.4 RED then GREEN: `src/lib/equipos/registry-completitud.test.ts` (every `pkg.modulos` id has component or declared fallback; every packaged tipo has adapter); negative case fails naming tipo and module. Spec: Registry completeness.
- [x] 6.5 Verify jsPDF not in main bundle graph: registry/convencional import graph has no `components/` or `jspdf` (`rg`), logic code does not import `modulos-por-tipo`.

Commit 7: `refactor(pdf): select pre-informe rendering path via lazy adapter lookup`.

## Phase 7: Packaged-type selectors

- [x] 7.1 RED: `tiposEquipoSeleccionables(actual?)` unit test in `src/lib/db/types` area (only packaged; editing `VARIOS_RX` keeps it and no other non-packaged). Create helper next to `tiposEquipoDisponibles`. Spec: creating/editing.
- [x] 7.2 `src/components/equipo-form-dialog.tsx` uses helper (component test for create and edit cases).
- [x] 7.3 RED/GREEN: `src/app/dashboard/plantillas/page.tsx` selector from `getPackagedEquipmentTypes()`.
- [x] 7.4 RED/GREEN: `src/app/dashboard/equipos/page.tsx` chips limited to packaged types using `tipoEquipoVisible` (Convencional + Rayos X Portátil); unfiltered list still shows non-packaged equipment. Spec: filter; later-registered package appears with no selector change (test with fake package).

Commit 8: `feat(equipos): limit type selectors to packaged equipment types`.

## PR2 Manual Test Checklist

- [x] Same CONVENCIONAL fijo and portátil flow as PR1 (capture, badges, gate, pre-informe edits, PDF, publish) (confirmed by user, 2026-12-14)
- [x] Visit page shows the same modules, same order as main (confirmed by user, 2026-12-14)
- [x] Pre-informe PDF text identical to main (confirmed by user, 2026-12-14)
- [x] New-equipment form offers only CONVENCIONAL (confirmed by user, 2026-12-14)
- [x] Editing a VARIOS_RX equipment still shows VARIOS_RX (confirmed by user, 2026-12-14)
- [x] Plantillas page selects only CONVENCIONAL (confirmed by user, 2026-12-14)
- [x] Equipos filter shows Convencional and Rayos X Portátil only; unfiltered list still lists non-packaged equipment (confirmed by user, 2026-12-14)

---

## Commit Plan Summary (work units; tests + code together)

- PR1: C1 harness+goldens (code == main) → C2 types+leaf → C3 completeness → C4 concepto+plantilla+error (+C5 optional).
- PR2: C6 UI map → C7 PDF adapter+completeness test → C8 selectors.
- Every commit: goldens pass without `-u`, tsc, lint, format:check, full `npm run test:run` green.
