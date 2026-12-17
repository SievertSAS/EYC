# Design: PERIAPICAL catalog, evaluators and shared test-kind modules (phase 3 of 5)

## Technical Approach

Option (a): pure per-test-kind modules in `src/lib/equipos/pruebas/` take **numbers, structural rows and a
config object**. They never import packages, Dexie, React or `@/lib/db`. CONVENCIONAL keeps every exported
symbol of `evaluacion.ts` (same name, signature and values) as thin wrappers that bind its config. PERIAPICAL
builds its 9 evaluators from the same kinds with its own config. Behavior is frozen by characterization tests
merged **before** any rewiring (PR0). PERIAPICAL stays out of `PACKAGES`. Tests call hooks on
`PERIAPICAL_PACKAGE` directly.

Note: the real hook is `estadoPruebasPorModulo` (`types.ts:55`). `getEstadoPruebasPorGrupo` is the CONVENCIONAL
helper behind it. The dispatch spec text is stale on this point.

## Architecture Decisions

| Decision | Choice | Rejected | Rationale |
|---|---|---|---|
| Kind input types | Structural interfaces in `pruebas/tipos.ts` (`DisparoRaysafe`, `PuntoLevantamiento`, `SeccionConcepto`) | Import `Conv*` types | `Conv*` types live in a package. Structural typing lets `ConvRaysafeMedicion` satisfy the interface with no casts |
| Kind granularity | Primitives + per-kind `calcular*` with config; package composes | One generic `evaluar(codigo)` | Each package keeps its own codigo map. Core never branches on codigo |
| CONV API | Wrappers/re-exports in `evaluacion.ts`; constants move to `convencional/config-pruebas.ts` and are re-exported (same object identity) | Change importers | 7 runtime importers and 2 test importers stay untouched |
| Kerma unit conversion | Move `unidades-raysafe.ts` → `pruebas/raysafe/unidades.ts`; the CONV file becomes `export *` | PERI imports CONV | PERI reads `conv_raysafe_setup.unidad_kerma` and needs the converter. Closed modules |
| W estándar helper | Move `calcularWUsado` → `pruebas/levantamiento.ts`; `carga-trabajo.ts` re-exports | Duplicate | Same reason |
| Shared catalog shapes | `SeccionInfoCatalogo`, `ManualPrueba` → `src/lib/equipos/catalogo-types.ts` (core); the CONV files re-export the types | Keep them in CONV | The hook type and PERI need them without importing CONV |
| 3.A.1 | Roll up the persisted per-point `concepto` exactly like CONVENCIONAL 2.1 (`evaluar21`, shared rollup) | Recompute the dose per point in the evaluator with PERI config | Orchestrator decision (2026-12-16): the report must show the same concepto the technician saw on screen; recomputing with a different W would make screen and report disagree. The real risk (capture UI computing with the wrong config) is handled at the source: phase 4 MUST compute each point's dose/concepto with the shared `levantamiento` function and the PERIAPICAL config (W estándar 4), with a test asserting it |
| 3.A.7 technique check | Kind returns codes (`sin_base`, `tecnica_distinta`, …). Motive text comes from the PERI catalog | Strings inside evaluators | Rule: no ad hoc strings in evaluators |
| PERI concepto general | Iterate the PERI catalog (row `incluida` ?? true) | Iterate rows only (CONV style) | A test that was never opened in the pre-informe still counts. Same `hayNoFavorable` kind |
| Leave untouched | CONV 2.3, 2.8–2.21, no-aplica rules, `cargarTablasConv`, UI 2.1 dose | Migrate everything | Scope and risk. No PERI consumer |
| PR count | 6 slices (PR0 split out, PR3 split) | Proposal's 4 | PR2 and PR3 estimates exceed 800 lines otherwise |

## Interfaces / Contracts (`src/lib/equipos/pruebas/`)

```ts
// tipos.ts
export type Concepto = "Conforme" | "No_conforme" | "No_aplica" | "No_favorable_no_ejecutada";
export type Veredicto = Concepto | undefined;                      // undefined = pending
export interface DisparoRaysafe { tipo_medicion: string; grupo_numero?: number; toma_numero: number;
  kv_nominal?: number; ma_nominal?: number; tiempo_nominal_s?: number; mas_nominal?: number;
  kv_medido?: number; tiempo_medido_s?: number; dosis_medida_mgy?: number; chr_medido_mmal?: number }
export interface SeccionConcepto { incluida: boolean; concepto?: Concepto | null; prueba_codigo: string }
export interface EstadoGrupo { total: number; pendientes: number }
// estadistica.ts — promedio, desviacion, cvPct, desvNominal (moved verbatim)
// concepto.ts
conceptoEfectivo(s: SeccionConcepto, evaluar: (() => Veredicto) | undefined): Veredicto // !incluida→No_aplica; override; !evaluar→undefined
hayNoFavorable(efectivos: Iterable<Veredicto>): boolean
estadoPorGrupo(cat: readonly {codigo: string; grupo: string}[],
  r: { incluida(c: string): boolean; tieneCriterio(c: string): boolean; evaluar(c: string): Veredicto }): Record<string, EstadoGrupo>
// levantamiento.ts
interface ConfigLevantamiento { limiteControlada: number; limiteSupervisada: number; wEstandar: number; semanasDefecto: number }
cargaTrabajoEstimada(nrSemana: number, masMax: number): number                  // nr*mas/60
calcularWUsado(wEst: number, wStd: number, modo?: "estimada"|"tipica"): number  // moved
dosisAnualMsv(p: {tasaUsvH; t; u; w; semanas; corrienteMa}): number | undefined   // same op order as grupo-a-modulo.tsx:633
conceptoPunto(dosis: number | undefined, area: string | undefined, cfg): "Conforme"|"No_conforme"|undefined
evaluarLevantamiento(puntos: readonly {concepto?: string}[]): Veredicto          // == evaluar21
// inspeccion.ts
evaluarInspeccion(items: readonly {concepto?}[], elementos: readonly {concepto?}[]): Veredicto  // == evaluar22
// raysafe/disparos.ts
principales(d: readonly DisparoRaysafe[], grupos: ReadonlySet<number> | null): DisparoRaysafe[]
agrupar(d, clave: (x) => number[] | undefined): {clave: number[]; disparos: DisparoRaysafe[]}[] // lexicographic sort; insertion order kept
// raysafe/tiempo.ts, raysafe/kv.ts
interface ConfigExactitud { grupos: ReadonlySet<number> | null; porKvYTiempo: boolean; maxDesvPct: number; maxCvPct: number }
interface ResultadoExactitudGrupo { grupoNumero; kvNominal?; nominal; prom; desvPct; std; cvPct;
  conformeExactitud: boolean | null; conformeRepetibilidad: boolean; conforme: boolean }
calcularExactitudTiempo(d, cfg, evaluaExactitud = true): ResultadoExactitudGrupo[]
calcularExactitudKv(d, cfg): ResultadoExactitudGrupo[]
veredictoGrupos(rs: readonly {conforme: boolean}[]): Veredicto
// raysafe/chr.ts
interface ConfigChr { grupos: ReadonlySet<number> | null; chrMinima(kv: number): number | undefined }
calcularChr(d, cfg): {grupoNumero; kvNominal; chrProm; chrMin?: number; conforme}[]
veredictoChr(rs): Veredicto                      // ignores chrMin == null (== evaluar26)
escalonInferior(tabla: Record<number, number>): (kv: number) => number | undefined
// raysafe/rendimiento.ts
rendimientoUgyMas(kermaMgy, cargaMas, distanciaCm, factorKv = 1): number // (k/m)*(d/100)**2*1000*factorKv
linealidadConsecutiva(rend: readonly number[]): { porPaso: (number | null)[]; maxPct: number }
repetibilidad(kermas: readonly number[]): { prom; std; cv }                // cv = cvPct
// raysafe/unidades.ts — moved verbatim from convencional/unidades-raysafe.ts
// kerma-base.ts
type ResultadoBase = {estado:"sin_medicion"} | {estado:"sin_base"} | {estado:"tecnica_distinta"} | {estado:"evaluado"; difPct:number; conforme:boolean}
evaluarContraBase(medido?: number, base?: {valor?: number; tecnicaCoincide: boolean}, cfg: {toleranciaPct: number}): ResultadoBase
```

Hook addition (`src/lib/equipos/types.ts`, additive): `catalogoSecciones?: () => readonly SeccionInfoCatalogo[]`.
The CONVENCIONAL implementation is `() => CATALOGO_SECCIONES`.

## `evaluacion.ts` exported symbols (all keep their signature and behavior)

| Symbol | After |
|---|---|
| `Concepto`, `EstadoGrupoPruebas` | Type re-export/alias of `pruebas/tipos` (`EstadoGrupo`) |
| `CHR_MIN`, `GRUPOS_TIEMPO_KV_CHR`, `GRUPOS_LINEALIDAD_27`, `chrMinimaParaKv` | Defined in `config-pruebas.ts` and re-exported (`chrMinimaParaKv = escalonInferior(CHR_MIN)`) |
| `calcularResultado24/25/26` + `Resultado24Grupo/25Grupo/26Grupo` | Wrappers that map the kind result to the legacy field names (`tiempoNominal`, `tiempoProm`, `kvProm`) |
| `rendimiento27` | `rendimientoUgyMas(k, mas, d, (80/kv)**2)` (bit-identical op order) |
| `calcularResultado27`, `Resultado27*` | Stays in CONV and composes `repetibilidad` (group 3) + `linealidadConsecutiva` (groups 2–5) |
| `conceptoEfectivoSeccion` | `conceptoEfectivo(s, datos ? () => evaluarConceptoPrueba(s.prueba_codigo, datos) : undefined)` |
| `getEstadoPruebasPorGrupo` | Dexie load unchanged, then `estadoPorGrupo` |
| evaluators 2.1/2.2/2.4–2.7 (private) | Call the kinds |
| Unchanged | `DatosEvalConv`, `sistemaEsDR/CR`, `tolerancia211Default`, `DatosNoAplicaAutomatico`, `ReglaNoAplicaAutomatica`, `reglaNoAplicaAutomatica`, `motivoNoAplicaAutomatico`, `incluidaPorDefecto`, `seccionAplica`, `MOTIVO_NO_APLICA_EXACTITUD_TIEMPO`, `exactitudTiempoAplica`, `Detalle213`, `detalle213`, `Resultado221*`, `calcularResultado221`, `Resultado28Fila`, `calcularResultado28`, `tieneCriterio`, `evaluarConceptoPrueba`, `esConceptoReferencia`, `cargarTablasConv` |

Importers that stay untouched: `concepto-general`, `estado-modulos`, `generar-pre-informe`, `secciones-convencional`,
`pre-informe-modulo`, `grupo-b-modulo`, `grupo-e-modulo`, plus the existing tests.

## PERIAPICAL package (`src/lib/equipos/periapical/`)

| File | Content |
|---|---|
| `informe-secciones.ts` | `CATALOGO_SECCIONES_PERI` 3.A.1–3.A.9 (`SeccionInfoCatalogo`). Groups A (3.A.1, 3.A.2), B (3.A.4–3.A.8), C (3.A.3, 3.A.9). Seed texts: CE_NIT objetivo/instrumentación/metodología/criterio/análisis 3.A.2/descripcionInstalacion, adapted per Manual de redacción. App-side texts (`metodologiaNoAplica`, `comoSeEvalua`, acciones where CE_NIT has `#DIV/0!`, 3.A.7 pending motives) are authored here |
| `config-pruebas.ts` | `CONFIG_PERI`: levantamiento {5, 0.5, wEstandar 4, 50}; tiempo {null, porKvYTiempo, 10, 5}; kv {null, true, 10, 5}; chr `kv<=70?1.5:2.1`; rendimiento {min 25 µGy/mAs, cv 10, lin 10, bloqueKerma 3}; kermaBase {20}; colimacion {distMin 20, diamMax 6}; `sistemasSinPelicula: ["Digital","Digitalizado"]`. Each line cites its supuesto # |
| `grupos.ts`, `modulos.ts` | `GRUPOS_PERIAPICAL` a/b/c. Modules `grupo-a`, `grupo-b`, `grupo-c`, `pre-informe` (core special-cases the `pre-informe` id; keys live under `MODULOS_POR_TIPO.PERIAPICAL` in phase 4) |
| `manual.ts`, `inspeccion-items.ts` | `MANUAL_PERIAPICAL` (lean), 6 equipo + 12 condiciones items (CE_NIT B359–B399) |
| `plantilla-base.ts` | `codigo "FT-LEC-6a"`, title from CE_NIT A11, intro from A148 split into paragraphs, `pruebas` from the catalog via `soloTextos`, no variantes |
| `evaluacion.ts` | `DatosEvalPeri`, `EVALUADORES_PERI` ("3.A.1".."3.A.9"), `evaluarConceptoPruebaPeri`, `tieneCriterioPeri`, `cargarTablasPeri` |
| `estado-modulos.ts`, `concepto-general.ts`, `index.ts` | Hooks + `PERIAPICAL_PACKAGE` (`generarInforme: async () => null`, `catalogoSecciones`, `plantillaBase`) |

Evaluator rules:
- **3.A.1**: rollup of the persisted per-point `concepto` via the shared rollup (same as 2.1): no points → pending; any No conforme → No conforme; otherwise Conforme. The pure per-point dose/concepto function lives in `pruebas/levantamiento.ts` (PR1) for phase 4 capture to use with the PERIAPICAL config.
- **3.A.2**: `evaluarInspeccion`.
- **3.A.3**: supuesto 20.
- **3.A.4/3.A.5**: groups by (kV, t).
- **3.A.6**: `calcularChr`.
- **3.A.7**: block 3 at its kV, `kerma-base`. `sin_base` → Conforme; `tecnica_distinta` → pending (supuesto 17).
- **3.A.8**: blocks at the clinical kV. Y = `rendimientoUgyMas(mean kerma, mean(t_medido ?? t_nominal)·mA, d)`. Worst block CV governs. Every block must have Y ≥ 25.
- **3.A.9**: film systems only; `No_visible` → C, `Visible` → NC, `No_aplica`/digital → No_aplica.

`cargarTablasPeri(visitaId)` reads, with `.filter(vivo)` (local `!deleted_at`):
- `conv_levantamiento_setup`, `conv_mediciones`, `conv_inspeccion_items`, `conv_elementos_proteccion`
- `conv_raysafe_setup`, `conv_raysafe_mediciones`
- `peri_colimacion`, `peri_procesamiento`
- `visitas` → `equipos` → `peri_valores_base` (by `equipo_id`)

Kerma is converted with `convertirKerma`.

## Data Flow

    conv_* (shared) + peri_* ──cargarTablasPeri──→ DatosEvalPeri ──EVALUADORES_PERI──→ Veredicto
                                                         │            uses pruebas/* + CONFIG_PERI
    conv_informe_secciones ──conceptoEfectivo──→ estadoPorGrupo / hayNoFavorable ──→ PERIAPICAL_PACKAGE hooks
    CONVENCIONAL: evaluacion.ts wrappers ──→ pruebas/* + config-pruebas.ts (same outputs)

## Testing Strategy (Strict TDD)

| Layer | What | Approach |
|---|---|---|
| Characterization (PR0, before any rewiring) | `src/lib/equipos/convencional/caracterizacion.test.ts`: `evaluarConceptoPrueba` 2.1 (empty / no concepto / one NC), 2.2 (not started / only elementos / NC item / NC elemento / No_aplica); `calcularResultado24` (grupos ∉{1,2,6}, non-principal, null measured, `parametros_consola` without tiempo, mean 0), 25, 26 (kV 55 → undefined, 81 → 2.3), 27 (no group 3, single lin group, `unidad_kerma` ugy, kV 81, prevRend 0); `rendimiento27` with `toBe`; `conceptoEfectivoSeccion` 4 branches; `getEstadoPruebasPorGrupo` + `evaluarConceptoGeneral` + `CONVENCIONAL_PACKAGE.estadoPruebasPorModulo` on fake-indexeddb (`resetTestDb`, `seedGraph`), portátil CAE default, 2.8, `incluida=false` | `toStrictEqual` on full outputs (exact floats). Must pass unmodified in PR1/PR2 |
| Parity | Pre-informe goldens 6/6; existing `evaluacion`, `estadistica`, `carga-trabajo`, `unidades-raysafe`, `catalogos`, `grupos`, `registry*` tests | Unmodified, green |
| Kind unit | Each `pruebas/*` with PERI-style config (CV 5 %, (kV,t) grouping, factorKv 1, step CHR) | Pure tests |
| Architecture | `src/lib/equipos/pruebas/arquitectura.test.ts` | See below |
| PERI | Proposal numeric table per evaluator; no data → pending. Hooks called on `PERIAPICAL_PACKAGE` with fake-indexeddb. Asserts `getPackage("PERIAPICAL") === undefined` and absent from `getPackagedEquipmentTypes()` | Direct calls, no dispatcher |

Architecture guard (style of `tablas-compartidas.test.ts`: a pure `analizarImports(src, ruta)` function with
fixture tests, then a real scan via `readdirSync(..., { recursive: true })` + `readFileSync`, regex over
`from "…"` and `import("…")`). Rules:
- R1: `pruebas/**` imports only relative paths inside `pruebas/` or `@/lib/equipos/pruebas/*` (no `@/lib/db`, `dexie`, `react`, `@/components`, packages).
- R2: `pruebas/**` contains no package codigo literals (`/["'`](\d+\.\d+|\d+\.[A-Z]\.\d+)["'`]/`).
- R3: `periapical/**` does not import `convencional/`, except via the `PERMITIDAS_IMPORT` entry for `periapical/db/types.ts`. That entry needs a non-empty motive.
- R4: `convencional/**` does not import `periapical/`.

## File Changes and PR Split (authored lines; stacked-to-main, linear order PR0→PR1→PR3a→PR3b→PR2→PR4)

| PR | Files | Est. |
|---|---|---|
| PR0 | `convencional/caracterizacion.test.ts` (tests only) | ~320 |
| PR1 | `pruebas/{tipos,estadistica,concepto,levantamiento,inspeccion,raysafe/unidades}.ts`; re-exports in `convencional/{estadistica,unidades-raysafe,carga-trabajo}.ts`; `evaluacion.ts` (2.1, 2.2, precedence, estado); `arquitectura.test.ts`; kind tests | ~620 |
| PR3a | `equipos/catalogo-types.ts`; type re-exports in `convencional/{informe-secciones,manual}.ts`; `types.ts` hook; `convencional/index.ts`; `periapical/{informe-secciones,config-pruebas,plantilla-base}.ts` + tests | ~650 |
| PR3b | `periapical/{grupos,modulos,manual,inspeccion-items}.ts` + tests | ~550 |
| PR2 (riskiest) | `pruebas/raysafe/{disparos,tiempo,kv,chr,rendimiento}.ts`; `convencional/config-pruebas.ts`; `evaluacion.ts` 2.4–2.7 rewiring; kind tests | ~700 |
| PR4 | `pruebas/kerma-base.ts`; `periapical/{evaluacion,estado-modulos,concepto-general,index}.ts`; `supuestos.md` 13–22 (already present, verify); tests | ~780 |

Watch PR4. If it goes over 800, move `kerma-base` + 3.A.7 into a PR4b.

## Threat Matrix

N/A — no routing, shell, subprocess, VCS/PR automation, executable-file classification, or process-integration boundary.

## Migration / Rollout

No migration required. PR3a–PR4 are additive and unregistered. Reverting PR1/PR2 restores the inline CONV logic.
PR0 stays as the regression net.

## Open Questions

- [ ] 3.A.8 mAs uses mean measured time × `ma_nominal`, falling back to nominal time when the measured time is missing. Physicist to confirm.
- [ ] 3.A.7: base technique fields that are missing are treated as "coinciding". Confirm.
- [ ] Phase 4 must store PERI shots as `tipo_medicion "principal"` with `grupo_numero` = template block.
- [ ] Proposal questions 1–4 (supuestos 17, 19, 20, 2b) remain open. All of them are one-line config edits.

## Orchestrator notes (2026-12-16)

- 3.A.1 aligned with the spec: persisted-concepto rollup (see decision table). Phase 4 requirement
  recorded: capture computes per-point concepto with `pruebas/levantamiento.ts` + PERIAPICAL config.
- Naming drift: the archived main spec `openspec/specs/equipment-package-dispatch/spec.md` names the
  hook `getEstadoPruebasPorGrupo`; the real hook is `estadoPruebasPorModulo` (`src/lib/equipos/types.ts`).
  The `equipment-package-dispatch` delta of this change MUST correct the name when archived.
- Accepted deliberate difference: PERIAPICAL concepto general walks the PERIAPICAL catalog instead of
  only the saved section rows; the shared "any NO FAVORABLE" rule is the same.
- Delivery: 6 PRs in merge order PR0 → PR1 → PR3a → PR3b → PR2 → PR4 (supersedes the proposal's 4).
