# Delta for shared-test-kinds

## MODIFIED Requirements

### Requirement: RaySafe test kinds [PR2]

`pruebas/raysafe/{tiempo,kv,chr,rendimiento}` and `pruebas/kerma-base` MUST be pure and take every
threshold, group definition and step function as config parameters. They MUST NOT hardcode
CONVENCIONAL values (`GRUPOS_TIEMPO_KV_CHR`, `GRUPOS_LINEALIDAD_27`, 2.4/2.5 limits, `CHR_MIN`,
2.7 normalization). `rendimiento` MUST compute repeatability as the real CV (sd / mean); the
PERIAPICAL 3.A.8 use of this deliberately diverges from the template, which prints the plain
standard deviation (supuesto 5).
The pure RaySafe file parser MUST live in `pruebas/raysafe/`, with re-exports from `convencional/`
keeping every existing CONVENCIONAL import path working, no behavior edits (the xlsx-reading code is split into a neutral file; the pure core moves verbatim) [PR1]. CONVENCIONAL behavior
MUST be unchanged: parity goldens 6/6 (`CI=true`) and characterization 79/79.
(Previously: the parser location was unspecified and lived under `convencional/`.)

#### Scenario: Same kind, two configs
- GIVEN the `tiempo` kind and a config with CV limit 10 % and another with 5 %
- WHEN evaluated on CV = 8.25 %
- THEN the first config yields Conforme and the second No conforme

#### Scenario: Real CV not plain SD
- GIVEN kerma samples 1.5, 1.6, 1.7 mGy
- WHEN `rendimiento` repeatability is computed
- THEN it is 6.25 % (0.1 / 1.6), not 0.1

#### Scenario: Parser shared, CONVENCIONAL unchanged
- GIVEN the parser moved to `pruebas/raysafe/`
- WHEN CONVENCIONAL importers use the old path and the architecture guard runs
- THEN they receive identical outputs, goldens pass 6/6, characterization 79/79, and the guard passes
