# Proposal: PERIAPICAL catalog, evaluators and shared test-kind modules (phase 3 of 5)

## Intent

PERIAPICAL (FT-LEC-6a, TECDOC-1958 ch. 3.A) needs a test catalog and pure evaluators so phases 4–5
(capture UI, PDF) can be built. Seven of its nine tests repeat CONVENCIONAL tests, so per the
2026-12-14 architecture decision and the 2026-12-16 decision (option a) the shared logic is
extracted **per test kind** now, so both packages stay congruent by construction.

## Scope

### In Scope
- `src/lib/equipos/pruebas/` (pure, no Dexie/React/`codigo` branching, no package imports):
  `tipos`, `estadistica`, `concepto`, `levantamiento`, `inspeccion`,
  `raysafe/{tiempo,kv,chr,rendimiento}`, `kerma-base`; thresholds/groups via per-package config;
  architecture test guarding imports.
- CONVENCIONAL migrated through wrappers/re-exports (public API unchanged) +
  `convencional/config-pruebas.ts`.
- PERIAPICAL: `informe-secciones` (3.A.1–3.A.9, v0 texts from CE_NIT adapted to the Manual de
  redacción; app-side texts such as `metodologiaNoAplica` authored by us), `grupos`, `modulos`
  (ids compatible with the by-tipo UI map), `manual`, `inspeccion-items` (6 + 12),
  `config-pruebas` (supuestos 1–22; W standard 4), plantilla base `FT-LEC-6a` (title/intro from
  CE_NIT), evaluators 3.A.1–3.A.9, `cargarTablasPeri`, hooks (`getEstadoPruebasPorGrupo`,
  `evaluarConceptoGeneral`, `plantillaBase`, optional `catalogoSecciones`), `PERIAPICAL_PACKAGE`
  with `generarInforme` stub — **not registered** in `PACKAGES`.
- Supuestos 13–22 appended to `periapical-datos/supuestos.md`.

### Out of Scope
- Capture UI (phase 4); PDF renderer + registration (phase 5).
- Swapping the CONVENCIONAL 2.1 inline UI dose (`grupo-a-modulo.tsx`) — later hardening.
- Shared-table renaming; DB migrations.

## Capabilities

### New Capabilities
- `shared-test-kinds`: pure per-test-kind modules, package config, import guard, CONVENCIONAL parity.
- `periapical-evaluation`: PERIAPICAL catalog, config, plantilla base, evaluators, hooks, unregistered package.

### Modified Capabilities
- `equipment-package-dispatch`: additive optional `catalogoSecciones` hook; PERIAPICAL stays unregistered.

## Approach

Extract kinds → CONVENCIONAL wraps them with its config (characterization tests frozen first,
Strict TDD) → PERIAPICAL consumes the same kinds with its config. Tests call hooks on the package
object directly (not via dispatcher) until phase 5.

## Working assumptions 13+ (pending physicist)

| # | Question | Default | Why |
|---|---|---|---|
| 13 | Kerma series with several kVp | Shots grouped by (kV nominal, t nominal); 3.A.4/3.A.5 evaluate every group | Template "añadir filas"; supuesto 2 |
| 14 | Blocks feeding 3.A.7 / 3.A.8 | 3.A.7 = molar-superior block (template block 3) at clinical kVp; 3.A.8 = all blocks at that kVp; worst CV governs | Template W48–W51 evaluates each block |
| 15 | 3.A.8 kV normalization | None; "60–70 kVp" informative only | Template applies none |
| 16 | 3.A.8 formula | Y = mean kerma / (mean measured t × mA) × (d/100)²; linearity = max over consecutive blocks of \|Yi−Yj\|/(Yi+Yj) | Template V48, X48 |
| 17 | Baseline technique mismatch | Different kV/mAs/distance from `peri_valores_base` → pending with motive, no normalization | Avoids false NO FAVORABLE |
| 18 | "Digitalizado" (CR) and 3.A.9 | No aplica (only Análogo evaluates) | 3.A.9 tests manual film darkroom |
| 19 | `PERIAPICAL_PORTATIL` | Same catalog/config as PERIAPICAL | TECDOC 3.A makes no distinction |
| 20 | 3.A.3 partial data | Any present value failing → No conforme; both passing → Conforme; else pending | A measured failure is definitive |
| 21 | 3.A.9 mapping (verified) | `No_visible` → Conforme, `Visible` → No conforme | CE_NIT A942 + A939/A960 (corrects exploration) |
| 22 | 3.A.5 CV | ≤ 5 % | Printed in CE_NIT K672 |

## Numeric test cases (from template formulas)

| Test | Input | Expected |
|---|---|---|
| 3.A.1 | 1500 µSv/h, T=U=1, NR=100, mAs=1.2 (W=max(2,4)=4), I=8, 50 wk | 0.625 mSv/a: supervisada No conforme, controlada Conforme |
| 3.A.3 | 20 cm / 6.0 cm; 19.9 cm; 6.1 cm | Conforme; No conforme; No conforme |
| 3.A.4 | 0.2 s → 0.21, 0.20, 0.22 / 0.20, 0.20, 0.23 | desv 5 %, CV 4.76 % Conforme / CV 8.25 % No conforme (passes at CONV 10 %) |
| 3.A.5 | 70 kVp → 66, 67, 68 / 61, 62, 63 | 4.29 %, CV 1.49 % Conforme / 11.43 % No conforme |
| 3.A.6 | 60 kV 1.5 / 60 kV 1.4 / 75 kV 2.0 | Conforme / No conforme / No conforme (min 2.1) |
| 3.A.7 | mean 1.1 mGy vs base 1.0 / 0.9 / none | 10 % Conforme / 22.2 % No conforme / Conforme |
| 3.A.8 | d=20, 8 mA; t 0.2 → 1.5, 1.6, 1.7 mGy; t 0.4 → 3.0 ×3 | Y1 40 µGy/mAs, Y2 37.5, CV 6.25 %, linearity 3.23 % → Conforme; kerma 0.9 → 22.5 No conforme |
| 3.A.9 | No_visible / Visible / digital / null | Conforme / No conforme / No aplica / pending |

## Delivery (stacked-to-main, budget 800)

| PR | Content | Depends | Est. |
|---|---|---|---|
| 1 | `pruebas/` infra (tipos, estadística, concepto, levantamiento, inspección) + CONV re-exports + guard | main | 450–550 |
| 2 | RaySafe kinds + kerma-base + CONV wiring (riskiest) | PR1 | 700–800 |
| 3 | PERIAPICAL catalog, config, manual, items, plantilla base | PR1 (not PR2) | 600–750 |
| 4 | Evaluators, `cargarTablasPeri`, hooks, unregistered package | PR2 + PR3 | 700–800 |

Manual test per PR: CONVENCIONAL visit — module statuses, concepto general, pre-informe PDF
unchanged; PERIAPICAL absent from selectors and visit creation.

## Affected Areas

| Area | Impact |
|---|---|
| `src/lib/equipos/pruebas/` | New |
| `src/lib/equipos/convencional/{evaluacion,config-pruebas}.ts` | Modified (wrappers) |
| `src/lib/equipos/periapical/` | New files |
| `src/lib/equipos/registry` types | Optional hook added |

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| CONVENCIONAL regression in PR2 | Med | Characterization tests first; goldens 6/6; existing tests unmodified |
| Unvalidated thresholds | High | One-line config edits; supuestos flagged |
| Drift UI 2.1 vs shared kind | Med | Equality test in later hardening |
| Untestable via dispatcher until phase 5 | Low | Direct hook tests on package object |

## Rollback Plan

Revert PRs in reverse order. PR3/PR4 are additive and unregistered (zero runtime impact). Reverting
PR1/PR2 restores CONVENCIONAL inline logic. No migrations or data changes.

## Success Criteria

- [ ] `CI=true npx vitest run src/lib/pdf/pre-informe-paridad.test.ts` 6/6; existing evaluator tests unmodified and green.
- [ ] Architecture guard green; `registry.test.ts` / `registry-completitud.test.ts` unchanged and green.
- [ ] Every PERIAPICAL evaluator passes the numeric cases above; no data → pending, never NO FAVORABLE.
- [ ] `tsc`, lint, format clean per PR; each PR ≤ 800 lines.

## Proposal question round

Not asked directly (sub-agent). For user review:
1. Should 3.A.7 compare against a baseline measured with a different technique (supuesto 17), or should phase 4 force a baseline reset?
2. Is `PERIAPICAL_PORTATIL` a real product line needing different 3.A.1 rules (supuesto 19)?
3. Should a single failing 3.A.3 value give No conforme with the other missing (supuesto 20)?
4. Is the 3.A.4 CV ≤ 5 % (vs CONVENCIONAL 10 %) intentional (supuesto 2b)?
