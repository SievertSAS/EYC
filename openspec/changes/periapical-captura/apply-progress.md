# Apply progress: periapical-captura

## PR1 (Foundation) - COMPLETE (tasks 1.0-1.9)

Branch `feat/periapical-captura-pr1`. Commits: 9c690b4 (archive, existing), 93be686 mock, parser split, compartido atoms, sembrar helpers, guards.

Deviations / notes:
- Mock lives in `src/test/sync-engine-dexie.ts` (flat, matches existing `src/test/*` convention; spec said `src/test/mocks/`). Exposes `crearSyncEngineMock()`; use via `vi.mock(..., async () => (await import("@/test/sync-engine-dexie")).crearSyncEngineMock())`.
- Task 1.5: atoms were created before their render test (test passed on first run; no observed RED).
- Note M: grupo-a/b/c map entries not added in PR1; guard tests only. `modulos-por-tipo.test.ts` extended additively (new describe block only).
- `sembrar.ts` exports `TablaFilaUnica`, `TablaMultiFila`, `ResultadoSiembra`; `agregarIgnorandoDuplicado` returns per-row results array.
- Tolerated ConstraintError in seeding is explicit (`e.name === "ConstraintError"`); other errors logged `peri:sembrar`.
- Raysafe parser: re-exports only in `convencional/raysafe-parser.ts`; `raysafe-archivo.ts` keeps `require("xlsx")` in `wsToRows` verbatim.

Gates: characterization 79/79; parity 6/6 x2 (CI=true); coverage x2 green (148 files / 1805 tests, no threshold errors); tsc, eslint (1 warning copied from grupo-a img), prettier, next build green.

## PR2a (PeriGrupoA levantamiento 3.A.1) - COMPLETE (tasks 2a.1-2a.7)

Branch `feat/periapical-captura-pr2a` (stacked on pr1). Commits: 80c796d `feat(periapical): PeriGrupoA levantamiento 3.A.1`, 4ababaf `feat(visita-modulos): entrada grupo-a para PERIAPICAL`.

Files: `periapical/calculo-punto.ts` (+ test, pure: dose/concepto via `pruebas/levantamiento` + `CONFIG_PERI.levantamiento`), `periapical/peri-grupo-a-modulo.tsx` (+ test), `modulos-por-tipo.ts` (grupo-a for PERIAPICAL and PERIAPICAL_PORTATIL), `modulos-por-tipo.test.ts` (additive, 19/0).

TDD evidence (Strict): calculo-punto RED = import failure (module absent), GREEN 8/8. Component RED = import failure, GREEN 15/15 (setup seed StrictMode/2nd mount/preexisting; dose 0.625 + concepto + W/I/U persisted on `conv_mediciones`; supervisada 0.5; T 0.5 -> 0.3125; I change recalculates; no I -> no dose; setup w_estandar 160 -> W 4; precarga 600x40 -> W 400; modo tipica -> 4; add lock; punto number counts soft-deleted; soft delete via deleteAndSync; setup debounce edit). Mutation check: forcing wEstandar=160 made 6 tests fail. Map guard RED = 4 failures before the map entries, GREEN after.

Deviations / notes:
- Verified real table/columns: `conv_mediciones` (`dosis_anual_msv`, `concepto`, `carga_trabajo_w`, `corriente_prueba_i`, `factor_uso_u`) and `conv_levantamiento_setup` (id = visitaId).
- wEstimada = `setup.w_estimada ?? cargaTrabajoEstimada(visita.radiografias_por_semana, visita.mas_maximo_usado)` (design said `setup.w_estimada ?? 0`; nothing writes `w_estimada`, so "estimada" mode would be dead). Same result when there is no precarga.
- Improvements over CONV 2.1 (intentional): point without reading or with I <= 0 persists no dose and no concepto (CONV persists Conforme for dose 0); new punto_numero = max over ALL rows including soft-deleted + 1; recalculation effect writes only when computed fields differ.
- 2a.6 guard extension lives in a new describe block of `modulos-por-tipo.test.ts` (import line for PeriGrupoAModulo added; deletions 0).
- Out of scope (PR2b): image slots, inspection 3.A.2, protection elements, manual drawer.

Gates: G1 79/79 unmodified; parity 6/6 x2 (CI=true); coverage x2 green (150 files / 1833 tests); tsc, eslint, prettier, next build green.

## PR2b (PeriGrupoA inspection 3.A.2, protection elements, photos) - COMPLETE (tasks 2b.1-2b.6)

Branch `feat/periapical-captura-pr2b` (stacked on pr2a). One commit `feat(periapical): inspeccion 3.A.2, elementos de proteccion y evidencias en PeriGrupoA` (plan said two commits; the hunks are interleaved in one component).

Files: `periapical/peri-grupo-a-modulo.tsx` (extended), `periapical/elemento-proteccion-ui.tsx` (new: catalogue combo over `CATALOGO_ELEMENTOS_PROTECCION_PERI` + compact photo cell, local copies; grupo-a-modulo untouched), `periapical/peri-grupo-a-inspeccion.test.tsx` (new, 16 tests). Map entries untouched.

Verified values: `conv_inspeccion_items.seccion` = `"equipo"` | `"condiciones_operacion"` (same as CONVENCIONAL), `item_numero = index + 1`, default `concepto: "Conforme"`; unique `&[visita_id+seccion+item_numero]` (Dexie v22). Evidences in `conv_evidencias`: plano = `prueba_codigo "3.A.1"`, `slot "plano_radiometrico"`; equipo photo = `"3.A.2"` / `"equipo_rayos_x"`; element photo = `"3.A.2"` / `"elemento_<elementoId>"`. Blob path identical to CONVENCIONAL (`blob_local` in `conv_evidencias`, replacement clears `url_storage`, push uploads; `IMAGE_BLOB_TABLES` in sync-engine already includes it).

TDD (Strict): RED observed 16/16 failing before any production code (UI absent); GREEN 16/16 after (49/49 in the periapical dir). Mutations (seed item_numero off by one + reversed render order) failed 2 tests.

Deviations / notes:
- The two inspection lists render inside `CollapsibleSection defaultOpen={false}`. Reason: 18 `ConceptoSelect` options would make the unmodified PR2a assertions `findByText("Conforme")` / `findByText("No conforme")` ambiguous. UX trade-off to review with the physicist (flip `defaultOpen` and scope those two assertions if wanted).
- Inspection list is a render function, not an inner component (an inner component remounts each render and loses the open state).
- No "avisos" list and no "consola" photo (not in PERIAPICAL scope); no manual drawer.

Gates: G1 79/79 unmodified; parity 6/6 x2 (CI=true); coverage x2 green (152 files / 1851 tests); tsc, eslint, prettier, next build green.
