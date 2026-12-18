# Delta for periapical-capture

## MODIFIED Requirements

### Requirement: Pre-informe editor with PDF [PR3]

`PreInformePeriModulo` MUST use `CATALOGO_SECCIONES_PERI`, peri tables, peri concepto evaluation and the
PERIAPICAL plantilla, and MUST seed `conv_informe_secciones` one row at a time ignoring the unique error. It
MUST render a PDF button that generates the FT-LEC-6a report through the peri path. Once registered it MUST
resolve the plantilla via `obtenerPlantillaVigente` (FT-LEC-6a). CONVENCIONAL `pre-informe-modulo.tsx` MUST NOT
be modified.
(Previously: "Pre-informe editor without PDF"; MUST NOT render a PDF button; peri `plantillaBase` as v0.)

#### Scenario: Seeding tolerance
- GIVEN some sections already exist
- WHEN the module mounts
- THEN missing sections are created and unique errors are ignored

#### Scenario: PDF button
- GIVEN the module renders for a PERIAPICAL visit
- WHEN the user clicks the PDF action
- THEN the peri renderer is invoked and the CONVENCIONAL flow is not

#### Scenario: Plantilla resolution
- GIVEN PERIAPICAL registered and a published FT-LEC-6a plantilla
- WHEN the module loads
- THEN `obtenerPlantillaVigente` returns it, falling back to peri v0 when none exists

## ADDED Requirements

### Requirement: 3.A.7 motive for tecnica_distinta [PR3]

When the baseline technique differs (`tecnica_distinta`), 3.A.7 MUST show a motive text in the capture and the
report.

#### Scenario: Distinct technique
- GIVEN `tecnica_distinta` is true
- WHEN 3.A.7 renders in the module and in the PDF
- THEN the motive text is shown in both

### Requirement: Deferred items remain deferred [PR3]

The coordinator baseline-reset UI MUST NOT be part of this change.

#### Scenario: No reset UI
- GIVEN the PR3 diff
- WHEN reviewed
- THEN no baseline-reset control is introduced
