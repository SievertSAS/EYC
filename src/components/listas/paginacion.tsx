"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Controles de paginación bajo un listado. Recibe el resultado de
 * `paginar()`; si todo cabe en una página no pinta nada.
 */
export function Paginacion({
  pagina,
  totalPaginas,
  desde,
  hasta,
  total,
  onCambiar,
}: {
  pagina: number;
  totalPaginas: number;
  desde: number;
  hasta: number;
  total: number;
  onCambiar: (pagina: number) => void;
}) {
  if (totalPaginas <= 1) return null;

  // Los controles están bajo el listado: sin esto, la página nueva se ve
  // desde el final.
  function irA(nueva: number) {
    onCambiar(nueva);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <nav
      aria-label="Paginación"
      className="flex flex-col items-center gap-2 sm:flex-row sm:justify-between"
    >
      <p className="text-xs text-slate-500" aria-live="polite">
        Mostrando {desde}–{hasta} de {total}
      </p>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={pagina <= 1} onClick={() => irA(pagina - 1)}>
          <ChevronLeft />
          Anterior
        </Button>
        <span className="text-xs font-medium whitespace-nowrap text-slate-600">
          Página {pagina} de {totalPaginas}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={pagina >= totalPaginas}
          onClick={() => irA(pagina + 1)}
        >
          Siguiente
          <ChevronRight />
        </Button>
      </div>
    </nav>
  );
}
