# Proposal: periapical-informe (phase 5/5 — FT-LEC-6a PDF + enabling PERIAPICAL)

## Intent

PERIAPICAL capture is complete but unusable: no official PDF and the tipo is unregistered. A PERIAPICAL visit reaching
the legacy flow would render a blank, misleading FAVORABLE report ("radiografía general"). Deliver the FT-LEC-6a
report in isolation, then enable PERIAPICAL in one small, revertible switch PR.

## Scope

### In Scope
- Peri `AdaptadorPdf` type + data collector (catalog/plantilla, `cargarTablasPeri` + evaluators, `conv_informe_secciones`, equipo/cliente).
- New renderer `generar-informe-periapical.ts` + own "lienzo" helper factory (new file): cover, contents, información de la práctica, introducción, 3.A.1–3.A.9 (all subsections), Tablas 1–18, resumen, concepto general "radiografía intraoral", acciones, firmas (`configuracion_informe` / `usuarios`).
- ONE early dispatch in `generarPreInforme`; test that PERIAPICAL* never reaches the CONVENCIONAL flow.
- Issue #243 fixed before the switch; explicit tipo instead of `?? "CONVENCIONAL"` (`publicar-informe.ts:48`, `generar-pre-informe.ts:415`); 3.A.7 motive text.
- PreInformePeri PDF button; `obtenerPlantillaVigente` → FT-LEC-6a; `PERIAPICAL_PORTATIL` package object.
- Verify missing `grupo_pruebas` seed is harmless; silence/handle the per-visit warn.
- `generarInforme` dead hook: wire or document.
- Switch PR: registration + `pre-informe` mapping + cleanup SQL.

### Out of Scope
- CONVENCIONAL PDF refactor; env var; DB feature flag; second Supabase.
- Physicist validation of supuestos 1–22 (report shows current assumptions).
- Polish backlog unrelated to PERIAPICAL.

## Capabilities

### New Capabilities
- `periapical-report`: FT-LEC-6a PDF content, data collection, firmas, personal-data rule.

### Modified Capabilities
- `equipment-package-dispatch`: PDF dispatch for PERIAPICAL*, explicit tipo (no fallback), "PERIAPICAL remains unregistered" replaced by registration.
- `periapical-capture`: "No PDF" scenario replaced by PDF button; 3.A.7 motive.

## Approach

Option (c) from exploration: parallel module, CONVENCIONAL bytes untouched (goldens 6/6 `CI=true` by construction),
synthetic peri golden. Renderer/adapter resolvable independently of registration.

| PR | Content | Est. lines |
|----|---------|-----------|
| 1 | adapter + collector + dispatch skeleton + isolation test; ships `ed1e69e` + planning | ~450 |
| 2 (2a/2b if >800) | renderer + lienzo + golden | ~900–1,300 |
| 3 | #243, fallbacks, PDF button, plantilla resolver, 3.A.7, PORTATIL, warn (+ baseline reset?) | ~400–600 |
| 4 | switch + cleanup SQL | ~100 |

Rollout (user decision): manual test on the PR4 Vercel preview only; dedicated test client; cleanup via `deleted_at`
in the SQL Editor (coordinator for `peri_valores_base`); merge off-hours after pass.

## Affected Areas

| Area | Impact |
|------|--------|
| `src/lib/pdf/generar-informe-periapical.ts`, `src/lib/pdf/lienzo*.ts`, `src/lib/pdf/adaptadores/periapical.ts` | New |
| `src/lib/pdf/generar-pre-informe.ts`, `adaptadores-pdf.ts`, `publicar-informe.ts` | Modified (dispatch, fallbacks, #243) |
| `src/lib/equipos/periapical/*`, registry, PreInformePeri | Modified |

## Risks

| Risk | L | Mitigation |
|------|---|-----------|
| Preview shares production Supabase | High | Test client, soft-delete SQL in PR |
| Peri visit hits legacy flow | Med | Dispatch test |
| Personal data leaks to fixtures/goldens | Med | Synthetic data only |
| Template placeholders (XXXXX, #DIV/0!) | Med | Golden review |

## Rollback Plan

Revert PR4. Already-created PERIAPICAL visits: creation re-blocked, existing ones fall back to default modules (stuck)
but their PDF stays generable because renderer/adapter don't depend on registration. Data soft-deleted via SQL.

## Success Criteria

- [ ] CONVENCIONAL goldens 6/6 unchanged; peri golden passes.
- [ ] PERIAPICAL never reaches legacy flow (test).
- [ ] Manual preview test passes; test data soft-deleted.
- [ ] No personal data in repo.

## Proposal question round (needs user review)

1. #243 rule: may an approved visit with pending/no-ejecutada tests produce the official PDF (with marking) or must it be blocked before approval?
2. Coordinator baseline-reset UI: in PR3 or deferred?
3. Post-rollback: are stuck PERIAPICAL visits acceptable, or must they stay editable?
4. Should `PERIAPICAL_PORTATIL` print identical text to fixed (catalog equal) for now?

Assumptions: firmas use current `configuracion_informe`; report prints supuestos as-is.

## Decisions (user / orchestrator, 2026-12-18)

User: finish the implementation first, review possible bugs afterwards. Provisional answers to the open questions:

1. Issue #243 is OUT of phase 5 (bug-review backlog). The PERIAPICAL renderer mirrors the CONVENCIONAL rule for
   congruence: final/official mode with pending tests returns no PDF (same guard semantics). Both are fixed
   together later.
2. Coordinator baseline-reset UI: deferred to the bug/polish review (not in phase 5).
3. After a rollback of the switch PR, existing PERIAPICAL visits stuck on default modules are acceptable
   (emergency only); their PDF must remain generable (renderer/adapter independent of registration).
4. PERIAPICAL_PORTATIL prints the same texts as the fixed equipment for now.
