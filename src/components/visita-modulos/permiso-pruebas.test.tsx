import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentType } from "react";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import type { RolUsuario, TipoEquipo } from "@/lib/db/types";
import { reiniciarDesbloqueoCoordinador } from "./compartido/permiso-pruebas";

// ============================================================
//  Solo el técnico asignado escribe las PRUEBAS (#275, PR 2).
//  Quien no lo es (o con la visita fuera de "en_progreso") ve el módulo en solo
//  lectura y NO siembra filas por defecto; el técnico asignado siembra como siempre.
// ============================================================

const usuarioActivo: { id: string; cargo: RolUsuario } = { id: "u-tecnico", cargo: "tecnico" };
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/components/role-provider", () => ({
  useRole: () => ({
    role: { usuarioId: usuarioActivo.id, nombre: "X", cargo: usuarioActivo.cargo },
  }),
}));
vi.mock("@/lib/supabase/sync-engine", async () =>
  (await import("@/test/sync-engine-dexie")).crearSyncEngineMock()
);

import { GrupoAModulo } from "./grupo-a-modulo";
import { GrupoBModulo } from "./grupo-b-modulo";
import { GrupoCModulo } from "./grupo-c-modulo";
import { GrupoDModulo } from "./grupo-d-modulo";
import { GrupoEModulo } from "./grupo-e-modulo";
import { PeriGrupoAModulo } from "./periapical/peri-grupo-a-modulo";
import { PeriGrupoBModulo } from "./periapical/peri-grupo-b-modulo";
import { PeriGrupoCModulo } from "./periapical/peri-grupo-c-modulo";

type Modulo = ComponentType<{ visitaId: string }>;

const CASOS: Array<[string, Modulo, TipoEquipo, string[]]> = [
  ["GrupoA", GrupoAModulo, "CONVENCIONAL", ["conv_levantamiento_setup", "conv_inspeccion_items"]],
  ["GrupoB", GrupoBModulo, "CONVENCIONAL", ["conv_raysafe_setup", "conv_raysafe_mediciones"]],
  ["GrupoC", GrupoCModulo, "CONVENCIONAL", ["conv_cae_mediciones"]],
  ["GrupoD", GrupoDModulo, "CONVENCIONAL", ["conv_ddi_mediciones"]],
  [
    "GrupoE",
    GrupoEModulo,
    "CONVENCIONAL",
    ["conv_colimacion", "conv_resolucion", "conv_bajo_contraste", "conv_mtf"],
  ],
  [
    "PeriGrupoA",
    PeriGrupoAModulo,
    "PERIAPICAL",
    ["conv_levantamiento_setup", "conv_inspeccion_items"],
  ],
  ["PeriGrupoB", PeriGrupoBModulo, "PERIAPICAL", ["conv_raysafe_setup", "conv_raysafe_mediciones"]],
  ["PeriGrupoC", PeriGrupoCModulo, "PERIAPICAL", ["peri_colimacion", "peri_procesamiento"]],
];

async function contarFilas(tablas: string[], visitaId: string): Promise<number> {
  let total = 0;
  for (const t of tablas) total += await db.table(t).where("visita_id").equals(visitaId).count();
  return total;
}

describe.each(CASOS)("%s — permiso de captura", (_n, Modulo, tipo, tablas) => {
  beforeEach(async () => {
    await resetTestDb();
    usuarioActivo.id = "u-tecnico";
    usuarioActivo.cargo = "tecnico";
    reiniciarDesbloqueoCoordinador();
  });
  afterEach(() => cleanup());

  it("técnico asignado en progreso: siembra las filas por defecto y no muestra aviso", async () => {
    const { visita } = await seedGraph({
      tipoEquipo: tipo,
      estadoVisita: "en_progreso",
      tecnicoId: "u-tecnico",
    });
    render(<Modulo visitaId={visita!.id!} />);
    await waitFor(async () => expect(await contarFilas(tablas, visita!.id!)).toBeGreaterThan(0));
    expect(screen.queryByTestId("aviso-solo-lectura-pruebas")).toBeNull();
  });

  it("otro usuario (p. ej. coordinador): solo lectura y cero filas sembradas", async () => {
    const { visita } = await seedGraph({
      tipoEquipo: tipo,
      estadoVisita: "en_progreso",
      tecnicoId: "u-otro",
    });
    render(<Modulo visitaId={visita!.id!} />);
    expect(await screen.findByTestId("aviso-solo-lectura-pruebas")).toHaveTextContent(
      /Solo el técnico asignado puede editar esta prueba/
    );
    expect(screen.getByTestId("pruebas-solo-lectura")).toBeDisabled();
    await new Promise((r) => setTimeout(r, 150));
    expect(await contarFilas(tablas, visita!.id!)).toBe(0);
  });

  it("técnico asignado pero visita no en progreso: no siembra", async () => {
    const { visita } = await seedGraph({
      tipoEquipo: tipo,
      estadoVisita: "en_revision",
      tecnicoId: "u-tecnico",
    });
    render(<Modulo visitaId={visita!.id!} />);
    expect(await screen.findByTestId("aviso-solo-lectura-pruebas")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 150));
    expect(await contarFilas(tablas, visita!.id!)).toBe(0);
  });

  async function sembrarFilaExistente(visitaId: string) {
    const ahora = new Date().toISOString();
    await db.table(tablas[0]).add({
      id: `${tablas[0]}-existente`,
      visita_id: visitaId,
      creado_en: ahora,
      sync_status: "synced",
      last_modified: ahora,
    });
  }

  it("programador: solo lectura, sin botón de habilitar y sin sembrar", async () => {
    usuarioActivo.id = "u-prog";
    usuarioActivo.cargo = "programador";
    const { visita } = await seedGraph({
      tipoEquipo: tipo,
      estadoVisita: "en_progreso",
      tecnicoId: "u-tecnico",
    });
    await sembrarFilaExistente(visita!.id!);
    render(<Modulo visitaId={visita!.id!} />);
    expect(await screen.findByTestId("aviso-solo-lectura-pruebas")).toBeInTheDocument();
    expect(screen.queryByTestId("habilitar-edicion-coordinador")).toBeNull();
    await new Promise((r) => setTimeout(r, 150));
    expect(await contarFilas(tablas, visita!.id!)).toBe(1);
  });

  it("otro técnico: sin botón de habilitar", async () => {
    usuarioActivo.id = "u-otro-tecnico";
    const { visita } = await seedGraph({
      tipoEquipo: tipo,
      estadoVisita: "en_progreso",
      tecnicoId: "u-tecnico",
    });
    await sembrarFilaExistente(visita!.id!);
    render(<Modulo visitaId={visita!.id!} />);
    expect(await screen.findByTestId("aviso-solo-lectura-pruebas")).toBeInTheDocument();
    expect(screen.queryByTestId("habilitar-edicion-coordinador")).toBeNull();
  });

  it("coordinador: botón para habilitar; al pulsarlo edita sin sembrar filas nuevas", async () => {
    usuarioActivo.id = "u-coord";
    usuarioActivo.cargo = "coordinador";
    const { visita } = await seedGraph({
      tipoEquipo: tipo,
      estadoVisita: "en_progreso",
      tecnicoId: "u-tecnico",
    });
    await sembrarFilaExistente(visita!.id!);
    render(<Modulo visitaId={visita!.id!} />);
    expect(screen.queryByTestId("indicador-edicion-coordinador")).toBeNull();
    fireEvent.click(await screen.findByTestId("habilitar-edicion-coordinador"));
    expect(await screen.findByTestId("indicador-edicion-coordinador")).toHaveTextContent(
      "Editando como coordinador"
    );
    expect(screen.queryByTestId("pruebas-solo-lectura")).toBeNull();
    await new Promise((r) => setTimeout(r, 150));
    expect(await contarFilas(tablas, visita!.id!)).toBe(1);
  });

  it("coordinador en en_revision puede habilitar; en aprobada no", async () => {
    usuarioActivo.id = "u-coord";
    usuarioActivo.cargo = "coordinador";
    const rev = await seedGraph({
      tipoEquipo: tipo,
      estadoVisita: "en_revision",
      tecnicoId: "u-tecnico",
    });
    await sembrarFilaExistente(rev.visita!.id!);
    const { unmount } = render(<Modulo visitaId={rev.visita!.id!} />);
    expect(await screen.findByTestId("habilitar-edicion-coordinador")).toBeInTheDocument();
    unmount();
    await db.visitas.update(rev.visita!.id!, { estado_visita: "aprobada" });
    render(<Modulo visitaId={rev.visita!.id!} />);
    expect(await screen.findByTestId("aviso-solo-lectura-pruebas")).toBeInTheDocument();
    expect(screen.queryByTestId("habilitar-edicion-coordinador")).toBeNull();
  });

  it("coordinador con el módulo vacío: avisa que el técnico debe abrirlo y no siembra", async () => {
    usuarioActivo.id = "u-coord";
    usuarioActivo.cargo = "coordinador";
    const { visita } = await seedGraph({
      tipoEquipo: tipo,
      estadoVisita: "en_progreso",
      tecnicoId: "u-tecnico",
    });
    render(<Modulo visitaId={visita!.id!} />);
    expect(await screen.findByTestId("aviso-tecnico-debe-abrir")).toHaveTextContent(
      /técnico asignado debe abrirlo primero/
    );
    expect(screen.queryByTestId("habilitar-edicion-coordinador")).toBeNull();
    await new Promise((r) => setTimeout(r, 150));
    expect(await contarFilas(tablas, visita!.id!)).toBe(0);
  });
});
