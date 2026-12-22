"use client";

import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { OrdenColumna } from "@/lib/listas/ordenar";

/**
 * #288 — Encabezado de una columna ordenable. Un `<button>` dentro del `<th>`
 * (foco y Enter/Espacio nativos) con el indicador de sentido; `aria-sort` va
 * en el `<th>` como pide ARIA para las tablas.
 */
export function EncabezadoOrdenable<C extends string>({
  columna,
  orden,
  onOrdenar,
  className,
  children,
}: {
  columna: C;
  orden: OrdenColumna<C> | null;
  onOrdenar: (columna: C) => void;
  className?: string;
  children: ReactNode;
}) {
  const sentido = orden?.columna === columna ? orden.sentido : null;
  const Icono = sentido === "asc" ? ArrowUp : sentido === "desc" ? ArrowDown : ArrowUpDown;
  return (
    <TableHead
      className={className}
      aria-sort={sentido === "asc" ? "ascending" : sentido === "desc" ? "descending" : "none"}
    >
      <button
        type="button"
        onClick={() => onOrdenar(columna)}
        className={cn(
          "-mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 font-medium hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
          sentido && "text-slate-900"
        )}
      >
        {children}
        <Icono
          aria-hidden
          data-indicador={sentido ?? "ninguno"}
          className={cn("size-3.5 shrink-0", sentido ? "text-primary" : "text-slate-300")}
        />
      </button>
    </TableHead>
  );
}
