# Tasks: PERIAPICAL catalog, evaluators and shared test-kind modules (phase 3 of 5)

Note: exceeds the generic 530-word tasks budget on purpose (6 chained PRs, Strict TDD, per-task spec links).

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | ~3,600 total across 6 PRs (320 / 620 / 650 / 550 / 700 / 780) |
| Review budget (800) risk | PR0 Low, PR1 Medium, PR3a Medium (catalog texts), PR3b Low, PR2 High (riskiest, CONV rewiring), PR4 High (at the 800 limit) |
| Chained PRs recommended | Yes |
| Suggested split | docs commit -> PR0 -> PR1 -> PR3a -> PR3b -> PR2 -> PR4 (PR4b fallback) |
| Delivery strategy | ask-on-risk |
| Chain strategy | stacked-to-main |

Decision needed before apply: Yes
Chained PRs recommended: Yes
Chain strategy: stacked-to-main
400-line budget risk: High

Decision needed: (1) confirm 6-PR order and stacked-to-main (each PR merges to main in order, branch off updated main); (2) PR4 is estimated at ~780 of 800 — pre-approve the PR4a/PR4b split now or decide at the PR4 midpoint (see PR4 fallback); (3) PR2 may exceed 800 if 2.4–2.7 rewiring needs more glue — fallback: split `chr`+`rendimiento` into PR2b.

### Global invariants (every task, every PR)

- `CI=true npx vitest run src/lib/pdf/pre-informe-paridad.test.ts` 6/6 (never without `CI=true`; never edit `__paridad__`).
- Existing CONVENCIONAL evaluator tests (`evaluacion`, `estadistica`, `carga-trabajo`, `unidades-raysafe`, `catalogos`, `grupos`, `registry*`, `module-completeness`) unmodified and green.
- PR0 characterization tests (`toStrictEqual`, exact floats) green and unmodified through PR1/PR2.
- `canCreateVisitFor("PERIAPICAL")` false; `getPackage("PERIAPICAL")` undefined; `registry.ts` and registry tests untouched.
- `grupo-a-modulo.tsx` untouched; no migrations; no table renames.
- Per PR gate: `npm run test:run`, `npm run test:coverage` (CI), `npx tsc --noEmit`, `npm run lint`, `npm run format:check`.
- Coverage: per-file thresholds in `vitest.config.ts` never decrease. `convencional/evaluacion.ts` (lines 70 / functions 78 / branches 58) must still hold after code moves out; if the ratio shifts, the moved code must be covered by new thresholds on `src/lib/equipos/pruebas/**` (add in the same PR that creates the files), not by lowering evaluacion.ts.
- TDD: each task = RED test commit content first, then GREEN, then refactor.

## T-DOCS: Commit planning artifacts (current branch `chore/cerrar-periapical-datos`)

- [x] D.1 (done in PR0 #241 docs commit b142f69) Stage by explicit path only: `openspec/changes/periapical-datos/{verify-report.md,specs/shared-test-tables/spec.md,supuestos.md}` (or the archived location after the orchestrator archives periapical-datos) and `openspec/changes/periapical-catalogo/*`. NEVER stage `docs/plantilla-informe/`, `docs/pruebas.docx`, `supabase/scripts/diagnostico_visita_cambio_cliente.sql`. Verify with `git diff --cached --stat` that only `openspec/` paths appear.
  - Acceptance: one commit `docs(sdd): cerrar periapical-datos y planificar periapical-catalogo`; `git status` still shows the 3 excluded paths untracked. No src/ changes.

## PR0 — Characterization net (tests only, ~320 lines)

Branch `test/periapical-catalogo-caracterizacion`. File: `src/lib/equipos/convencional/caracterizacion.test.ts` (new). Spec: shared-test-kinds "CONVENCIONAL migration with zero result change" (Characterization first, Frozen numbers).

- [x] 0.1 Failing-first note: these tests pass on pre-refactor code by design (characterization). RED proxy = temporarily mutate one constant locally to see it fail, then revert (do not commit). Assert with `toStrictEqual` exact values.
- [x] 0.2 `evaluarConceptoPrueba` 2.1 (empty -> undefined; point without concepto; one NC -> No_conforme) and 2.2 (not started; only elementos; NC item; NC elemento; No_aplica).
- [x] 0.3 `calcularResultado24` (grupos not in {1,2,6}, non-principal, null measured, `parametros_consola` without tiempo, mean 0), `calcularResultado25` (incl. nominal 100 kV, readings 98/99/100 frozen deviation + CV).
- [x] 0.4 `calcularResultado26` (kV 55 -> undefined minimum, kV 81 -> 2.3) and `calcularResultado27` (no group 3, single lin group, `unidad_kerma` ugy, kV 81, prevRend 0); `rendimiento27` with `toBe`.
- [x] 0.5 `conceptoEfectivoSeccion` 4 branches; `getEstadoPruebasPorGrupo` + `evaluarConceptoGeneral` + `CONVENCIONAL_PACKAGE.estadoPruebasPorModulo` on fake-indexeddb (`resetTestDb`, `seedGraph`): portátil CAE default, 2.8, `incluida=false`.
  - Acceptance (PR0): green on unmodified `main` source; zero src/ non-test files changed; parity 6/6.

Commit plan (work units): (a) `test(convencional): caracterizar 2.1/2.2 y conceptoEfectivoSeccion`; (b) `test(convencional): caracterizar 2.4–2.7 y rendimiento27`; (c) `test(convencional): caracterizar estado por grupo y concepto general`.
Manual checklist: none behavioral (tests only); confirm `git diff --stat` has only the test file.
Forecast: ~320 lines, risk Low. Decision needed: No.

## PR1 — Shared infra + CONV 2.1/2.2/estado wiring (~620 lines)

Branch `refactor/pruebas-compartidas-infra`. Spec: shared-test-kinds "Pure test-kind modules", "Import architecture guard", "CONVENCIONAL migration...", "Out-of-scope boundaries".

- [x] 1.1 RED: `src/lib/equipos/pruebas/arquitectura.test.ts` — pure `analizarImports(src, ruta)` with fixture tests (forbidden import `../convencional/config-pruebas` names file+import; R1 imports only inside `pruebas/`; R2 no codigo literal regex; R3 `periapical/**` no `convencional/` except `PERMITIDAS_IMPORT` entry for `periapical/db/types.ts` with non-empty motive; R4 `convencional/**` no `periapical/`), then real scan (`readdirSync(..., {recursive:true})`). Spec: Forbidden import, Core never branches on codigo.
- [x] 1.2 GREEN: scaffold `pruebas/tipos.ts` (`Concepto`, `Veredicto`, `DisparoRaysafe`, `SeccionConcepto`, `EstadoGrupo`); guard passes.
- [x] 1.3 RED+GREEN: `pruebas/estadistica.ts` (promedio, desviacion, cvPct, desvNominal moved verbatim) + test (`[0.21,0.20,0.22]` -> mean 0.21, sd 0.01, CV 4.76; empty -> undefined). `convencional/estadistica.ts` becomes re-export; existing `estadistica.test.ts` unmodified. Spec: Pure statistics, Missing input is pending.
- [x] 1.4 RED+GREEN: `pruebas/concepto.ts` (`conceptoEfectivo`, `hayNoFavorable`, `estadoPorGrupo`) + tests incl. precedence (!incluida -> No_aplica, override, !evaluar -> undefined).
- [x] 1.5 RED+GREEN: `pruebas/levantamiento.ts` (`cargaTrabajoEstimada`, `calcularWUsado` moved, `dosisAnualMsv` same op order as `grupo-a-modulo.tsx:633`, `conceptoPunto`, `evaluarLevantamiento`) + tests: 1.5 mSv/h, T=U=1, W=4, 50 wk, I=8 -> 0.625; supervisada 0.5 boundary Conforme; W standard 4 vs 160 as config. `carga-trabajo.ts` re-exports `calcularWUsado`. Spec: Formula equality available.
- [x] 1.6 RED+GREEN: `pruebas/inspeccion.ts` `evaluarInspeccion` (== evaluar22) + tests (partial answered -> Conforme; not started -> undefined; NC elemento).
- [x] 1.7 GREEN: move `convencional/unidades-raysafe.ts` -> `pruebas/raysafe/unidades.ts`; CONV file `export *`; `unidades-raysafe.test.ts` unmodified.
- [x] 1.8 REFACTOR: `convencional/evaluacion.ts` — `evaluar21`/`evaluar22` call the kinds; `conceptoEfectivoSeccion` -> `conceptoEfectivo`; `getEstadoPruebasPorGrupo` keeps Dexie load then `estadoPorGrupo`; `Concepto`/`EstadoGrupoPruebas` alias `pruebas/tipos`. Every other export unchanged.
- [x] 1.9 Coverage: add `"src/lib/equipos/pruebas/**"` threshold (lines/functions/branches at measured floor minus 2) to `vitest.config.ts`; confirm `evaluacion.ts` thresholds still pass.
  - Acceptance (PR1): PR0 tests + existing tests unmodified and green; parity 6/6; guard green; `grupo-a-modulo.tsx` untouched.

Commit plan: (1) `test(pruebas): guarda de arquitectura de imports`; (2) `feat(pruebas): tipos, estadistica y concepto compartidos`; (3) `feat(pruebas): levantamiento e inspeccion + calcularWUsado`; (4) `refactor(equipos): mover unidades-raysafe a pruebas/raysafe`; (5) `refactor(convencional): 2.1/2.2/estado usan los kinds compartidos`; (6) `chore(coverage): umbrales de pruebas/**`.
Manual checklist (CONVENCIONAL fijo + portátil): module statuses; concepto general; porcentajes de pruebas; 2.1 dose on screen unchanged; pre-informe conceptos/edits unchanged; PDF pre-informe unchanged; publish flow works; PERIAPICAL not visible in selectors or visit creation.
Forecast: ~620 lines, risk Medium. Decision needed: No.

## PR3a — Catalog types, hook, PERI catalog/config/plantilla (~650 lines)

Branch `feat/periapical-catalogo-secciones`. Spec: periapical-evaluation "Section catalog", "Per-package config values", "Plantilla base"; equipment-package-dispatch hook.

- [x] 3a.1 RED: `periapical/informe-secciones.test.ts` — exactly 3.A.1–3.A.9 in order with CE_NIT titles; nine sub-sections per test in manual order; 3.A.9 `metodologiaNoAplica` non-empty. GREEN: `periapical/informe-secciones.ts` (`CATALOGO_SECCIONES_PERI`, groups A 3.A.1/3.A.2, B 3.A.4–3.A.8, C 3.A.3/3.A.9). No text in evaluators.
- [x] 3a.2 GREEN: `src/lib/equipos/catalogo-types.ts` (`SeccionInfoCatalogo`, `ManualPrueba`); `convencional/{informe-secciones,manual}.ts` re-export types (same shape; `tsc` clean).
- [x] 3a.3 RED+GREEN: `src/lib/equipos/types.ts` additive optional `catalogoSecciones?: () => readonly SeccionInfoCatalogo[]`; `convencional/index.ts` implements `() => CATALOGO_SECCIONES`. Tests: fake package without hook (legacy path, no error) and with hook; `registry*`, `module-completeness` unmodified green.
- [x] 3a.4 RED: `periapical/config-pruebas.test.ts` — levantamiento {5, 0.5, W 4, 50}; tiempo/kv CV 5 vs CONV 10; CHR `kv<=70?1.5:2.1` (70 -> 1.5, 70.1 -> 2.1); rendimiento {25, cv 10, lin 10, bloque 3}; kermaBase 20; colimacion {20, 6}; `sistemasSinPelicula`; PORTÁTIL same object. GREEN: `periapical/config-pruebas.ts` (each line cites supuesto #).
- [x] 3a.5 RED+GREEN: `periapical/plantilla-base.ts` — `FT-LEC-6a`, title CE_NIT A11 (radiografía intraoral), intro A148 paragraphs, 9 `pruebas` via `soloTextos`, no variantes, no "radiografía general"; parses with plantilla Zod schema. Test via direct export (not dispatcher).
  - Acceptance (PR3a): parity 6/6; registry tests untouched; PERIAPICAL not registered; guard R3/R4 green.

Commit plan: (1) `refactor(equipos): catalogo-types compartidos y hook catalogoSecciones`; (2) `feat(periapical): catalogo de secciones 3.A.1–3.A.9`; (3) `feat(periapical): config de pruebas`; (4) `feat(periapical): plantilla base FT-LEC-6a`.
Manual checklist: CONVENCIONAL plantillas page and informe sections render identically; PDF/publish unchanged; PERIAPICAL absent from equipment form, Plantillas, Equipos filter.
Forecast: ~650 lines (catalog text dominates), risk Medium. Decision needed: No.

## PR3b — Groups, modules, manual, inspection items (~550 lines)

Branch `feat/periapical-catalogo-grupos-modulos`. Spec: "Groups, modules and manual", "Inspection item lists".

- [x] 3b.1 RED: `periapical/grupos.test.ts` — each of 3.A.1–3.A.9 exactly once; no empty group. GREEN: `periapical/grupos.ts` (`GRUPOS_PERIAPICAL` a/b/c).
- [x] 3b.2 RED: `periapical/modulos.test.ts` — unique ids; `grupo-a/b/c`, `pre-informe`; info/pre-informe follow shared convention. GREEN: `periapical/modulos.ts` (keys wired to `MODULOS_POR_TIPO` only in phase 4).
- [x] 3b.3 RED+GREEN: `periapical/inspeccion-items.ts` — 6 equipo + 12 condiciones (CE_NIT B359–B399) + protection elements; test counts and non-empty descriptions.
- [x] 3b.4 RED+GREEN: `periapical/manual.ts` (`MANUAL_PERIAPICAL`, lean) — test one entry per test code.
  - Acceptance (PR3b): guards R3/R4 green; no src consumers yet; parity 6/6.

Commit plan: (1) `feat(periapical): grupos y modulos`; (2) `feat(periapical): items de inspeccion`; (3) `feat(periapical): manual de pruebas`.
Manual checklist: CONVENCIONAL unchanged (nothing imported); PERIAPICAL still not visible.
Forecast: ~550 lines, risk Low. Decision needed: No.

## PR2 — RaySafe kinds + CONV 2.4–2.7 rewiring (riskiest, ~700 lines)

Branch `refactor/pruebas-raysafe-kinds`. Starts only when PR0 tests are green on main. Spec: "RaySafe test kinds", "Per-package configuration", "Core never branches on codigo", CONV migration.

- [x] 2.1 RED: kind tests with PERI-style config — `raysafe/disparos` (`principales`, `agrupar` lexicographic, insertion order); `tiempo` (nominal 0.2: 0.21/0.20/0.22 -> 5 %, CV 4.76; 0.20/0.20/0.23 -> CV 8.25, passes at 10 % limit, fails at 5 % = "Same kind, two configs"; 0.22 mean boundary); `kv` (66/67/68 -> 4.29/1.49; 61/62/63 -> 11.43; 67/70/73 vs 66/70/74). GREEN: `pruebas/raysafe/{disparos,tiempo,kv}.ts`.
- [x] 2.2 RED+GREEN: `raysafe/chr` (60/1.5 Conforme, 1.4 NC, 75/2.0 NC, 70 vs 70.1 step; `escalonInferior`, `veredictoChr` ignores null min) and `raysafe/rendimiento` (`rendimientoUgyMas`, `linealidadConsecutiva` 40/37.5 -> 3.23 %, 40/30 -> 14.29 %, `repetibilidad` 1.5/1.6/1.7 -> CV 6.25 % not 0.1).
- [x] 2.3 GREEN: `convencional/config-pruebas.ts` — `CHR_MIN`, `GRUPOS_TIEMPO_KV_CHR`, `GRUPOS_LINEALIDAD_27`, limits (CV 10, W 160); `evaluacion.ts` re-exports same object identity; `chrMinimaParaKv = escalonInferior(CHR_MIN)`. Test: values equal pre-refactor constants.
- [x] 2.4 REFACTOR (PR0 + existing tests must stay green after EACH step): `calcularResultado24` -> `tiempo` wrapper mapping legacy fields (`tiempoNominal`, `tiempoProm`); then 25 -> `kv` (`kvProm`); then 26 -> `chr`; then 27 -> `repetibilidad` (group 3) + `linealidadConsecutiva` (groups 2–5), `rendimiento27 = rendimientoUgyMas(k, mas, d, (80/kv)**2)` bit-identical op order.
- [x] 2.5 Coverage: extend `pruebas/**` thresholds if new files lower the floor; re-run `npm run test:coverage` — `evaluacion.ts` thresholds hold.
  - Acceptance (PR2): PR0 tests unmodified green (exact floats); existing evaluator tests unmodified; parity 6/6; guard green incl. new files (no codigo literals).

Commit plan: (1) `feat(pruebas): kinds raysafe disparos, tiempo y kv`; (2) `feat(pruebas): kinds chr y rendimiento`; (3) `refactor(convencional): config-pruebas`; (4)–(7) one `refactor(convencional)` commit per evaluator 2.4, 2.5, 2.6, 2.7 (each independently revertible).
Manual checklist (CONVENCIONAL fijo + portátil): 2.4/2.5/2.6/2.7 results and percentages identical to main on a visit with RaySafe data; concepto general; pre-informe conceptos/edits; PDF; publish; PERIAPICAL not visible.
Forecast: ~700 lines, risk High. Fallback if >800: PR2b = `chr` + `rendimiento` + 2.6/2.7 rewiring. Decision needed: Yes (only if split triggers).

## PR4 — Kerma-base, PERI evaluators, loader, hooks, package (~780 lines)

Branch `feat/periapical-evaluadores`. Depends on PR2 + PR3a/3b. Spec: periapical-evaluation 3.A.1–3.A.9, loader, hooks, package; dispatch "remains unregistered".

- [x] 4.1 RED: `pruebas/kerma-base.test.ts` (1.1 vs 1.0 -> 10 % Conforme; vs 0.9 -> 22.2 % NC; 1.2 vs 1.0 boundary 20 % Conforme; no base -> `sin_base`; technique mismatch -> `tecnica_distinta`; no measurement -> `sin_medicion`). GREEN: `pruebas/kerma-base.ts`.
- [x] 4.2 RED: `periapical/evaluacion.test.ts` per evaluator using proposal numeric table — 3.A.1 (rollup of persisted `concepto` like 2.1: none -> pending, any NC -> NC; plus assert capture-time `conceptoPunto` with CONFIG_PERI W 4 gives 0.625 supervisada NC / controlada Conforme), 3.A.2 (all conforme; protection element NC; 17/18 answered -> Conforme; not started), 3.A.3 (20/6.0; 19.9; 6.1; partial failing -> NC; partial passing -> pending; none), 3.A.4–3.A.6 (numeric cases above, groups by (kV,t)), 3.A.7 (kind codes -> `sin_base` Conforme, `tecnica_distinta` pending, motive from catalog), 3.A.8 (Y 40/37.5, CV 6.25, lin 3.23 Conforme; 0.9 kerma -> 22.5 NC; Y=25 boundary; single block pending), 3.A.9 (No_visible Conforme, Visible NC, digital/Digitalizado No_aplica, null pending). No data -> pending, never NO FAVORABLE.
- [x] 4.3 GREEN: `periapical/evaluacion.ts` — `DatosEvalPeri`, `EVALUADORES_PERI` ("3.A.1".."3.A.9" mapped to kinds + `CONFIG_PERI`), `evaluarConceptoPruebaPeri`, `tieneCriterioPeri`.
- [x] 4.4 RED+GREEN: `cargarTablasPeri(visitaId)` on fake-indexeddb with `.filter(vivo)`: `conv_levantamiento_setup`, `conv_mediciones`, `conv_inspeccion_items`, `conv_elementos_proteccion`, `conv_raysafe_setup/mediciones`, `peri_colimacion`, `peri_procesamiento`, `visitas -> equipos -> peri_valores_base`; `convertirKerma` applied; empty visit -> all pending; soft-deleted rows ignored.
- [x] 4.5 RED+GREEN: `periapical/concepto-general.ts` (favorable; one NC -> no favorable; pending/No_aplica not failing; walks PERI catalog `incluida ?? true`) and `periapical/estado-modulos.ts` (2 of 3 complete group not complete; `total === 0` not complete; No_aplica complete).
- [x] 4.6 RED+GREEN: `periapical/index.ts` `PERIAPICAL_PACKAGE` (`modulos`, `catalogoSecciones`, `plantillaBase`, `estadoPruebasPorModulo`, `evaluarConceptoGeneral`, `generarInforme: async () => null` / not-implemented). Tests call hooks directly; assert `getPackage("PERIAPICAL") === undefined`, `canCreateVisitFor("PERIAPICAL") === false`, absent from `getPackagedEquipmentTypes()`.
- [x] 4.7 Docs: verify `openspec/changes/periapical-datos/supuestos.md` (or archived copy) 13–22 present and match `CONFIG_PERI` comments; record hook-name correction (`estadoPruebasPorModulo`) for the dispatch delta at archive.
- [x] 4.8 Coverage thresholds for `periapical/evaluacion.ts` at measured floor minus 2 (new entry in `vitest.config.ts`).
  - Acceptance (PR4): all proposal numeric cases pass; parity 6/6; registry tests unmodified; PR0 net green; guard R3 green (`periapical/` imports no `convencional/` except the allowed `db/types.ts`).

Commit plan: (1) `feat(pruebas): kerma-base`; (2) `feat(periapical): evaluadores 3.A.1–3.A.9`; (3) `feat(periapical): cargarTablasPeri`; (4) `feat(periapical): concepto general y estado por modulo`; (5) `feat(periapical): PERIAPICAL_PACKAGE sin registrar`; (6) `docs(sdd): verificar supuestos 13–22`.
Manual checklist: CONVENCIONAL fijo + portátil unchanged (percentages, pre-informe conceptos/edits, PDF, publish); PERIAPICAL not visible in equipment form, Plantillas, Equipos filter, visit creation.
Forecast: ~780 lines, risk High (at limit). **PR4 split fallback**: if the running diff passes ~720 lines at task 4.4, cut PR4b = `pruebas/kerma-base.ts` + its test + 3.A.7 evaluator/tests (+ matching 4.2 slice) and ship PR4a = rest with 3.A.7 stubbed pending; PR4b merges after PR4a. Decision needed: Yes (split trigger).

## Open questions carried (config-only, not blocking)

- Supuestos 17, 19, 20, 2b; 3.A.8 mAs source (mean measured t x mA, nominal fallback); 3.A.7 missing technique fields treated as coinciding; phase 4 must store PERI shots as `tipo_medicion "principal"` with `grupo_numero` = block, and capture must use shared `levantamiento` + PERI config.
