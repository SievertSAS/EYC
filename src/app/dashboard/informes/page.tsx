"use client";

import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { ConceptoGeneralBadge } from "@/components/concepto-general-badge";
import { useDb } from "@/components/db-provider";
import { useRole } from "@/components/role-provider";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  FileText,
  Building2,
  Radio,
  Calendar,
  ArrowRight,
  Loader2,
  Clock,
  Search,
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
import { fechaIsoColombia } from "@/lib/fecha-informe";
import { Paginacion } from "@/components/listas/paginacion";
import { paginar } from "@/lib/listas/paginacion";
import { EncabezadoOrdenable } from "@/components/listas/encabezado-ordenable";
import { useOrdenTabla } from "@/hooks/use-orden-tabla";
import { ordenarFilas, type AccesoresOrden } from "@/lib/listas/ordenar";
import type { Cliente, Equipo, Informe } from "@/lib/db/types";

// ============================================================
//  Lista de informes con filtros
// ============================================================

type FilterTab = "todos" | "vigentes" | "vencidos";

interface FilaInforme {
  informe: Informe;
  equipo?: Equipo;
  cliente?: Cliente;
}

type ColumnaInforme = "informe" | "cliente" | "equipo" | "fecha" | "concepto" | "vigencia";

// #288: "Vigencia" ordena por fecha de vencimiento (vencidos primero en
// ascendente); el concepto no tiene un orden propio, va por su etiqueta.
const ORDEN_INFORMES: AccesoresOrden<FilaInforme, ColumnaInforme> = {
  informe: (f) => f.informe.numero_informe,
  cliente: (f) => f.cliente?.nombre_cliente,
  equipo: (f) => [f.equipo?.gen_marca, f.equipo?.gen_modelo],
  fecha: (f) => f.informe.fecha_emision,
  concepto: (f) => f.informe.concepto_general,
  vigencia: (f) => f.informe.fecha_vencimiento,
};

// Normaliza para búsqueda insensible a mayúsculas y tildes
const normalizar = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");

export default function InformesPage() {
  const router = useRouter();
  const { isReady } = useDb();
  const { hasPermission } = useRole();
  const [activeFilter, setActiveFilter] = useState<FilterTab>("todos");
  const [search, setSearch] = useState("");
  const [pagina, setPagina] = useState(1);
  // #288: cambiar el orden vuelve a la página 1, igual que la búsqueda.
  const [orden, ordenarPor] = useOrdenTabla<ColumnaInforme>({ onCambio: () => setPagina(1) });

  const informes = useLiveQuery(async () => {
    if (!isReady) return undefined;

    const allInformes = await db.informes.toArray();

    const enriched = await Promise.all(
      allInformes.map(async (informe) => {
        const equipo = await db.equipos.get(informe.equipo_id);
        const ubicacion = await db.ubicaciones_rx.get(informe.ubicacion_id);
        const visita = await db.visitas.get(informe.visita_id);
        const solicitud = visita ? await db.solicitudes.get(visita.solicitud_id) : undefined;
        const cliente = solicitud ? await db.clientes.get(solicitud.cliente_id) : undefined;

        const hoy = fechaIsoColombia();
        const vigente = informe.fecha_vencimiento >= hoy;

        return { informe, equipo, ubicacion, cliente, vigente };
      })
    );

    return enriched;
  }, [isReady]);

  if (!isReady || informes === undefined) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <Loader2 className="w-10 h-10 text-primary animate-spin" />
        <p className="text-slate-500 font-bold">Cargando informes...</p>
      </div>
    );
  }

  if (!hasPermission("informes")) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <FileText className="w-10 h-10 text-red-500" />
        <p className="text-slate-500 font-bold">Acceso restringido</p>
        <p className="text-slate-400 text-sm">
          No tienes permisos para acceder al módulo de informes.
        </p>
      </div>
    );
  }

  const porTab =
    activeFilter === "todos"
      ? informes
      : activeFilter === "vigentes"
        ? informes.filter((i) => i.vigente)
        : informes.filter((i) => !i.vigente);

  // Búsqueda sobre la pestaña activa (los contadores no la reflejan, igual que en visitas)
  const q = normalizar(search.trim());
  const filtered = q
    ? porTab.filter((i) =>
        [
          i.informe.numero_informe,
          i.cliente?.nombre_cliente,
          i.equipo?.gen_marca,
          i.equipo?.gen_modelo,
          i.equipo?.gen_numero_serie,
        ].some((c) => c && normalizar(c).includes(q))
      )
    : porTab;
  // #288: el orden se aplica a toda la lista filtrada, antes de paginar.
  const pag = paginar(ordenarFilas(filtered, orden, ORDEN_INFORMES), pagina);

  const counts = {
    todos: informes.length,
    vigentes: informes.filter((i) => i.vigente).length,
    vencidos: informes.filter((i) => !i.vigente).length,
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">Informes</h2>
        <p className="text-slate-500 font-medium text-sm md:text-lg mt-1">
          Informes técnicos emitidos
        </p>
      </div>

      {/* Buscador */}
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <Input
          className="rounded-lg border-slate-200 focus:border-primary font-medium h-11 pl-10"
          placeholder="Buscar por número, cliente, marca, modelo o serie..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPagina(1);
          }}
        />
      </div>

      {/* Filter tabs */}
      <div className="flex gap-2" role="tablist" aria-label="Filtro de informes">
        {(
          [
            { id: "todos", label: "Todos" },
            { id: "vigentes", label: "Vigentes" },
            { id: "vencidos", label: "Vencidos" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={activeFilter === tab.id}
            onClick={() => {
              setActiveFilter(tab.id);
              setPagina(1);
            }}
            className={`px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
              activeFilter === tab.id
                ? "bg-primary text-white shadow-md"
                : "bg-white text-slate-500 border border-slate-200 hover:bg-primary/5"
            }`}
          >
            {tab.label}
            <span
              className={`ml-1.5 px-1.5 py-0.5 rounded-full text-xs ${
                activeFilter === tab.id ? "bg-white/20" : "bg-slate-100"
              }`}
            >
              {counts[tab.id]}
            </span>
          </button>
        ))}
      </div>

      {/* Lista */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
          <div className="bg-primary/10 p-6 rounded-lg">
            <FileText className="w-10 h-10 text-primary" />
          </div>
          <p className="text-slate-500 font-bold text-lg">
            {q ? "Sin resultados" : "No hay informes"}
          </p>
          <p className="text-slate-400 text-sm">
            {q
              ? "Intenta con otro término de búsqueda."
              : "Los informes se generan automáticamente al aprobar una visita."}
          </p>
        </div>
      ) : (
        <>
          {/* Tabla (escritorio) */}
          <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden hidden md:block">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <EncabezadoOrdenable columna="informe" orden={orden} onOrdenar={ordenarPor}>
                      Informe
                    </EncabezadoOrdenable>
                    <EncabezadoOrdenable columna="cliente" orden={orden} onOrdenar={ordenarPor}>
                      Cliente
                    </EncabezadoOrdenable>
                    <EncabezadoOrdenable columna="equipo" orden={orden} onOrdenar={ordenarPor}>
                      Equipo
                    </EncabezadoOrdenable>
                    <EncabezadoOrdenable columna="fecha" orden={orden} onOrdenar={ordenarPor}>
                      Fecha de informe
                    </EncabezadoOrdenable>
                    <EncabezadoOrdenable columna="concepto" orden={orden} onOrdenar={ordenarPor}>
                      Concepto
                    </EncabezadoOrdenable>
                    <EncabezadoOrdenable columna="vigencia" orden={orden} onOrdenar={ordenarPor}>
                      Vigencia
                    </EncabezadoOrdenable>
                    <TableHead className="w-10" aria-label="Abrir" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pag.items.map(({ informe, equipo, cliente, vigente }) => (
                    <TableRow
                      key={informe.id}
                      className="cursor-pointer group"
                      onClick={() => router.push(`/dashboard/informes/${informe.id}`)}
                    >
                      <TableCell>
                        <p className="font-medium text-slate-900 whitespace-nowrap">
                          {informe.numero_informe}
                        </p>
                        <p className="text-xs text-slate-400">v{informe.version_actual}</p>
                      </TableCell>
                      <TableCell>
                        <p className="text-slate-600 line-clamp-2 max-w-xs">
                          {cliente?.nombre_cliente ?? "—"}
                        </p>
                      </TableCell>
                      <TableCell className="text-slate-600">
                        {equipo?.gen_marca} {equipo?.gen_modelo}
                      </TableCell>
                      <TableCell className="text-slate-600 whitespace-nowrap">
                        {informe.fecha_emision}
                      </TableCell>
                      <TableCell>
                        <ConceptoGeneralBadge
                          concepto={informe.concepto_general}
                          className="whitespace-nowrap"
                        />
                      </TableCell>
                      <TableCell>
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap ${
                            vigente
                              ? "bg-emerald-100 text-emerald-600 border border-emerald-200"
                              : "bg-red-100 text-red-600 border border-red-200"
                          }`}
                        >
                          <Clock className="w-3 h-3 inline mr-1" />
                          {vigente ? "Vigente" : "Vencido"}
                        </span>
                      </TableCell>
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
            {pag.items.map(({ informe, equipo, cliente, vigente }) => (
              <Link key={informe.id} href={`/dashboard/informes/${informe.id}`}>
                <Card className="border border-slate-200 shadow-none hover:border-slate-300 transition-all duration-300 rounded-lg bg-white group cursor-pointer overflow-hidden mb-3">
                  <CardContent className="p-4 sm:p-5 md:p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0 space-y-2">
                        {/* Número de informe */}
                        <div className="flex items-center gap-2">
                          <FileText className="w-4 h-4 text-primary flex-shrink-0" />
                          <p className="font-medium text-slate-900 text-sm sm:text-base">
                            {informe.numero_informe}
                          </p>
                        </div>

                        {/* Cliente y equipo */}
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] sm:text-xs text-slate-500 font-medium">
                          <span className="flex items-center gap-1">
                            <Building2 className="w-3 h-3" />
                            {cliente?.nombre_cliente ?? "—"}
                          </span>
                          <span className="flex items-center gap-1">
                            <Radio className="w-3 h-3" />
                            {equipo?.gen_marca} {equipo?.gen_modelo}
                          </span>
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {informe.fecha_emision}
                          </span>
                        </div>

                        {/* Badges */}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {/* Concepto */}
                          <ConceptoGeneralBadge concepto={informe.concepto_general} />

                          {/* Vigencia */}
                          <span
                            className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                              vigente
                                ? "bg-emerald-100 text-emerald-600 border border-emerald-200"
                                : "bg-red-100 text-red-600 border border-red-200"
                            }`}
                          >
                            <Clock className="w-3 h-3 inline mr-1" />
                            {vigente ? "Vigente" : "Vencido"}
                          </span>

                          {/* Versión */}
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-500 border border-slate-200">
                            v{informe.version_actual}
                          </span>
                        </div>
                      </div>

                      <ArrowRight className="w-5 h-5 text-slate-300 flex-shrink-0 mt-1 group-hover:text-primary transition-colors" />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>

          <Paginacion {...pag} onCambiar={setPagina} />
        </>
      )}
    </div>
  );
}
