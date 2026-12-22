"use client";

import { useEffect, useRef } from "react";
import { Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableHeader } from "@/components/ui/table";
import { cn } from "@/lib/utils";

// ============================================================
//  Layout de listas (#291)
//
//  En escritorio (md+) la lista ocupa el alto de la ventana: la
//  cabecera (título, filtros, pestañas) queda fija y solo la tabla
//  hace scroll, con su encabezado sticky y la paginación visible
//  abajo. El alto descuenta el padding vertical de `main`
//  (md:p-8 → 4rem, lg:p-10 → 5rem; ver dashboard/layout.tsx).
//  En móvil la página conserva su scroll normal (tarjetas).
// ============================================================

const ALTO_FIJO = "md:h-[calc(100dvh-4rem)] lg:h-[calc(100dvh-5rem)]";

export function ListaLayout({
  titulo,
  descripcion,
  acciones,
  filtros,
  altoFijo = true,
  children,
}: {
  titulo: React.ReactNode;
  descripcion?: React.ReactNode;
  /** Controles a la derecha del título (vista, crear...). */
  acciones?: React.ReactNode;
  /** Barra de filtros y pestañas; quedan fijas sobre la tabla. */
  filtros?: React.ReactNode;
  /** `false` cuando el contenido no es una tabla (kanban): scroll normal de página. */
  altoFijo?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div data-testid="lista-layout" className={cn("flex flex-col gap-4", altoFijo && ALTO_FIJO)}>
      <div data-testid="lista-cabecera" className="shrink-0 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div>
            <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">{titulo}</h2>
            {descripcion && (
              <p className="text-slate-500 font-medium text-sm mt-0.5">{descripcion}</p>
            )}
          </div>
          {acciones && <div className="flex items-center gap-2">{acciones}</div>}
        </div>
        {filtros}
      </div>
      <div
        data-testid="lista-contenido"
        className={cn("flex flex-col gap-3", altoFijo && "min-h-0 flex-1")}
      >
        {children}
      </div>
    </div>
  );
}

/** Fila única (que se ajusta al ancho) con búsqueda y filtros. */
export function ListaToolbar({ children }: { children: React.ReactNode }) {
  return (
    <div data-testid="lista-toolbar" className="flex flex-wrap items-center gap-2">
      {children}
    </div>
  );
}

/** Búsqueda de ancho flexible dentro de `ListaToolbar`. */
export function CampoBusqueda({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (valor: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative min-w-48 flex-1 md:max-w-sm">
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="pl-9 rounded-lg border-slate-200 focus:border-primary font-medium h-11 md:h-9"
      />
    </div>
  );
}

/**
 * Tabla de escritorio de una lista: tarjeta que llena el alto disponible,
 * con scroll propio (vertical y horizontal) y encabezado fijo.
 */
export function TablaLista({
  encabezado,
  pagina,
  children,
}: {
  /** La fila de encabezados (`<TableRow>`). */
  encabezado: React.ReactNode;
  /** Página actual: al cambiar, el scroll de la tabla vuelve arriba. */
  pagina: number;
  children: React.ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [pagina]);

  return (
    <Card className="hidden md:flex min-h-0 flex-1 gap-0 py-0 border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
      <Table
        containerProps={
          {
            ref: scrollRef,
            "data-testid": "lista-scroll",
            className: "min-h-0 flex-1 overflow-auto",
          } as React.ComponentProps<"div">
        }
      >
        <TableHeader className="sticky top-0 z-10 bg-slate-50 [&_th]:shadow-[inset_0_-1px_0_var(--color-slate-200)]">
          {encabezado}
        </TableHeader>
        <TableBody>{children}</TableBody>
      </Table>
    </Card>
  );
}
