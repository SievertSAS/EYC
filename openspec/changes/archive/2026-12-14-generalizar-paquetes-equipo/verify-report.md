# Verify report: generalizar-paquetes-equipo

Verdict: PASS WITH WARNINGS (0 CRITICAL, 4 WARNING, 3 SUGGESTION). Engram unavailable to the verify executor; orchestrator must persist topic `sdd/generalizar-paquetes-equipo/verify-report`.

## Runs (current code, == origin/main)
- Parity: `CI=true npx vitest run src/lib/pdf/pre-informe-paridad.test.ts` -> 6/6 pass (goldens F1-F6 compared, never written in CI).
- `CI=true npm run test:coverage`: exit 0, 115 files / 1431 tests, per-file thresholds OK.
- `npx tsc --noEmit`: clean. `npm run format:check`: clean. `npm run lint`: 0 errors, 26 warnings (pre-existing style; one unused eslint-disable in change-tracker.ts).

## Requirements (11)
All implemented, with tests: dispatch.test.ts (fake package with/without hook, no package, reuse-CONVENCIONAL-hooks seam), module-completeness.test.ts (+4 dispatch), informe-service-dispatch.test.ts, plantillas/base.test.ts, registry.test.ts (NoPackageError generic, canCreateVisitFor PERIAPICAL false, selector function), modulos-por-tipo.test.ts + page-modulo.test.tsx (fallback card, pre-informe only under CONVENCIONAL), registry-completitud.test.ts (negative case names tipo+module), adaptadores-pdf (lazy import), pre-informe-paridad.test.ts, dialog/plantillas/tipos-filtro-equipos tests (create, edit VARIOS_RX, plantillas, filter, fake package later registered).
Note: spec says "26" completeness tests; actual is 20 pre-existing, all unmodified and green (task count error, not a gap).

## Success criteria
- Strict text parity: 6 golden scenarios pass; goldens untouched since generation. Coverage of the spec matrix (fijo/portatil, edited/unedited, override, plantilla v0 vs published) relies on F1-F6 mapping; the golden compares against output generated on pre-change code (code == main when created), valid baseline.
- `hasPackage` as "is CONVENCIONAL": none in pdf/informe/completeness paths. Remaining `hasPackage` is in visita-service.ts (creation/seeding) and the registry itself.
- Fake-package tests and shared-test seam: present.

## Deviations
1. `tiposEquipoSeleccionables` moved to equipos/registry.ts (import cycle db/types -> registry): ACCEPTABLE; tests migrated.
2. `createElement(Modulo,...)` in page: ACCEPTABLE (react-hooks/static-components lint rule), commented.
3. Non-package visits' `pre-informe` now shows "Modulo no disponible": ACCEPTABLE per spec (pre-informe only under CONVENCIONAL) but is a behavior change for legacy VARIOS_RX visits; WARNING-level note.
4. Completeness suite 20 vs 26: ACCEPTABLE (spec miscount).

## Findings
WARNING
- W1: tasks.md manual-test checklists (PR1 + PR2, 13 items) all unchecked; manual verification on a CONVENCIONAL visit is not evidenced.
- W2: Branch tip contains an accidental gitlink `.claude/worktrees/agent-a8389bf24dcfd1b23` (mode 160000, from commit a9d9f7d), unrelated to this change; remove in a separate cleanup.
- W3: Non-package pre-informe behavior change (deviation 3) not covered by the proposal's Decisions Log; document it.
- W4: `src/lib/workflow/validation.ts` 0% coverage and generar-pre-informe ~80% (pre-existing, not from this change).
SUGGESTION
- S1: `publicar-informe.ts:48` and `generar-pre-informe.ts:415` default `?? "CONVENCIONAL"` for missing tipo; revisit before PERIAPICAL registers.
- S2: `visita-service.ts:83,171` uses `hasPackage` for seeding; consider a registry hook in a later phase.
- S3: Clear the 26 lint warnings in a separate chore.

## Next
sdd-archive (no CRITICAL). Optionally tick the manual checklist first.
