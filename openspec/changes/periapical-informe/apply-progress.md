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
