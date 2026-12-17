# PERIAPICAL template context (source: PLANTILLA PERI TECDOC 20260831.xlsx, form FT-LEC-6a)

Program: add the PERIAPICAL (dental intraoral X-ray) equipment package in 5 phases.
Phase 1 (`generalizar-paquetes-equipo`) is merged: the core dispatches through the package
registry (`src/lib/equipos/registry.ts`, hooks in `src/lib/equipos/types.ts`, UI map
`src/components/visita-modulos/modulos-por-tipo.ts`, PDF adapters `src/lib/pdf/adaptadores-pdf.ts`).
This change is **phase 2: data** (tables, Dexie, sync, types). Later phases: 3 catalog +
evaluators, 4 capture modules, 5 PDF + base template + enabling visit creation.

Working assumptions (pending physicist validation): see `supuestos.md` in this folder.

## Tests (IAEA-TECDOC-1958 ch. 3.A) and the data each one captures

| Code | Test | Data captured per visit |
|---|---|---|
| 3.A.1 | Radiometric survey | radiometric diagram image; natural background (µSv/h); technique kV / mA (default from tube max) / time (typed); workload: patients or shots per week (NR), max clinical mAs, standard workload (default 4 mA·min/week), use factor U (default 1), working weeks (default 50, editable); up to 15 measurement points: point name, reading (µSv/h), occupancy factor T (1, 0.5, 0.2, 0.05, 0.025), area type (controlada/supervisada), derived concepto |
| 3.A.2 | Visual inspection | 3 checklists with concepto (Conforme / No conforme / No aplica) + observaciones: equipment (6 items), operating conditions (12 items), radiological protection elements (description from a list — adult/child apron, thyroid shield, combined, panoramic vest — and quantity 1-5; open-ended rows) |
| 3.A.3 | Collimation / min focus-skin distance | min focus-skin distance (cm); technique kV / mA / time; nominal inner and outer cone diameter (cm); field diameter measured on image (cm); photos |
| 3.A.4–3.A.8 | Shared RaySafe block | focus-sensor distance (cm); photo; 9 shots = 3 nominal times × 3 repetitions; per shot: nominal kVp, nominal mA, nominal time, nominal mAs (derived), and measured kVp, kerma, time, HVL (from RaySafe X2 export); support for more than one nominal kVp (assumption 2) |
| 3.A.7 | Incident air kerma | uses the upper-molar block (3rd time block); equipment-level kerma baseline (assumption 4: first visit establishes it) |
| 3.A.9 | Film processing | technique kV / mA / time; focus-film distance (cm); photos; result Visible / No visible / No aplica (digital system → No aplica, assumption 6) |

Per-test report sections (incluida, concepto override, análisis, acciones correctivas,
observaciones, metodología no aplica) and evidence photos follow the same model as
CONVENCIONAL (`conv_informe_secciones`, `conv_evidencias`, keyed by `prueba_codigo` / `slot`).

Equipment identification fields the template preloads (from the client/equipment master):
tube kV max, mA max, mAs max, time max, focal spots; generator/collimator data; image
acquisition system (film vs digital — drives 3.A.9 applicability).

## Repeated tests (must stay congruent with CONVENCIONAL)

3.A.1 ≈ 2.1 (radiometric survey), 3.A.2 ≈ 2.2 (inspection + protection elements),
3.A.4 ≈ 2.4 (time), 3.A.5 ≈ 2.5 (kVp), 3.A.6 ≈ 2.6 (HVL), 3.A.8 ≈ 2.7 (output),
3.A.7 ≈ kerma, MTF-style baseline ≈ 2.16. Prefer reusing or generalizing existing
structures over copying them.
