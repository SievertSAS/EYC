import { Suspense } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { makeRole, type RoleContextValue } from "@/test/roles";
import { seedGraph, seedInforme } from "@/test/seed";

// ============================================================
//  /dashboard/informes/[id] — #265: enlace de vuelta a la visita
// ============================================================

let role: RoleContextValue = makeRole("coordinador");
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/components/role-provider", () => ({ useRole: () => role }));
vi.mock("@/lib/pdf/generar-pre-informe", () => ({ generarPreInforme: vi.fn() }));
vi.mock("@/lib/workflow/publicar-informe", () => ({ publicarVersionOficial: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

import InformeDetailPage from "./page";

beforeEach(async () => {
  await resetTestDb();
  role = makeRole("coordinador");
});

async function renderizar(informeId: string) {
  const params = Object.assign(Promise.resolve({ id: informeId }), {
    status: "fulfilled",
    value: { id: informeId },
  });
  render(
    <Suspense fallback={null}>
      <InformeDetailPage params={params} />
    </Suspense>
  );
  await act(async () => {});
}

async function sembrar() {
  const g = await seedGraph({ estadoVisita: "aprobada" });
  await db.solicitudes.update(g.solicitud!.id!, { numero_solicitud: "SOL-2026-060" });
  const informeId = await seedInforme(g.visita!, { numero: "EYC-2026-070", conPdf: true });
  return { ...g, informeId };
}

describe("InformeDetailPage — enlace a la visita", () => {
  it("con permiso de visitas enlaza a la visita, identificada por su solicitud", async () => {
    const { visita, informeId } = await sembrar();
    await renderizar(informeId);

    const enlace = await screen.findByRole("link", { name: /Ver visita/ });
    expect(enlace).toHaveAttribute("href", `/dashboard/visitas/${visita!.id}`);
    expect(enlace).toHaveTextContent("SOL-2026-060");
  });

  it("sin permiso de visitas muestra la solicitud como texto, sin enlace", async () => {
    role = makeRole("coordinador", { deny: [["visitas"]] });
    const { informeId } = await sembrar();
    await renderizar(informeId);

    expect(await screen.findByTestId("visita-del-informe")).toHaveTextContent("SOL-2026-060");
    expect(screen.queryByRole("link", { name: /Ver visita/ })).toBeNull();
  });
});

describe("InformeDetailPage — PDF oficial (#271)", () => {
  it("no ofrece regenerar el PDF: solo descargar el oficial guardado", async () => {
    const { informeId } = await sembrar();
    await renderizar(informeId);

    expect(
      await screen.findByRole("button", { name: /Descargar PDF oficial/i })
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Regenerar/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Publicar versión oficial/i })).toBeNull();
  });

  it("versión sin PDF: Publicar para quien tiene permiso, sin descarga ni regenerar", async () => {
    const g = await seedGraph({ estadoVisita: "aprobada" });
    const informeId = await seedInforme(g.visita!, { numero: "EYC-2026-071" });
    await renderizar(informeId);

    expect(
      await screen.findByRole("button", { name: /Publicar versión oficial/i })
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Descargar PDF oficial/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Regenerar/i })).toBeNull();
  });

  it("historial: una versión por reapertura se etiqueta 'Corrección interna'", async () => {
    const { informeId } = await sembrar();
    await db.informes.update(informeId, { version_actual: 2 });
    await db.informe_versiones.add({
      id: `${informeId}-v2`,
      informe_id: informeId,
      numero_version: 2,
      motivo_cambio: "correccion_fisico",
      fecha_generacion: "2026-04-01",
      estado: "aprobado",
      sync_status: "synced",
      last_modified: "2026-04-01",
    });
    await renderizar(informeId);

    expect(await screen.findByText("Corrección interna")).toBeInTheDocument();
  });
});
