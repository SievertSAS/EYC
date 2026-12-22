"use client";

import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, noBorrado } from "@/lib/db";
import { useDb } from "@/components/db-provider";
import { useRole } from "@/components/role-provider";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Building2, Search, Plus, MapPin, ArrowRight, Loader2, Radio } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClienteFormDialog } from "@/components/cliente-form-dialog";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { Paginacion } from "@/components/listas/paginacion";
import { paginar } from "@/lib/listas/paginacion";
import { EncabezadoOrdenable } from "@/components/listas/encabezado-ordenable";
import { useOrdenTabla } from "@/hooks/use-orden-tabla";
import { ordenarFilas, type AccesoresOrden } from "@/lib/listas/ordenar";
import type { Cliente } from "@/lib/db/types";

// ============================================================
//  Lista de clientes con búsqueda
// ============================================================

interface FilaCliente {
  cliente: Cliente;
  sedes: number;
  equipos: number;
}

type ColumnaCliente = "cliente" | "nit" | "naturaleza" | "sedes" | "equipos";

// #288: el NIT son dígitos; se ordena por valor numérico cuando lo es.
const ORDEN_CLIENTES: AccesoresOrden<FilaCliente, ColumnaCliente> = {
  cliente: (f) => f.cliente.nombre_cliente,
  nit: (f) => (/^\d+$/.test(f.cliente.nit ?? "") ? Number(f.cliente.nit) : f.cliente.nit),
  naturaleza: (f) => f.cliente.naturaleza,
  sedes: (f) => f.sedes,
  equipos: (f) => f.equipos,
};

export default function ClientesPage() {
  const router = useRouter();
  const { isReady } = useDb();
  const { hasPermission } = useRole();
  const canCreate = hasPermission("clientes", "crear");
  const [search, setSearch] = useState("");
  const [pagina, setPagina] = useState(1);
  // #288: cambiar el orden vuelve a la página 1, igual que la búsqueda.
  const [orden, ordenarPor] = useOrdenTabla<ColumnaCliente>({ onCambio: () => setPagina(1) });
  const [dialogOpen, setDialogOpen] = useState(false);

  const data = useLiveQuery(async () => {
    if (!isReady) return undefined;

    const clientes = (await db.clientes.toArray()).filter(noBorrado);

    // Enriquecer con conteo de sedes y equipos
    const enriched = await Promise.all(
      clientes.map(async (cliente) => {
        const sedes = await db.sedes
          .where("cliente_id")
          .equals(cliente.id!)
          .filter(noBorrado)
          .count();

        // Contar equipos: sedes → ubicaciones → equipos
        const sedesList = (await db.sedes.where("cliente_id").equals(cliente.id!).toArray()).filter(
          noBorrado
        );
        const sedeIds = sedesList.map((s) => s.id!);
        let equiposCount = 0;
        for (const sedeId of sedeIds) {
          const ubis = (await db.ubicaciones_rx.where("sede_id").equals(sedeId).toArray()).filter(
            noBorrado
          );
          for (const ubi of ubis) {
            const eqCount = await db.equipos
              .where("ubicacion_id")
              .equals(ubi.id!)
              .filter(noBorrado)
              .count();
            equiposCount += eqCount;
          }
        }

        return { cliente, sedes, equipos: equiposCount };
      })
    );

    return enriched;
  }, [isReady]);

  if (!isReady || data === undefined) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <Loader2 className="w-10 h-10 text-primary animate-spin" />
        <p className="text-slate-500 font-bold">Cargando clientes...</p>
      </div>
    );
  }

  // Filtrar por búsqueda
  const filtered = search.trim()
    ? data.filter(
        ({ cliente }) =>
          cliente.nombre_cliente.toLowerCase().includes(search.toLowerCase()) ||
          cliente.nit.includes(search)
      )
    : data;
  // #288: el orden se aplica a toda la lista filtrada, antes de paginar.
  const pag = paginar(ordenarFilas(filtered, orden, ORDEN_CLIENTES), pagina);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">Clientes</h2>
          <p className="text-slate-500 font-medium text-sm md:text-lg mt-1">
            {data.length} cliente{data.length !== 1 ? "s" : ""} registrado
            {data.length !== 1 ? "s" : ""}
          </p>
        </div>
        {canCreate && (
          <Button
            className="rounded-lg font-medium bg-primary hover:bg-primary/90 text-white h-11 px-5"
            onClick={() => setDialogOpen(true)}
          >
            <Plus className="w-4 h-4 mr-2" />
            <span className="hidden sm:inline">Nuevo Cliente</span>
            <span className="sm:hidden">Nuevo</span>
          </Button>
        )}
      </div>

      {/* Buscador */}
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <Input
          className="rounded-lg border-slate-200 focus:border-primary font-medium h-11 pl-10"
          placeholder="Buscar por nombre o NIT..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPagina(1);
          }}
        />
      </div>

      {/* Lista */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
          <div className="bg-primary/10 p-6 rounded-lg">
            <Building2 className="w-10 h-10 text-primary" />
          </div>
          <p className="text-slate-500 font-bold text-lg">
            {search ? "Sin resultados" : "No hay clientes"}
          </p>
          <p className="text-slate-400 text-sm">
            {search
              ? "Intenta con otro término de búsqueda."
              : "Crea tu primer cliente para comenzar."}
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
                    <EncabezadoOrdenable columna="cliente" orden={orden} onOrdenar={ordenarPor}>
                      Cliente
                    </EncabezadoOrdenable>
                    <EncabezadoOrdenable columna="nit" orden={orden} onOrdenar={ordenarPor}>
                      NIT
                    </EncabezadoOrdenable>
                    <EncabezadoOrdenable columna="naturaleza" orden={orden} onOrdenar={ordenarPor}>
                      Naturaleza
                    </EncabezadoOrdenable>
                    <EncabezadoOrdenable
                      columna="sedes"
                      orden={orden}
                      onOrdenar={ordenarPor}
                      className="text-center"
                    >
                      Sedes
                    </EncabezadoOrdenable>
                    <EncabezadoOrdenable
                      columna="equipos"
                      orden={orden}
                      onOrdenar={ordenarPor}
                      className="text-center"
                    >
                      Equipos
                    </EncabezadoOrdenable>
                    <TableHead className="w-10" aria-label="Abrir" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pag.items.map(({ cliente, sedes, equipos }) => (
                    <TableRow
                      key={cliente.id}
                      className="cursor-pointer group"
                      onClick={() => router.push(`/dashboard/clientes/${cliente.id}`)}
                    >
                      <TableCell>
                        <p className="font-medium text-slate-900 line-clamp-2 max-w-xs">
                          {cliente.nombre_cliente}
                        </p>
                      </TableCell>
                      <TableCell className="text-slate-600 whitespace-nowrap">
                        {cliente.nit}
                        {cliente.digito_verificacion ? `-${cliente.digito_verificacion}` : ""}
                      </TableCell>
                      <TableCell className="text-slate-600 capitalize">
                        {cliente.naturaleza ?? "—"}
                      </TableCell>
                      <TableCell className="text-center">
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-500 border border-slate-200">
                          {sedes}
                        </span>
                      </TableCell>
                      <TableCell className="text-center">
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20">
                          {equipos}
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
            {pag.items.map(({ cliente, sedes, equipos }) => (
              <Link key={cliente.id} href={`/dashboard/clientes/${cliente.id}`}>
                <Card className="border border-slate-200 shadow-none hover:border-slate-300 transition-all duration-300 rounded-lg bg-white group cursor-pointer overflow-hidden mb-3">
                  <CardContent className="p-4 sm:p-5 md:p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div className="bg-primary/10 p-2.5 rounded-lg flex-shrink-0 mt-0.5">
                          <Building2 className="text-primary w-5 h-5" />
                        </div>
                        <div className="min-w-0 space-y-1.5">
                          <p className="font-medium text-slate-900 text-sm sm:text-base truncate">
                            {cliente.nombre_cliente}
                          </p>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] sm:text-xs text-slate-500 font-medium">
                            <span>NIT: {cliente.nit}</span>
                            {cliente.naturaleza && (
                              <span className="capitalize">{cliente.naturaleza}</span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-500 border border-slate-200 flex items-center gap-1">
                              <MapPin className="w-3 h-3" />
                              {sedes} sede{sedes !== 1 ? "s" : ""}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20 flex items-center gap-1">
                              <Radio className="w-3 h-3" />
                              {equipos} equipo{equipos !== 1 ? "s" : ""}
                            </span>
                          </div>
                        </div>
                      </div>
                      <ArrowRight className="w-5 h-5 text-slate-300 flex-shrink-0 mt-2 group-hover:text-primary transition-colors" />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>

          <Paginacion {...pag} onCambiar={setPagina} />
        </>
      )}

      {/* Dialog crear cliente */}
      <ClienteFormDialog open={dialogOpen} onOpenChange={setDialogOpen} />
    </div>
  );
}
