"use client";

import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, noBorrado } from "@/lib/db";
import { useDb } from "@/components/db-provider";
import { useRole } from "@/components/role-provider";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Radio,
  Search,
  Building2,
  MapPin,
  Hash,
  Calendar,
  ArrowRight,
  Loader2,
  Pencil,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { etiquetaTipoEquipo, tipoEquipoVisible } from "@/lib/db/types";
import { tiposFiltroEquipos } from "@/lib/listas/tipos-filtro-equipos";
import type { Cliente, Equipo, Sede, UbicacionRx } from "@/lib/db/types";
import { formatFechaParcial } from "@/lib/fecha-parcial";
import { EquipoFormDialog } from "@/components/equipo-form-dialog";
import { Paginacion } from "@/components/listas/paginacion";
import { paginar } from "@/lib/listas/paginacion";
import { EncabezadoOrdenable } from "@/components/listas/encabezado-ordenable";
import { useOrdenTabla } from "@/hooks/use-orden-tabla";
import { ordenarFilas, type AccesoresOrden } from "@/lib/listas/ordenar";

// ============================================================
//  Inventario general de equipos — vista consolidada
//  Filtrable por tipo de equipo, marca o cliente
// ============================================================

type FilterType = "todos" | string;

interface FilaEquipo {
  equipo: Equipo;
  ubicacion?: UbicacionRx;
  sede?: Sede;
  cliente?: Cliente;
}

type ColumnaEquipo = "equipo" | "cliente" | "ubicacion" | "serie" | "fabricacion" | "tipo";

// #288: la fecha de fabricación es parcial (YYYY, YYYY-MM o YYYY-MM-DD): el
// orden de texto coincide con el cronológico.
const ORDEN_EQUIPOS: AccesoresOrden<FilaEquipo, ColumnaEquipo> = {
  equipo: (f) => [f.equipo.gen_marca, f.equipo.gen_modelo],
  cliente: (f) => f.cliente?.nombre_cliente,
  ubicacion: (f) => [f.ubicacion?.nombre_servicio, f.sede?.nombre_sede],
  serie: (f) => f.equipo.gen_numero_serie,
  fabricacion: (f) => f.equipo.gen_fecha_fabricacion,
  tipo: (f) => (f.equipo.tipo_equipo ? etiquetaTipoEquipo(f.equipo) : null),
};

export default function EquiposPage() {
  const router = useRouter();
  const { isReady } = useDb();
  const { hasPermission } = useRole();
  const canEditEquipo = hasPermission("equipos", "editar");
  const [search, setSearch] = useState("");
  const [tipoFilter, setTipoFilter] = useState<FilterType>("todos");
  const [pagina, setPagina] = useState(1);
  // #288: cambiar el orden vuelve a la página 1, igual que los filtros.
  const [orden, ordenarPor] = useOrdenTabla<ColumnaEquipo>({ onCambio: () => setPagina(1) });
  const [editEquipo, setEditEquipo] = useState<Equipo | undefined>();
  const [equipoDialogOpen, setEquipoDialogOpen] = useState(false);

  const cambiarTipo = (tipo: FilterType) => {
    setTipoFilter(tipo);
    setPagina(1);
  };

  const data = useLiveQuery(async () => {
    if (!isReady) return undefined;

    const equipos = (await db.equipos.toArray()).filter(noBorrado);

    const enriched = await Promise.all(
      equipos.map(async (equipo) => {
        const ubicacion = await db.ubicaciones_rx.get(equipo.ubicacion_id);
        const sede = ubicacion?.sede_id ? await db.sedes.get(ubicacion.sede_id) : undefined;
        const cliente = sede?.cliente_id ? await db.clientes.get(sede.cliente_id) : undefined;
        return { equipo, ubicacion, sede, cliente };
      })
    );

    return enriched;
  }, [isReady]);

  if (!isReady || data === undefined) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <Loader2 className="w-10 h-10 text-primary animate-spin" />
        <p className="text-slate-500 font-bold">Cargando equipos...</p>
      </div>
    );
  }

  // Filtrar por búsqueda y tipo
  const filtered = data.filter((d) => {
    if (tipoFilter !== "todos" && tipoEquipoVisible(d.equipo) !== tipoFilter) return false;

    if (search) {
      const q = search.toLowerCase();
      const haystack = [
        d.equipo.gen_marca,
        d.equipo.gen_modelo,
        d.equipo.gen_numero_serie,
        etiquetaTipoEquipo(d.equipo),
        d.cliente?.nombre_cliente,
        d.ubicacion?.nombre_servicio,
        d.sede?.nombre_sede,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
  // #288: el orden se aplica a toda la lista filtrada, antes de paginar.
  const pag = paginar(ordenarFilas(filtered, orden, ORDEN_EQUIPOS), pagina);

  // Conteo por tipo
  const tipoCountMap = new Map<string, number>();
  data.forEach((d) => {
    const t = tipoEquipoVisible(d.equipo) ?? "SIN_TIPO";
    tipoCountMap.set(t, (tipoCountMap.get(t) ?? 0) + 1);
  });

  // Chips: solo tipos con paquete que existen en la lista (el portátil con el suyo)
  const activeTipos = tiposFiltroEquipos(data.map((d) => d.equipo));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">Equipos</h2>
        <p className="text-slate-500 font-medium text-sm md:text-lg mt-1">
          Inventario de equipos de rayos X — {data.length} registrados
        </p>
      </div>

      {/* Búsqueda */}
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <Input
          className="pl-10 rounded-lg border-slate-200 focus:border-primary font-medium h-11"
          placeholder="Buscar por marca, modelo, serie, cliente..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPagina(1);
          }}
        />
      </div>

      {/* Filtro por tipo */}
      {activeTipos.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          <button
            onClick={() => cambiarTipo("todos")}
            className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-all flex-shrink-0 ${
              tipoFilter === "todos"
                ? "bg-primary text-white shadow-md"
                : "bg-white text-slate-500 border border-slate-200 hover:bg-primary/5"
            }`}
          >
            Todos
            <span
              className={`ml-1.5 px-1.5 py-0.5 rounded-full text-xs ${
                tipoFilter === "todos" ? "bg-white/20" : "bg-slate-100"
              }`}
            >
              {data.length}
            </span>
          </button>
          {activeTipos.map((tipo) => (
            <button
              key={tipo}
              onClick={() => cambiarTipo(tipoFilter === tipo ? "todos" : tipo)}
              className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-all flex-shrink-0 ${
                tipoFilter === tipo
                  ? "bg-primary text-white shadow-md"
                  : "bg-white text-slate-500 border border-slate-200 hover:bg-primary/5"
              }`}
            >
              {etiquetaTipoEquipo({ tipo_equipo: tipo })}
              <span
                className={`ml-1.5 px-1.5 py-0.5 rounded-full text-xs ${
                  tipoFilter === tipo ? "bg-white/20" : "bg-slate-100"
                }`}
              >
                {tipoCountMap.get(tipo) ?? 0}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Lista */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
          <div className="bg-primary/10 p-6 rounded-lg">
            <Radio className="w-10 h-10 text-primary" />
          </div>
          <p className="text-slate-500 font-bold text-lg">
            {search || tipoFilter !== "todos"
              ? "Sin resultados para esta búsqueda"
              : "No hay equipos registrados"}
          </p>
          <p className="text-slate-400 text-sm">Los equipos se crean desde la ficha del cliente.</p>
        </div>
      ) : (
        <>
          {/* Tabla (escritorio) */}
          <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden hidden md:block">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <EncabezadoOrdenable columna="equipo" orden={orden} onOrdenar={ordenarPor}>
                      Equipo
                    </EncabezadoOrdenable>
                    <EncabezadoOrdenable columna="cliente" orden={orden} onOrdenar={ordenarPor}>
                      Cliente
                    </EncabezadoOrdenable>
                    <EncabezadoOrdenable columna="ubicacion" orden={orden} onOrdenar={ordenarPor}>
                      Ubicación
                    </EncabezadoOrdenable>
                    <EncabezadoOrdenable columna="serie" orden={orden} onOrdenar={ordenarPor}>
                      Serie
                    </EncabezadoOrdenable>
                    <EncabezadoOrdenable columna="fabricacion" orden={orden} onOrdenar={ordenarPor}>
                      Fabricación
                    </EncabezadoOrdenable>
                    <EncabezadoOrdenable columna="tipo" orden={orden} onOrdenar={ordenarPor}>
                      Tipo
                    </EncabezadoOrdenable>
                    {canEditEquipo && <TableHead className="w-10" aria-label="Acciones" />}
                    <TableHead className="w-10" aria-label="Abrir" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pag.items.map(({ equipo, ubicacion, sede, cliente }) => (
                    <TableRow
                      key={equipo.id}
                      className="cursor-pointer group"
                      onClick={() => router.push(`/dashboard/equipos/${equipo.id}`)}
                    >
                      <TableCell>
                        <p className="font-medium text-slate-900 line-clamp-2 max-w-xs">
                          {equipo.gen_marca ?? "Sin marca"} {equipo.gen_modelo ?? ""}
                        </p>
                        {(equipo.gen_fase || equipo.sistema_adquisicion) && (
                          <p className="text-xs text-slate-400">
                            {[equipo.gen_fase?.replace(/_/g, " "), equipo.sistema_adquisicion]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="text-slate-600">
                        {cliente?.nombre_cliente ?? "—"}
                      </TableCell>
                      <TableCell className="text-slate-600">
                        {ubicacion ? (
                          <>
                            <p>{ubicacion.nombre_servicio}</p>
                            {sede?.nombre_sede && (
                              <p className="text-xs text-slate-400">{sede.nombre_sede}</p>
                            )}
                          </>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-slate-600 whitespace-nowrap">
                        {equipo.gen_numero_serie ?? "—"}
                      </TableCell>
                      <TableCell className="text-slate-600 whitespace-nowrap">
                        {formatFechaParcial(equipo.gen_fecha_fabricacion)}
                      </TableCell>
                      <TableCell>
                        {equipo.tipo_equipo ? (
                          <span className="px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap bg-primary/10 text-primary border border-primary/20">
                            {etiquetaTipoEquipo(equipo)}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </TableCell>
                      {canEditEquipo && (
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="rounded-lg text-slate-400 hover:text-primary"
                            aria-label={`Editar equipo ${equipo.gen_marca ?? ""} ${equipo.gen_modelo ?? ""}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditEquipo(equipo);
                              setEquipoDialogOpen(true);
                            }}
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                        </TableCell>
                      )}
                      <TableCell>
                        <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-primary transition-colors" />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {/* Tarjetas (móvil) */}
          <div className="space-y-3 md:hidden">
            {pag.items.map(({ equipo, ubicacion, sede, cliente }) => (
              <Link key={equipo.id} href={`/dashboard/equipos/${equipo.id}`}>
                <Card className="border border-slate-200 shadow-none hover:border-slate-300 transition-all duration-300 rounded-lg bg-white group cursor-pointer overflow-hidden mb-3">
                  <CardContent className="p-4 sm:p-5 md:p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0 space-y-2">
                        {/* Marca / Modelo */}
                        <div className="flex items-center gap-2">
                          <div className="bg-primary/10 p-2 rounded-lg flex-shrink-0">
                            <Radio className="text-primary w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 text-sm sm:text-base truncate">
                              {equipo.gen_marca ?? "Sin marca"} {equipo.gen_modelo ?? ""}
                            </p>
                            {equipo.gen_numero_serie && (
                              <p className="text-[11px] text-slate-400 font-medium flex items-center gap-1">
                                <Hash className="w-3 h-3" />
                                {equipo.gen_numero_serie}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Metadata */}
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] sm:text-xs text-slate-500 font-medium">
                          {cliente && (
                            <span className="flex items-center gap-1">
                              <Building2 className="w-3 h-3" />
                              {cliente.nombre_cliente}
                            </span>
                          )}
                          {ubicacion && (
                            <span className="flex items-center gap-1">
                              <MapPin className="w-3 h-3" />
                              {sede?.nombre_sede ? `${sede.nombre_sede} — ` : ""}
                              {ubicacion.nombre_servicio}
                            </span>
                          )}
                          {equipo.gen_fecha_fabricacion && (
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              {formatFechaParcial(equipo.gen_fecha_fabricacion)}
                            </span>
                          )}
                        </div>

                        {/* Badges */}
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {equipo.tipo_equipo && (
                            <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20">
                              {etiquetaTipoEquipo(equipo)}
                            </span>
                          )}
                          {equipo.gen_fase && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-500 border border-slate-200">
                              {equipo.gen_fase.replace(/_/g, " ")}
                            </span>
                          )}
                          {equipo.sistema_adquisicion && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-500 border border-slate-200">
                              {equipo.sistema_adquisicion}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-2 flex-shrink-0">
                        {canEditEquipo && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="rounded-lg text-slate-400 hover:text-primary"
                            aria-label={`Editar equipo ${equipo.gen_marca ?? ""} ${equipo.gen_modelo ?? ""}`}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setEditEquipo(equipo);
                              setEquipoDialogOpen(true);
                            }}
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                        )}
                        <ArrowRight className="w-5 h-5 text-slate-300 group-hover:text-primary transition-colors" />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>

          <Paginacion {...pag} onCambiar={setPagina} />
        </>
      )}

      {/* Dialog de edición — key fuerza remount para reinicializar el form */}
      {editEquipo && (
        <EquipoFormDialog
          key={editEquipo.id}
          open={equipoDialogOpen}
          onOpenChange={setEquipoDialogOpen}
          ubicacionId={editEquipo.ubicacion_id}
          equipo={editEquipo}
        />
      )}
    </div>
  );
}
