# Exploration: periapical-informe (phase 5 of 5 — PDF + enabling PERIAPICAL)

## 1. PDF architecture

- `generarPreInforme` (`src/lib/pdf/generar-pre-informe.ts`, ~2,550 lines) is the ONLY entry point
  (pre-informe button, `publicar-informe.ts:56`, `informes/[id]`). `EquipmentPackage.generarInforme` is never
  called (dead seam). Layout helpers (`checkPage`, `addParagraph`, TOC, header/footer) are closures, not
  exported; shared exports: `estilo-informe.ts`, `texto-winansi.ts`, `imagen-pdf.ts`, `InformeCtx`.
- `adaptadores-pdf.ts`: `AdaptadorPdf` discriminated by `formato` (already anticipates periapical);
  `tiposConAdaptadorPdf()` is required by `registry-completitud.test.ts`.
- Recommendation (c) minimal: NEW module `generar-informe-periapical.ts` + `adaptadores/periapical.ts`, with
  its own small "lienzo" factory in a NEW file (extracted copy of the closure helpers); ONE early dispatch in
  `generarPreInforme` for PERIAPICAL*; `generar-pre-informe.ts` CONVENCIONAL path untouched (goldens 6/6).
  Safety: test that a PERIAPICAL visit never reaches the legacy flow (it would render a blank, misleading
  FAVORABLE report with "radiografía general" text).

## 2. FT-LEC-6a structure

Cover, contents, información de la práctica, introducción (TECDOC-1958 3.A), 3.A.1–3.A.9 each with
Objetivo/Instrumentación/Metodología/Resultados/Análisis/Criterio/Evidencia/Concepto/Acciones, Tablas 1–18,
resumen, concepto general ("radiografía intraoral"), acciones correctivas, firmas (Director Técnico from
`configuracion_informe`; visit responsible; generator). Data: catalog/plantilla texts, `cargarTablasPeri` +
evaluators, `conv_informe_secciones` edits, shared equipo/cliente tables. Watch template placeholders
(XXXXX, #DIV/0!). No personal data in repo/fixtures (synthetic names in tests).

## 3. Effects of registering

`assertCanCreateVisitFor` stops throwing (visit creation); `grupo_pruebas` not seeded for PERIAPICAL → visits
with 0 grupos + a logger.warn per visit (verify harmless); completeness/progress via
`estadoPruebasPorModulo`; concepto general via package hook; `obtenerPlantillaVigente` returns FT-LEC-6a;
`getModules` → MODULOS_PERIAPICAL; type selector (`tiposEquipoSeleccionables`) and plantillas page show
PERIAPICAL to ALL users; `pre-informe` must be mapped; `?? "CONVENCIONAL"` fallbacks
(`publicar-informe.ts:48`, `generar-pre-informe.ts:415`) should become explicit; peri trigger 42501 and offline
sync untested in a real browser; `PERIAPICAL_PORTATIL` needs its own package object.

## 4. Rollout (needs user decisions)

Vercel/Supabase wiring is not in the repo: whether previews use the production Supabase is UNKNOWN (ask).
Options: (i) single switch PR off-hours (first real test happens live); (ii) DB-stored coordinator flag
(deploy ≠ enable, rollback without deploy; needs a migration + async flag read); (iii) separate non-prod
Supabase for the first browser/offline/sync/trigger test. Env-var gating discouraged. Recommendation: (iii)
for first verification + keep PERIAPICAL unregistered until a final small "enable" PR merged off-hours; (ii)
if rollback without redeploy is wanted. Rollback caveat: existing PERIAPICAL visits fall back to default
modules (stuck) — keep PDF renderer/adapter resolvable independently of registration. Every migration, env
var, second Supabase project needs explicit user confirmation.

## 5. Issue #243

`esFinal && hayPendiente → return null` after approval already committed. Same class of bug for PERIAPICAL.
Recommendation: fix before the enabling PR (low parity risk: goldens don't cover approved+pending) or give the
peri renderer an explicit rule; needs the intended rule from the user/physicist.

## 6. Size / PR split (~1,800–2,600 lines)

PR1 adapter type + data collector + dispatch skeleton (+ phase-4 archive ed1e69e); PR2 renderer (split
2a/2b if > 800) with synthetic peri golden; PR3 #243 / guard, pre-informe PDF button, plantilla resolver,
fallbacks, 3.A.7 motive, coordinator baseline reset; PR4 the switch (registration, `pre-informe` mapping,
optional flag), merged off-hours after non-prod verification.

## Decision (user, 2026-12-18)

Rollout: the user tests manually on the Vercel preview of the final "switch" PR (PERIAPICAL registered there,
production deploy still unregistered), then the test data is removed. Constraints: test data under a dedicated
test client; cleanup only via `deleted_at` (never physical DELETE) through the SQL Editor; the test equipo's
`peri_valores_base` row can only be soft-deleted by a coordinator (trigger 42501) — provide the cleanup SQL; merge
the switch PR off-hours only after the manual test passes. No DB flag, no env var, no second Supabase project.
