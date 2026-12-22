import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { makeRole, type RoleContextValue } from "@/test/roles";
import { seedGraph, seedInforme } from "@/test/seed";

// ============================================================
//  /dashboard/revision — #265: identificación de cada visita en la cola
// ============================================================

let role: RoleContextValue = makeRole("coordinador");
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/components/role-provider", () => ({ useRole: () => role }));

import RevisionPage from "./page";

beforeEach(async () => {
  await resetTestDb();
  role = makeRole("coordinador");
});

describe("RevisionPage — identificación de la visita", () => {
  it("cada tarjeta muestra número de solicitud, número y estado del informe", async () => {
    const nueva = await seedGraph({ estadoVisita: "en_revision" });
    await db.clientes.update(nueva.cliente.id!, { nombre_cliente: "Clínica Nueva" });
    await db.solicitudes.update(nueva.solicitud!.id!, { numero_solicitud: "SOL-2026-020" });

    // Re-revisión tras ajustes pedidos por el cliente: ya tiene informe
    const corregida = await seedGraph({ estadoVisita: "en_revision" });
    await db.clientes.update(corregida.cliente.id!, { nombre_cliente: "Clínica Corregida" });
    await db.solicitudes.update(corregida.solicitud!.id!, { numero_solicitud: "SOL-2026-021" });
    await seedInforme(corregida.visita!, {
      numero: "EYC-2026-030",
      estado: "correccion_cliente",
      conPdf: true,
    });

    render(<RevisionPage />);

    const tarjetaNueva = (await screen.findByText("Clínica Nueva")).closest("a")!;
    expect(await within(tarjetaNueva).findByText("SOL-2026-020")).toBeInTheDocument();
    expect(within(tarjetaNueva).getByTestId("estado-informe-visita")).toHaveTextContent(
      "Sin informe"
    );

    const tarjetaCorregida = screen.getByText("Clínica Corregida").closest("a")!;
    expect(within(tarjetaCorregida).getByText("SOL-2026-021")).toBeInTheDocument();
    expect(within(tarjetaCorregida).getByText("EYC-2026-030")).toBeInTheDocument();
    expect(within(tarjetaCorregida).getByTestId("estado-informe-visita")).toHaveTextContent(
      "En corrección (cliente)"
    );
  });
});
