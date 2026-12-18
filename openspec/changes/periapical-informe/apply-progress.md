# Apply progress: periapical-informe

## PR1 — Adapter type, collector, dispatch skeleton, isolation (DONE, local commits, not pushed)

- T1.0 planning/archive docs ship in this PR (already committed: ed1e69e, d9c36d1). No `src/` change.
- T1.1 `activos-informe.ts` (+ `activos-informe.test.ts`); `generar-pre-informe.ts` re-exports the same names.
- T1.2 `datos-periapical.ts` (types only, plus `EvidenciaPdf`).
- T1.3 `AdaptadorPdfPeriapical` + `ADAPTADORES` entries + `TIPO_INFORME_SIN_EQUIPO` (declared, unused).
  New cases live in `adaptadores-pdf-periapical.test.ts` (new file) so `adaptadores-pdf.test.ts` stays byte-identical.
- T1.4 collector `adaptadores/periapical.ts` (+ test).
- T1.5 `generar-informe-periapical.ts` stub (guard `esFinal && hayPendiente`, then `null`) (+ test).
- T1.6 early dispatch block in `generarPreInforme` + `despacho-periapical.test.ts` (mutation-checked: disabling the
  dispatch fails 3 tests).
- T1.7 G5 verified: PERIAPICAL absent from `PACKAGES`, `alcanzables` and Q1 guards green.

### Deviations / notes
- `AdaptadorPdfPeriapical.recopilarDatos` and the collector take an optional 3rd arg `{ usuarioGeneradorId }` so the
  collector can load the generator user (design interface had 2 args; compatible).
- `cargarAdaptadorPdf` gained an overload (`"CONVENCIONAL"` -> `AdaptadorPdfConvencional`) so the pre-existing
  `adaptadores-pdf.test.ts` still type-checks unmodified after the union widened.
- Fake-indexeddb does not round-trip `Blob` instances (`blob_local` becomes a plain object), so collector tests resolve
  evidence via `url_storage` (mocked `descargarEvidencia`); the `blob_local` branch mirrors CONVENCIONAL `cargarImagen`.
- Collector throws if the visita does not exist (dispatch only reaches it for existing visitas).

## PR2a — Lienzo + renderer shell (DONE, local commits, not pushed; size:exception accepted)

- T2a.1 `lienzo-informe.ts` (`crearLienzo(doc, autoTable, cabecera, nuevoDocumento)`) + `lienzo-informe.test.ts` (22 tests).
- T2a.2 renderer shell in `generar-informe-periapical.ts` (cover, CONTENIDO, INFORMACION DE LA PRACTICA, INTRODUCCION,
  RESUMEN + Tabla 18, CONCEPTO, ACCIONES CORRECTIVAS, FIRMAS) + golden `__paridad__/P1.txt` (`periapical-paridad.test.ts`).
- T2a.3 pending guard completed: final + pending -> `null`; draft + pending renders with PENDIENTE marking
  (mutation-checked: removing the `esFinal &&` condition fails 7 tests; disabling the guard fails 5).
- T2a.4 G1 6/6 (twice), G2 79/79, tsc, eslint (0 errors), prettier, `npx next build`, `test:coverage` x3 green.
  PR1 isolation test extended with an unmocked text check (`despacho-periapical.test.ts`, additions only).

### Deviations / notes
- `crearLienzo` takes a 4th parameter `nuevoDocumento: () => jsPDF` (jsPDF instances have no usable `constructor`, and
  the lienzo must not import jsPDF); only `medirAltoTabla` uses it.
- The lienzo skips the CONTENIDO page when no TOC entry was registered (CONVENCIONAL always inserts one).
- Tests inject the FT-LEC-6a plantilla (`src/test/plantilla-peri.ts`) through `opts.plantilla`: while PERIAPICAL is
  unregistered, `obtenerPlantillaVigente` returns the generic "radiografia general" texts (fixed by PR3 T3.1).
- Template order followed: cover, CONTENIDO, INFORMACION DE LA PRACTICA, INTRODUCCION, (3.A in PR2b), RESUMEN, CONCEPTO,
  ACCIONES CORRECTIVAS, FIRMAS. FIRMAS is not a CONTENIDO entry (not listed in the template CE_NIT A43-A59).
- Concepto general: NO FAVORABLE if any No_conforme / No_favorable_no_ejecutada (rule of `evaluarConceptoGeneral`);
  else PENDIENTE if any section lacks a verdict; else FAVORABLE. Differs from CONVENCIONAL, where "no ejecutada" counts
  as PENDIENTE (design: same rule as the peri hook).
- GAP: the equipment identification tables (template A98-A142: generator, tube, collimator/acquisition, environment,
  other identifications) are NOT scheduled in any PR2a/PR2b task. Datos Generales + Datos de la Instalacion (A65-A96)
  are rendered. Decide whether to add them to PR2b.
- PR1 test `generar-informe-periapical.test.ts` now stubs `fetch` (the generator renders, so it loads the logo).

## PR2b — Test sections 3.A.1-3.A.9, Tablas 1-17, evidence, equipment block (DONE, local commits, not pushed; size exception)

Commits: f924ac7 (collector: tubos, identificaciones, sala), b5e4b1c (tablas + textos), 898a3b5 (renderer, evidencias, goldens P1/P2).

- Orchestrator addition: equipment identification block (CE_NIT A98-A142) rendered inside INFORMACION DE LA PRACTICA
  (`informe-periapical/equipo.ts`): generador, tubo(s) (numbered when >1; one all-"No reporta" table when none),
  colimador / sistema de adquisicion, condiciones ambientales, otras identificaciones (or "No se reportan..."). The
  collector now loads `tubos`, `equipo_identificaciones` (ordered, photo resolved to data URL) and `sala_dimensiones`
  (mirrors CONVENCIONAL `recopilarDatos`; read-only reference, CONVENCIONAL untouched).
- T2b.1 `informe-periapical/secciones.ts`: 3.A heading + 3.A.n.1-9 over `SUBSECCIONES_PRUEBA`; `incluida=false` ->
  Metodologia with `metodologia_no_aplica` (or catalog default) + `renderNoAplicaCompacto`; "no ejecutada" keeps the
  full format; `observaciones` replaces the Analisis; `acciones_correctivas` replaces the catalog actions.
- T2b.2-T2b.3 `informe-periapical/tablas.ts` (pure row builders, unit-tested without a PDF). Data source per table:
  T1 `conv_mediciones` (tasa mSv/h) | T2 `conv_mediciones` persisted dosis_anual/T/tipo_area/concepto + `levantamientoSetup`
  (carga de trabajo) | T3 `conv_inspeccion_items` seccion=equipo vs `ITEMS_INSPECCION_EQUIPO_PERI` | T4
  `conv_inspeccion_items` seccion=condiciones_operacion vs `ITEMS_CONDICIONES_OPERACION_PERI` | T5
  `conv_elementos_proteccion` | T6 `peri_colimacion` | T7/T9 raw RaySafe principal shots | T8 `calcularTiempoPeri` | T10
  `calcularKvPeri` | T11 raw shots with chr | T12 `calcularChrPeri` | T13 bloque 3 shots at the clinical kV | T14
  `calcularKermaBasePeri` (+ `peri_valores_base`) | T15 `disparosRendimientoPeri` | T16 `calcularRendimientoPeri` +
  `linealidadConsecutiva` | T17 `peri_procesamiento` / `sistema_adquisicion` | T18 (PR2a) effective concepts.
- T2b.4 evidences by `prueba_codigo`/`slot` via `drawImagenCard` (3.A.1 plano, 3.A.2 equipo + elemento_<id>).
- T2b.5 goldens: P1 regenerated (local, reviewed), P2 NEW (portatil); a third test asserts P2 == P1 except the cover
  tipo line and "Foco grueso" (No aplica). Shared synthetic fixture: `src/test/peri-sintetica.ts` (all nine tests
  complete: 3.A.1 NO FAVORABLE, 3.A.9 no ejecutada).
- T2b.6 the only `return null` left is the final+pending guard (the stub path was removed in PR2a).

### Deviations / notes
- Tabla 4 follows the TEMPLATE (CE_NIT A379: "Condiciones de operacion del equipo" checklist, 12 items), not the
  design table row ("parametros_consola, raysafeSetup"); `parametros_consola` is honored by Tabla 8/10 through
  `calcularTiempoPeri` (exactitud "—" when the console shows no time).
- `evaluacion.ts` (periapical) got ADDITIVE exports only: `kvClinico`, `masNominal`, `disparosRendimientoPeri` (the
  latter extracted from `calcularRendimientoPeri`, same filter). `pruebas/levantamiento.ts` untouched (Tabla 1-2 read
  the persisted per-point values; carga de trabajo uses `cargaTrabajoEstimada`). G2 79/79.
- 3.A.7 `tecnica_distinta` shows `MOTIVO_TECNICA_DISTINTA_PROVISIONAL` (tablas.ts); PR3 T3.5 replaces it with the
  shared constant. `sin_base` shows the "queda como linea base" note with the candidate value.
- Tests extended (not on main): `adaptadores/periapical.test.ts` (PR1) +1 test; `periapical-paridad.test.ts` (PR2a)
  fixture moved to `src/test/peri-sintetica.ts`, P1 assertions kept (+ 3.A heading in the order check), P2 added.
- Tables with no data print one "Sin datos registrados." row (the 17 tables always appear); empty cells print "—"
  (the golden text extraction drops the em dash, so those cells show as `()` in the goldens).
- Evidence images use the shared `drawImagenCard` (fixed 58x44 card, as CONVENCIONAL "otras identificaciones").
- Photos of generador/tubo/colimador are drawn as a card under their table (not side by side as in CONVENCIONAL).

## PR3 — Fixes, UI and package objects, still unregistered (T3.1–T3.7, all done)

- T3.1 `getPackageImplementado` (registry.ts: `PACKAGES[t] ?? IMPLEMENTADOS_SIN_REGISTRO[t]`); `plantillas/base.ts` uses
  `getPackage(t) ?? getPackageImplementado(t)` so the existing `base.test.ts` mock of `getPackage` keeps working.
  `PACKAGES`, `getPackage`, `hasPackage`, `canCreateVisitFor`, selectors untouched. Test: `plantillas/resolver-peri.test.ts`.
  The PDF tests still inject `src/test/plantilla-peri.ts` (optional switch not done; P1/P2 byte-identical).
- T3.2 `TIPO_INFORME_SIN_EQUIPO` at `publicar-informe.ts` and `generar-pre-informe.ts` (same value). Test:
  `workflow/publicar-informe-tipo.test.ts` (mocks the constant).
- T3.3 `PERIAPICAL_PORTATIL_PACKAGE` (not registered). Test: `equipos/periapical/portatil.test.ts`.
- T3.4 `EquipmentPackage.pruebasEnTablasPropias?: true` on both packages; `visita-service` skips the warn when set.
  Test: `workflow/visita-service-peri.test.ts` (mock simulates the registration; PACKAGES untouched).
- T3.5 `MOTIVO_TECNICA_DISTINTA_3A7` (informe-secciones.ts, same text as the former provisional constant, so P1/P2 are
  unchanged); used by Tabla 14 note and `peri-grupo-b-modulo.tsx`. Test: `peri-grupo-b-motivo.test.tsx`.
- T3.6 PDF button in `PreInformePeriModulo` (generate/download, `role?.usuarioId`, `null` -> alert message, errors via
  logger, enabled in read-only states, plantilla via `obtenerPlantillaVigente` with `PERIAPICAL_PACKAGE.plantillaBase()`
  fallback). The "sin PDF" describe in `pre-informe-peri-modulo.test.tsx` (button assertion AND the source-import guard,
  which also forbade `generar-pre-informe`/`obtenerPlantillaVigente`) was inverted into "con PDF" (63+/8-). Editor stays unwired.
- T3.7 No baseline-reset control introduced (diff review).


## PR4 — switch (completed by the orchestrator after the apply agent stalled)

Commits: a38cea5 (registration + `pre-informe` map entry + guard tests), b71e4f5 (cleanup SQL), 9c35715 (cleanup SQL
hardening by the orchestrator: client name must contain PRUEBA; dry-run by default ending in ROLLBACK; single final
result with row counts per table and Storage paths, because the SQL Editor shows only the last result).

Pre-existing tests edited (visibility guards only): alcanzables.test.ts, modulos-por-tipo.test.ts,
pre-informe-peri-modulo.test.tsx, periapical/index.test.ts, registry.test.ts (T4.3–T4.7) plus
plantillas/page.test.tsx and equipo-form-dialog.test.tsx, whose only change is the type selectors now listing
Periapical / Periapical Portátil (the intended effect). registry-completitud passes unedited.

Checks: coverage ×3 green (2094), F1–F6 6/6 (CI), P1/P2 unchanged, characterization 79/79, tsc, lint 0 errors,
format, next build.

### Rollback

- Revert ONLY this PR (#PR4). That restores the PR3 state: PERIAPICAL* out of `PACKAGES`, visit creation blocked
  again, selectors back to Convencional only, and `getPackageImplementado` back to resolving the FT-LEC-6a texts
  without registration.
- PERIAPICAL visits already created stay in the database. Their visit page falls back to the default modules
  (cannot progress), but their PDF stays generable: the dispatch resolves the periapical adapter from the adapter
  map, independent of registration.
- Test data from the manual check: `supabase/scripts/limpieza_cliente_prueba_periapical.sql` (soft delete only).
