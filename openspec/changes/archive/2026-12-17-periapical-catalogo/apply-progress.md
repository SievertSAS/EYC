# Apply progress: periapical-catalogo

## PR0 — Characterization net (DONE)

Mode: Strict TDD (characterization / approval tests). Branch `feat/periapical-catalogo-pr0`.
File: `src/lib/equipos/convencional/caracterizacion.test.ts` (new, 79 tests, tests only, zero production changes).

Completed: 0.1, 0.2, 0.3, 0.4, 0.5.

### TDD Cycle Evidence

| Task | Layer | Safety net | RED proxy (temporary mutation, reverted) | GREEN | Triangulate |
|------|-------|-----------|-------------------------------------------|-------|-------------|
| 0.2 2.1/2.2 + conceptoEfectivoSeccion | Unit | N/A (new file) | evaluar21 rollup flipped (3 fail); evaluar22 `elementos.length > 1` (1 fail); drop `!incluida` precedence (1 fail) | 24/24 | multi-case |
| 0.3/0.4 2.4-2.7, rendimiento27 | Unit | N/A | CHR_MIN 70 -> 2.2 (3); kV cv<=6 (2); chr `>` (3); rendimiento27 drop square (2); rep cv<=6 (3); GRUPOS_LINEALIDAD +6 (2); prevRend>0 guard (1); exactitud `?? false` (2); cv<=11 (1); desv<=11 (2); lin<=11 (1); kV desv<=11 (1) | 61/61 | boundaries incl. float quirks |
| 0.5 Dexie estado/concepto general | Integration (fake-indexeddb) | N/A | portatil rule (3); tieneCriterio (4); incluidaPorDefecto default (3); `vivo` filter (2); parametros_consola wiring (1); NFNE (1); NC (3); `grupo-` prefix (2) | 79/79 | fixed + portatil + overrides |
| calcularWUsado / convertirKerma | Unit | N/A | max->min (2); cgy factor (1) | pass | each mode |

First pass of two survivors (cv<=11 on 2.4, desv<=11, lin<=11) led to added boundary tests; all re-killed.

### Work Unit Evidence

| Evidence | Value |
|---|---|
| Focused test | `npx vitest run src/lib/equipos/convencional/caracterizacion.test.ts` -> 79/79 |
| Runtime harness | Dexie on fake-indexeddb via `resetTestDb`/`seedGraph` (part c) |
| Rollback boundary | Delete `caracterizacion.test.ts` (3 commits, tests only) |

### Notes
- Per-point 2.1 `concepto` computation lives in `grupo-a-modulo.tsx` (UI, untouched by design); only the persisted-concepto rollup (`evaluar21`) is characterizable here.
- Frozen float quirks (intentional): 2.7 repetibilidad CV 5.000000000000004 fails the <=5 check; 2.4 desv 10.000000000000009 fails <=10.
- `evaluarConceptoGeneral` only walks existing `conv_informe_secciones` rows (no catalog walk): frozen.
- File is ~1144 lines after Prettier (forecast was ~320); tests only.

## PR1 — Shared infra + CONV 2.1/2.2/estado wiring (DONE)

Mode: Strict TDD. Branch `feat/periapical-catalogo-pr1` (from origin/main 2a55e24). Chain: stacked-to-main. Not pushed.
Completed: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9. Commits (6, matching the plan):
1. `test(pruebas): guarda de arquitectura de imports` (includes the `tipos.ts` scaffold so the commit is green)
2. `feat(pruebas): tipos, estadistica y concepto compartidos`
3. `feat(pruebas): levantamiento e inspeccion + calcularWUsado`
4. `refactor(equipos): mover unidades-raysafe a pruebas/raysafe`
5. `refactor(convencional): 2.1/2.2/estado usan los kinds compartidos`
6. `chore(coverage): umbrales de pruebas/**`

### TDD Cycle Evidence (PR1)

| Task | Layer | Safety net | RED | GREEN | Triangulate | Refactor |
|------|-------|-----------|-----|-------|-------------|----------|
| 1.1 guard | Unit (fixtures + real scan) | N/A | real scan failed on missing `pruebas/` (0 files); fixture bug (relative depth) fixed in the test | 13/13 after 1.2 | R1-R4 fixtures incl. alias, dynamic import, export-from, exception scoping | prettier |
| 1.2 tipos | Structural | N/A | guard failing | guard 13/13 | skipped: type-only file | n/a |
| 1.3 estadistica | Unit | existing estadistica.test 11 | module missing | 5/5 + 11/11 existing | empty/1 datum/mean 0, resumenMuestra | CONV file -> re-export |
| 1.4 concepto | Unit | N/A | module missing | 12/12 | 4 precedence branches, iterable, empty catalog | n/a |
| 1.5 levantamiento | Unit | carga-trabajo.test | module missing | 14 | 0.625 mSv, bit-equal inline formula, both limits, W 4 vs 160, I<=0 | CONV file -> re-export |
| 1.6 inspeccion | Unit | N/A | module missing | 5 | partial, only elementos, NC item/elemento, No_aplica | n/a |
| 1.7 unidades move | Move | unidades-raysafe.test (existing, unmodified) | n/a (pure move) | green | n/a | `export *` shim |
| 1.8 wiring | Characterization net | caracterizacion 79 + evaluacion/estadistica tests | n/a (net already written in PR0) | 79/79 + 455 under equipos+workflow | n/a | evaluar21/22, conceptoEfectivoSeccion, getEstadoPruebasPorGrupo delegate |
| 1.9 coverage | Config | evaluacion.ts thresholds | n/a | `npm run test:coverage` passes | n/a | n/a |

### Work Unit Evidence (PR1)

| Evidence | Value |
|---|---|
| Focused tests | `npx vitest run src/lib/equipos src/lib/workflow` -> 30 files / 455 tests green; characterization 79/79 |
| Runtime harness | `CI=true` parity 6/6 (twice); `npx next build` OK (no import cycles); coverage run 124 files / 1596 tests green |
| Rollback boundary | Revert commits 5 then 4..2 (CONV wiring is independent of the new files); `pruebas/` additions are otherwise unreferenced |

### Notes / deviations
- `pruebas/estadistica.ts` also exports a new `resumenMuestra` (empty -> undefined) because the moved functions must keep returning 0 for empty input (CONV behavior); tasks 1.3 asked for "empty -> undefined".
- `dosisAnualMsv` returns `undefined` when corriente <= 0 (the UI inline path uses dose 0 for the concepto in that case); only the future PERI capture consumes this.
- Guard also scans `convencional/` and `periapical/` (R3/R4) today; R2 ignores `*.test.ts`.
- Diff vs origin/main excluding openspec: 850 insertions / 139 deletions (16 files; ~420 are tests). Budget 800 on insertions: slightly over; net authored non-test ~430.

## PR3a — Catalog types, hook, PERI catalog/config/plantilla (DONE)

Mode: Strict TDD. Branch `feat/periapical-catalogo-pr3a` (from origin/main 8995262). Chain: stacked-to-main. Not pushed.
Completed: 3a.1, 3a.2, 3a.3, 3a.4, 3a.5. Commits (4, matching the plan):
1. `refactor(equipos): catalogo-types compartidos y hook catalogoSecciones` (3a.2 + 3a.3)
2. `feat(periapical): catalogo de secciones 3.A.1–3.A.9` (3a.1)
3. `feat(periapical): config de pruebas` (3a.4)
4. `feat(periapical): plantilla base FT-LEC-6a` (3a.5)

### TDD Cycle Evidence (PR3a)

| Task | Layer | Safety net | RED | GREEN | Triangulate | Refactor |
|------|-------|-----------|-----|-------|-------------|----------|
| 3a.2/3a.3 types + hook | Unit | equipos suite 331 | `CONVENCIONAL_PACKAGE.catalogoSecciones` undefined (1 of 3 failed) | 3/3; equipos 331 green; tsc clean | fake pkg without / with hook | types moved verbatim, CONV files re-export |
| 3a.1 catalog | Unit | N/A (new) | module missing | 18/18 | codes/titles/groups/order, 9 subsections, numeric criteria per test, prohibited words, no "radiografía general", no placeholders, 3.A.9 NO APLICA text | prettier |
| 3a.4 config | Unit | N/A | module missing | 8/8 | CHR 70 vs 70.1, CV 5 vs 10, worked 0.625 case via shared levantamiento + config | prettier |
| 3a.5 plantilla | Unit | N/A | module removed, import unresolved (verified) | 5/5 | code, title, A148 paragraphs, no variantes, 9 pruebas, Zod parse | prettier |

### Work Unit Evidence (PR3a)

| Evidence | Value |
|---|---|
| Focused tests | `npx vitest run src/lib/equipos` -> 22 files / 357 tests green; characterization 79/79 unmodified |
| Runtime harness | `CI=true` parity 6/6 (twice); `npm run test:coverage` 128 files / 1630 tests green (no flaky failures); `npx next build` OK; tsc, eslint (touched files), format:check clean |
| Rollback boundary | Revert commits 4, 3, 2 (periapical files, unreferenced) and 1 (types move + hook); no consumers |

### Notes / deviations
- Commit order follows the plan (types/hook first) although 3a.1 is listed first; the catalog test needs `SeccionInfoCatalogo` from catalogo-types.
- `analisis` only on 3.A.2 and `descripcionInstalacion` only on 3.A.2 (per design: other tests build the analysis from data; CE_NIT analysis for 3.A.4-3.A.8 was explanatory and its "desviación máxima / lectura más discrepante" wording contradicts supuesto 2, so it was not copied).
- `comoSeEvalua` authored for all nine tests from the spec evaluator rules (app-side, plain language).
- Added `SUBSECCIONES_PRUEBA` (manual order) and `CATALOGO_SECCIONES_PERI_PORTATIL` / `CONFIG_PERI_PORTATIL` aliases (supuesto 19, same objects).
- `ConfigExactitudPeri` / `ConfigChrPeri` / `ConfigRendimientoPeri` are declared in `periapical/config-pruebas.ts` because the PR2 kind types do not exist yet; PR2/PR4 should switch to the kind types (structurally identical to design).
- 3.A.7 "pending motives" (design mentions catalog motive text) have no field in `SeccionInfoCatalogo`; left for PR4 (decide there: new optional field or `comoSeEvalua`).
- Intro A148 kept verbatim in 5 paragraphs; it omits the film processing test from the list of tests (CE_NIT wording, not altered).
- Diff vs origin/main excluding openspec: 792 insertions / 53 deletions (12 files) vs budget 800.

## PR3b — Groups, modules, manual, inspection items (DONE)

Mode: Strict TDD. Branch `feat/periapical-catalogo-pr3b` (from origin/main 3be5ddf). Chain: stacked-to-main. Not pushed.
Completed: 3b.1, 3b.2, 3b.3, 3b.4. Commits (3, matching the plan):
1. `feat(periapical): grupos y modulos` (3b.1 + 3b.2)
2. `feat(periapical): items de inspeccion` (3b.3)
3. `feat(periapical): manual de pruebas` (3b.4)

### TDD Cycle Evidence (PR3b)

| Task | Layer | Safety net | RED | GREEN | Triangulate | Refactor |
|------|-------|-----------|-----|-------|-------------|----------|
| 3b.1 grupos | Unit | N/A (new) | module missing (2 files failed) | 6/6 | partition, no empty, A/B/C composition, catalog consistency, orden_global 1-9 | prettier |
| 3b.2 modulos | Unit | N/A | module missing | 5/5 | ids, order, per-group module, pre-informe convention (orden 99, not required, ruta) | prettier |
| 3b.3 items | Unit | N/A | module missing | 5/5 | 6 + 12 counts, non-empty/unique, template order anchors, "Otro" last | prettier |
| 3b.4 manual | Unit | N/A | module missing (verified by removing file) | 5/5 | one per code, catalog-derived fields, pasos rebuild metodologia, group lookup | prettier |

### Work Unit Evidence (PR3b)

| Evidence | Value |
|---|---|
| Focused tests | `npx vitest run src/lib/equipos` -> 27 files / 383 tests green; characterization 79/79 unmodified |
| Runtime harness | `CI=true` parity 6/6 (twice); `npm run test:coverage` 132 files / 1651 tests green (no flaky failures); `npx next build` OK; tsc, eslint, format:check clean |
| Rollback boundary | Revert the 3 commits; all new files under `periapical/`, no consumers |

### Notes / deviations
- Module ids `grupo-a/b/c` + `pre-informe`; `info` not declared (core module), same as CONVENCIONAL. Rutas `peri/grupo-x`.
- Group C is `requerido: true` (3.A.3 always applies; 3.A.9 resolves to No_aplica on digital).
- Protection elements (Tabla 5): template rows 97-106 / 403-405 have empty descriptions, so there is no template vocabulary. Reused the app's standardized vocabulary (same 11 entries as `grupo-a-modulo.tsx`) as `CATALOGO_ELEMENTOS_PROTECCION_PERI`. Confirm with the physicist.
- Equipment items: 6 from CE_NIT B359-B375 (identical to sheet rows 64-73). Condition items 4 and 6 keep the template wording.
- Manual is derived from the catalog (objetivo, instrumentacion, metodologia split into sentences as pasos, criterio); tips/alertas empty. Helpers `getManualPruebaPeri` / `getManualGrupoPeri` named distinctly from the CONV ones.
- `grupos.ts` builds pruebas from the catalog `grupo`/`orden` (single source of truth).
- Diff vs origin/main excluding openspec: 390 insertions (8 files) vs budget 800.

## PR2 — RaySafe kinds + CONV 2.4–2.7 rewiring (DONE, size:exception accepted)

Mode: Strict TDD (kind unit tests RED-first; rewiring guarded by the PR0 characterization net). Branch `feat/periapical-catalogo-pr2` (from origin/main def73ab). Chain: stacked-to-main. Not pushed.
Completed: 2.1, 2.2, 2.3, 2.4, 2.5. Commits (9):
1. `feat(pruebas): kinds raysafe disparos, tiempo y kv`
2. `feat(pruebas): kinds chr y rendimiento`
3. `refactor(convencional): config-pruebas con constantes y limites de 2.4-2.7`
4. `refactor(convencional): 2.4 usa el kind tiempo`
5. `refactor(convencional): 2.5 usa el kind kv`
6. `refactor(convencional): 2.6 usa el kind chr`
7. `refactor(convencional): 2.7 usa los kinds de rendimiento`
8. `test(pruebas): cubrir orden de claves de distinta longitud en agrupar`
9. `docs(sdd): registrar progreso de apply de periapical-catalogo PR2`

### TDD Cycle Evidence (PR2)

| Task | Layer | Safety net | RED | GREEN | Triangulate | Refactor |
|------|-------|-----------|-----|-------|-------------|----------|
| 2.1 disparos/tiempo/kv | Unit | pruebas/ 5 files green | modules missing (3 files failed) | 20 tests | tiempo: 5 % / 8.25 % two configs, evaluaExactitud false, grouping modes, boundary; kv: 66-68, 61-63, 67/70/73 vs 66/70/74 | shared core in `raysafe/exactitud.ts` |
| 2.2 chr/rendimiento | Unit | pruebas/ green | modules missing (2 files failed) | 18 tests (2 expectation float fixes in the tests only) | chr 60/1.5, 1.4, 75/2.0, 70 vs 70.1, no min; linealidad 3.23 / 14.29 / prev<=0; CV 6.25 not 0.1 | n/a |
| 2.3 config | Unit | convencional 256 | module missing | 4 tests (values, limits, identity) | frozen values + object identity of re-exports | evaluacion.ts imports + re-exports |
| 2.4 -> tiempo | Characterization net | caracterizacion 79 + convencional 256 + parity 6 | n/a (PR0 net) | 79/79, 256/256, parity 6/6 | n/a | wrapper maps legacy field names |
| 2.5 -> kv | Characterization net | same | n/a | 79/79, 256/256, parity 6/6 | n/a | removed unused `desvNominal` import |
| 2.6 -> chr | Characterization net | same | n/a | 79/79, 256/256, parity 6/6 | n/a | n/a |
| 2.7 -> rendimiento | Characterization net | same | n/a | 79/79, 256/256, parity 6/6 | n/a | `rendimiento27` = `rendimientoUgyMas(k, mas, d, (80/kv)**2)` |

### Work Unit Evidence (PR2)

| Evidence | Value |
|---|---|
| Focused tests | `npx vitest run src/lib/equipos/pruebas` -> 11 files / 87 tests; `convencional` 11 files / 256; characterization 79/79 after EACH of 2.4, 2.5, 2.6, 2.7 and unmodified |
| Runtime harness | `CI=true` parity 6/6 (after each step and twice at the end); `npm run test:coverage` 138 files / 1694 tests, exit 0 (first run exit 1 from an unhandled Dexie `DatabaseClosedError` in `equipo-form-dialog.test.tsx`, unrelated and not reproduced on rerun); `npx next build` OK; tsc, eslint (touched files), format:check clean |
| Rollback boundary | Each of commits 4-7 reverts independently (one evaluator each); commit 3 only moves constants; commits 1-2 are unreferenced new files |

### Notes / deviations
- `pruebas/raysafe/exactitud.ts` (new, not in the design table) holds the shared core of `tiempo` and `kv`; `tiempo.ts` re-exports `ConfigExactitud`, `ResultadoExactitudGrupo`, `veredictoGrupos` as in the design.
- `repetibilidad([])` returns `undefined` (pending, per the shared-test-kinds spec) instead of zeros; the CONV wrapper maps it to `{0,0,0}` to keep 2.7 identical (hayRep guard).
- `chrMinimaParaKv` is now a `const` built with `escalonInferior(CHR_MIN)` (still reads the table per call; same signature/values).
- `CONFIG_CONV` also carries `levantamiento` {5, 0.5, W 160, 50} and a local `ConfigRendimientoConv` (groups + CV 5 / lin 10) because the rendimiento kind functions take plain parameters, not a config object.
- PERIAPICAL `config-pruebas.ts` still declares its own `ConfigExactitudPeri/ConfigChrPeri/ConfigRendimientoPeri`: tasks.md/design do not ask to switch them in PR2, so it is left for PR4 (structurally identical to `ConfigExactitud`/`ConfigChr`; `ConfigRendimientoPeri` has no kind counterpart).
- 2.1 "0.22 mean boundary" was exercised as a desviation boundary (limit equal passes, above fails).
- Diff vs origin/main excluding openspec: 981 insertions / 172 deletions (14 files; ~590 insertions are tests/ config values). Over the 800 budget on insertions: `size:exception` accepted by the user.

## PR4 — Kerma-base, PERI evaluators, loader, hooks, package (DONE, size:exception accepted)

Mode: Strict TDD (test file written first for each unit; module missing = RED, then GREEN). Branch `feat/periapical-catalogo-pr4` (from origin/main 5c29e06). Chain: stacked-to-main. Not pushed.
Completed: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8. Commits:
1. `feat(pruebas): kerma-base`
2. `feat(periapical): evaluadores 3.A.1–3.A.9` (4.2 + 4.3; also switches `config-pruebas.ts` to the shared `ConfigExactitud`/`ConfigChr`)
3. `feat(periapical): cargarTablasPeri`
4. `feat(periapical): concepto general y estado por modulo`
5. `feat(periapical): PERIAPICAL_PACKAGE sin registrar`
6. `chore(coverage): umbral de periapical/evaluacion.ts` (4.8)
7. `docs(sdd): verificar supuestos 13–22 y registrar progreso de PR4` (4.7)

### TDD Cycle Evidence (PR4)

| Task | Layer | Safety net | RED | GREEN | Triangulate | Refactor |
|------|-------|-----------|-----|-------|-------------|----------|
| 4.1 kerma-base | Unit | pruebas/ 87 green | module missing | 9/9 | 10 / 22.2 / 20 % boundary, below base, tolerance from config, sin_base, base<=0, tecnica_distinta, sin_medicion precedence | prettier |
| 4.2/4.3 evaluators | Unit | equipos 484 green | module missing | 49/49 | pending / Conforme / No conforme / boundary / No aplica per evaluator | config types switched to kind types; tsc fix (`DisparoRaysafe`) |
| 4.4 cargarTablasPeri | Integration (fake-indexeddb) | N/A | `cargarTablasPeri is not a function` (5 failed) | 5/5 | empty, full load, soft-deleted/other visit, kerma conversion, unknown visit | n/a |
| 4.5 hooks | Integration | N/A | `./estado-modulos` unresolved | 11/11 | favorable, NC, pending, incluida=false, override, deleted/other visit, group states | n/a |
| 4.6 package | Unit + integration | N/A | `./index` unresolved | 4/4 | contents, stub, hooks direct, not registered | n/a |
| 4.7 docs | Docs | n/a | n/a | supuestos 13–22 present in `periapical-catalogo/supuestos.md` and the archived `periapical-datos/supuestos.md`; `CONFIG_PERI` citations match | n/a | n/a |
| 4.8 coverage | Config | `npm run test:coverage` exit 0 | n/a | measured 97.82 / 100 / 93.9 -> thresholds 95 / 98 / 91 | n/a | n/a |

### Notes / deviations
- `ConfigRendimientoPeri` stays local (no kind counterpart); `ConfigExactitudPeri`/`ConfigChrPeri` replaced by `ConfigExactitud`/`ConfigChr`.
- `rendimiento.bloqueKerma: 3` re-documented as the block (`grupo_numero`) of the molar superior (3.A.7 source and clinical kVp, supuestos 9 and 14); the earlier comment ("shots per block") was a misreading. Value unchanged, config test untouched.
- Clinical kVp = `kv_nominal` of block 3; 3.A.8 uses only blocks at that kV (all blocks when block 3 has no kV).
- 3.A.8 with a single block is pending even if its yield fails (spec literal).
- 3.A.7 technique comparison (kV, nominal mAs, distance) ignores fields missing on either side; `tecnica_distinta` is a code, motive text left for phase 5 (no catalog field added). Baseline candidate exposed as `candidatoBase`.
- 3.A.9: `resultado = No_aplica` on a film system -> No aplica; undefined `sistema_adquisicion` is treated as film.
- 3.A.4 applies #190; 3.A.4/3.A.5 group by (kV, t nominal) per supuesto 13, so shots without nominal time are excluded (pending).
- Phase 4 note: `conv_raysafe_mediciones` has unique index `[visita_id+toma_numero]`: `toma_numero` must be unique per visit across blocks.
- `getEstadoPruebasPorGrupoPeri` is the helper behind the `estadoPruebasPorModulo` hook (real hook name; dispatch spec text stale, fix at archive).
