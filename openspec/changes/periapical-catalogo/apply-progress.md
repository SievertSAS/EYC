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
