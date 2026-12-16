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
