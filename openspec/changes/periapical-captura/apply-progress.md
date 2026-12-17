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
