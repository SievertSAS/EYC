# Apply progress: generalizar-paquetes-equipo

Engram was NOT available in this run; progress persisted here only (openspec).

## Phase 1: Parity golden harness - DONE (1.1-1.5), code == origin/main
- 1.1 `src/test/pdf-text.ts` (`latin1`, `streamsInflados`, `pdfText` moved verbatim, new `pdfTextoOperadores`: Tj/TJ lines of inflated streams, UUIDs -> `<uuid>`). `generar-pre-informe.test.ts` re-pointed (122 tests green).
  Deviation: `pdfText` kept verbatim (raw + inflated) because existing tests assert on raw `/FlateDecode`; the operator-only extraction is the new `pdfTextoOperadores`.
- 1.2 `src/lib/pdf/pre-informe-paridad.test.ts`, F1-F6. RED proven: CI=true with no goldens -> 6 failed, nothing written.
- 1.3 Goldens `src/lib/pdf/__paridad__/F1..F6.txt` generated once (`6 written`). Re-runs byte-identical (md5 of all goldens constant across 4+ runs).
- 1.4 CI=true with F3 deleted -> `1 failed | 5 passed`, golden NOT written. No config guard needed; documented in test header.
- 1.5 Authored lines: harness 301 + helper 56 = 357 added, minus 32 removed from the existing test (net +326). Design estimated ~230. Projected PR1 = 690 - 230 + 357 ~ 817 (> 800) -> PR0 trigger fires.

Checks: focused x2 green, `npm run test:run` 107 files / 1375 tests, tsc 0, eslint 0, format:check clean.
