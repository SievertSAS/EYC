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
