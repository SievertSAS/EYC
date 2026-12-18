# Tasks: PERIAPICAL capture UI (phase 4 of 5)

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | ~4,000-4,700 total (tests included) across 7 PRs |
| Review budget | 800 lines; user accepts size exceptions for testable chained PRs |
| Chained PRs recommended | Yes |
| Suggested split | PR1 -> PR2a -> PR2b -> PR3a -> PR3b -> PR4 -> PR5 |
| Delivery strategy | ask-on-risk |
| Chain strategy | stacked-to-main |

Decision needed before apply: Yes
Chained PRs recommended: Yes
Chain strategy: stacked-to-main
400-line budget risk: High (800-line budget: PR1 borderline, PR3a likely over)

Per-PR forecast (lines / 800 risk / decision before apply):

| PR | Lines | 800 risk | Decision needed before apply |
|----|-------|----------|------------------------------|
| 1 | 650-800 | Medium-High (borderline; includes archive commit 9c690b4, docs only) | Yes: confirm the archive commit rides in PR1 and that the map entries are added per module PR (see Note M) |
| 2a | 550-650 | Medium | No |
| 2b | 450-550 | Low | No |
| 3a | 750-850 | High (likely over) | Yes: accept a size exception, or move `captura-raysafe.ts` + its unit test into a 3a-0 PR (~150 lines) |
| 3b | 400-500 | Low | No |
| 4 | 550-650 | Medium | No |
| 5 | 650-750 | Medium-High | No (reassess after PR4) |

Note M (deviation from design): design puts the three map entries in PR1, but the components do not exist until PR2a/3a/4. Entries are added in the PR that creates each module. PR1 ships only the guard tests. `modulos-por-tipo.ts` and its test currently contain no PERIAPICAL reference, so the only test change is additive: new assertions, no existing expectation edited.

## Global invariants (every task, every PR)

- G1 `npx vitest run src/lib/equipos/convencional/caracterizacion.test.ts` 79/79, file unmodified.
- G2 `CI=true npx vitest run src/lib/pdf/pre-informe-paridad.test.ts` 6/6. Never without `CI=true`. Never edit `__paridad__`.
- G3 No pre-existing test modified. Only exception: none planned. `modulos-por-tipo.test.ts` gets additive assertions only; `raysafe-parser.test.ts` stays byte-identical.
- G4 CONVENCIONAL `grupo-*-modulo.tsx`, `info-modulo.tsx`, `pre-informe-modulo.tsx` untouched. `registry.ts` and its tests untouched; PERIAPICAL not in `PACKAGES`.
- G5 `componenteDeModulo("PERIAPICAL" | "PERIAPICAL_PORTATIL", "pre-informe")` stays `undefined` (Q1 guard).
- G6 No bare `catch {}` (log with `@/lib/logger`). No new env vars. No dev route. No `next/dynamic` for modules.
- G7 Gates green: `npm run test:run`, `npx tsc --noEmit`, `npm run lint`, `npm run format:check`, `npx next build`, `npm run test:coverage` (per-file thresholds never decrease), architecture guard.
- G8 Each new file gets coverage appropriate to CI thresholds; add threshold entries only if the repo convention requires it (increase only).

---

## PR 1: Foundation (atoms, parser split, seeding, test infra, guards)

Spec: Shared atoms and seeding helpers; RaySafe test kinds (parser); Isolation; dispatch "Unregistered tipo entries limited".

- [x] 1.0 Ship phase-3 archive commit `9c690b4` (already on branch). Docs only. Verify: `git log` contains it; no src change.
- [x] 1.1 RED then GREEN: Dexie-writing test mock. Create `src/test/mocks/sync-engine-dexie.ts` (path per existing test-util convention) where `updateAndSync`/`pushSingle`/`deleteAndSync` apply the patch/delete to Dexie and record calls. RED: `sync-engine-dexie.test.ts` (patch is persisted; delete soft-deletes; call recorded). Acceptance: reusable by later PRs together with `useDb`/`useRole` mocks as in `modulos-smoke.test.tsx`. Spec: Isolation (component-test verification).
- [x] 1.2 RED then GREEN: `src/lib/equipos/pruebas/raysafe/parser.test.ts` for `filasDesdeMatriz` using the same fixtures as `convencional/raysafe-parser.test.ts`. Then create `pruebas/raysafe/parser.ts` (`RaysafeRow`, `RaysafePlantilla`, `toNum`, `parseRaysafeTsv`, `filasDesdeMatriz`). Acceptance: no `xlsx` import; arch guard R1 green. Spec: parser in `pruebas/raysafe/`.
- [x] 1.3 Create `src/lib/equipos/raysafe-archivo.ts` (xlsx adapter: `wsToRows = filasDesdeMatriz(sheet_to_json(...))`, `parseRaysafeXlsx`, `parseRaysafeFile`, bodies verbatim). Characterization net: existing `raysafe-parser.test.ts` green unmodified.
- [x] 1.4 Modify `convencional/raysafe-parser.ts` to re-exports only (same export names). Acceptance: `grupo-b-modulo.tsx` import unchanged; `raysafe-parser.test.ts`, G1, G2 green; `next build` green (dynamic `xlsx` still code-split).
- [x] 1.5 RED then GREEN: `compartido/*.test.tsx` render tests (Alert, Tip, StepHeader, CollapsibleSection, ConceptoSelect, ImageSlot with `useImagenSrc` mocked). Create `compartido/{alert,tip,step-header,collapsible-section,concepto-select,image-slot}.tsx` + `index.ts` as verbatim copies of `grupo-a-modulo.tsx` lines 120-291 plus `export`. Do NOT edit grupo-a. Acceptance: no import from `convencional/` or `grupo-*`.
- [x] 1.6 RED then GREEN: `periapical/sembrar.test.tsx` with fake-indexeddb. Cases: StrictMode double mount yields exactly 1 row; pre-existing row not overwritten (`"existente"`); non-Constraint error returns `"error"` and `logger.error("peri:sembrar", ...)` called once. Create `periapical/sembrar.ts` (`sembrarFilaUnica`, `agregarIgnorandoDuplicado`, `useSembrarUnaVez`). Spec: Double mount seeds once; Row already seeded.
- [x] 1.7 RED then GREEN: `periapical/aislamiento.test.ts` scans `components/visita-modulos/periapical/**` and forbids imports of `convencional/` and `../grupo-*-modulo`. Must pass with only `sembrar.ts` present.
- [x] 1.8 RED then GREEN (guard): add to `modulos-por-tipo.test.ts` (additive) `componenteDeModulo(PERIAPICAL|PERIAPICAL_PORTATIL, "pre-informe")` is `undefined`, and that any PERIAPICAL map keys are a subset of `grupo-a/b/c`. Passes already (guard, no production change). Spec: Unregistered tipo entries limited; legacy fallback unchanged.
- [x] 1.9 Gates G1-G8.

Commit plan (work units): (a) `docs(sdd): archivar periapical-catalogo` (9c690b4, existing); (b) `refactor(raysafe): separar parser puro de la lectura xlsx` (1.2-1.4); (c) `test(infra): mock de sync-engine con escritura en Dexie` (1.1); (d) `feat(visita-modulos): atomos compartidos para PERIAPICAL` (1.5); (e) `feat(periapical): helpers de siembra idempotente` (1.6); (f) `test(periapical): guards de aislamiento y mapa` (1.7-1.8).
Rollback boundary: revert (b) alone is safe only with (d)-(f) untouched; re-exports keep CONV paths stable in any revert order.
Manual checklist: open a CONVENCIONAL visit, grupo-b: import a RaySafe xlsx and a TSV (identical rows as before); open Grupo A/B/C, info and pre-informe (render unchanged); confirm no PERIAPICAL module reachable; PDF pre-informe CONVENCIONAL still generates.

---

## PR 2a: PeriGrupoA levantamiento (3.A.1)

Spec: 3.A.1 radiometric survey (Dose; Never W 160).

- [x] 2a.1 RED: `peri-grupo-a-modulo.test.tsx` seeded graph. (i) mount twice (StrictMode) creates one `conv_levantamiento_setup` with `id = visitaId`, `w_estandar 4`, `semanas_laborales 50`; (ii) pre-existing setup not overwritten.
- [x] 2a.2 RED: point save with msvH 1.5, T 1, U 1, I 8 persists `dosis_anual_msv 0.625` and `concepto` on the `conv_mediciones` row via `updateAndSync`, plus `carga_trabajo_w`, `corriente_prueba_i`, `factor_uso_u`. Limits 5 / 0.5 from `CONFIG_PERI.levantamiento`.
- [x] 2a.3 RED: setup seeded with `w_estandar: 160` still resolves W = 4 through `calcularWUsado(setup.w_estimada ?? 0, CONFIG_PERI.levantamiento.wEstandar, setup.carga_trabajo_modo)`.
- [x] 2a.4 RED: point-add lock (double click adds one row), soft-delete via `deleteAndSync`.
- [x] 2a.5 GREEN: create `periapical/peri-grupo-a-modulo.tsx` (`{ visitaId }`, levantamiento section only; imports `compartido/`, `pruebas/levantamiento`, `periapical/evaluacion`). Add `grupo-a` PERIAPICAL and PERIAPICAL_PORTATIL entries in `modulos-por-tipo.ts`.
- [x] 2a.6 Extend guard test (additive): entries now exactly `grupo-a` for both tipos; pre-informe undefined; isolation scan green.
- [x] 2a.7 REFACTOR + gates G1-G8.

Commits: (a) `test(periapical): levantamiento 3.A.1 (rojo)` + `feat(periapical): PeriGrupoA levantamiento` squashed as one work unit; (b) `feat(visita-modulos): entrada grupo-a para PERIAPICAL`.
Rollback: revert PR2a; map entry and component leave together.
Manual checklist: CONVENCIONAL visit grupo-a unchanged (levantamiento W 160 still used); no PERIAPICAL visit shows the new component (existing PERIAPICAL visit still gets `MODULOS_DEFAULT` and the legacy view).

---

## PR 2b: PeriGrupoA inspection, protection elements, photos (3.A.2)

Spec: Inspection order.

- [x] 2b.1 RED: seeding creates 6 `equipo` + 12 `condiciones_operacion` items from `ITEMS_INSPECCION_EQUIPO_PERI` / `ITEMS_CONDICIONES_OPERACION_PERI` with `item_numero = index + 1`, default `Conforme`; no duplicates on StrictMode or on second mount (unique compound index respected).
- [x] 2b.2 RED: render order equals template array order; editing an item persists through `updateAndSync("conv_inspeccion_items")`.
- [x] 2b.3 RED: protection elements add/edit/soft-delete with combo over `CATALOGO_ELEMENTOS_PROTECCION_PERI`.
- [x] 2b.4 RED: `ImageSlot` evidence save/remove in `conv_evidencias` for levantamiento.
- [x] 2b.5 GREEN: extend `peri-grupo-a-modulo.tsx` (use `agregarIgnorandoDuplicado`). Do not change map entries.
- [x] 2b.6 Gates G1-G8.

Commits: (a) `feat(periapical): inspeccion 3.A.2 en PeriGrupoA`; (b) `feat(periapical): elementos de proteccion y evidencias`.
Rollback: revert PR2b leaves 2a functional.
Manual checklist: CONVENCIONAL grupo-a 2.2 items unchanged and still default Conforme; nothing PERIAPICAL visible.

---

## PR 3a: PeriGrupoB shots, import, live results (3.A.4-3.A.8)

Spec: RaySafe capture 3.A.4-3.A.8 (Cross-block numbering; Parser import renumbering).

- [x] 3a.1 RED: `periapical/captura-raysafe.test.ts`. `siguienteToma` = max + 1 over all rows including soft-deleted (block 1 has 1-3 -> 4; deleted 9 -> 10; empty -> 1). `filasImportadas`: existing 1-5 plus 3 imported rows -> 6-8, `tipo_medicion "principal"`, chosen `grupo_numero`, field mapping `kv->kv_medido`, `dosis_mgy->dosis_medida_mgy`, `tiempo_s->tiempo_medido_s`, `chr_mmal->chr_medido_mmal`. `tecnicaLineaBase`: kv/mAs/distance from block 3 shots at clinical kVp; mA/time only when all shots agree.
- [x] 3a.2 GREEN: create `src/lib/equipos/periapical/captura-raysafe.ts` (pure, no Dexie). Arch guard green.
- [x] 3a.3 RED: `peri-grupo-b-modulo.test.tsx`: setup seed `id = visitaId` with `unidad_kerma`; default seed 3 blocks x 3 shots (tomas 1-9); StrictMode no duplicates.
- [x] 3a.4 RED: add shot in block 2 after block 1 holds 1-3 gets toma 4; "Add kVp series" appends 3 shots via `siguienteToma`; block nominal edit fans out to that block's shots.
- [x] 3a.5 RED: file import (mock `parseRaysafeFile` from `raysafe-archivo`) renumbers 6-8; lock ref prevents a double import; parse failure logged via `logger`, no bare catch.
- [x] 3a.6 RED: live results use `calcularTiempoPeri`, `calcularKvPeri`, `calcularChrPeri`, `calcularKermaBasePeri`, `calcularRendimientoPeri` over `cargarTablasPeri(visitaId)`; editing a shot updates the displayed concepto.
- [x] 3a.7 GREEN: create `peri-grupo-b-modulo.tsx` (no baseline panel yet). Add `grupo-b` entries for both tipos in `modulos-por-tipo.ts`; extend guard test (additive).
- [x] 3a.8 Gates G1-G8.

Commits: (a) `feat(periapical): helpers puros de captura RaySafe`; (b) `feat(periapical): PeriGrupoB tomas e importacion`; (c) `feat(periapical): resultados en vivo 3.A.4-3.A.8`; (d) `feat(visita-modulos): entrada grupo-b para PERIAPICAL`.
Rollback: revert PR3a removes grupo-b entry and module; 1 and 2 unaffected.
Manual checklist: CONVENCIONAL grupo-b import and numbering unchanged; PDF paridad 6/6; no PERIAPICAL screens reachable.

---

## PR 3b: Baseline panel and conflict notice

Spec: Kerma baseline (First visit writes baseline; Baseline already set; Trigger conflict). Identical for PERIAPICAL_PORTATIL (Q2).

- [x] 3b.1 RED: no baseline -> "Fijar linea base" writes `peri_valores_base` with `id = equipo_id`, `kerma_base_mgy` (mGy), technique from `tecnicaLineaBase`, `visita_origen_id = visitaId`.
- [x] 3b.2 RED: `kerma_base_mgy` set -> all baseline inputs `readOnly`/disabled and origin visit shown; test with both tipos.
- [x] 3b.3 RED: `"existente"` row with null kerma (synced with empty value) -> `updateAndSync` on that row id, not a second row.
- [x] 3b.4 RED: visit without `equipo_id` -> panel hidden.
- [x] 3b.5 RED: `sync_retry[["peri_valores_base", id]]` with `last_error_code "42501"` -> non-blocking notice, `logger.warn` exactly once per mount (rerender does not repeat), other inputs remain enabled.
- [x] 3b.6 GREEN: baseline panel in `peri-grupo-b-modulo.tsx` using `sembrarFilaUnica("peri_valores_base", ...)` and live query on `sync_retry`.
- [x] 3b.7 Gates G1-G8.

Commits: (a) `feat(periapical): panel de linea base de kerma`; (b) `feat(periapical): aviso de conflicto 42501 en linea base`.
Rollback: revert PR3b leaves 3a functional (live kerma-base calc stays).
Manual checklist: CONVENCIONAL visits unchanged; no PERIAPICAL screen reachable; no new write path from CONVENCIONAL to `peri_valores_base`.

---

## PR 4: PeriGrupoC (3.A.3 + 3.A.9)

Spec: 3.A.3 and 3.A.9 (Vocabulary match; Film-less system; Film system). Info module not edited (design decision: `sistema_adquisicion` already captured).

- [x] 4.1 RED: vocabulary test: every entry of `CONFIG_PERI.sistemasSinPelicula` is in `SISTEMAS_ADQUISICION` (`db/types.ts`) exactly ("Digital", "Digitalizado").
- [x] 4.2 RED: `peri-grupo-c-modulo.test.tsx`: `peri_colimacion` and `peri_procesamiento` seeded with `id = visitaId`; StrictMode one row each; existing row not overwritten.
- [x] 4.3 RED: 3.A.3 numeric inputs debounced 600 ms (`vi.useFakeTimers`) then `updateAndSync`; live concepto from peri evaluators.
- [x] 4.4 RED: equipo with Digital or Digitalizado -> selector disabled, notice, live result "No aplica", `resultado` never written.
- [x] 4.5 RED: film system, undefined, "No Aplica", "Monitor analogo" treated as film; "No visible" persists `No_visible` and shows Conforme; "Visible" shows No conforme.
- [x] 4.6 GREEN: create `peri-grupo-c-modulo.tsx`; add `grupo-c` entries (both tipos) in `modulos-por-tipo.ts`; guard test now asserts entries exactly `grupo-a/b/c`, no `info`/`pre-informe`.
- [x] 4.7 Gates G1-G8. `registry-completitud` and `PACKAGES` tests unmodified.

Commits: (a) `test(periapical): vocabulario sistemasSinPelicula vs SISTEMAS_ADQUISICION`; (b) `feat(periapical): PeriGrupoC colimacion 3.A.3`; (c) `feat(periapical): procesamiento 3.A.9 con sistemas sin pelicula`; (d) `feat(visita-modulos): entrada grupo-c para PERIAPICAL`.
Rollback: revert PR4; 3.A.9 vocabulary test is independent.
Manual checklist: CONVENCIONAL grupo-c and info unchanged; `sistema_adquisicion` dropdown identical; nothing PERIAPICAL visible.

---

## PR 5: PreInformePeriModulo (unwired)

Spec: Pre-informe editor without PDF; Isolation. NOT in `MODULOS_POR_TIPO`, NOT in the map.

- [ ] 5.1 RED: `pre-informe-peri-modulo.test.tsx` (direct import): seeds missing sections from `CATALOGO_SECCIONES_PERI` one row at a time with `agregarIgnorandoDuplicado`; pre-existing sections kept; unique error ignored.
- [ ] 5.2 RED: shows conceptos from `evaluarConceptoPruebaPeri(codigo, await cargarTablasPeri(id))` and texts from `PERIAPICAL_PACKAGE.plantillaBase()` (not `obtenerPlantillaVigente`); section edit persists via `updateAndSync("conv_informe_secciones")`.
- [ ] 5.3 RED: no PDF button, no `generarInforme`/`generar-pre-informe` import (static import scan).
- [ ] 5.4 GREEN: create `periapical/pre-informe-peri-modulo.tsx`. Do NOT touch `pre-informe-modulo.tsx`, the map or `MODULOS_POR_TIPO`.
- [ ] 5.5 Guard additive: `componenteDeModulo(PERIAPICAL*, "pre-informe")` still `undefined`; PERIAPICAL not in `PACKAGES`; isolation scan green.
- [ ] 5.6 Gates G1-G8 plus `git diff main -- src/components/visita-modulos/convencional src/lib/equipos/registry.ts` shows no change in G4 files.

Commits: (a) `feat(periapical): editor de secciones del pre-informe`; (b) `test(periapical): guards sin PDF y sin registro`.
Rollback: revert PR5; nothing depends on it until phase 5.
Manual checklist: CONVENCIONAL pre-informe generates the same PDF; existing PERIAPICAL visit pre-informe screen unchanged; no PERIAPICAL UI visible anywhere.

---

## Parallelism

All sequential (stacked-to-main, each PR builds on the previous merge). Within a PR, RED tasks first, then GREEN. Only 2b/3a could be developed in parallel locally but would conflict in `modulos-por-tipo.ts` and grupo files; not recommended.

## Open items for the physicist (not blockers)

3.A.2 default Conforme; "No Aplica"/"Monitor analogo" treated as film; supuestos 1-22.
