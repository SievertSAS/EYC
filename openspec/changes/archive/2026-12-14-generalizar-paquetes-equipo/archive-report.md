# Archive Report: generalizar-paquetes-equipo

**Change**: generalizar-paquetes-equipo  
**Domain**: equipment-package-dispatch  
**Archived**: 2026-12-14  
**Status**: PASS WITH WARNINGS (0 CRITICAL, 4 WARNING, 3 SUGGESTION)

## Executive Summary

The change `generalizar-paquetes-equipo` (Phase 1 of 5 toward PERIAPICAL package registration) has been fully implemented, verified, and archived. Core paths (module completeness, concepto general, plantilla base, visit page modules, PDF) now dispatch through the equipment package registry with zero functional change for CONVENCIONAL. All implementation tasks completed; all PRs merged to main; manual test checklist confirmed by user; strict text parity of pre-informe PDF verified across 6 golden scenarios (fijo/portátil, edited/unedited, plantilla versions).

## Delivery Summary

- **4 PRs delivered and merged to main** (all by 2026-12-14):
  - PR #234: Parity golden harness + openspec artifacts
  - PR #235: PR1 logic hooks (types, dispatch hooks, completeness/concepto/plantilla routing, generic error)
  - PR #236: PR2 UI/PDF dispatch + packaged-type selectors
  - PR #237: CI fix (manual-drawer test animation timing for 83.33% coverage on CI)

- **Verification**: PASS WITH WARNINGS
  - 0 CRITICAL issues
  - 4 WARNING findings (W1-W4, with W1 resolved by user confirmation; W3 documented in spec decision notes)
  - 3 SUGGESTION findings (S1-S3, logged as follow-ups)

- **Manual testing** (W1): All PR1 and PR2 manual test checklists (13 items) confirmed by user on 2026-12-14 as matching main behavior exactly:
  - Capture in modules grupo A-E and info
  - Completeness badges/percentages match main; "enviar a revisión" gate unchanged
  - Pre-informe editor: incluida, concepto override, análisis, acciones, observaciones, metodología
  - Generated pre-informe PDF text equals main
  - Publish flow
  - Legacy non-package visit (VARIOS_RX) shows 0% without errors
  - Visit page modules same as main
  - New-equipment form offers only CONVENCIONAL
  - Editing a VARIOS_RX equipment still shows VARIOS_RX
  - Plantillas page selects only CONVENCIONAL
  - Equipos filter shows Convencional and Rayos X Portátil only

## Spec Synced

| Domain | Action | Details |
|--------|--------|---------|
| equipment-package-dispatch | Created | New capability (11 requirements); all ADDED from delta spec. Main spec created at `openspec/specs/equipment-package-dispatch/spec.md` |

## Archive Contents

```
openspec/changes/archive/2026-12-14-generalizar-paquetes-equipo/
├── exploration.md           ✅ (Phase 1 scope and approach)
├── proposal.md              ✅ (Scope, capabilities, risks, rollback plan)
├── design.md                ✅ (Technical approach, interfaces, testing strategy)
├── apply-progress.md        ✅ (Phased implementation record, all tasks completed)
├── verify-report.md         ✅ (Verdict: PASS WITH WARNINGS; all requirements tested)
├── tasks.md                 ✅ (All implementation tasks checked; manual checklists confirmed by user)
├── specs/
│   └── equipment-package-dispatch/
│       └── spec.md          ✅ (11 requirements, decision notes on W3 behavior change)
```

## Task Completion Gate Status

All implementation tasks (27 across PR1 Phases 1-4 and PR2 Phases 5-7) marked complete and verified:
- Phase 1 (Parity harness): 1.1-1.5 ✅
- Phase 2 (Types + leaf): 2.1-2.3 ✅
- Phase 3 (Completeness dispatch): 3.1-3.3 ✅
- Phase 4 (Concepto/plantilla dispatch): 4.1-4.7 ✅
- Phase 5 (UI module map): 5.1-5.3 ✅
- Phase 6 (PDF adapter): 6.1-6.5 ✅
- Phase 7 (Type selectors): 7.1-7.4 ✅

Manual test checklists (PR1: 6 items, PR2: 7 items) all checked on 2026-12-14 with notation "confirmed by user".

No unchecked implementation tasks remain.

## Final State Authority Resolution

### Rank 1: Native Review Authority
No explicit review gate status provided in launch context. No CRITICAL issues block archive. Work delivery status is clean per orchestrator's final-state facts.

### Rank 2: Persisted Tasks Artifact
Per `openspec/changes/{change-name}/tasks.md` (now at archive): all 27 implementation tasks checked. Manual checklists (PR1 + PR2, 13 items) all confirmed "by user, 2026-12-14".

### Rank 3: Final-State Facts (Launch Prompt)
- Delivered as 4 PRs, all merged to main by 2026-12-14
- Verify verdict: PASS WITH WARNINGS (0 critical)
- W1 resolved: user confirmed manual test checklist before merging #236
- W3 accepted: non-package tipos now show "Módulo no disponible" for pre-informe (design decision, documented in spec)
- Open follow-ups identified but do not block archive

### Rank 4: Intermediate Snapshots
- `apply-progress.md`: Correctly reflects all phased work completion (all phases DONE)
- `verify-report.md`: Correctly captures findings at verification time; final-state facts supersede snapshot claims on W1

## Critical Findings and Resolutions

### WARNING-level (non-blocking)

**W1: Manual test checklists initially unchecked**  
*Status: RESOLVED (2026-12-14)*  
Per launch prompt, user confirmed all 13 manual test items match main behavior before merging #236. All checklists now marked with [x] and annotated "confirmed by user, 2026-12-14". No additional testing needed.

**W2: Accidental gitlink `.claude/worktrees/agent-a8389bf24dcfd1b23` in branch**  
*Status: OPEN (cleanup PR planned)*  
Not part of this change's scope. Recorded for cleanup in separate PR.

**W3: Non-package pre-informe behavior change**  
*Status: DOCUMENTED (spec decision notes)*  
Non-packaged equipment types (such as VARIOS_RX) previously displayed the pre-informe module. After this change, legacy visits of non-packaged types show "Módulo no disponible" (fallback card) for pre-informe, as it is now registered only under CONVENCIONAL in the UI module map. This is intentional per spec design and accepted at proposal time. Documented in `spec.md` Decision Notes section. No visits of non-packaged types remain in production.

**W4: Pre-existing coverage gaps**  
*Status: PRE-EXISTING (not from this change)*  
`src/lib/workflow/validation.ts` 0% coverage and `generar-pre-informe` ~80% (pre-existing, not introduced by this change). Noted as reference for future chore work.

### SUGGESTION-level (optional follow-ups)

**S1: Hardcoded "CONVENCIONAL" defaults in publicar-informe.ts:48 and generar-pre-informe.ts:415**  
*Status: OPEN (revisit before PERIAPICAL registers)*  
Both files default `?? "CONVENCIONAL"` for missing tipo. Consider a registry hook or explicit guard in Phase 2-5 when PERIAPICAL is registered.

**S2: hasPackage usage in visita-service.ts for seeding**  
*Status: OPEN (consider registry hook in later phase)*  
`visita-service.ts:83,171` uses `hasPackage` for creation/seeding logic. Consider abstracting to a registry hook when visit creation becomes package-aware.

**S3: Lint warnings baseline**  
*Status: OPEN (separate chore)*  
26 pre-existing lint warnings (style violations, one unused eslint-disable). Recommend clearing in a separate chore task.

## Verification Test Coverage

| Layer | Coverage | Evidence |
|-------|----------|----------|
| Parity golden | 6/6 scenarios pass | `src/lib/pdf/pre-informe-paridad.test.ts` (F1-F6 golden files byte-identical on branch vs origin/main) |
| Unit dispatch | 100% hooks tested | Fake-package tests in `dispatch.test.ts`, `informe-service-dispatch.test.ts`, `plantillas/base.test.ts`, `modulos-por-tipo.test.ts` |
| Integration | 20 existing + 4 new | `module-completeness.test.ts` (20 pre-existing unmodified, 4 new dispatch cases all pass) |
| Registry completeness | Type coverage | `registry-completitud.test.ts` asserts every registered package (CONVENCIONAL) has UI map entries and adapter |
| Full suite | 115 files / 1431 tests | `npm run test:coverage` exit 0, per-file thresholds OK |
| Linting | 0 errors | `npm run lint` clean (26 pre-existing warnings, style-only) |
| Type checking | Clean | `npx tsc --noEmit` clean |
| Formatting | Clean | `npm run format:check` clean |

## Key Deviations (All Acceptable per Spec)

1. **tiposEquipoSeleccionables moved to equipos/registry.ts**  
   Reason: Import cycle prevention (db/types → registry → convencional). Tests migrated to registry.test.ts. Spec requirement unchanged.

2. **createElement(Modulo,...) in page instead of JSX**  
   Reason: `react-hooks/static-components` lint rule violation for dynamic component call. Acceptable pattern with comment.

3. **Non-package pre-informe shows fallback card instead of rendered form**  
   Reason: Pre-informe now registered only under CONVENCIONAL per spec design. Intentional behavior change; no production visits affected.

4. **Completeness test count 20 vs 26 in task description**  
   Reason: Task.md spec miscount. Actual suite has 20 pre-existing tests (all unmodified and green) plus 4 new dispatch tests. No gap.

## Dependencies and Blockers

- **No dependencies**: Change is Phase 1 of 5; PERIAPICAL not registered; backward compatible with legacy non-packaged types (safe fail-safe behavior).
- **No blockers**: All requirements satisfied; no CRITICAL issues; no unresolved tasks; manual testing confirmed.

## Rollback Plan

Each PR can revert independently:
- `git revert <PR#234-merge-commit>` removes openspec artifacts
- `git revert <PR#235-merge-commit>` removes PR1 logic (types, hooks, dispatch, tests)
- `git revert <PR#236-merge-commit>` removes PR2 UI/PDF (pages, selectors, adapters)
- `git revert <PR#237-merge-commit>` restores CI test timing

No DB migration, data schema change, or sync engine modification required for rollback.

## Artifact Observation IDs

**Engram persistence**: Not available to archive executor. Orchestrator must persist the following observation IDs for traceability:
- (sdd-proposal not persisted)
- (sdd-spec not persisted)
- (sdd-design not persisted)
- (sdd-tasks not persisted)
- (sdd-verify-report not persisted)

**OpenSpec persistence**: All artifacts now reside at:
- Proposal: `openspec/changes/archive/2026-12-14-generalizar-paquetes-equipo/proposal.md`
- Spec: `openspec/specs/equipment-package-dispatch/spec.md` (main) + `openspec/changes/archive/2026-12-14-generalizar-paquetes-equipo/specs/equipment-package-dispatch/spec.md` (copy)
- Design: `openspec/changes/archive/2026-12-14-generalizar-paquetes-equipo/design.md`
- Tasks: `openspec/changes/archive/2026-12-14-generalizar-paquetes-equipo/tasks.md`
- Verify report: `openspec/changes/archive/2026-12-14-generalizar-paquetes-equipo/verify-report.md`
- Apply progress: `openspec/changes/archive/2026-12-14-generalizar-paquetes-equipo/apply-progress.md`
- Exploration: `openspec/changes/archive/2026-12-14-generalizar-paquetes-equipo/exploration.md`

## Next Steps

No further work is required to close this change. The SDD cycle is complete.

**Optional follow-up work** (not blocking closure):
1. W2: Clean up accidental gitlink in separate PR
2. S1: Revisit hardcoded "CONVENCIONAL" defaults before PERIAPICAL registers
3. S2: Consider registry seeding hook when visit creation becomes package-aware
4. S3: Clear 26 lint warnings in separate chore

**Future phases** (3 more phases to register PERIAPICAL):
- Phase 2-5: Register PERIAPICAL package, extract shared tests, finalize PDF adapter for PERIAPICAL

## SDD Cycle Complete

The `generalizar-paquetes-equipo` change has been fully planned, implemented, verified, and archived. Core resolves per-tipo behavior from the equipment package registry with defined fallbacks. CONVENCIONAL behavior is strictly unchanged. Ready for Phase 2 (PERIAPICAL registration).
