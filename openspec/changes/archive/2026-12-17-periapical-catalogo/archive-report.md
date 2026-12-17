# Archive report: periapical-catalogo (phase 3 of 5)

Archived 2026-12-17 by the orchestrator (done directly, not delegated, after two unreliable
delegated archives in earlier phases).

## Delivered (all merged to main)

| PR | Content |
|---|---|
| #241 (PR0) | CONVENCIONAL characterization tests (79, exact values) + planning docs |
| #242 (PR1) | Shared `src/lib/equipos/pruebas/` core (tipos, estadística, concepto, levantamiento, inspección, raysafe/unidades), architecture guard, CONVENCIONAL 2.1/2.2/estado rewired |
| #244 (PR3a) | Catalog types, optional `catalogoSecciones` hook, PERIAPICAL catalog 3.A.1–3.A.9, config, plantilla base FT-LEC-6a |
| #245 (PR3b) | PERIAPICAL grupos, módulos, inspection items, manual |
| #247 (PR2) | RaySafe kinds (tiempo, kV, CHR, rendimiento), CONVENCIONAL 2.4–2.7 rewired one at a time |
| #248 (PR4) | `kerma-base`, PERIAPICAL evaluators, `cargarTablasPeri`, hooks, `PERIAPICAL_PACKAGE` (not registered) |
| #246 | Unrelated test fix (pre-informe flaky wait budget) shipped mid-phase |

Sizes: PR0 ~1,144 (tests only), PR1 +850/−139, PR3a +792/−53, PR3b +390, PR2 +981/−172,
PR4 +1,328/−21. Size exception accepted by the user for PR2 and PR4; PR0/PR1 slightly over
budget, accepted (mostly tests).

## Verification

PASS WITH WARNINGS (0 critical) — see `verify-report.md`. CONVENCIONAL zero change: characterization
file untouched since PR0, 79/79 throughout; every `convencional/evaluacion.ts` export preserved;
parity goldens 6/6 and unchanged; PERIAPICAL unregistered (`canCreateVisitFor("PERIAPICAL")` false).

## Specs merged into `openspec/specs/`

- New: `shared-test-kinds`, `periapical-evaluation`.
- Updated: `equipment-package-dispatch` (added `catalogoSecciones` hook and "PERIAPICAL remains
  unregistered" requirements; hook name corrected to `estadoPruebasPorModulo`).

## Warnings resolved at archive

- W1: task D.1 ticked (done in PR0 docs commit b142f69).
- W5: dispatch spec hook name corrected in the main spec.

## Open follow-ups

- Physicist validation of supuestos 1–22 (incl. 3.A.8 clinical kV / single block; 3.A.7 missing technique fields).
- Issue #243 (approved visits cannot regenerate the PDF).
- CONVENCIONAL frozen quirks: float boundaries at 5 % / 10 %; concepto general only over saved section rows.
- Bare `catch {}` in the pre-informe section-seeding loop.
- Test suite slowness under coverage (no `testTimeout`); intermittent Dexie `DatabaseClosedError` in `equipo-form-dialog.test.tsx`.
- Phase 4: 3.A.1 capture must use `pruebas/levantamiento` with the PERIAPICAL config (W 4); `toma_numero` unique per visit across blocks.
- Phase 5: register the package (UI map, PDF adapter, guard tests), 3.A.7 motive text, manual tips; revisit CONVENCIONAL defaults in `publicar-informe.ts` / `generar-pre-informe.ts`.
