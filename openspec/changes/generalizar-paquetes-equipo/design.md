# Design: Generalize core to dispatch via equipment package registry

## Technical Approach

Pure-logic optional hooks on `EquipmentPackage` (PR1) plus two registries outside the package graph (PR2): a client UI module map and a lazy PDF adapter map. CONVENCIONAL bodies move verbatim behind the hooks. Parity is proven by golden text snapshots of the pre-informe PDF committed BEFORE any refactor (first commit of PR1).

## Architecture Decisions

| Decision | Choice | Rejected | Rationale |
|---|---|---|---|
| Hook granularity | Per-visit functions (`visitaId → data`) on the package | Per-test hooks now | Moves code verbatim; per-test reuse composes *inside* a package later (see Seam) |
| Completeness key | Hook returns progress keyed by `ModuloVisita.id` | Add `grupo` to `ModuloVisita`; derive `grupo-${g}` in core | Core stops knowing "grupo-a"↔"A" (case differs today: catalog `A`, grupos `a`) |
| Cycle break | New leaf `src/lib/plantillas/textos-base.ts` | Import `plantillas/base` from convencional (cycle base→registry→convencional→base) | Leaf has no registry import; base.ts re-exports, public API unchanged |
| UI map location | `src/components/visita-modulos/modulos-por-tipo.ts` | `src/lib/equipos/ui-registry.ts` | `lib/` must not import `components/`; registry graph stays React-free |
| PDF adapter | `src/lib/pdf/adaptadores-pdf.ts`, `() => import()` per tipo, discriminated by `formato` | Static map; hook on package | Package graph never reaches jsPDF; future tipo code loads lazily |
| Parity proof | Golden `toMatchFileSnapshot` committed first in PR1 | Manual main-vs-branch diff only | Proof lives in CI for both PRs; golden at commit 1 == `main` |

## Interfaces / Contracts

```ts
// src/lib/equipos/types.ts (type-only imports; leaf)
import type { PlantillaBase } from "@/lib/plantillas/textos-base";
export interface EstadoPruebasModulo { total: number; pendientes: number } // == EstadoGrupoPruebas
export type ConceptoGeneral = "FAVORABLE" | "NO_FAVORABLE";
export interface EquipmentPackage {
  /* existing fields unchanged */
  /** Keyed by ModuloVisita.id. undefined → no test progress (0%, fail-safe #6). */
  estadoPruebasPorModulo?: (visitaId: string) => Promise<Record<string, EstadoPruebasModulo>>;
  /** undefined → legacy `prueba_resultados` path. */
  evaluarConceptoGeneral?: (visitaId: string) => Promise<ConceptoGeneral>;
  /** v0 texts. undefined → generic seed-catalog plantilla. */
  plantillaBase?: () => PlantillaBase;
}

// src/components/visita-modulos/modulos-por-tipo.ts ("use client" consumers only)
export type ModuloComponent = ComponentType<{ visitaId: string }>;
export function componenteDeModulo(tipo: TipoEquipo | undefined, moduloId: string): ModuloComponent | undefined;
// core: { info: InfoModulo }; CONVENCIONAL: { "grupo-a".."grupo-e", "pre-informe": PreInformeModulo }

// src/lib/pdf/adaptadores-pdf.ts
export interface AdaptadorPdfConvencional {
  formato: "convencional";
  recopilarDatos(visitaId: string, equipo: Equipo | undefined): Promise<DatosConvencional>; // type-only import
}
export type AdaptadorPdf = AdaptadorPdfConvencional; // future: | AdaptadorPdfPeriapical
export function cargarAdaptadorPdf(tipo: TipoEquipo | undefined): Promise<AdaptadorPdf | null>;
// CONVENCIONAL: () => import("./adaptadores/convencional") → recopilarDatosConv + inyectarDatosEquipo
```

`resolver.seccionConPlantilla<T extends { codigo: string }>(cat: T, p): T` (structural; callers unchanged).
`NoPackageError` message: drop "Solo CONVENCIONAL…", keep tipo and hallazgo #7 reference.

Import graph (verified): `registry → convencional/index → {modulos, grupos, informe, estado-modulos, concepto-general, plantilla-base}`; these reach only `db`, `evaluacion`, `informe-secciones` (leaf), `plantillas/{textos-base, variante-portatil, types}` — no React, no jsPDF, no `plantillas/base`.

## Per-Point Before / After

| Point | Before | After (moved verbatim → where) |
|---|---|---|
| `workflow/module-completeness.ts` | Imports conv `getEstadoPruebasPorGrupo`; hardcodes `grupo-a..e` | Local `estadoPruebasDeVisita(visitaId)` (visita→equipo→`getPackage`→hook ?? `{}`); `info` + loop `pkg.modulos` (≠ pre-informe) with `pctResueltas`; `pre-informe` from sums (fail-safe kept). `getVisitCompleteness` sums same helper. `INFO_CAMPOS` untouched |
| `convencional/estado-modulos.ts` (new) | — | Wraps `getEstadoPruebasPorGrupo`, maps `A`→`grupo-a` |
| `workflow/informe-service.ts` | `hasPackage` branch with conv tables | `pkg?.evaluarConceptoGeneral?.(id) ?? legacy`; conv branch body → `convencional/concepto-general.ts` |
| `plantillas/base.ts` | `if (paquete)` builds conv plantilla | `getPackage(tipo)?.plantillaBase?.() ?? generic`; conv object → `convencional/plantilla-base.ts`; constants, `soloTextos`, `PruebaBase`, `PlantillaBase`, intro texts → `plantillas/textos-base.ts` (re-exported) |
| `visitas/[id]/page.tsx` | `MODULO_COMPONENTS` with 7 static imports | `componenteDeModulo(equipo?.tipo_equipo, moduloParam)`; listed module without component → `ModuloNoDisponible` card (was: silent overview) |
| `pdf/generar-pre-informe.ts:434` | `esConv = hasPackage` | `adaptador?.formato === "convencional" ? await adaptador.recopilarDatos(...) : null`; body 1230–1840 and legacy path 1843 untouched |
| `pre-informe-modulo.tsx` | Imported by page | Unchanged; registered under CONVENCIONAL |

## Shared-Test Seam (not built now)

Hook outputs are test-kind agnostic (counts per module, `PruebaBase[]` of `{codigo, nombre, textos}`, concepto). A later `src/lib/equipos/pruebas/<kind>/` (e.g. `kvp`, `chr`) can export `{ evaluar, estadistica, textosV0, Captura }`; each package maps its own `codigo` (conv "2.4" vs periapical "x.y") to a kind and composes its hooks and catalog from those entries. Rule enforced now: core never switches on `codigo`; codigos stay package-local; evaluators stay pure (`EVALUADORES` already keyed by codigo inside convencional).

## Data Flow

    page/validation ─→ module-completeness ─→ getPackage(tipo) ─→ hook ─→ conv tables
    approve ─→ informe-service ─→ pkg.evaluarConceptoGeneral ?? legacy
    PDF ─→ resolver ─→ plantillas/base ─→ pkg.plantillaBase ?? generic
    PDF ─→ cargarAdaptadorPdf(tipo) ─→ import(adapter) ─→ conv body (unchanged)

## Testing Strategy (Strict TDD)

| Layer | What | Approach |
|---|---|---|
| Parity golden | Pre-informe text, CONVENCIONAL | `src/lib/pdf/pre-informe-paridad.test.ts`: fixtures F1 fijo v0, F2 portátil v0, F3 fijo edited (`incluida=false`, override `No_favorable_no_ejecutada`, custom análisis, acciones, observaciones, metodología no aplica, 2.4 capture data), F4 portátil edited, F5 fijo published plantilla (marker texts), F6 portátil published (variant markers). `vi.useFakeTimers({ toFake: ["Date"] })` + fixed dates; extract only `Tj`/`TJ` operands from inflated streams (no `/CreationDate`, `/ID`); scrub UUIDs; `toMatchFileSnapshot("__paridad__/F*.txt")`. Shared `pdfText` moves to `src/test/pdf-text.ts` |
| Unit | Dispatch | Fake package (`vi.spyOn(registry,"getPackage")`) proves each hook called and fallback when absent; registered packages define all three hooks |
| Integration | Existing suites | `module-completeness`, `informe-equipo-service`, `resolver`, `generar-pre-informe`, `page.test.tsx` stay green unmodified |
| Completeness (PR2) | Every `pkg.modulos` id has a component; every packaged tipo has an adapter | `src/lib/equipos/registry-completitud.test.ts` |

Golden commit first: YES. Commit 1 of PR1 adds harness + goldens only (code == `main`); later commits in PR1/PR2 must pass without `-u`. Any golden diff is a parity failure.

## File Changes and PR Split

| PR | Files | Est. authored lines |
|---|---|---|
| PR1 | harness + `src/test/pdf-text.ts` (~230), `types.ts` (+25), `registry.ts` (~6), `convencional/{index,estado-modulos,concepto-general,plantilla-base}.ts` (~90), `plantillas/{textos-base,base}.ts` (~110 moved), `resolver.ts` (~4), `informe-service.ts` (~30), `module-completeness.ts` (~45), dispatch tests (~150) | ~690 (goldens excluded) |
| PR2 | `modulos-por-tipo.ts` (~40), `ModuloNoDisponible` (~25), `page.tsx` (~30), `adaptadores-pdf.ts` + `adaptadores/convencional.ts` (~45), `generar-pre-informe.ts` (~8), completeness + UI fallback tests (~120) | ~270 |

If PR1 exceeds 800, ship the harness as standalone PR0.

## Threat Matrix

N/A — no routing, shell, subprocess, VCS/PR automation, executable-file classification, or process-integration boundary.

## Migration / Rollout

No migration required. Each PR reverts independently.

## Open Questions

- [x] Non-package legacy visits: progress becomes 0% — ACCEPTED as the intended fail-safe.

## Addendum: packaged-type selectors (PR2, user decision)

- `src/components/equipo-form-dialog.tsx`: options = `getPackagedEquipmentTypes()` plus the
  equipment's current tipo when editing (mirror of `tiposEquipoDisponibles(actual)` in
  `src/lib/db/types.ts`, which already keeps a retired current value). Add a helper
  `tiposEquipoSeleccionables(actual?)` next to it, unit-tested.
- `src/app/dashboard/plantillas/page.tsx`: type selector from `getPackagedEquipmentTypes()`.
- `src/app/dashboard/equipos/page.tsx`: type chips limited to packaged types, computed with
  `tipoEquipoVisible` so portable CONVENCIONAL keeps its own chip; unfiltered list unchanged.
- Estimated +60 lines to PR2 (~330 total).
