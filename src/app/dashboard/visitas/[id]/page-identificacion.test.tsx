import { Suspense } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { makeRole, type RoleContextValue } from "@/test/roles";
import { seedGraph, seedInforme } from "@/test/seed";

// ============================================================
//  #265 — cabecera del workspace: solicitud, informe, estado y enlace
//  al informe (solo si el rol puede ver informes)
// ============================================================

let role: RoleContextValue = makeRole("coordinador");
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/components/role-provider", () => ({ useRole: () => role }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

import VisitaWorkspacePage from "./page";

beforeEach(async () => {
  await resetTestDb();
  role = makeRole("coordinador");
});

async function renderizar(visitaId: string) {
  const params = Object.assign(Promise.resolve({ id: visitaId }), {
    status: "fulfilled",
    value: { id: visitaId },
  });
  render(
    <Suspense fallback={null}>
      <VisitaWorkspacePage params={params} />
    </Suspense>
  );
  await act(async () => {});
}

async function sembrarAprobada(opts: { conPdf?: boolean } = {}) {
  const g = await seedGraph({ estadoVisita: "aprobada" });
  await db.solicitudes.update(g.solicitud!.id!, { numero_solicitud: "SOL-2026-040" });
  const informeId = await seedInforme(g.visita!, { numero: "EYC-2026-050", ...opts });
  window.history.replaceState(null, "", `/dashboard/visitas/${g.visita!.id}`);
  return { ...g, informeId };
}

describe("VisitaWorkspacePage — identificación en la cabecera", () => {
  it("muestra solicitud, informe y estado oficial, con enlace al informe", async () => {
    const { visita, informeId } = await sembrarAprobada({ conPdf: true });
    await renderizar(visita!.id!);

    const id = await screen.findByTestId("identificacion-visita");
    expect(await within(id).findByText("SOL-2026-040")).toBeInTheDocument();
    expect(within(id).getByTestId("estado-informe-visita")).toHaveTextContent("Oficial");
    expect(within(id).getByRole("link", { name: /EYC-2026-050/ })).toHaveAttribute(
      "href",
      `/dashboard/informes/${informeId}`
    );
  });

  it("aprobado sin PDF se marca como 'Aprobado — PDF pendiente'", async () => {
    const { visita } = await sembrarAprobada();
    await renderizar(visita!.id!);
    const id = await screen.findByTestId("identificacion-visita");
    expect(await within(id).findByTestId("estado-informe-visita")).toHaveTextContent(
      "Aprobado — PDF pendiente"
    );
  });

  it("sin permiso de informes el número queda como texto, sin enlace", async () => {
    role = makeRole("coordinador", { deny: [["informes"]] });
    const { visita } = await sembrarAprobada({ conPdf: true });
    await renderizar(visita!.id!);

    const id = await screen.findByTestId("identificacion-visita");
    expect(await within(id).findByText("EYC-2026-050")).toBeInTheDocument();
    expect(within(id).queryByRole("link")).toBeNull();
  });

  it("un informe borrado no cuenta: muestra el aviso de informe faltante y 'Sin informe'", async () => {
    const { visita, informeId } = await sembrarAprobada({ conPdf: true });
    await db.informes.update(informeId, { deleted_at: "2026-03-02T00:00:00Z" });

    await renderizar(visita!.id!);

    expect(await screen.findByText("Esta visita no tiene un informe generado")).toBeInTheDocument();
    expect(await screen.findByText("Sin informe")).toBeInTheDocument();
  });
});
