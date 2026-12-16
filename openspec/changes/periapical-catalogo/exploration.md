# Exploration: periapical-catalogo (phase 3 of 5 — test catalog + evaluators)

Inputs: `../periapical-datos/{contexto-plantilla.md, supuestos.md (1-12, proceed as they are), exploration.md (Architecture decision)}`,
`plantilla-extraida.md` (this folder: CE_NIT texts per test 3.A.n.1–3.A.n.9, Manual de redacción,
formulas + cached values of the test sheets; personal data redacted).

## CONVENCIONAL today (`src/lib/equipos/convencional/`)

- `informe-secciones.ts`: `SeccionInfoCatalogo` (generic shape) + `CATALOGO_SECCIONES` (2.1–2.21, data CONVENCIONAL-only).
- `grupos.ts`, `modulos.ts`, `manual.ts`, `inspeccion-items.ts`: shapes reusable, data per package.
- `evaluacion.ts` (~1073 lines): `Concepto`; `EVALUADORES` (pure, `undefined` = pending); `DatosEvalConv`;
  `cargarTablasConv` (Dexie); `conceptoEfectivoSeccion` (generic precedence); `getEstadoPruebasPorGrupo`;
  `reglaNoAplicaAutomatica`/`incluidaPorDefecto` (CONVENCIONAL rules). 7 importers.
- `estadistica.ts` 100% generic; `carga-trabajo.ts` generic (`W_ESTANDAR = 160` inline in `grupo-a-modulo.tsx:106`).
- Shared logic with CONVENCIONAL constants hardcoded: `GRUPOS_TIEMPO_KV_CHR`, `GRUPOS_LINEALIDAD_27`, 2.4/2.5
  limits, `CHR_MIN` + `chrMinimaParaKv`, 2.7 repeatability/linearity, `rendimiento27` normalization.
- 2.1 per-point dose + concepto live ONLY in UI (`grupo-a-modulo.tsx:621-648`):
  `dosis = msvH * (1/60) * T * U * W * semanas / I`; controlada ≤ 5, supervisada ≤ 0.5.

## Shared-test-module seam (per test kind)

```
src/lib/equipos/pruebas/
  tipos.ts, estadistica.ts, concepto.ts, levantamiento.ts, inspeccion.ts,
  raysafe/{tiempo,kv,chr,rendimiento}.ts, kerma-base.ts
```
Rules: pure only (no Dexie/React/codigo branching/imports from packages); thresholds/groups/texts are
per-package config (`<pkg>/config-pruebas.ts`); architecture test guarding imports. CONVENCIONAL keeps its
public API via wrappers/re-exports; proof = existing tests + parity goldens 6/6 + characterization tests.

| Option | Summary | Size |
|---|---|---|
| (a) extract kinds now, both packages consume | matches "share per test kind"; congruence by construction; touches CONVENCIONAL core | ~2,400–2,800 lines, 4 PRs |
| (b) PERIAPICAL standalone, extract later | zero CONVENCIONAL risk; ~250 lines duplicated logic (drift) | ~1,400–1,600, 2 PRs + debt |
| (c) PERIAPICAL calls conv functions with params | smallest; `periapical/` imports `convencional/` (breaks closed modules) | ~1,100, 2–3 PRs |

Explorer recommendation: (a), staged — PR1 pruebas infra (tipos, estadística, concepto, levantamiento,
inspección; CONVENCIONAL re-exports) ~400–500; PR2 RaySafe kinds + CONVENCIONAL wiring ~700–800 (riskiest);
PR3 PERIAPICAL catalog + config + plantilla base ~600–750 (independent of PR2); PR4 PERIAPICAL evaluators,
`cargarTablasPeri`, hooks, unregistered package object ~700–800. Do not swap the 2.1 UI inline dose in
phase 3 (later hardening, with an equality test).

## Per test 3.A.1–3.A.9 (inputs → rule)

- 3.A.1: `conv_levantamiento_setup`, `conv_mediciones`, `visitas.radiografias_por_semana`/`mas_maximo_usado`;
  per-point dose formula; controlada ≤ 5, supervisada ≤ 0.5; rollup like 2.1. PERIAPICAL W standard = 4 (config).
- 3.A.2: `conv_inspeccion_items` (6 equipo + 12 condiciones), `conv_elementos_proteccion`; rollup over all (supuesto 7).
- 3.A.3: `peri_colimacion`; distance ≥ 20 cm AND field ≤ 6 cm; partial-data rule to confirm.
- 3.A.4: RaySafe shots grouped by nominal time; desv ≤ 10 %, CV ≤ 5 % (2b); #190 N/A without nominal time.
- 3.A.5: grouped by kv_nominal; desv ≤ 10 %; CV threshold not in supuestos (default ≤ 5 % like 2.5).
- 3.A.6: mean CHR per kV vs ≤ 70 → 1.5, > 70 → 2.1 mm Al (step function in config).
- 3.A.7: block-3 kerma mean vs `peri_valores_base` ± 20 %; no base → Conforme and phase 4 writes it.
- 3.A.8: rendimiento ≥ 25 µGy/mAs at 1 m, real CV ≤ 10 %, linearity ≤ 10 %.
- 3.A.9: `peri_procesamiento.resultado`; digital → No aplica; Visible → Conforme? (to verify against template).
Common: no data → pending, never NO FAVORABLE.

Open questions: kerma series with several kVp; which block(s) feed 3.A.8 repeatability; 3.A.8 kV
normalization; baseline technique normalization; "Digitalizado" (CR) → 3.A.9 N/A?; meaning of PERIAPICAL_PORTATIL.

## Gating (CRITICAL)

`canCreateVisitFor = hasPackage`. Registering PERIAPICAL in `PACKAGES` enables visit creation, selectors,
Plantillas, filters and dispatch at once, and breaks guard tests (`registry.test.ts`,
`registry-completitud.test.ts`). → Build `PERIAPICAL_PACKAGE` (with `generarInforme` stub) but do NOT
register it until phase 5; test hooks directly on the package object. `habilitado` flag rejected.

## Plantilla base

`plantillaBase(tipo)` already dispatches to the hook. PERIAPICAL hook: `codigo "FT-LEC-6a"`, title and
intro from CE_NIT (not the CONVENCIONAL "radiografía general"), `pruebas` from the PERIAPICAL catalog,
no variants. Schema accepts codes like "3.A.1"; `plantillas_informe.tipo_equipo` is free text. Plantillas
page shows PERIAPICAL only after registration (phase 5). Consider a `catalogoSecciones?` hook for phases 4–5.

## Risks

CONVENCIONAL regression in the refactor; unvalidated thresholds (must be one-line config edits); open
questions above; 3.A.1 logic only in UI (drift until switched); persisted per-point concepto must be
recomputed by phase 4 capture; unregistered package untestable through dispatcher until phase 5; scope creep.

## Decision (user, 2026-12-16)

Option **(a)**: extract shared test-kind modules now (`src/lib/equipos/pruebas/`), parametrized by
per-package config; CONVENCIONAL migrates through wrappers with zero result change (parity goldens 6/6,
existing tests, characterization tests); PERIAPICAL consumes the same kinds. Open questions proceed as
working assumptions (to be listed in `supuestos.md` 13+), pending physicist validation.
