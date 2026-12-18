# Spec: shared-test-kinds 

Pure per-test-kind modules under `src/lib/equipos/pruebas/`, parametrized by per-package config,
consumed by CONVENCIONAL (migrated with zero result change) and PERIAPICAL.
Keywords MUST/SHOULD/MAY per RFC 2119. PR tags: PR1 shared infra, PR2 RaySafe kinds + CONVENCIONAL
wiring, PR3 PERIAPICAL catalog, PR4 evaluators/hooks/package.

## Requirements

### Requirement: Pure test-kind modules [PR1]

`src/lib/equipos/pruebas/` MUST provide `tipos`, `estadistica`, `concepto`, `levantamiento` and
`inspeccion`. Every module MUST be pure: no Dexie, no React, no Supabase, no `process.env`, no I/O.
Missing input MUST yield `undefined` (pending), never a thrown error and never a failing concepto.

#### Scenario: Pure statistics
- GIVEN samples `[0.21, 0.20, 0.22]`
- WHEN the shared mean, sample standard deviation and CV are computed
- THEN mean = 0.21, sd = 0.01, CV = 4.76 % and no I/O occurs

#### Scenario: Missing input is pending
- GIVEN an empty sample list
- WHEN a shared evaluator runs
- THEN it returns `undefined` (pending), not a concepto

### Requirement: RaySafe test kinds [PR2]

<!-- Modified by periapical-captura (archived 2026-12-18) -->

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

### Requirement: Per-package configuration [PR2 and PR3]

Thresholds, groupings, W standard and step functions MUST live in `<pkg>/config-pruebas.ts`.
CONVENCIONAL MUST get `convencional/config-pruebas.ts` holding its existing values (PR2).
PERIAPICAL MUST get `periapical/config-pruebas.ts` holding supuestos 1-22 (PR3). Changing a
threshold MUST be a one-line config edit with no logic change.

#### Scenario: CONVENCIONAL config preserves values
- GIVEN `convencional/config-pruebas.ts`
- WHEN its values are compared with the pre-refactor constants
- THEN they are equal (including W standard 160 and 2.4 CV limit 10 %)

### Requirement: Import architecture guard [PR1]

An architecture test MUST fail when any file in `src/lib/equipos/pruebas/` imports from
`convencional/`, `periapical/`, `components/`, Dexie, React or Supabase, or contains a branch on a
`codigo` / `tipo_equipo` literal. Package modules MAY import `pruebas/`; `pruebas/` MUST NOT
import any package. Guard test MUST exist from PR1 and cover files added later.

#### Scenario: Forbidden import
- GIVEN a file in `pruebas/` importing `../convencional/config-pruebas`
- WHEN the guard test runs
- THEN it fails naming the file and the import

#### Scenario: Core never branches on codigo
- GIVEN any `pruebas/` source
- WHEN scanned for comparisons against section codes such as `"2.4"` or `"3.A.4"`
- THEN none are found

### Requirement: CONVENCIONAL migration with zero result change [PR1 and PR2]

CONVENCIONAL MUST consume the shared kinds through wrappers/re-exports so its public API
(`evaluacion.ts` exports and the 7 importers) is unchanged. Results MUST be identical to `main`.
The proof is: (1) characterization tests with frozen numeric expectations written BEFORE rewiring
(Strict TDD: committed and green on the pre-refactor code first); (2) all existing evaluator tests
unmodified and green; (3) pre-informe parity goldens 6/6 via
`CI=true npx vitest run src/lib/pdf/pre-informe-paridad.test.ts`;
(4) `registry.test.ts` and `registry-completitud.test.ts` unchanged and green.

#### Scenario: Characterization first
- GIVEN the PR2 commit history
- WHEN inspected
- THEN characterization tests for 2.4, 2.5, 2.6, 2.7 (and 2.1 if wrapped) appear in a commit before any rewiring commit and pass on pre-refactor code

#### Scenario: Frozen numbers
- GIVEN a characterization test for 2.5 with nominal 100 kV and readings 98, 99, 100
- WHEN run before and after rewiring
- THEN the same frozen deviation, CV and concepto are asserted and both runs pass

#### Scenario: Parity goldens
- GIVEN the branch after PR1 and after PR2
- WHEN `CI=true npx vitest run src/lib/pdf/pre-informe-paridad.test.ts` runs
- THEN 6/6 pass with golden files untouched

#### Scenario: Existing tests untouched
- GIVEN the existing CONVENCIONAL evaluator and module-completeness tests
- WHEN the diff of the PR is inspected
- THEN none of their expectations are modified

### Requirement: Core never branches on codigo [PR1 and PR2]

Shared kinds MUST receive behavior through config and parameters, never by switching on the
section `codigo`. Mapping from `codigo` to kind and config MUST live in package evaluator tables.

#### Scenario: Evaluator table maps code to kind
- GIVEN the PERIAPICAL evaluator table
- WHEN `"3.A.5"` is resolved
- THEN it calls the shared `kv` kind with PERIAPICAL config, and `kv` itself has no reference to `"3.A.5"`

### Requirement: Out-of-scope boundaries [PR1 and PR2]

This change MUST NOT swap the CONVENCIONAL 2.1 inline dose in `grupo-a-modulo.tsx` for the shared
`levantamiento` kind, MUST NOT rename shared tables and MUST NOT add DB migrations. The
`levantamiento` kind MUST reproduce the 2.1 formula
`dosis = msvH * (1/60) * T * U * W * semanas / I` so a later equality test is possible.

#### Scenario: UI untouched
- GIVEN the PR diffs
- WHEN `grupo-a-modulo.tsx` is checked
- THEN it is not modified

#### Scenario: Formula equality available
- GIVEN msvH 1.5, T 1, U 1, W 4, semanas 50, I 8
- WHEN `levantamiento` computes the dose
- THEN it returns 0.625 mSv/year, equal to the inline 2.1 formula for the same inputs
