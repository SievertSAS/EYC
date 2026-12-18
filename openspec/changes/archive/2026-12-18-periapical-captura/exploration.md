# Exploration: periapical-captura (phase 4 of 5 — capture UI)

Inputs: main specs `openspec/specs/{equipment-package-dispatch, shared-test-kinds, periapical-evaluation,
periapical-data, shared-test-tables}`; archives of phases 1–3 (`openspec/changes/archive/`).

## Recommendation: hybrid (c)

- Shared **presentational atoms** in `src/components/visita-modulos/compartido/` (`Alert`, `Tip`,
  `StepHeader`, `CollapsibleSection`, `ImageSlot`, `ConceptoSelect`), used ONLY by the new PERIAPICAL
  modules in phase 4. Today each grupo-* file has its own local copies.
- **PERIAPICAL-own capture modules** calling the shared `pruebas/*` kinds: `PeriGrupoAModulo`
  (3.A.1 + 3.A.2), `PeriGrupoBModulo` (RaySafe 3.A.4–3.A.8 + baseline), `PeriGrupoCModulo`
  (3.A.3 + 3.A.9), `PreInformePeriModulo` (no PDF button in phase 4).
- The five CONVENCIONAL grupo-* files (~5,500 lines) stay UNTOUCHED: their UI safety net is weak
  (~10 smoke tests; no component tests for C, D, E). Migrating them to the atoms is a later cleanup.
- Move the pure RaySafe parser to `pruebas/raysafe/` with re-exports from `convencional/`
  (architecture guard R3 forbids `periapical/**` importing `convencional/**`).

Rejected: (a) extract everything now (touches CONVENCIONAL UI unprotected); (b) PERIAPICAL copies
everything (6th copy of the atoms).

## Pre-informe

`pre-informe-modulo.tsx` (1,062 lines) is hardcoded to CONVENCIONAL; do NOT parametrize it (parity goldens
and 5 pre-informe tests at risk). New `PreInformePeriModulo` (~500–600): `CATALOGO_SECCIONES_PERI`,
`cargarTablasPeri`, `evaluarConceptoPruebaPeri`, `obtenerPlantillaVigente("PERIAPICAL"…)` with the peri
`plantillaBase` as v0; seeds `conv_informe_secciones` one by one ignoring the unique error. Open: a
PERIAPICAL predetermined analysis (likely phase 5); no 2.8 "Referencia" analogue.

## Info module

Mostly type-agnostic; keep it shared. PERIAPICAL needs tube limits (`tubos[0].kv_max/ma_max/tiempo_s/mas_max`,
already captured) and `equipo.sistema_adquisicion` (3.A.9: `CONFIG_PERI.sistemasSinPelicula` =
["Digital", "Digitalizado"] — verify against the dropdown vocabulary). `parametros_consola` stays
CONVENCIONAL-only.

## Registry wiring

`modulos-por-tipo.ts` static map (offline-first, no next/dynamic; sw.js caches chunks on first fetch).
Add `PERIAPICAL` / `PERIAPICAL_PORTATIL` entries with ids `grupo-a`, `grupo-b`, `grupo-c`, `pre-informe`.
`registry-completitud.test.ts` only checks registered tipos → registering in phase 5 also needs the PDF
adapter (intended gate). Adjust `modulos-por-tipo.test.ts` expectations.

## Testing while unregistered (CRITICAL)

PERIAPICAL equipos can already exist in production (valid TipoEquipo) and get `MODULOS_DEFAULT`;
registration is what changes user behavior. Options: (1) component tests with seeded Dexie (pattern of
`modulos-smoke.test.tsx`) — safe; (2) dev-only route (e.g. `/dashboard/dev/periapical/[visitaId]`)
returning `notFound()` unless a `NEXT_PUBLIC_*` flag (via `@/lib/env`) is set — note NODE_ENV is
"production" on Vercel previews too; code ships inert; (3) conditional registration by env flag —
REJECTED (leak risk, completitud test, stale SW); (4) non-prod Supabase + preview — best for sync/trigger,
highest setup cost. Recommendation: (1) every PR + (2) for local manual checks; (4) only if a non-prod
Supabase exists. Any new env var needs explicit user confirmation (infra rule).

## Phase-4 requirements mapping

1. 3.A.1: `dosisAnualMsv`/`conceptoPunto`/`calcularWUsado` from `pruebas/levantamiento` with
   `CONFIG_PERI.levantamiento` (W 4, 50 weeks, 5/0.5); never `W_ESTANDAR = 160`; persist per-point concepto.
2. RaySafe: `tipo_medicion "principal"`, `grupo_numero` 1–3, `toma_numero` = max+1 across blocks
   (Dexie unique `[visita_id+toma_numero]`); renumber parser imports across blocks.
3. Single-row `peri_*`: deterministic seeding (ignore ConstraintError) + synchronous ref guard.
4. Baseline: read-only once `kerma_base_mgy` set; first visit writes it with technique + `visita_origen_id`;
   trigger conflicts logged with `@/lib/logger`; race on two first visits of the same equipo.

## Size / PR split (~3.2–4.0k lines)

PR1 foundation (atoms, parser move + re-exports, seeding helpers, map entries) ~500–700; PR2 PeriGrupoA
~800–900; PR3 PeriGrupoB ~800–1,000; PR4 PeriGrupoC + Info tweaks ~600–800; PR5 PreInformePeri + dev
route ~500–700.

## Risks

Parser move touches CONVENCIONAL imports (re-exports, no logic edits); unfinished feature leak
(no registration, flag-gated dev route); single-row/baseline concurrency; stale SW chunks after deploys.

## Decision (user, 2026-12-17)

Approach: hybrid (c). Testing while unregistered: **component tests only** (seeded Dexie, pattern of
`modulos-smoke.test.tsx`). NO dev route and NO new environment variable — production configuration is not
touched. Visual/manual verification of the screens happens in phase 5 once the package is registered.
