# Verify report: periapical-captura (phase 4 of 5, capture UI)

Verified 2026-12-18 on `feat/periapical-captura-pr5` (main e847fcd + PR5). Verdict: **PASS WITH WARNINGS**
(0 critical, 4 warnings, 6 suggestions). 51/51 tasks; 9 requirements / 25 scenarios, all with passing tests.

## Evidence

| Command | Result |
|---|---|
| characterization `caracterizacion.test.ts` | 79/79 |
| `CI=true` parity `pre-informe-paridad.test.ts` | 6/6; `__paridad__` unchanged |
| `npm run test:coverage` ×2 | 1961 ✓ both, no threshold errors |
| `tsc --noEmit`, `npm run lint` (0 errors, 27 pre-existing warnings), `format:check`, `next build` | green |

## Special checks

- **Nothing user-visible before phase 5**: PERIAPICAL not in `PACKAGES`; `getModules(PERIAPICAL*)` excludes
  grupo-a/b/c (`alcanzables.test.ts`); `componenteDeModulo(PERIAPICAL*, "pre-informe")` undefined;
  `PreInformePeriModulo` imported only by its test; no dev route; `env.ts` unchanged.
- **CONVENCIONAL unchanged** vs phase start (4024bca): screens, characterization, `src/lib/pdf` zero diff;
  only `convencional/raysafe-parser.ts` changed (expected re-export split; `raysafe-archivo.ts` holds xlsx).
  `equipo-form-dialog.tsx` diff in range comes from unrelated #254.
- 3.A.1 via `pruebas/levantamiento` + `CONFIG_PERI` (W 4), concepto persisted, write queue `encolarPunto`;
  RaySafe numbering incl. soft-deleted; deterministic single-row ids; baseline read-only, 42501 notice once per
  mount, soft-deleted baseline not silently ignored; 3.A.9 never writes `resultado` on Digital/Digitalizado.

## Warnings

- W1: Strict TDD evidence is narrative per PR (no table); 3 tests never observed RED (1.5 atoms, 3b.4, 4.1
  vocabulary characterization) — disclosed.
- W2: Commits merged per PR instead of per task in 2a/2b/3a (size exception accepted).
- W3: PR2a race (concepto missing between writes) fixed by the write queue in #253; green in every coverage run
  since — CI watch item.
- W4: RaySafe measured cells are editable (CONVENCIONAL shows them read-only) — needs physicist/UX sign-off.

Orchestrator correction: the verifier's original W2 ("inspection collapsed by default") is FALSE — fixed in
#251 (commit "fix(periapical): inspección 3.A.2 abierta por defecto como la 2.2"); no `defaultOpen={false}`
remains in periapical screens.

## Suggestions

S1 document `.catch(() => undefined)` keep-alive in `encolarPunto`; S2 TDD evidence table format; S3 27
pre-existing lint warnings; S4 note unrelated #254 in range; S5 copy deviations into archive; S6
`CATALOGO_SECCIONES_PERI_PORTATIL` equals the fixed catalog (selection covered via mocks).

## Accepted deviations

Grouping by block; kVp series only in blocks 1–2; editable measured cells (W4); `wEstimada` from
`cargaTrabajoEstimada`; `punto_numero` max+1 incl. soft-deleted; PeriGrupoA write queue; baseline soft-delete
notice; 3.A.3 without photos/technique; pre-informe omissions (`noAplicaAutomatico`, restore default,
datos-faltantes panel, stats, toggle-all, PDF).

## Follow-ups

- Phase 5: register package; wire pre-informe; PDF adapter (registry-completitud); plantilla resolver;
  browser/offline/sync verification; coordinator baseline-reset UI; 3.A.7 motive text.
- Physicist: supuestos 1–22; 3.A.2 default Conforme; "No Aplica"/"Monitor análogo" as film; protection-elements
  vocabulary; imports appended after 9 empty default tomas; 3.A.3 photos/technique; portable catalog.
- Polish backlog: issue #243; CONVENCIONAL float boundary + concepto general on saved rows; bare catch in
  CONVENCIONAL pre-informe seeding; mA×t calculated mark; MTF base values audit; visit→informe link; gitlink.
