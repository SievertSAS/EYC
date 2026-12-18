# Design: periapical-informe (phase 5/5 — FT-LEC-6a PDF + enabling PERIAPICAL)

## Technical Approach

Option (c) from the exploration: a parallel PERIAPICAL PDF module. Nothing in the CONVENCIONAL render body changes, so the
6 CONVENCIONAL goldens stay byte-identical. The only edits to `generar-pre-informe.ts` are one early dispatch block and a
named constant that replaces a literal. The peri adapter and renderer are found through `adaptadores-pdf.ts`
(`ADAPTADORES`), which does not depend on `PACKAGES`. A PDF therefore stays generable after a PR4 revert. Issue #243 is
out of scope: the peri renderer copies the current CONVENCIONAL rule (official mode with pending tests returns `null`).

## Architecture Decisions

| Decision | Choice | Rejected | Rationale |
|---|---|---|---|
| Layout helpers | NEW `src/lib/pdf/lienzo-informe.ts` factory `crearLienzo(...)`: a copy of the closures `nuevaPagina`, `checkPage`, `enTopeDePagina`, `altoParrafo`, `addParagraph` (manual justification + `drawLineDentroDeCaja`), `addSubsectionTitle`, `addSubsectionParagraph`, `renderNoAplicaCompacto`, `dibujarVeredicto`, `drawImagenCard`, `medirAltoTabla`, `addSectionTitle`, TOC (`registrarToc` + TOC page insertion), header, footer (+contacts), PRE-INFORME diagonal, Sievert watermark, page numbering | Extracting the helpers out of `generar-pre-informe.ts` | Extraction would change CONVENCIONAL bytes and is the refactor the proposal excludes. The duplication is accepted and recorded as a follow-up. |
| Assets | Peri renderer imports `getLogoBase64` / `getMarcaAguaBase64` from `generar-pre-informe.ts` (already exported) | Copying them into the lienzo | Keeps one cache and the existing `resetLogoCache` test hooks. The cycle is only dynamic → static, and it is safe because the dispatcher's module has already been evaluated. |
| Dispatch key | `adaptador.formato === "periapical"`, resolved from `equipo.tipo_equipo` through `cargarAdaptadorPdf` | `hasPackage` / `getPackage` | It does not depend on registration, which the rollback requires. |
| Plantilla lookup without registration | NEW `getPackageImplementado(tipo)` in `registry.ts` = `PACKAGES[tipo] ?? IMPLEMENTADOS_SIN_REGISTRO[tipo]` (PERIAPICAL, PERIAPICAL_PORTATIL). Only `plantillas/base.ts` uses it | Wait for PR4 (registration fixes it by accident) | After a rollback the PDF would print generic "radiografía general" texts. Selectors and visit creation keep using `getPackage`. |
| `generarInforme` hook | Document it as unused (the PDF entry point is `generarPreInforme` → adapter) and keep it returning `null`, like `CONVENCIONAL_PACKAGE` | Wiring it to the renderer | The registry graph must never reach jsPDF (header of `adaptadores-pdf.ts`). Nothing calls the hook. |
| PORTATIL | `PERIAPICAL_PORTATIL_PACKAGE = { ...PERIAPICAL_PACKAGE, tipo_equipo, nombre, catalogoSecciones: () => CATALOGO_SECCIONES_PERI_PORTATIL }`; same `plantillaBase` (user decision 4) | Separate texts | Decision 4. `CONFIG_PERI_PORTATIL` is already the same object. |
| Per-visit warn | Optional `EquipmentPackage.pruebasEnTablasPropias?: true`, set on both peri packages. `visita-service.ts:171` skips the warn when it is set | Seeding `grupo_pruebas` for PERIAPICAL | Peri modules read `conv_*` / `peri_*`, never `prueba_resultados`. Zero groups is harmless. CONVENCIONAL behaviour and test `workflow-tier4 #6` stay unchanged. |
| `?? "CONVENCIONAL"` fallbacks | NEW constant `TIPO_INFORME_SIN_EQUIPO = "CONVENCIONAL"` (in `adaptadores-pdf.ts`, documented as "legacy: a visit without an equipo"), used at `publicar-informe.ts:48` and `generar-pre-informe.ts:415`. Same value, so the bytes do not change | Throwing when there is no equipo | That would change CONVENCIONAL behaviour. A peri visit always has an equipo and is dispatched before line 415. |
| Rollout | Manual test on the PR4 Vercel preview + soft-delete SQL | DB flag, env var, second Supabase | User decision 2026-12-18. |

## Data Flow

    caller (pre-informe button | publicarVersionOficial | informes/[id])
       └─> generarPreInforme(visitaId, opts)
             ├─ visita → equipo → cargarAdaptadorPdf(tipo)          [NEW, first statements]
             │    formato "periapical" ──> import("./generar-informe-periapical")
             │        └─ generarInformePeriapical(visitaId, adaptador, opts)
             │             ├─ adaptador.recopilarDatos → DatosPeriapical
             │             │     (shared tables + cargarTablasPeri + calcular*Peri + secciones + evidencias + firmas)
             │             ├─ esFinal && hayPendiente → logger.warn + return null
             │             └─ crearLienzo(doc, autoTable, cabecera) → render → Blob
             └─ (unchanged) CONVENCIONAL / legacy body

Insertion point: the top of `generarPreInforme`, before the `Promise.all` that loads jsPDF/logo (line 393). `opts` is
passed through unchanged. Peri uses `qrDataUrl`, `usuarioGeneradorId` and `plantilla` (falling back to
`obtenerPlantillaVigente(tipo)`) and ignores `conceptoReferencia28`. `esFinal` uses the CONVENCIONAL rule
(`estado_visita ∈ {aprobada, enviada}`). Hash, version and `informe_versiones` stay in `publicarVersionOficial`, which
works on the returned blob. The pending guard computes, over `CATALOGO_SECCIONES_PERI` (or PORTATIL), the effective
concept of each section with `conceptoEfectivo(fila, () => evaluarConceptoPruebaPeri(...))`. `hayPendiente` means an
included section has no concept or is `No_favorable_no_ejecutada`, the same as `generar-pre-informe.ts:1839`. The guard
runs before any drawing.

## Report Content Mapping (FT-LEC-6a)

| Section / table | Source |
|---|---|
| Cover: code, title, No., date, version, equipo (brand/model/serial), installation (company name, NIT, sede, area, address, city), validity "Dos (2) años…" (A41) | `plantilla.codigo` / `tituloInforme`; `informes`; `equipos`; `clientes` / `sedes` / `ubicaciones_rx` (same fields as the CONVENCIONAL cover) |
| CONTENIDO | lienzo TOC |
| INFORMACIÓN DE LA PRÁCTICA (A65–A89) | `clientes`, `sedes`, `contactos`, `visitas`, `ubicaciones_rx`, `equipos`. Mirror the CONVENCIONAL section 1 field sources |
| INTRODUCCIÓN | `parrafosIntroduccion(plantilla)` |
| 3.A heading + 3.A.1–3.A.9 × `SUBSECCIONES_PRUEBA` | `textosDePrueba(plantilla, codigo)` overlaid by `conv_informe_secciones` (`incluida`, `analisis`, `acciones_correctivas`, `metodologia_no_aplica`, `observaciones`, manual `concepto`). `incluida=false` → `renderNoAplicaCompacto` |
| Tabla 1 (H*(10) readings) / Tabla 2 (annual dose) | `mediciones`, `levantamientoSetup`. Use the shared pure calculation behind `evaluarLevantamiento`; if it is not exported, add a pure export without changing results |
| Tablas 3 / 5 (inspection, protection) | `inspeccion`, `elementos` |
| Tabla 4 (operating conditions) | `equipo.parametros_consola`, `raysafeSetup` |
| Tabla 6 (collimation) | `colimacion` |
| Tablas 7–8 / 9–10 / 11–12 | `raysafeMediciones` + `calcularTiempoPeri` / `calcularKvPeri` / `calcularChrPeri` |
| Tablas 13–14 (kerma 3.A.7) | block 3 + `calcularKermaBasePeri`: measured, base, deviation, state. `sin_base` → "becomes the baseline" note; `tecnica_distinta` → `MOTIVO_TECNICA_DISTINTA_3A7` |
| Tablas 15–16 | `calcularRendimientoPeri` (`bloques`, `cvMaxPct`, `linealidadMaxPct`) |
| Tabla 17 | `procesamiento`, `sistema_adquisicion` (No aplica) |
| Gráfica evidence | `conv_evidencias` by `prueba_codigo` / `slot` (`3.A.1/plano_radiometrico`, `3.A.2/equipo_rayos_x`, `3.A.2/elemento_*`), resolved with `imagenDataUrl`-equivalent logic (`descargarEvidencia` + `reducirParaPdf`) in the collector |
| RESUMEN + Tabla 18 | the effective concepts above |
| CONCEPTO | `hayNoFavorable(efectivos)` (same rule as `evaluarConceptoGeneral`), text A989 "…equipo de radiografía intraoral…" |
| ACCIONES CORRECTIVAS | actions of non-conforming sections; otherwise "No se requieren acciones correctivas" (A998) |
| FIRMAS | Director: `configuracion_informe` (name, ID number, title, licence, `director_firma_url`). Visit responsible: the client contact (as in CONVENCIONAL). Generator: `usuarios[usuarioGeneradorId]` + `firma_url`. QR when `opts.qrDataUrl` is set |

Placeholders: template cached values (`XXXXX`, `#DIV/0!`) are never printed. Missing numbers go through `dato()` / "—",
and non-finite values (`NaN`, `Infinity`) print as "—". `MOTIVO_TECNICA_DISTINTA_3A7` lives in
`periapical/informe-secciones.ts`, and `peri-grupo-b-modulo.tsx:463` reuses it.

## Interfaces / Contracts

```ts
// adaptadores-pdf.ts
export interface AdaptadorPdfPeriapical {
  formato: "periapical";
  recopilarDatos(visitaId: string, equipo: Equipo | undefined): Promise<DatosPeriapical>;
}
export type AdaptadorPdf = AdaptadorPdfConvencional | AdaptadorPdfPeriapical;
// ADAPTADORES += PERIAPICAL, PERIAPICAL_PORTATIL: () => import("./adaptadores/periapical")

// datos-periapical.ts (types only)
export interface DatosPeriapical {
  visita; equipo?; informe?; cliente?; sede?; ubicacion?; contactos; responsableVisita?;
  tablas: DatosEvalPeri; catalogo: readonly SeccionInfoCatalogo[];
  secciones: Map<string, PeriInformeSeccion>; evidencias: EvidenciaPdf[];
  configuracionInforme?; responsableGeneracion?;
}
```

## File Changes

| PR | File | Action | Est. |
|---|---|---|---|
| 1 | `src/lib/pdf/adaptadores-pdf.ts` | Modify: union type, two map entries, `TIPO_INFORME_SIN_EQUIPO` | 25 |
| 1 | `src/lib/pdf/datos-periapical.ts` | Create: types | 60 |
| 1 | `src/lib/pdf/adaptadores/periapical.ts` | Create: collector | 170 |
| 1 | `src/lib/pdf/generar-informe-periapical.ts` | Create: stub (guard + `logger.warn` + `null`) | 30 |
| 1 | `src/lib/pdf/generar-pre-informe.ts` | Modify: early dispatch only | 12 |
| 1 | `adaptadores/periapical.test.ts`, `despacho-periapical.test.ts`, `adaptadores-pdf.test.ts` | Create / Modify | 230 |
| 2a | `src/lib/pdf/lienzo-informe.ts` + test | Create | 380 |
| 2a | renderer: cover, contents, información, introducción, resumen, concepto, acciones, firmas, watermark/footer + golden P1 | Modify / Create | 420 |
| 2b | renderer: 3.A.1–3.A.9, Tablas 1–17, evidence + goldens P1 / P2 (portátil) | Modify | 650 |
| 3 | `registry.ts` (`getPackageImplementado`), `plantillas/base.ts` (one line) + tests | Modify | 70 |
| 3 | `publicar-informe.ts:48`, `generar-pre-informe.ts:415` → constant | Modify | 6 |
| 3 | `pre-informe-peri-modulo.tsx`: PDF button + `obtenerPlantillaVigente(tipo)` via `useLiveQuery` (fallback `PERIAPICAL_PACKAGE.plantillaBase()`) + tests | Modify | 220 |
| 3 | `periapical/index.ts` (PORTATIL package, `pruebasEnTablasPropias`, hook comment), `equipos/types.ts`, `visita-service.ts` + tests | Modify | 110 |
| 3 | `informe-secciones.ts` (3.A.7 motive), `peri-grupo-b-modulo.tsx` | Modify | 20 |
| 4 | `registry.ts` PACKAGES += 2; `modulos-por-tipo.ts` `"pre-informe": PreInformePeriModulo` (both tipos) | Modify | 8 |
| 4 | tests listed below | Modify | 70 |
| 4 | `supabase/scripts/limpieza_cliente_prueba_periapical.sql` | Create | 90 |

Totals: PR1 ≈ 530, PR2a ≈ 800, PR2b ≈ 650, PR3 ≈ 430, PR4 ≈ 170 lines.

PR3 PDF button: copy `handleGenerar` / `handleDescargar` from `pre-informe-modulo.tsx:784-817` (dynamic import of
`generarPreInforme`, `usuarioGeneradorId: role?.usuarioId`, `null` → error message, object URL, download). Without
`conceptoReferencia28`. It stays enabled in read-only states, as in CONVENCIONAL.

PR4 test edits:
- `periapical/alcanzables.test.ts`: invert, so `getModules(PERIAPICAL*)` lists grupo-a/b/c and pre-informe.
- `modulos-por-tipo.test.ts:51-61`: pre-informe resolves to `PreInformePeriModulo`; d/e stay absent.
- `pre-informe-peri-modulo.test.tsx:360-367`: invert both cases.
- `periapical/index.test.ts:11,52-55`: registered and `canCreateVisitFor` true.
- `registry.test.ts:70-78`: switch to `"CT"`, and add a PERIAPICAL* hooks test.
- `registry-completitud.test.ts`: no edit (adapter from PR1, component from PR4). Verify it passes.
- Verify `tipos-filtro-equipos.test.ts` and any `tiposEquipoSeleccionables` assertion. After PR4, both tipos show in selectors and on the plantillas page for all users (accepted).

## Testing Strategy (Strict TDD: RED first)

| Layer | What | Approach |
|---|---|---|
| Unit | Collector: soft-deleted rows excluded, section overlay, evidence slots, firmas sources | fake-indexeddb + `seedGraph({ tipoEquipo: "PERIAPICAL" })` |
| Unit | Pending guard: `esFinal` + pending / no-ejecutada → `null`; pre-informe mode renders | estado_visita matrix |
| Isolation | A PERIAPICAL* visit returns the peri renderer's result. The legacy/CONVENCIONAL body never runs (spy: `recopilarDatosConv` and `db.prueba_resultados` not touched). The real PDF text has no "RADIOLOGÍA GENERAL" / "radiografía general" | `vi.mock("./generar-informe-periapical")` sentinel, plus an unmocked text check (PR2) |
| Golden | `periapical-paridad.test.ts`: `pdfTextoOperadores` + `toMatchFileSnapshot("__paridad__/P1.txt")` (fijo) and `P2.txt` (portátil), faked date, SYNTHETIC names/NIT only. Also asserts no `XXXXX`, `#DIV/0!`, `NaN`, `Infinity` | Same harness as `pre-informe-paridad.test.ts`. With `CI=true` a missing golden fails; a golden created locally is reviewed by hand |
| Regression | CONVENCIONAL goldens 6/6 | `CI=true npm run test:run`, unchanged files |
| Unit | Resolver returns FT-LEC-6a for PERIAPICAL* without registration; CONVENCIONAL unchanged | `resolver.test.ts` |
| Unit | Warn skipped for peri, kept for CONVENCIONAL | `visita-service` test |

## Threat Matrix

N/A. The change has no shell, subprocess, VCS/PR automation, executable-file classification or process-integration
boundary. Dispatch is in-process routing by equipment type, covered by the isolation test.

## Migration / Rollout

No migration. PR4 Vercel preview (shared production Supabase): run a manual test with a dedicated synthetic test client,
then clean up in the SQL Editor. The cleanup script `supabase/scripts/limpieza_cliente_prueba_periapical.sql` is:

- one transaction;
- parameterised by the test client id (`\set`-free CTE `objetivo`, the id written once at the top);
- `UPDATE … SET deleted_at = now() WHERE deleted_at IS NULL`, children first, in this order: `conv_*` (levantamiento_setup,
  mediciones, inspeccion_items, elementos_proteccion, raysafe_setup, raysafe_mediciones, informe_secciones, evidencias),
  `peri_colimacion`, `peri_procesamiento`, `informes` / `informe_versiones`, `visitas`, `solicitudes`, `peri_valores_base`
  (by equipo), `equipos`, `ubicaciones_rx`, `sedes`, `contactos`, `clientes`;
- a final `SELECT` with counts.

Never physical `DELETE`. The script checks for a `deleted_at` column on each table before PR4 and skips tables that
lack it. `peri_valores_base`: the 050 trigger allows changes when `auth.uid() IS NULL`, so the SQL Editor (no JWT) can
soft-delete it. The script header notes that it must run in the SQL Editor (or as a coordinator), never from the app as a
technician (42501). Storage PDFs in bucket `informes/` are not covered; the header notes removing them manually.
Merge off-hours after the test passes.

Rollback: revert PR4. Creation is blocked again. Existing visits fall back to default modules, but their PDF stays
generable (adapter map, `getPackageImplementado`).

## Open Questions

- [ ] Each cleanup table actually has `deleted_at` (verify against the migrations in PR4).
- [ ] Offline: the peri chunk is a nested dynamic import. If the service worker has not cached it, the first offline PDF
  fails, as with any uncached chunk. Accept, or warm it on PreInformePeri mount?
- [ ] A published PERIAPICAL plantilla does not apply to PERIAPICAL_PORTATIL (rows are per tipo). The coordinator must
  publish both; accepted for now per decision 4.

## Orchestrator decisions (2026-12-18)

- **No import cycle**: move the asset loaders (`getLogoBase64`, `getMarcaAguaBase64`) from
  `generar-pre-informe.ts` to a new `src/lib/pdf/activos-informe.ts` with re-exports from
  `generar-pre-informe.ts` under the same names (no behavior change; goldens 6/6). The periapical renderer imports
  from `activos-informe.ts`, never from `generar-pre-informe.ts`.
- **Cleanup SQL** verified: migration 058 line 218 lets the baseline trigger pass when `auth.uid() IS NULL` (SQL
  Editor, same pattern as 050), so the script runs without a coordinator login. It must only set `deleted_at`;
  storage PDFs in the `informes` bucket are listed for manual removal.
- **Offline first PDF**: the nested dynamic chunk of the periapical renderer may not be cached offline before first
  use (same class of risk as the existing jsPDF dynamic import) — add to the PR4 manual checklist (generate one
  PERIAPICAL PDF online first) and to the follow-ups.
- **Archive note**: the MODIFIED blocks in the dispatch delta omit unchanged scenarios — merge by hand at archive,
  never replace the whole requirement block.
