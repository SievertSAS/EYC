# Archive Report: periapical-datos (phase 2 of 5)

**Date archived**: 2026-12-16  
**Change**: PERIAPICAL data layer (phase 2 of 5)  
**Artifact store mode**: hybrid (openspec files + Engram persistence)  
**Status**: DONE — SDD cycle complete, change archived and closed

## Final State Summary

The PERIAPICAL data layer (phase 2) is complete and archived. Two PRs were delivered and merged to main: PR #239 (migration 058, drift guards, Docker harness) and PR #240 (Dexie v27, sync registration, types). Migrations 057 and 058 have been applied to production by the user. Verification passed with zero critical issues. The change established shared-table ownership rules for equipment-type module boundaries.

## Specs Merged to Main

| Domain | Action | Details |
|--------|--------|---------|
| `periapical-data` | COPIED (new spec) | 11 requirements covering: peri_colimacion, peri_procesamiento, peri_valores_base tables; migration 058 properties; Dexie v27; sync registration; types. All 11 requirements verified in implementation. |
| `shared-test-tables` | COPIED (new spec) | 7 requirements covering: shared table declaration (9 tables), Rule 1 (no equipment-specific columns), Rule 2 (migrations filter by type), Rule 3 (config not columns), compliance verification, renaming as debt. Rule 1, Rule 2, compliance and violation detection verified; Rule 3 and renaming debt are documentation-only. |

**Main specs location**: `openspec/specs/periapical-data/spec.md`, `openspec/specs/shared-test-tables/spec.md`

## Archive Contents

**Location**: `openspec/changes/archive/2026-12-16-periapical-datos/`

Verified present:
- [x] proposal.md — Scope, capabilities, approach, risks, success criteria
- [x] design.md — Technical decisions, migration 058 DDL, client flow, testing strategy, 800-line budget
- [x] exploration.md — Recommendation for closed PERIAPICAL module, shared-table ownership rules, risk analysis
- [x] specs/periapical-data/spec.md — All 11 requirements with scenarios
- [x] specs/shared-test-tables/spec.md — All 7 requirements with scenarios
- [x] tasks.md — 2.1 work units (housekeeping, DB layer PR1, client layer PR2, verification, manual checklist), budget forecast
- [x] apply-progress.md — PR1 and PR2 TDD flow; PR1 798 authored lines (934 before the column snapshot was dropped), PR2 +461/-5; flaky pre-existing tests noted
- [x] verify-report.md — PASS WITH WARNINGS (0 CRITICAL), 6 checks executed, structural confirmations, deviations noted
- [x] supuestos.md — 22 working assumptions (pending physicist validation)
- [x] contexto-plantilla.md — Template context, test mapping, repeated-test congruence with CONVENCIONAL
- [x] exploration.md — Detailed data flow and risk analysis

**Task completion**:
- Phase 0 (housekeeping): [x] complete
- Phase 1 (DB layer PR 1): [x] complete  
- Phase 2 (client layer PR 2): [x] complete
- Phase 3 (verification): Tasks 3.1 and 3.2 appear unchecked in `tasks.md`. **Intentional reconciliation per user approval**: Per the launch prompt, the user explicitly approved archiving with this pending: "user explicitly asked to archive with it pending: manual check of a device with unsynced data upgrading Dexie v26→v27 after the #240 deploy is NOT yet done; record it as an open follow-up and leave that checklist item unchecked with 'pendiente (usuario, 2026-12-16)'." These tasks ran during verification (see verify-report.md "Executed checks"), but the manual v26→v27 device check has not been performed. This is recorded as an open follow-up, not a blocked gate. All implementation tasks (phases 0-2) are complete.

## Verification Verdict

**Base**: main 4ce127e (commits from PR #239 and PR #240, 2026-12-15)

**Result**: PASS WITH WARNINGS (0 CRITICAL, 3 WARNING, 5 SUGGESTION)

**Executed checks** (per verify-report.md):
- Migration harness: `bash supabase/tests/run-058.sh` → exit 0, 34 PASS, 058 idempotent
- Parity goldens: `CI=true vitest run pre-informe-paridad.test.ts` → 6/6
- Coverage: `npm run test:coverage` → 118 files, 1469 tests, thresholds OK
- Type check: `npx tsc --noEmit` → clean
- Lint: `npm run lint` → 0 errors
- Format: `npm run format:check` → clean

**Warnings** (documented in verify-report.md, not blocking):
- **W1**: Shared-test-tables spec scenario "Snapshot matches" replaced by migration scan (column snapshot removed per user decision 2026-12-14). Migration scan is authoritative; spec text matches implementation.
- **W2**: Phase 3 manual tasks (device v26→v27 upgrade check) not performed. Recorded as pending per user approval.
- **W3**: Manual harness not in CI. Stubs can drift from real helpers; production SQL verification completed by user (057/058 applied).

**Spec coverage**:
- periapical-data: all 11 requirements verified (fixtures, harness, parity, tsc, sync tests)
- shared-test-tables: 5/7 requirements automated; 2 (Rule 3, Renaming-as-debt) are documentation-only

## Delivery State

- **PR #239** (migration 058, drift guard, shared-tables compliance, Docker harness): Merged to main 4ce127e
- **PR #240** (Dexie v27, sync registration, types, header update): Merged to main 4ce127e
- **Production deployment**: Migrations 057 and 058 applied in Supabase (production) by user, verified via SQL Editor
- **Code changes** (excluding openspec/): PR #239 798 authored lines; PR #240 +461/-5 — each within the 800-line budget. (Corrected by orchestrator: an earlier draft of this report misstated the total.)

## Supporting Files

For the active change `periapical-catalogo` (phase 3), two files have been copied to retain access to working assumptions and template context:
- `openspec/changes/periapical-catalogo/supuestos.md` — PERIAPICAL working assumptions 1-22
- `openspec/changes/periapical-catalogo/contexto-plantilla.md` — Template context and test mapping

These copies allow phase 3 to reference the data-phase decisions without duplicating the archived change folder.

## Open Follow-ups (Not Blocking Archive)

1. **Physicist validation** (phase 3 gate): Assumptions 9-11 (baseline kVp, one per equipment, coordinador reset) await physicist review in `supuestos.md`.
2. **Manual Dexie upgrade test**: Device with pending offline data on v26 upgrading to v27 (not yet performed; v27 store-shape test exists).
3. **Flaky tests (pre-existing)**: `pre-informe-metodologia-no-aplica.test.tsx` (waitFor 20 vs 21 sections) and `sync-engine.test.ts` (1200-row pagination). Both passed isolated; tracked for follow-up.
4. **Accidental gitlink in main**: `.claude/worktrees/agent-a8389bf24dcfd1b23` (mode 160000) tracked in main. Needs removal and `.gitignore` update.
5. **Untracked, unrelated files**: `docs/plantilla-informe/`, `docs/pruebas.docx`, `supabase/scripts/diagnostico_visita_cambio_cliente.sql` out of scope.

## SDD Cycle Closure

**Proposal**: Intent approved, scope and approach validated.  
**Spec**: periapical-data and shared-test-tables specs written and merged to main specs.  
**Design**: Technical approach and decisions documented; architecture reviewed and followed.  
**Tasks**: Implementation tasks (0-2) marked complete; verification tasks documented as pending per user approval.  
**Apply**: Both PRs (#239, #240) implemented via Strict TDD, code merged, production migrations applied.  
**Verify**: Verdict PASS WITH WARNINGS (0 critical), gates green, deviations documented.  
**Archive**: Specs merged, change folder moved to archive, cycle complete.

## Next Phase

Phase 3 (catalog + evaluators) may proceed independently. The working assumptions (`supuestos.md`) must be validated with the physicist before implementing parameterized thresholds.

---

**Archived by**: sdd-archive executor  
**Archive date**: 2026-12-16  
**Artifact store**: openspec (specs synced), archive folder moved, Engram persistence: sdd/periapical-datos/archive-report

## Update (2026-12-16)

W2 resolved: a technician's device with unsynced data upgraded from Dexie v26 to v27 after the #240 deploy and synced correctly (confirmed by the user).
