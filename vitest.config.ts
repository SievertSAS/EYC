import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    environment: "happy-dom",
    // Orden importa: el polyfill de IndexedDB primero, después nuestro setup
    // (jest-dom + cleanup de React). Ver src/test/setup.ts.
    setupFiles: ["fake-indexeddb/auto", "./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    // La suite completa con cobertura (CI) satura la máquina: con el límite por
    // defecto de 5 s fallaban tests sanos por tiempo (formulario de equipo,
    // generador del PDF, paridad). 15 s sigue detectando cuelgues reales.
    testTimeout: 15_000,
    hookTimeout: 15_000,
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      // Solo medimos código de producción bajo src/. Se excluye lo que no
      // tiene sentido cubrir con tests unitarios: definiciones de tipos,
      // el propio andamiaje de test, componentes shadcn sin lógica propia,
      // y las rutas/layouts de Next (se cubren a nivel integración en Tier 7).
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/**/*.test.{ts,tsx}",
        "src/**/*.d.ts",
        "src/test/**",
        "src/components/ui/**",
        "src/app/**/layout.tsx",
        "src/app/**/loading.tsx",
        "src/lib/supabase/types.ts",
      ],
      // Umbrales de "trinquete": son el piso de cobertura actual, redondeado
      // un par de puntos hacia abajo para tolerar el ruido entre corridas.
      // Nunca deben bajar. A medida que se certifica cada módulo (ver plan),
      // se sube el número de sus archivos aquí.
      //
      // El umbral global es bajísimo a propósito: hoy la mayor parte del
      // árbol (páginas, PDF, visita-modulos) no tiene tests. Aun así atrapa
      // el caso de que alguien borre una suite entera. Los globs por archivo
      // son los que ajustan fino sobre lo que YA está testeado en serio.
      thresholds: {
        lines: 13,
        statements: 13,
        functions: 9,
        branches: 12,
        "src/lib/equipos/registry.ts": { lines: 90, functions: 85 },
        "src/lib/equipos/convencional/evaluacion.ts": { lines: 70, functions: 78, branches: 58 },
        // Core compartido de kinds de prueba (periapical-catalogo PR1): puro y
        // medido al 100 % hoy; piso = medido - 2. Los kinds nuevos de PR2/PR4
        // deben mantenerlo (o cubrirse con sus propios tests).
        "src/lib/equipos/pruebas/**": { lines: 98, functions: 98, branches: 98 },
        // Evaluadores PERIAPICAL (periapical-catalogo PR4): medido 97.8 / 100 / 93.9; piso = medido - 2.
        "src/lib/equipos/periapical/evaluacion.ts": { lines: 95, functions: 98, branches: 91 },
        "src/lib/equipos/convencional/raysafe-parser.ts": {
          lines: 95,
          functions: 95,
          branches: 88,
        },
        "src/lib/equipos/convencional/grupos.ts": { lines: 95 },
        "src/lib/supabase/sync-retry.ts": { lines: 94, functions: 100, branches: 86 },
        "src/lib/supabase/sync-lock.ts": { lines: 65, functions: 66, branches: 60 },
        "src/lib/supabase/sync-engine.ts": { lines: 70, functions: 86, branches: 60 },
        "src/proxy.ts": { lines: 85, functions: 30, branches: 90 },
        "src/lib/auth/session.ts": { lines: 90, functions: 100, branches: 88 },
        // Tier 1 — Módulo 1 (db). types.ts (motor de permisos) no lo mide v8
        // pero está cubierto de forma exhaustiva por permisos.test.ts +
        // permisos-matriz.test.ts (144 celdas).
        "src/lib/workflow/**": { lines: 68, functions: 68, branches: 52 },
        "src/lib/db/recovery.ts": { lines: 95, functions: 100, branches: 80 },
        "src/lib/db/seed.ts": { lines: 65, functions: 55, branches: 58 },
        "src/lib/db/index.ts": { lines: 63 },
        // Tier 5 — PDF. Tests de contrato (smoke end-to-end + recopilarDatosConv);
        // no snapshots de píxeles. Cobertura alta para un smoke porque
        // generarPreInforme recorre casi toda la tubería de render. El render de
        // imágenes del equipo (#61: tarjeta foto/tabla, drawImagenCard) no se
        // ejercita: happy-dom + fake-indexeddb no conservan el Blob en el
        // round-trip por IndexedDB, así que `dataUrl` queda undefined y esas
        // ~90 líneas caen fuera del smoke.
        "src/lib/pdf/generar-pre-informe.ts": { lines: 64, functions: 40, branches: 58 },
        "src/lib/pdf/secciones-convencional.ts": { lines: 43, functions: 28, branches: 20 },
        // Tier 6 — Módulo 17 (form-dialogs) + piezas compartidas del Módulo 18.
        // #10 (writes multi-tabla del equipo ahora transaccionales + soft-delete
        // de hijos huérfanos) y #11 (useReseedOnOpen: repoblar el form solo en
        // la transición open→true) quedan fijados con test.
        "src/hooks/use-reseed-on-open.ts": { lines: 100, functions: 100, branches: 90 },
        "src/components/state-timeline.tsx": { lines: 88, functions: 100, branches: 75 },
        "src/components/visita-modulos/setup-field.tsx": { lines: 90, functions: 80, branches: 70 },
        // Tier 6 parte 2 — Módulo 16 (visita-modulos) + Módulo 18 restante.
        // Los módulos de captura tienen SMOKE tests (3 estados de render por
        // módulo): red suficiente para re-escalar `set-state-in-effect` a
        // "error" en esa ruta. La cobertura profunda de cada tabla queda para
        // Tier 3/4 cuando se recree el flujo completo. Floors = piso actual.
        // #67 — subida y resolución de imágenes. compressImage (canvas) y la
        // rama de signed URL no corren en happy-dom → floor conservador.
        "src/lib/supabase/storage.ts": { lines: 42, functions: 75, branches: 45 },
        // #68 — estándar decimal es-CO. parseDecimal / formatDecimal.
        "src/lib/decimal.ts": { lines: 95, functions: 100, branches: 90 },
        "src/components/manual-drawer.tsx": { lines: 92, functions: 75, branches: 88 },
        "src/components/visit-action-bar.tsx": { lines: 85, functions: 85, branches: 72 },
        "src/components/visita-modulos/**": { lines: 33, functions: 15, branches: 16 },
        // Tier 7 — rutas y superficies públicas (pasada de seguridad).
        // route.ts es el único authz server-enforced; login/verificar son las
        // superficies públicas. Los gates de dashboard se auditaron (ver
        // docs/modules/11-rutas-y-superficies-publicas.md) pero no se
        // smoke-testearon (fricción use(params)+next/link en happy-dom).
        "src/app/api/usuarios/route.ts": { lines: 88, functions: 70, branches: 85 },
        "src/app/login/page.tsx": { lines: 73, functions: 75, branches: 68 },
        "src/app/verificar/**": { lines: 90, functions: 88, branches: 55 },
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
