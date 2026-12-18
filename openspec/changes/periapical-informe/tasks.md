# Tasks: periapical-informe (phase 5/5 — FT-LEC-6a PDF + enabling PERIAPICAL)

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | PR1 ~530, PR2a ~800, PR2b ~650, PR3 ~430, PR4 ~170 (total ~2,580) |
| 400-line budget risk | High (review_budget_lines is 800; PR1 and PR3 fit it, PR2a sits at the limit, PR4 is small) |
| Chained PRs recommended | Yes |
| Suggested split | PR1 -> PR2a -> PR2b -> PR3 -> PR4 |
| Delivery strategy | ask-on-risk |
| Chain strategy | stacked-to-main |

Decision needed before apply: Yes
Chained PRs recommended: Yes
Chain strategy: stacked-to-main
400-line budget risk: High

Decision needed: the user accepts size exceptions for testable chained PRs. PR2a (~800) is at the 800 limit, so confirm
the split or the exception before PR2a. PR1 also carries the archive commit `ed1e69e` and planning docs, which count
as docs lines. Each PR merges to main in order, and each is based on main after the previous merge.

### Suggested Work Units

| Unit | Goal | Likely PR | Focused test command | Runtime harness | Rollback boundary |
|------|------|-----------|----------------------|-----------------|-------------------|
| 1 | Adapter type, collector, dispatch skeleton, isolation test, `activos-informe.ts` move | PR1 | `CI=true npx vitest run src/lib/pdf/pre-informe-paridad.test.ts src/lib/pdf/despacho-periapical.test.ts src/lib/pdf/adaptadores` | `npm run test:run`; PERIAPICAL stays unregistered | Revert PR1 (dispatch block and new files) |
| 2a | `lienzo-informe.ts` + renderer shell (cover, contents, info, intro, resumen, concepto, acciones, firmas) + golden P1 skeleton | PR2a | `CI=true npx vitest run src/lib/pdf/lienzo-informe.test.ts src/lib/pdf/periapical-paridad.test.ts` | Generate a draft PDF from the fixture in the test | Revert PR2a (stub returns `null` again) |
| 2b | 3.A.1–3.A.9, Tablas 1–17, evidence + goldens P1/P2 | PR2b | `CI=true npx vitest run src/lib/pdf/periapical-paridad.test.ts` | Same golden harness; also a full-text scan | Revert PR2b (back to the 2a shell) |
| 3 | Fixes and UI without registration: PDF button, plantilla lookup, fallbacks constant, 3.A.7 motive, PORTATIL package, warn suppression | PR3 | `npx vitest run src/lib/equipos src/components/modulos src/lib/workflow` | Vitest component test with fake-indexeddb | Revert PR3 (UI button and fixes) |
| 4 | The switch: registration, pre-informe map, tests, cleanup SQL, manual preview checklist | PR4 | `CI=true npm run test:run` | Vercel preview manual checklist (below) | Revert PR4 only; PDFs stay generable |

## Global invariants (apply to EVERY task; checked before each commit)

- G1: `CI=true npx vitest run src/lib/pdf/pre-informe-paridad.test.ts` gives 6/6. Never run it without `CI=true`. Never edit `__paridad__` F1–F6.
- G2: `src/lib/equipos/convencional/caracterizacion.test.ts` gives 79/79 and is unmodified.
- G3: No pre-existing test is modified, except those listed in PR4 (T4.3–T4.7). Report `git diff --numstat` of test files per PR.
- G4: CONVENCIONAL screens untouched. `pre-informe-modulo.tsx` unmodified.
- G5: PERIAPICAL stays UNREGISTERED in PR1–PR3. The `alcanzables` and Q1 guards stay green until PR4.
- G6: A PERIAPICAL* visit never reaches the CONVENCIONAL/legacy PDF flow.
- G7: Synthetic data only in fixtures and goldens (no Director name, cédula or license). No bare `catch {}`. No new env vars. No migrations.
- G8: Coverage thresholds never decrease (`npm run test:coverage` in CI, per-file). Use explicit `waitFor` timeouts for seeding-dependent component waits.
- G9: Before each PR: `npm run test:run`, `npx tsc --noEmit`, `npm run lint`, `npm run format:check`, `npx next build`.

Each task: RED test first, then GREEN, then refactor. Every task lists `Files`, `RED`, `Accept` and `Spec`.

---

## PR1 — Adapter type, collector, dispatch skeleton, isolation (~530 lines)

- [x] T1.0 Ship the phase-4 archive commit `ed1e69e` and the planning docs (`openspec/changes/periapical-informe/`) in this PR. Files: `openspec/**`. Accept: the PR lists them as docs; no `src/` change. Spec: n/a.
- [x] T1.1 Move `getLogoBase64`, `getMarcaAguaBase64` (and `resetLogoCache` hooks) to NEW `src/lib/pdf/activos-informe.ts`. Re-export under the same names from `generar-pre-informe.ts`. RED: `activos-informe.test.ts` (same cache and reset behaviour, imports from the new file), existing tests that import from `generar-pre-informe` stay green. Accept: G1 6/6, no import cycle (`rg` shows no import of `generar-pre-informe` in `activos-informe.ts`). Spec: Early dispatch and isolation (CONVENCIONAL unchanged).
- [x] T1.2 Create `src/lib/pdf/datos-periapical.ts` (types only: `DatosPeriapical`). Files: that file. RED: type-check test via `tsc` usage in T1.3. Accept: `npx tsc --noEmit`. Spec: Data collection.
- [x] T1.3 RED then GREEN: `adaptadores-pdf.ts` union `AdaptadorPdfPeriapical` and `ADAPTADORES` entries for PERIAPICAL and PERIAPICAL_PORTATIL (dynamic import of `./adaptadores/periapical`), plus the `TIPO_INFORME_SIN_EQUIPO` constant (declared only; used in PR3). Files: `src/lib/pdf/adaptadores-pdf.ts`, `adaptadores-pdf.test.ts` (new cases appended, existing assertions untouched). RED: both tipos resolve an adapter with `formato === "periapical"` while `PACKAGES` has neither; CONVENCIONAL resolves unchanged. Spec: Registration-independent resolution; Registry completeness (adapter for every registered tipo).
- [x] T1.4 RED then GREEN: collector `src/lib/pdf/adaptadores/periapical.ts` (`recopilarDatos`: visita, equipo, informe, cliente/sede/ubicación, contactos, responsable, `cargarTablasPeri` + `calcular*Peri`, secciones overlay, evidencias via `descargarEvidencia` + `reducirParaPdf`, `configuracion_informe`, generator `usuarios`). Test file: `adaptadores/periapical.test.ts` with fake-indexeddb + `seedGraph({ tipoEquipo: "PERIAPICAL" })`. RED cases: soft-deleted rows excluded; `incluida=false`, no ejecutada and `metodologia_no_aplica` overlay honored; evidence slots (`3.A.1/plano_radiometrico`, `3.A.2/equipo_rayos_x`, `3.A.2/elemento_*`); firmas sources; PORTATIL uses `CATALOGO_SECCIONES_PERI_PORTATIL`. Accept: tests green, no bare `catch {}` (use `logger`). Spec: Data collection (Section edits honored, Signatures).
- [x] T1.5 GREEN: stub `src/lib/pdf/generar-informe-periapical.ts` exporting `generarInformePeriapical(visitaId, adaptador, opts)`: collects data, applies the `esFinal && hayPendiente` guard (concept via `conceptoEfectivo(fila, () => evaluarConceptoPruebaPeri(...))`; pending means no concept or `No_favorable_no_ejecutada`), `logger.warn` + `null`; otherwise returns `null` (renderer arrives in PR2a). RED: guard matrix test over `estado_visita` (final + pending gives `null`; draft is not blocked by the guard). Spec: Pending tests in final mode (guard only).
- [x] T1.6 RED then GREEN: early dispatch in `generar-pre-informe.ts` (top of `generarPreInforme`, before the `Promise.all` at ~line 393; resolve equipo, `cargarAdaptadorPdf`, `formato === "periapical"` then `import("./generar-informe-periapical")`). Only this block is added. Test `despacho-periapical.test.ts`: `vi.mock("./generar-informe-periapical")` returns a sentinel; PERIAPICAL and PERIAPICAL_PORTATIL return it; spies show `recopilarDatosConv` and `db.prueba_resultados` untouched; CONVENCIONAL visit still reaches the legacy body. Accept: G1 6/6, G2 79/79. Spec: Early dispatch and isolation (Peri visit dispatched, CONVENCIONAL unchanged).
- [x] T1.7 Verify G5: `alcanzables` and Q1 guards green, PERIAPICAL still absent from `PACKAGES`. Run G9. Spec: Registry completeness.

Commit plan (work-unit-commits, conventional): `refactor(pdf): mover cargadores de activos a activos-informe` (T1.1); `feat(pdf): adaptador PERIAPICAL y recopilador de datos` (T1.2–T1.4); `feat(pdf): despacho temprano de PERIAPICAL con prueba de aislamiento` (T1.5–T1.6); `docs(sdd): archivar periapical-captura y planear periapical-informe` (T1.0).

## PR2a — Lienzo + renderer shell (~800 lines; at the limit)

- [x] T2a.1 RED then GREEN: NEW `src/lib/pdf/lienzo-informe.ts` with factory `crearLienzo(doc, autoTable, cabecera)`: closures `nuevaPagina`, `checkPage`, `enTopeDePagina`, `altoParrafo`, `addParagraph` (justification with `drawLineDentroDeCaja`), `addSubsectionTitle`, `addSubsectionParagraph`, `renderNoAplicaCompacto`, `dibujarVeredicto`, `drawImagenCard`, `medirAltoTabla`, `addSectionTitle`, TOC (`registrarToc` + TOC page insertion), header, footer with contacts, PRE-INFORME diagonal, watermark, page numbering. Assets imported from `activos-informe.ts`. Test `lienzo-informe.test.ts`: page break, TOC entries, watermark in draft only, numbering, `NaN`/`Infinity` printed as "—". Accept: `generar-pre-informe.ts` untouched (G1). Spec: Report structure.
- [x] T2a.2 RED (golden P1 skeleton text via `pdfTextoOperadores` + `toMatchFileSnapshot("__paridad__/P1.txt")`, fixed fake date, SYNTHETIC names and NIT only; test file `periapical-paridad.test.ts`) then GREEN renderer shell in `generar-informe-periapical.ts`: cover (code, title, No., date, version, equipo, installation, validity A41), CONTENIDO, INFORMACIÓN DE LA PRÁCTICA (A65–A89), INTRODUCCIÓN (`parrafosIntroduccion`), RESUMEN + Tabla 18, CONCEPTO general "equipo de radiografía intraoral" (A989), ACCIONES CORRECTIVAS (A998), FIRMAS (Director from `configuracion_informe`, visit responsible, generator + `firma_url`, QR when `qrDataUrl`). Accept: golden has no `XXXXX`, `#DIV/0!`, `NaN`, `Infinity`, "radiografía general" or "RADIOLOGÍA GENERAL"; `CI=true` fails when a golden is missing; local goldens reviewed by hand. Spec: Report structure; No template placeholders; Synthetic data and peri golden; Early dispatch (No legacy text).
- [x] T2a.3 RED then GREEN: pending guard completes with rendering: final + pending gives `null`; draft + pending renders with pending marking. Spec: Pending tests in final mode (both scenarios).
- [x] T2a.4 Run G1, G2, G9 and `npm run test:coverage` for the new files. Update the isolation test (T1.6) with an unmocked text check.

Commit plan: `feat(pdf): lienzo de layout para informe periapical` (T2a.1); `feat(pdf): carcasa del informe periapical con golden P1` (T2a.2–T2a.4).

## PR2b — Test sections 3.A.1–3.A.9, Tablas 1–17, evidence + equipment block (DONE; size exception)

- [x] T2b.1 RED then GREEN: 3.A heading and 3.A.1–3.A.9 over `SUBSECCIONES_PRUEBA` (Objetivo, Instrumentación, Metodología, Resultados, Análisis, Criterio, Evidencia, Concepto, Acciones), `textosDePrueba` overlaid by `conv_informe_secciones`; `incluida=false` uses `renderNoAplicaCompacto`. Files: `generar-informe-periapical.ts` (may split into `informe-periapical/*.ts` helpers). Spec: Report structure (Full report); Data collection (Section edits honored).
- [x] T2b.2 RED then GREEN: Tablas 1–2 (shared pure calculation behind `evaluarLevantamiento`; export it purely if needed, results unchanged, G2 79/79), 3 and 5 (inspección, protección), 4 (`parametros_consola`, `raysafeSetup`), 6 (colimación). Spec: Report structure (Tablas 1–18 present).
- [x] T2b.3 RED then GREEN: Tablas 7–8, 9–10, 11–12 (`calcularTiempoPeri`, `calcularKvPeri`, `calcularChrPeri`), 13–14 (kerma 3.A.7 via `calcularKermaBasePeri`; `sin_base` shows "becomes the baseline" note; `tecnica_distinta` shows a placeholder motive until PR3), 15–16 (`calcularRendimientoPeri`), 17 (procesamiento, "No aplica" acquisition). Spec: Report structure.
- [x] T2b.4 RED then GREEN: evidence images by `prueba_codigo`/`slot` (Gráfica evidence) with `drawImagenCard`. Spec: Report structure.
- [x] T2b.5 Golden P1 (fixed) updated and NEW P2 (PORTATIL). RED: P2 text equals P1 text except the tipo-specific fields; scans for placeholders and non-finite values. Never edit `__paridad__` F1–F6. Spec: Texts per tipo; No template placeholders; Synthetic data and peri golden.
- [x] T2b.6 Remove the stub `return null` path for non-guarded cases; run G1, G2, G9, `npm run test:coverage`.

Commit plan: `feat(pdf): secciones 3.A.1-3.A.9 del informe periapical` (T2b.1); `feat(pdf): tablas 1-17 del informe periapical` (T2b.2–T2b.3); `feat(pdf): evidencias y goldens P1/P2 del informe periapical` (T2b.4–T2b.6).

## PR3 — Fixes, UI and package objects, still unregistered (~430 lines)

- [x] T3.1 RED then GREEN: `getPackageImplementado(tipo)` in `src/lib/equipos/registry.ts` (`PACKAGES[tipo] ?? IMPLEMENTADOS_SIN_REGISTRO[tipo]`, PERIAPICAL and PORTATIL), used only by `plantillas/base.ts` (one line). Selectors and visit creation keep `getPackage`. RED in `resolver.test.ts`: FT-LEC-6a resolved for PERIAPICAL* without registration; CONVENCIONAL unchanged. Spec: Registration-independent resolution; Plantilla resolution.
- [x] T3.2 RED then GREEN: use `TIPO_INFORME_SIN_EQUIPO` at `publicar-informe.ts:48` and `generar-pre-informe.ts:415` (same value). RED: a PERIAPICAL publish uses its tipo; CONVENCIONAL output unchanged (G1 6/6). Spec: Explicit tipo, no CONVENCIONAL fallback.
- [x] T3.3 RED then GREEN: `PERIAPICAL_PORTATIL_PACKAGE` object in `src/lib/equipos/periapical/index.ts` (`{ ...PERIAPICAL_PACKAGE, tipo_equipo, nombre, catalogoSecciones }`, same `plantillaBase`); document the `generarInforme` hook as unused (returns `null`, like CONVENCIONAL). RED: catalog and plantilla text parity. Still NOT in `PACKAGES`. Spec: PERIAPICAL_PORTATIL package object.
- [x] T3.4 RED then GREEN: optional `EquipmentPackage.pruebasEnTablasPropias?: true` in `equipos/types.ts`, set on both peri packages; `visita-service.ts:171` skips the warn when set. RED: no warn for peri, warn kept for CONVENCIONAL (`workflow-tier4 #6` unmodified). Spec: Missing grupo_pruebas handled.
- [x] T3.5 RED then GREEN: `MOTIVO_TECNICA_DISTINTA_3A7` in `periapical/informe-secciones.ts`; reuse in `peri-grupo-b-modulo.tsx:463` and in the PDF Tablas 13–14. RED: motive visible in the module and in the PDF text for `tecnica_distinta`. Spec: 3.A.7 motive for tecnica_distinta.
- [x] T3.6 RED then GREEN: `pre-informe-peri-modulo.tsx` PDF button (copy `handleGenerar`/`handleDescargar` from `pre-informe-modulo.tsx:784-817`; `usuarioGeneradorId: role?.usuarioId`; `null` shows an error message; object URL download; no `conceptoReferencia28`; enabled in read-only states) and plantilla via `obtenerPlantillaVigente(tipo)` with `useLiveQuery`, fallback `PERIAPICAL_PACKAGE.plantillaBase()`. RED: click calls the peri path and not the CONVENCIONAL flow; fallback when no published plantilla; seeding tolerance still passes; explicit `waitFor` timeouts. Note: the existing test at `pre-informe-peri-modulo.test.tsx:360-367` (no PDF button) is NOT edited in PR3 if it still passes; if it asserts "no button", defer the inversion to PR4 and keep the button behind the unregistered state only if needed (record the decision). Spec: Pre-informe editor with PDF (PDF button, Plantilla resolution, Seeding tolerance).
- [x] T3.7 Verify no baseline-reset control is introduced (diff review). Spec: Deferred items remain deferred. Run G1, G2, G5, G9.

Commit plan: `feat(equipos): getPackageImplementado y paquete PERIAPICAL_PORTATIL` (T3.1, T3.3); `fix(pdf): tipo explicito en lugar del fallback CONVENCIONAL` (T3.2); `fix(workflow): omitir aviso de grupo_pruebas en paquetes periapicales` (T3.4); `feat(periapical): motivo 3.A.7 y boton PDF del pre-informe` (T3.5–T3.6).

## PR4 — The switch (~170 lines)

- [x] T4.1 RED then GREEN: add PERIAPICAL and PERIAPICAL_PORTATIL to `PACKAGES` in `src/lib/equipos/registry.ts`. Spec: PERIAPICAL registered (Creation allowed, Selectors).
- [x] T4.2 RED then GREEN: `"pre-informe": PreInformePeriModulo` for both tipos in `src/lib/equipos/modulos-por-tipo.ts`. Spec: pre-informe wiring; After registration.
- [x] T4.3 Edit test `periapical/alcanzables.test.ts`: invert, so `getModules(PERIAPICAL*)` lists grupo-a/b/c and pre-informe.
- [x] T4.4 Edit test `modulos-por-tipo.test.ts:51-61`: pre-informe resolves to `PreInformePeriModulo`; d/e stay absent.
- [x] T4.5 Edit test `pre-informe-peri-modulo.test.tsx:360-367`: invert both cases.
- [x] T4.6 Edit test `periapical/index.test.ts:11,52-55`: registered and `canCreateVisitFor` true.
- [x] T4.7 Edit test `registry.test.ts:70-78`: switch the unregistered example to `"CT"`; add a PERIAPICAL* hooks test.
- [x] T4.8 Verify without edits: `registry-completitud.test.ts` passes (adapter from PR1, component from PR4); `tipos-filtro-equipos.test.ts` and every `tiposEquipoSeleccionables` assertion (both tipos now show in selectors and on the plantillas page for all users, accepted). Any other failing pre-existing test: stop and report instead of editing.
- [x] T4.9 Create `supabase/scripts/limpieza_cliente_prueba_periapical.sql`: one transaction, test client id written once at the top (CTE `objetivo`), only `UPDATE ... SET deleted_at = now() WHERE deleted_at IS NULL` (never `DELETE`), children first: `conv_levantamiento_setup`, `conv_mediciones`, `conv_inspeccion_items`, `conv_elementos_proteccion`, `conv_raysafe_setup`, `conv_raysafe_mediciones`, `conv_informe_secciones`, `conv_evidencias`, `peri_colimacion`, `peri_procesamiento`, `informes`/`informe_versiones`, `visitas`, `solicitudes`, `peri_valores_base`, `equipos`, `ubicaciones_rx`, `sedes`, `contactos`, `clientes`; final `SELECT` with counts. Verify each table has `deleted_at` against the migrations (open question) and skip tables that lack it. Header: run in the SQL Editor (migration 058 line 218 lets the baseline trigger pass when `auth.uid() IS NULL`; as a technician in the app it fails 42501); storage PDFs in bucket `informes/` are removed manually; no production data in the PR. Spec: Switch rollout cleanup.
- [x] T4.10 Rollback notes in the PR body: revert PR4 only; creation is blocked again; existing visits fall back to default modules; their PDF stays generable (adapter map + `getPackageImplementado`). Record the follow-ups: issue #243, baseline-reset UI, helper duplication in `lienzo-informe.ts`, offline chunk warm-up, plantilla must be published for both tipos.
- [x] T4.11 Run G1, G2, G9 and `npm run test:coverage`. Report `git diff --numstat` for the test files edited (only T4.3–T4.7).
- [ ] T4.12 Archive note for later: merge the MODIFIED blocks in the dispatch delta by hand at archive (they omit unchanged scenarios); never replace the whole requirement block.

Commit plan: `feat(equipos): registrar PERIAPICAL y PERIAPICAL_PORTATIL` (T4.1–T4.2, T4.3–T4.8 tests in the same commit); `chore(supabase): script de limpieza del cliente de prueba periapical` (T4.9).

### PR4 manual checklist (user, on the Vercel preview; shared production Supabase)

1. Create a dedicated synthetic test client (name clearly marked as test). Create the equipo, a PERIAPICAL visit and a PERIAPICAL_PORTATIL visit.
2. Capture grupo A/B/C, edit the pre-informe, and generate ONE PERIAPICAL PDF ONLINE first (caches the nested chunk). Review: no "radiografía general", no placeholders, and the 3.A.7 motive when applicable.
3. Offline flow: go offline and generate a PDF, then edit and reconnect. Check that sync completes and no data is lost.
4. As a non-coordinator, confirm the baseline write fails with 42501 (expected).
5. Send to review, approve and publish; check the official PDF, the version and that final mode with pending tests gives no PDF (expected).
6. CONVENCIONAL regression: generate a PDF for a CONVENCIONAL visit and confirm that nothing changed.
7. Cleanup: run the SQL in the SQL Editor (`deleted_at` only), check the final counts, and remove the test PDFs in the `informes/` bucket manually.
8. Merge off-hours, only after steps 1–7 pass.

## Review Workload Forecast per PR

| PR | Lines | 800 risk | Decision needed before apply |
|----|-------|----------|------------------------------|
| PR1 | ~530 (+ docs) | Low | No (confirm that the archive commit and planning docs ship here) |
| PR2a | ~800 | High (at the limit) | Yes: accept the size exception or move `lienzo-informe.ts` tests to PR2b |
| PR2b | ~650 | Medium (golden text files inflate lines) | No |
| PR3 | ~430 | Low | Yes, one point: T3.6 vs the existing `pre-informe-peri-modulo.test.tsx:360-367` assertion |
| PR4 | ~170 | Low | Yes: the user runs the manual checklist and chooses the off-hours merge |

## Orchestrator decisions (2026-12-18)

- PR2a ships complete with a size exception (user policy for chained, testable PRs).
- PR3 / T3.6: invert the phase-4 assertion in `pre-informe-peri-modulo.test.tsx` ("no PDF button") in PR3 — the
  periapical-capture delta MODIFIES that requirement and the editor stays unwired until PR4, so the button is not
  user-visible. The "only PR4 edits pre-existing tests" invariant gets this single, spec-driven exception.
- PR2a review (orchestrator): concepto general aligned with the CONVENCIONAL PDF (#120): "no ejecutada" → PENDIENTE,
  never NO FAVORABLE (`conceptoGeneralInforme`, commit 3a8b857). The pending notice distinguishes missing data from
  not-executed tests.
- PR2b MUST also render the equipment identification block of FT-LEC-6a (CE_NIT A98–A142: generador, tubos,
  colimador / sistema de adquisición, condiciones ambientales, otras identificaciones) — unscheduled gap found in
  PR2a; the collector must load `tubos` (and the other equipment tables) for it.
