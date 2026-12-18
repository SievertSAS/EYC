# periapical-report Specification

## Purpose

FT-LEC-6a pre-informe/informe PDF for PERIAPICAL and PERIAPICAL_PORTATIL, rendered by a parallel module so
CONVENCIONAL output stays byte-identical. Tags: PR1 adapter/collector/dispatch, PR2 renderer/golden,
PR3 fixes/texts, PR4 switch/rollout. PORTATIL prints the same texts as fixed for now.

## Requirements

### Requirement: Early dispatch and isolation [PR1]

`generarPreInforme` MUST dispatch PERIAPICAL and PERIAPICAL_PORTATIL to the peri renderer through ONE early
branch, before any CONVENCIONAL/legacy code. A PERIAPICAL* visit MUST NOT reach the CONVENCIONAL or legacy flow
(no "radiografía general" text, no blank FAVORABLE). CONVENCIONAL output MUST be byte-identical.

#### Scenario: Peri visit dispatched
- GIVEN a PERIAPICAL or PERIAPICAL_PORTATIL visit
- WHEN `generarPreInforme` runs
- THEN the peri renderer is called and the CONVENCIONAL/legacy path is never entered

#### Scenario: No legacy text
- GIVEN the generated peri PDF text
- WHEN inspected
- THEN it contains neither "radiografía general" nor a blank FAVORABLE concepto

#### Scenario: CONVENCIONAL unchanged
- GIVEN the CONVENCIONAL goldens
- WHEN run with `CI=true`
- THEN 6/6 pass unmodified

### Requirement: Registration-independent resolution [PR1]

The peri adapter and renderer MUST be resolvable and usable regardless of whether the tipo is registered.

#### Scenario: Unregistered tipo
- GIVEN PERIAPICAL absent from `PACKAGES`
- WHEN the PDF for an existing PERIAPICAL visit is generated
- THEN the peri adapter and renderer are used and a PDF is produced

### Requirement: Data collection [PR1]

The adapter/collector MUST gather: catalog/plantilla texts, `cargarTablasPeri` tables with peri evaluators,
`conv_informe_secciones` edits (`incluida`, no ejecutada, `metodologia_no_aplica`), `configuracion_informe`
and equipo/cliente data, and signatures from `usuarios`.

#### Scenario: Section edits honored
- GIVEN a section with `incluida` false, another marked no ejecutada, another `metodologia_no_aplica`
- WHEN the PDF is generated
- THEN each section renders per its flag, consistent with CONVENCIONAL semantics

#### Scenario: Signatures
- GIVEN `configuracion_informe` and a `usuarios` signature
- WHEN the PDF is generated
- THEN the signature block uses those values

### Requirement: Report structure [PR2]

The PDF MUST contain, in order: cover, contents, información de la práctica, introducción, subsections
3.A.1–3.A.9 each with Objetivo, Instrumentación, Metodología, Resultados, Análisis, Criterio, Evidencia,
Concepto, Acciones; Tablas 1–18; resumen; concepto general "radiografía intraoral"; acciones correctivas; firmas.

#### Scenario: Full report
- GIVEN a complete synthetic peri visit
- WHEN the PDF is generated
- THEN all parts above appear in order and Tablas 1–18 are present

#### Scenario: Texts per tipo
- GIVEN a PERIAPICAL_PORTATIL visit
- WHEN generated
- THEN the texts equal those of the fixed equipment

### Requirement: No template placeholders [PR2]

Output MUST NOT contain `XXXXX` or `#DIV/0!`.

#### Scenario: Placeholder scan
- GIVEN the peri golden text
- WHEN scanned
- THEN no placeholder appears

### Requirement: Pending tests in final mode [PR2]

In final/official mode with pending tests, the renderer MUST return no PDF, mirroring the CONVENCIONAL guard
(issue #243 deferred; both fixed together later). Draft mode MUST still render.

#### Scenario: Final with pending
- GIVEN final mode and at least one pending test
- WHEN generation is requested
- THEN no PDF is produced

#### Scenario: Draft with pending
- GIVEN draft mode and pending tests
- WHEN generation is requested
- THEN a PDF with pending marking is produced

### Requirement: Synthetic data and peri golden [PR2]

Fixtures and goldens MUST use synthetic data only (no personal data). A PERIAPICAL golden MUST exist and pass.

#### Scenario: Golden
- GIVEN the synthetic peri fixture
- WHEN the golden test runs with `CI=true`
- THEN it passes and the fixture contains no real names, IDs or contacts

### Requirement: Switch rollout cleanup [PR4]

The switch PR MUST ship cleanup SQL that soft-deletes (`deleted_at`) a dedicated test client's data (never
physical DELETE), with a note that `peri_valores_base` can only be soft-deleted by a coordinator (trigger 42501).
The PR MUST contain no production data.

#### Scenario: Cleanup SQL
- GIVEN the switch PR
- WHEN the SQL is reviewed
- THEN it only sets `deleted_at`, targets the test client, and flags the coordinator step
