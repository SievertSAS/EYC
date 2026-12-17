# Proposal: PERIAPICAL capture UI (phase 4 of 5)

## Intent

Physicists cannot capture PERIAPICAL visits: phases 1–3 delivered dispatch, shared `pruebas/*` kinds,
`peri_*` data and evaluation, but no screens. Build the capture modules on the shared kinds while
PERIAPICAL stays UNREGISTERED, so nothing is user-visible until phase 5.

## Scope

### In Scope
- Shared atoms in `visita-modulos/compartido/` (used only by PERIAPICAL modules).
- `PeriGrupoAModulo` (3.A.1 + 3.A.2), `PeriGrupoBModulo` (RaySafe 3.A.4–3.A.8 + kerma baseline),
  `PeriGrupoCModulo` (3.A.3 + 3.A.9), `PreInformePeriModulo` (editor, no PDF button).
- Move pure RaySafe parser to `pruebas/raysafe/` with re-exports from `convencional/` (no behavior edits (the xlsx-reading code is split into a neutral file; the pure core moves verbatim)).
- `PERIAPICAL` / `PERIAPICAL_PORTATIL` entries in `modulos-por-tipo.ts` (see Q1).
- Minimal `info-modulo` tweaks only if 3.A.9 needs them (`sistema_adquisicion`).
- Recorded requirements: (1) 3.A.1 via `pruebas/levantamiento` + `CONFIG_PERI` (W 4, never 160),
  per-point concepto persisted; (2) RaySafe `tipo_medicion "principal"`, `grupo_numero` 1–3,
  `toma_numero` unique per visit across blocks; (3) deterministic single-row `peri_*` seeding
  (ignore ConstraintError) + synchronous ref guard; (4) baseline read-only once set, first visit writes
  it with technique + `visita_origen_id`, trigger conflicts logged via `@/lib/logger`.

### Out of Scope
- CONVENCIONAL grupo-* and `pre-informe-modulo.tsx` (beyond re-export import paths).
- Registration, PDF adapter, visual/manual verification (phase 5). No dev route, no env var.

## Capabilities

### New Capabilities
- `periapical-capture`: PERIAPICAL capture modules, pre-informe editor, persistence rules (1)–(4).

### Modified Capabilities
- `equipment-package-dispatch`: UI map gains PERIAPICAL entries while unregistered.
- `shared-test-kinds`: RaySafe parser becomes a shared kind under `pruebas/raysafe/`.

## Approach

Hybrid (c), per exploration decision 2026-12-17. Strict TDD: pure logic tests + component tests with
seeded Dexie (mocks of db/role providers and sync-engine, as `modulos-smoke.test.tsx`). Not verifiable
until phase 5: real browser, offline SW, real sync/trigger behavior.

## Delivery (chained PRs, stacked-to-main)

| PR | Content | Est. lines |
|----|---------|-----------|
| 1 | Foundation: phase-3 archive commit, atoms, parser move, seeding helpers, map entries | 500–700 |
| 2 | PeriGrupoA | 800–900 |
| 3 | PeriGrupoB | 800–1,000 |
| 4 | PeriGrupoC + Info tweaks | 600–800 |
| 5 | PreInformePeri | 500–600 |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| `pre-informe` is in `MODULOS_DEFAULT`; a map entry exposes `PreInformePeriModulo` on existing PERIAPICAL visits | Med | Q1: defer that entry to phase 5 or test the fallback |
| Parser move breaks CONVENCIONAL | Low | Re-exports; goldens 6/6 (`CI=true`), characterization 79/79 |
| Baseline race (two first visits) | Med | Trigger + logged conflict; read-only UI |
| Stale SW chunks | Low | Inert until registration |

## Rollback Plan

Revert the PR(s); no migrations or env changes. Parser re-exports keep revert order-independent.

## Success Criteria

- [ ] Goldens 6/6, characterization 79/79, smoke tests green on every PR.
- [ ] `PERIAPICAL` absent from `PACKAGES`; guard tests unchanged.
- [ ] Component tests cover requirements (1)–(4).

## Proposal question round

Assumptions pending user review:
1. Q1: Existing PERIAPICAL equipos/visits in production would render `PreInformePeriModulo` once mapped. Defer the `pre-informe` entry to phase 5? (assumed: yes)
2. Q2: Is the baseline shared between `PERIAPICAL` and `PERIAPICAL_PORTATIL` screens identically? (assumed: yes)
3. Q3: On a baseline trigger conflict, should the physicist see a blocking message or only a non-blocking notice? (assumed: non-blocking + log)
4. Q4: Does 3.A.9 match the `sistema_adquisicion` dropdown vocabulary ("Digital", "Digitalizado")? (assumed: verify in PR4)
