# Apply progress: generalizar-paquetes-equipo

Engram was NOT available in this run; progress persisted here only (openspec).

## Phase 1: Parity golden harness - DONE (1.1-1.5), code == origin/main
- 1.1 `src/test/pdf-text.ts` (`latin1`, `streamsInflados`, `pdfText` moved verbatim, new `pdfTextoOperadores`: Tj/TJ lines of inflated streams, UUIDs -> `<uuid>`). `generar-pre-informe.test.ts` re-pointed (122 tests green).
  Deviation: `pdfText` kept verbatim (raw + inflated) because existing tests assert on raw `/FlateDecode`; the operator-only extraction is the new `pdfTextoOperadores`.
- 1.2 `src/lib/pdf/pre-informe-paridad.test.ts`, F1-F6. RED proven: CI=true with no goldens -> 6 failed, nothing written.
- 1.3 Goldens `src/lib/pdf/__paridad__/F1..F6.txt` generated once (`6 written`). Re-runs byte-identical (md5 of all goldens constant across 4+ runs).
- 1.4 CI=true with F3 deleted -> `1 failed | 5 passed`, golden NOT written. No config guard needed; documented in test header.
- 1.5 Authored lines: harness 301 + helper 56 = 357 added, minus 32 removed from the existing test (net +326). Design estimated ~230. Projected PR1 = 690 - 230 + 357 ~ 817 (> 800) -> PR0 trigger fires.

Checks: focused x2 green, `npm run test:run` 107 files / 1375 tests, tsc 0, eslint 0, format:check clean.

## PR1 (Phases 2-4) - DONE, local commits (not pushed)
Commits: aa53de9 (types + textos-base leaf), ca6f0aa (completeness dispatch), then concepto/plantilla/error commit (4.1-4.6; no separate commit 5 needed).
- 2.x: `EstadoPruebasModulo`, `ConceptoGeneral`, 3 optional hooks in `equipos/types.ts`; leaf `plantillas/textos-base.ts` (base.ts re-exports). `dispatch.test.ts` includes the reuse-CONVENCIONAL-hooks seam case. RED was tsc-level (vitest strips types).
- 3.x: `convencional/estado-modulos.ts` (A -> grupo-a); `module-completeness.ts` loops `pkg.modulos`, pre-informe from sums. Non-package visits: only `info` + `pre-informe` (0%) in `getModuleStatuses`; completeness falls back to 0% per module (accepted). The suite has 20 pre-existing tests (tasks said 26), all unmodified and green; +4 dispatch tests. Tests use a passthrough `vi.mock` of the registry.
- 4.x: `convencional/{concepto-general,plantilla-base}.ts`; `informe-service` and `plantillaBase()` dispatch via hooks; `seccionConPlantilla<T extends {codigo:string}>`; `NoPackageError` generic message; registry tests (hooks defined, canCreateVisitFor("PERIAPICAL") false). Dispatch tests in new files `informe-service-dispatch.test.ts` and `plantillas/base.test.ts` (separate files avoid mock pollution of the existing suites).
- 4.7 residual `rg`: only comments, INFO_CAMPOS `aplica` (untouched by design), `publicar-informe.ts`/`visita-service.ts` (out of scope).
- Parity: 6/6 in CI mode after every task, goldens untouched.
