# Verify report: periapical-catalogo (phase 3 of 5)

Mode: Strict TDD, openspec. Repo at origin/main 4024bca (PR0 #241, PR1 #242, PR3a #244, PR3b #245, PR2 #247, PR4 #248, fix #246).
Verdict: **PASS WITH WARNINGS** (0 CRITICAL, 5 WARNING, 4 SUGGESTION).

## Counts
Specs: 27 requirements, 86 scenarios (periapical-evaluation 17/66, shared-test-kinds 7/14, equipment-package-dispatch 3/6).

## Completeness
Tasks: 36 of 37 checked. Unchecked: D.1 (stage openspec docs by explicit path). The openspec artifacts are already tracked on main and the three forbidden untracked paths are still untracked, so the intent is met; only the checkbox is stale (WARNING).

## Runtime evidence
| Command | Exit | Result |
|---|---|---|
| `npx vitest run src/lib/equipos/convencional/caracterizacion.test.ts` | 0 | 79/79 |
| `CI=true npx vitest run src/lib/pdf/pre-informe-paridad.test.ts` | 0 | 6/6 |
| `npx vitest run src/lib/equipos/periapical src/lib/equipos/pruebas src/lib/equipos/catalogo-hook.test.ts` | 0 | 23 files, 220 tests |
| `npm run test:coverage` (run 1) | 0 | 143 files, 1772 tests, no timeouts (no rerun needed; stmts 66.42, branches 61.23, funcs 59.24, lines 67.33) |
| `npx tsc --noEmit` | 0 | clean |
| `npm run lint` | 0 | 0 errors, 26 warnings (none under periapical/ or pruebas/) |
| `npm run format:check` | 0 | clean |
| `npx next build` | 0 | OK |

Post-run state: `git status --short src/lib/pdf/__paridad__` empty; only the 3 pre-existing untracked paths remain. `rg "70 057|2024060426946|Osorio" src` empty.

## Zero-change and guard checks
| Check | Result |
|---|---|
| `git log -- caracterizacion.test.ts` | 3 commits (884a459, 8cccd53, bb4168f), all PR0 (#241); file unmodified since. 79/79 green. |
| Exports of convencional/evaluacion.ts vs pre-PR0 (4ce127e) | Every name still exported. `CHR_MIN`, `GRUPOS_*`, `chrMinimaParaKv`, `Concepto`, `EstadoGrupoPruebas` moved to re-export / type-alias form; `chrMinimaParaKv` is now a const function (same signature). |
| Existing convencional tests | Only `caracterizacion.test.ts` and `config-pruebas.test.ts` added; no existing test edited (the only other test touched since PR0 is #246's flaky fix). |
| PERIAPICAL not registered | `registry.ts` and registry tests untouched; `index.test.ts` asserts `getPackage("PERIAPICAL")` undefined, `canCreateVisitFor` false, not in packaged types. |
| pruebas/** purity guard | `arquitectura.test.ts` (R1 imports/db/dexie/react, R2 code literals, R3/R4 cross-package) green; exception for `periapical/db/types.ts` is scoped and justified. |
| UI / migrations / parity | `grupo-a-modulo.tsx`, `src/app`, `src/lib/pdf`, `__paridad__` untouched; no migrations. |

## Spec compliance (summary matrix)
All scenarios have a passing covering test; no UNTESTED or FAILING.
| Spec area | Evidence (passing tests) | Status |
|---|---|---|
| shared-test-kinds: pure stats, pending on missing input, RaySafe kinds (same kind two configs, real CV), per-package config, import guard, CONV migration, core never branches on code, out-of-scope | `pruebas/*.test.ts`, `raysafe/*.test.ts`, `arquitectura.test.ts`, `convencional/config-pruebas.test.ts`, `caracterizacion.test.ts`, parity 6/6 | COMPLIANT |
| catalog / groups / modules / manual / inspection items / config / plantilla (PR3) | `informe-secciones`, `grupos`, `modulos`, `manual`, `inspeccion-items`, `config-pruebas`, `plantilla-base` tests | COMPLIANT |
| 3.A.1 (worked case 0.625 mSv with W 4, rollup, no data), 3.A.2 (all Conforme, protection NC, 17/18 partial, not started: identical rollups to 2.1/2.2) | `periapical/evaluacion.test.ts` | COMPLIANT |
| 3.A.3 to 3.A.6 (boundaries inclusive, partial fail/pass, CV 5 vs CONV, two groups, step boundary 70/70.1, 75 kV min 2.1) | same | COMPLIANT |
| 3.A.7 (10 %, 22.2 %, 20 % boundary, no base -> Conforme + candidate, different technique -> pending, no measurement -> pending) | same + `kerma-base.test.ts` | COMPLIANT (see W3) |
| 3.A.8 (Conforme, low yield, Y=25 boundary, real CV 6.25 not 0.1, linearity 14.29 %, single block pending) | same | COMPLIANT |
| 3.A.9 (No_visible -> Conforme, Visible -> NC, Digital/Digitalizado -> No aplica, no result -> pending) | same | COMPLIANT |
| No data -> pending for all nine, never NC | "sin datos todas las pruebas con criterio quedan pendientes" + per-test cases | COMPLIANT |
| cargarTablasPeri, concepto general, estado por modulo, PERIAPICAL_PACKAGE unregistered, stub, catalogoSecciones hook, dispatch spec | `carga-tablas`, `hooks`, `index`, `catalogo-hook` tests | COMPLIANT |

## TDD compliance
Each PR has a TDD Cycle Evidence table (RED/GREEN/triangulate/safety net); referenced test files exist and pass now. PR0 uses mutation-proxy RED; rewiring tasks rely on the characterization net (acceptable). Coverage thresholds added for `pruebas/**` and `periapical/evaluacion.ts`; coverage run passes.

## Assessment of recorded deviations
- `raysafe/exactitud.ts` extra shared core: acceptable, behind the kinds; no design conflict (WARNING W5 only for doc drift).
- `resumenMuestra` returns undefined on empty while CONV wrapper keeps 0: matches spec "missing input is pending" and keeps CONV frozen. Acceptable.
- `bloqueKerma` re-documented as block number: value unchanged; acceptable.
- 3.A.7 `tecnica_distinta` as a code without catalog motive text: acceptable now; pending for phase 5.
- Protection-element vocabulary reused from the app (template rows empty): acceptable, needs physicist confirmation.
- CE_NIT analysis texts for 3.A.4 to 3.A.8 dropped (contradict supuesto 2): acceptable.
- Dispatch spec hook name stale (`estadoPruebasPorModulo` hook backed by `getEstadoPruebasPorGrupoPeri`): fix at archive.

## Issues
CRITICAL: none.

WARNING
- W1: Task D.1 checkbox unchecked (stale; effect achieved).
- W2: Suite slowness under coverage (no `testTimeout` in vitest.config); PR2 recorded a non-reproducible Dexie `DatabaseClosedError` in `equipo-form-dialog.test.tsx`. Passed on first run here.
- W3: 3.A.7 compares technique only on fields present on both sides; missing technique fields are treated as matching. Needs physicist validation.
- W4: 3.A.8 clinical kVp = `kv_nominal` of block 3 (supuesto 14) and single-block case is pending even if yield fails (spec literal). Needs physicist validation.
- W5: Spec/design text drift: dispatch spec hook name; design table lacks `raysafe/exactitud.ts`; tasks 1.3 said empty -> undefined for moved functions (kept 0 in CONV).

SUGGESTION
- S1: Bare `catch {}` in the pre-informe-modulo seeding loop (violates the no-empty-catch convention); follow-up.
- S2: CONVENCIONAL float-boundary quirks (2.7 CV 5.000000000000004, 2.4 desv 10.000000000000009) and concepto-general-on-saved-rows are frozen in PR0; deliberate follow-up.
- S3: Issue #243 remains open.
- S4: Add a `testTimeout` / investigate coverage slowness.

## Follow-ups for later phases
- Physicist validation of supuestos 1-22, including 3.A.8 clinical kV and 3.A.7 missing technique fields.
- Phase 4: 3.A.1 capture must use `pruebas/levantamiento` with the PERIAPICAL config (W 4); `toma_numero` must be unique per visit across blocks (`[visita_id+toma_numero]` unique index in `conv_raysafe_mediciones`).
- Phase 5: 3.A.7 motive text, tips/alertas in manual, registering the package.

## Verdict
PASS WITH WARNINGS. Ready for sdd-archive.
