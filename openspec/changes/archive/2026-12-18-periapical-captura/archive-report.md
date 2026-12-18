# Archive report: periapical-captura (phase 4 of 5)

Archived 2026-12-18 by the orchestrator (done directly, not delegated).

## Delivered (all merged to main)

| PR | Content |
|---|---|
| #249 (PR1) | Dexie-writing sync mock, RaySafe parser split (pure core in `pruebas/raysafe/`, xlsx in `raysafe-archivo.ts`, CONVENCIONAL re-exports), `compartido/` atoms, idempotent seeding, isolation/Q1 guards; also shipped the phase-3 archive |
| #250 (PR2a) | PeriGrupoA levantamiento 3.A.1 (W 4), `grupo-a` map entry, `alcanzables.test.ts` |
| #251 (PR2b) | 3.A.2 inspection (18 items, open by default), protection elements, photos |
| #253 (PR3a) | PeriGrupoB RaySafe 3.A.4–3.A.8 (numbering incl. soft-deleted, import), `grupo-b`; fix: PeriGrupoA write queue (lost-update race) |
| #255 (PR3b) | Kerma baseline panel 3.A.7, 42501 notice; fix: soft-deleted baseline no longer silent |
| #256 (PR4) | PeriGrupoC 3.A.3 + 3.A.9 (never writes `resultado` on film-less systems), `grupo-c`, vocabulary test |
| #257 (PR5) | PreInformePeriModulo without PDF, NOT wired (Q1) |
| #252, #254 | Test infra: `testTimeout` 15 s; unhandled load error in `equipo-form-dialog` logged |

## Verification

PASS WITH WARNINGS (0 critical) — `verify-report.md` (orchestrator corrected a false warning about the
inspection default state). Nothing user-visible before phase 5; CONVENCIONAL unchanged except the parser
re-export split.

## Specs merged into `openspec/specs/`

- New: `periapical-capture`.
- Modified: `equipment-package-dispatch` ("UI module map by tipo with fallback": entries for an unregistered
  tipo only for ids outside the default modules; pre-informe deferred) and `shared-test-kinds` ("RaySafe test
  kinds": parser location). Merge was additive (+28 / −0).

## Decisions recorded

Hybrid (c) — PERIAPICAL-own screens on shared kinds, CONVENCIONAL screens untouched; component tests only (no
dev route, no env var); Q1 pre-informe unwired; Q2 baseline identical for PORTATIL; Q3 non-blocking 42501
notice; Q4 vocabulary verified.

## Open follow-ups

- Phase 5: register the package; wire `pre-informe`; PDF adapter (registry-completitud); plantilla resolver;
  first browser / offline / real-sync / trigger verification; coordinator baseline-reset UI; 3.A.7 motive text.
- Physicist: supuestos 1–22; 3.A.2 default Conforme; "No Aplica"/"Monitor análogo" as film; protection-elements
  vocabulary; editable RaySafe measured cells; imports appended after 9 empty default tomas; kVp series only in
  blocks 1–2; 3.A.3 photos/technique and 3.A.9 technique/distance not captured; portable catalog equal to fixed.
- Polish backlog: issue #243; CONVENCIONAL float boundary + concepto general on saved rows; bare catch in
  CONVENCIONAL pre-informe seeding; mA×t calculated mark; MTF base values audit; visit→informe link; gitlink.
