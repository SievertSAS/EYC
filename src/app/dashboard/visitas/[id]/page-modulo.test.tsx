import { Suspense } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";

let moduloParam: string | null = null;
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/components/role-provider", () => ({ useRole: () => ({ role: "coordinador" }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(moduloParam ? { modulo: moduloParam } : {}),
}));

import VisitaWorkspacePage from "./page";

beforeEach(async () => {
  await resetTestDb();
  moduloParam = null;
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

describe("VisitaWorkspacePage — módulo sin componente", () => {
  it("un módulo listado por el paquete sin componente en el mapa muestra la tarjeta de fallback", async () => {
    // VARIOS_RX no tiene paquete: usa los módulos por defecto ("condiciones"…)
    // que el mapa UI no conoce.
    const { visita } = await seedGraph({ tipoEquipo: "VARIOS_RX", estadoVisita: "en_progreso" });
    moduloParam = "condiciones";
    await renderizar(visita!.id!);
    expect(await screen.findByText("Módulo no disponible")).toBeInTheDocument();
    expect(screen.getByText(/Condiciones Ambientales/)).toBeInTheDocument();
  });

  it("el resto de la página sigue funcionando sin ?modulo=", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "VARIOS_RX", estadoVisita: "en_progreso" });
    await renderizar(visita!.id!);
    expect(await screen.findByText("Módulos de captura")).toBeInTheDocument();
    expect(screen.getByText("Condiciones Ambientales")).toBeInTheDocument();
    expect(screen.queryByText("Módulo no disponible")).not.toBeInTheDocument();
  });

  it("un módulo que el tipo ni siquiera lista cae a la vista general (sin tarjeta)", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "VARIOS_RX", estadoVisita: "en_progreso" });
    moduloParam = "grupo-a";
    await renderizar(visita!.id!);
    expect(await screen.findByText("Módulos de captura")).toBeInTheDocument();
    expect(screen.queryByText("Módulo no disponible")).not.toBeInTheDocument();
  });
});
