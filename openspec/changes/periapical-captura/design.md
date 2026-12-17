# Design: PERIAPICAL capture UI (phase 4 of 5)

## Technical Approach

This change follows hybrid (c). PERIAPICAL gets its own capture modules under
`src/components/visita-modulos/periapical/`. They call the shared `pruebas/*` kinds and the phase-3
PERIAPICAL evaluators (`periapical/evaluacion.ts`). The presentational atoms are copied once into
`compartido/`. The five CONVENCIONAL grupo-* files and `pre-informe-modulo.tsx` are not edited.
PERIAPICAL stays out of `PACKAGES`. An existing PERIAPICAL visit still gets `MODULOS_DEFAULT`. The
visit page (`app/dashboard/visitas/[id]/page.tsx:237-243`) only resolves a module id listed in
`MODULOS`, so the `grupo-a/b/c` map entries cannot be reached. The `pre-informe` id is in
`MODULOS_DEFAULT`, and `componenteDeModulo` ignores registration. For that reason the
`pre-informe` entry is not added (Q1). The modules are verified only by component tests on a seeded
`fake-indexeddb`.

## Architecture Decisions

| Topic | Options | Tradeoff | Decision |
|---|---|---|---|
| Atoms | Extract from CONV / 6th local copy / shared copy for PERI only | Extracting touches CONV screens that have weak test coverage | Shared copy, PERI only |
| Parser location | (a) Verbatim move into `pruebas/raysafe/` (b) Pure split (c) R1 exception for `xlsx` | (a) **fails guard R1**: `import("xlsx")` and the `import("xlsx").WorkSheet` type resolve outside `pruebas/`, and R1 bans packages and dynamic import. (c) weakens the purity rule | **(b)**. The pure core goes into `pruebas/raysafe/parser.ts`. `xlsx` I/O stays in a neutral adapter. CONV paths are kept through re-exports |
| Single-row id | UUIDv5 / `add` + ConstraintError with a random id / **id = owner key** | v5 needs `crypto.subtle`, which is async and flaky in jsdom. A random id lets two devices create two rows, which ends in remote `23505` | `id = visita_id` (peri_colimacion, peri_procesamiento, conv_levantamiento_setup, conv_raysafe_setup for PERI visits); `id = equipo_id` (peri_valores_base) |
| Baseline conflict surfacing | Wrap `pushSingle` / **read `sync_retry`** | `pushSingle` swallows errors and returns `false` | Live-query `sync_retry[["peri_valores_base", id]]`. If `last_error_code === "42501"`, show a non-blocking notice and call `logger.warn` once per mount |
| Plantilla in PreInformePeri | `obtenerPlantillaVigente("PERIAPICAL")` / **`PERIAPICAL_PACKAGE.plantillaBase()`** | The resolver calls `getPackage()`, which is undefined while unregistered, so it returns the GENERIC base | Use the package base directly in phase 4. Switch to the resolver in phase 5 |
| Info module | Add a field / **no change** | `sistema_adquisicion` is already captured (`info-modulo.tsx:1547`) | No Info edit. PR4 is only PeriGrupoC |

Why `id = owner key` works. Suppose two devices both run a first visit offline. They insert the same
id. The second upsert (`onConflict: "id"`) becomes an UPDATE. The `peri_valores_base_solo_coordinador`
trigger fires and returns `42501`. That code is permanent in `sync-retry.ts`, so the push is not
retried. This turns the race into the trigger rejection that Q3 expects, instead of a stuck `23505`.
The tables are new and the UI has never written them, so no rows with a random id exist.

## Data Flow

    Dexie (conv_*, peri_*, equipos, sync_retry)
        │ useLiveQuery(cargarTablasPeri + module-local reads)
        ▼
    Peri*Modulo ──pure──▶ pruebas/levantamiento · periapical/evaluacion (calcular*Peri)
        │ writes: sembrarFilaUnica / agregarIgnorandoDuplicado → pushSingle
        │         edits: updateAndSync · deletes: deleteAndSync
        ▼
    sync-engine ──upsert(id)──▶ Supabase (trigger 42501 → sync_retry.last_error_code)

## Component Design

**`compartido/`** (pure presentational, no Dexie): `alert.tsx`, `tip.tsx`, `step-header.tsx`,
`collapsible-section.tsx`, `concepto-select.tsx`, and `image-slot.tsx`. Each one is a verbatim copy of
the local version in `grupo-a-modulo.tsx` (lines 120-291), plus `export`. `ImageSlot` keeps
`useImagenSrc`. Barrel: `compartido/index.ts`.

**Seeding** (`periapical/sembrar.ts`):
- `sembrarFilaUnica(tabla, fila)` runs `db.table(tabla).add(fila)` and then `pushSingle`. It returns
  `"creada" | "existente" | "error"`. When `e.name === "ConstraintError"` it returns `"existente"` and
  leaves the existing row untouched. Any other error is logged with `logger.error("peri:sembrar", …)`.
  There is no bare `catch`.
- `agregarIgnorandoDuplicado` follows the same contract for multi-row seeding (inspection items,
  shots). It adds rows one by one, because unique compound indexes exist since Dexie v22.
- `useSembrarUnaVez(clave, debe, fn)` is a synchronous `useRef` guard keyed by `visitaId`. It is the
  same pattern as `setupInsertadoRef` in `grupo-a-modulo.tsx:520`.

**`PeriGrupoAModulo`** (3.A.1 + 3.A.2):
- Reads: `conv_levantamiento_setup`, `conv_mediciones` (live rows), `conv_inspeccion_items`,
  `conv_elementos_proteccion`, `conv_evidencias`.
- Setup seed: `id = visitaId`, `w_estandar: CONFIG_PERI.levantamiento.wEstandar` (4),
  `semanas_laborales: 50`.
- W comes from `calcularWUsado(setup.w_estimada ?? 0, CONFIG_PERI.levantamiento.wEstandar, setup.carga_trabajo_modo)`.
  The `w_estandar` value stored on the row is never read.
- On each point save the module computes `dosisAnualMsv` + `conceptoPunto(…, CONFIG_PERI.levantamiento)`.
  It then persists `dosis_anual_msv`, `concepto`, `carga_trabajo_w`, `corriente_prueba_i` and
  `factor_uso_u` through `updateAndSync("conv_mediciones")`. The `concepto` column is verified and
  typed `"Conforme" | "No_conforme"`.
- Inspection: 6 `equipo` + 12 `condiciones_operacion` rows. They are seeded from
  `ITEMS_INSPECCION_EQUIPO_PERI` / `ITEMS_CONDICIONES_OPERACION_PERI` with `item_numero = index + 1`,
  rendered in array order, and default to `Conforme` (CONV parity).
- Protection elements: free rows with a combo over `CATALOGO_ELEMENTOS_PROTECCION_PERI`.
- The point-add lock ref is the same pattern as `addMedicionLock`.

**`PeriGrupoBModulo`** (3.A.4–3.A.8 + baseline). Pure helpers live in
`src/lib/equipos/periapical/captura-raysafe.ts` (no Dexie; may import `pruebas/raysafe/parser` types):
- `siguienteToma(filas)` returns the max `toma_numero` over ALL rows of the visit plus 1. That
  includes soft-deleted rows, because they stay in Dexie and still occupy
  `&[visita_id+toma_numero]`.
- `filasImportadas(rows, base, grupo, nominal)` maps `kv→kv_medido`, `dosis_mgy→dosis_medida_mgy`,
  `tiempo_s→tiempo_medido_s` and `chr_mmal→chr_medido_mmal`. It numbers rows `base+1…base+n` with
  `tipo_medicion: "principal"` and `grupo_numero` set to the chosen block.
- `tecnicaLineaBase(datos)` returns kv, mAs and distance for the block-3 shots at the clinical kVp.
  It also returns mA and time when all of those shots share the same values.

The screen:
- Setup row seed: `id = visitaId`, with the `unidad_kerma` selector.
- Default seed: 3 blocks × 3 shots (tomas 1–9) at one kVp series.
- Shots are grouped by `(grupo_numero, kv_nominal)`. "Add kVp series" appends 3 shots using
  `siguienteToma`.
- Block nominal edits fan out to that block's shots through `updateAndSync`.
- File import uses `parseRaysafeFile` (adapter) followed by `filasImportadas` and
  `agregarIgnorandoDuplicado`. A lock ref guards against double import.
- Live results come from `calcularTiempoPeri`, `calcularKvPeri`, `calcularChrPeri`,
  `calcularKermaBasePeri` and `calcularRendimientoPeri` over `cargarTablasPeri(visitaId)`.

Baseline panel:
- If `valoresBase?.kerma_base_mgy != null`, every input is `readOnly`/disabled and the panel shows the
  origin visit.
- Otherwise a "Fijar línea base" button writes `candidatoBase` (already in mGy) together with
  `tecnicaLineaBase` and `visita_origen_id: visitaId`. It uses
  `sembrarFilaUnica("peri_valores_base", { id: equipo_id, equipo_id, … })`.
- `"existente"` with a null kerma (a row that arrived through sync with another id or empty) leads to
  `updateAndSync` on that row's id.
- The panel is hidden when the visit has no `equipo_id`.
- The behavior is identical for `PERIAPICAL_PORTATIL` (Q2: shared by `equipo_id`).

**`PeriGrupoCModulo`** (3.A.3 + 3.A.9):
- Seeds `peri_colimacion` and `peri_procesamiento` with `sembrarFilaUnica` (`id = visitaId`).
- Uses numeric forms with a 600 ms debounced `updateAndSync`, matching `updateSetup` in grupo-a.
- 3.A.9: if `CONFIG_PERI.sistemasSinPelicula.includes(equipo.sistema_adquisicion)`, the
  Visible / No visible selector is disabled, a notice is shown, the live result shows No aplica, and
  nothing is written to `resultado`.
- Q4 was verified at design time: `SISTEMAS_ADQUISICION` (`db/types.ts:167`) contains "Digital" and
  "Digitalizado" exactly.

**`PreInformePeriModulo`**:
- A section editor over `CATALOGO_SECCIONES_PERI` and `conv_informe_secciones`, seeded one row at a
  time with `agregarIgnorandoDuplicado`.
- Shows conceptos from `evaluarConceptoPruebaPeri(codigo, await cargarTablasPeri(id))` and texts from
  `PERIAPICAL_PACKAGE.plantillaBase()`.
- Has no PDF button and no `generarInforme` call.
- It is not in `MODULOS_POR_TIPO`. It is reachable only through direct import in its test file.

## File Changes

| File | Action | Description |
|---|---|---|
| `src/components/visita-modulos/compartido/*.tsx`, `index.ts` | Create | 6 atoms + barrel |
| `src/components/visita-modulos/periapical/sembrar.ts` | Create | Seeding helpers + ref guard hook |
| `src/components/visita-modulos/periapical/peri-grupo-{a,b,c}-modulo.tsx` | Create | Capture modules (`{ visitaId }`) |
| `src/components/visita-modulos/periapical/pre-informe-peri-modulo.tsx` | Create | Editor, unwired |
| `src/lib/equipos/pruebas/raysafe/parser.ts` | Create | `RaysafeRow`, `RaysafePlantilla`, `toNum`, `parseRaysafeTsv`, `filasDesdeMatriz(raw)` (loop body of `wsToRows`, unchanged) |
| `src/lib/equipos/raysafe-archivo.ts` | Create | `xlsx` adapter: `wsToRows = filasDesdeMatriz(sheet_to_json(...))`, `parseRaysafeXlsx`, `parseRaysafeFile` (bodies verbatim) |
| `src/lib/equipos/convencional/raysafe-parser.ts` | Modify | Re-exports only; `grupo-b-modulo.tsx` imports unchanged |
| `src/lib/equipos/convencional/raysafe-parser.test.ts` | Keep | Unchanged; it runs against the re-exports as a characterization net |
| `src/lib/equipos/periapical/captura-raysafe.ts` | Create | Pure numbering/import/technique helpers |
| `src/components/visita-modulos/modulos-por-tipo.ts` | Modify | `PERIAPICAL` / `PERIAPICAL_PORTATIL`: `grupo-a/b/c` only |

## Interfaces / Contracts

```ts
type TablaFilaUnica =
  | "peri_colimacion" | "peri_procesamiento" | "peri_valores_base"
  | "conv_levantamiento_setup" | "conv_raysafe_setup";
export function sembrarFilaUnica<T extends { id: string }>(
  tabla: TablaFilaUnica, fila: T
): Promise<"creada" | "existente" | "error">;
export function siguienteToma(filas: readonly { toma_numero: number }[]): number;
```

## Testing Strategy

| Layer | What | Approach |
|---|---|---|
| Unit | Parser split | Existing `raysafe-parser.test.ts` green through re-exports. New `pruebas/raysafe/parser.test.ts` checks `filasDesdeMatriz` against the same fixtures. Arquitectura guard passes |
| Unit | `captura-raysafe.ts` | Cross-block next = max+1 including deleted rows; import renumbered 6–8; technique extraction |
| Component | Each module | `fake-indexeddb` + `resetTestDb`/`seedGraph`. Mocks for `useDb`, `useRole` and `sync-engine`, as in `modulos-smoke.test.tsx`. `updateAndSync` is mocked to **apply the patch to Dexie** so persistence can be asserted |
| Component | Seeding | StrictMode double mount gives one row. A pre-existing row is not overwritten. A non-Constraint error is logged (`logger` spy) |
| Component | 3.A.1 | msvH 1.5/T1/U1/I8 gives 0.625 with concepto stored on the row. W = 4 even with `w_estandar: 160` seeded on the setup |
| Component | Baseline | First save persists kerma + technique + origin. A set baseline makes inputs read-only. A `sync_retry` row with `42501` shows the notice, logs once, and other inputs stay enabled |
| Component | 3.A.9 | Digital/Digitalizado disables the selector and writes nothing. Film + "No visible" gives Conforme |
| Guard | Map | `componenteDeModulo("PERIAPICAL" \| "PERIAPICAL_PORTATIL", "pre-informe")` is `undefined`. Entries are exactly grupo-a/b/c. CONV assertions unchanged. `registry-completitud` and `PACKAGES` tests unmodified |
| Guard | Isolation | New `periapical/aislamiento.test.ts` scans `components/visita-modulos/periapical/**` and forbids imports of `convencional/` and `../grupo-*-modulo`. R3 only scans `src/lib/equipos` |
| Regression | Every PR | Goldens 6/6 (`CI=true`), characterization 79/79, smoke |

## Threat Matrix

N/A: the change has no routing, shell, subprocess, VCS/PR automation, executable-file classification,
or process-integration boundary. The map entries add no reachable route.

## Delivery (stacked-to-main, budget 800)

| PR | Content | Est. lines | Flag |
|---|---|---|---|
| 1 | Atoms, parser split + re-exports, `sembrar.ts`, map entries, guard/isolation tests | 650–800 | borderline |
| 2a | PeriGrupoA: levantamiento | 550–650 | |
| 2b | PeriGrupoA: inspection + elements + photos | 450–550 | |
| 3a | PeriGrupoB: shots, import, live results, `captura-raysafe.ts` | 750–850 | likely > 800 |
| 3b | PeriGrupoB: baseline panel + conflict notice | 400–500 | |
| 4 | PeriGrupoC | 550–650 | |
| 5 | PreInformePeri | 650–750 | |

The proposal planned 5 PRs. PR2 (~1,000–1,200 lines) and PR3 (~1,150–1,350 lines) are each split
in two. The phase-3 archive commit from the proposal's PR1 already landed (`9c690b4`).

## Migration / Rollout

No migration, no env var, no route. Rollback is a revert per PR. The re-exports keep CONVENCIONAL
import paths stable whatever the revert order.

## Open Questions

- [ ] The spec says "no logic edits" for the parser. The split extracts the `wsToRows` loop body into
      `filasDesdeMatriz` (behavior-identical). The spec wording should become "no behavior edits".
- [ ] 3.A.2 items default to `Conforme` (CONV parity). That makes 3.A.2 resolved the moment the
      module seeds them. Confirm with the physicist, or seed them empty.
- [ ] `sistema_adquisicion = "No Aplica"` or "Monitor análogo" is treated as film. The physicist must
      pick a result by hand.

## Orchestrator decisions (2026-12-17)

- Parser: accepted as a behavior-preserving split (pure core → `pruebas/raysafe/parser.ts`, xlsx reading →
  `src/lib/equipos/raysafe-archivo.ts`, `convencional/raysafe-parser.ts` re-exports). Spec wording updated to
  "no behavior edits".
- 3.A.2 items default to `Conforme`, exactly like CONVENCIONAL 2.2 (congruence principle); flagged for the
  physicist together with supuestos 1–22.
- `sistema_adquisicion` "No Aplica" / "Monitor análogo" treated as film (manual 3.A.9 result) — flagged for the physicist.
- Delivery: 7 chained PRs (1, 2a, 2b, 3a, 3b, 4, 5); phase-3 archive commit 9c690b4 ships with PR1.
