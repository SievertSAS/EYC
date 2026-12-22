"use client";

import { use, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { ConceptoGeneralBadge } from "@/components/concepto-general-badge";
import { useDb } from "@/components/db-provider";
import { useRole } from "@/components/role-provider";
import { Card, CardContent } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  ArrowLeft,
  FileText,
  Building2,
  Radio,
  Calendar,
  Clock,
  QrCode,
  Hash,
  Download,
  RefreshCw,
  ShieldCheck,
  Loader2,
  AlertCircle,
  AlertTriangle,
  ClipboardCheck,
} from "lucide-react";
import Link from "next/link";
import { generarPreInforme } from "@/lib/pdf/generar-pre-informe";
import { publicarVersionOficial } from "@/lib/workflow/publicar-informe";
import { resolverConceptoReferencia28 } from "@/lib/workflow/concepto-referencia-28";
import { fechaIsoColombia } from "@/lib/fecha-informe";

// ============================================================
//  Detalle de informe con historial de versiones
// ============================================================

const MOTIVO_LABELS: Record<string, string> = {
  emision_inicial: "Emisión inicial",
  correccion_fisico: "Corrección del físico",
  correccion_cliente: "Corrección por cliente",
  actualizacion: "Actualización",
};

const VERSION_ESTADO_BADGE: Record<string, { bg: string; text: string; border: string }> = {
  borrador: {
    bg: "bg-slate-100",
    text: "text-slate-500",
    border: "border-slate-200",
  },
  en_revision: {
    bg: "bg-amber-100",
    text: "text-amber-700",
    border: "border-amber-200",
  },
  aprobado: {
    bg: "bg-emerald-100",
    text: "text-emerald-700",
    border: "border-emerald-200",
  },
  reemplazado: {
    bg: "bg-slate-100",
    text: "text-slate-400",
    border: "border-slate-200",
  },
};

export default function InformeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const informeId = id;
  const { isReady } = useDb();
  const { role, hasPermission } = useRole();
  // Tier 7: la lista de informes exige `hasPermission("informes")`; el detalle
  // no lo hacía. Publicar la versión oficial (QR + hash) es acción de edición
  // → solo roles con `informes:editar` (por defecto, coordinador).
  const puedeVerInformes = hasPermission("informes");
  const puedePublicar = hasPermission("informes", "editar");
  // #265: el enlace de vuelta a la visita solo si el rol puede ver visitas.
  const puedeVerVisitas = hasPermission("visitas");
  const [publicando, setPublicando] = useState(false);
  const [publicarError, setPublicarError] = useState<string | null>(null);

  const data = useLiveQuery(async () => {
    // undefined (no null) mientras la DB abre: useLiveQuery conserva el último
    // resultado al cambiar deps, y un null acá se vería como "no encontrado"
    // en el primer render con isReady=true, antes de que llegue la consulta real.
    if (!isReady) return undefined;
    if (!informeId) return null;

    const informe = await db.informes.get(informeId);
    if (!informe) return null;

    const equipo = await db.equipos.get(informe.equipo_id);
    const ubicacion = await db.ubicaciones_rx.get(informe.ubicacion_id);
    const visita = await db.visitas.get(informe.visita_id);
    const solicitud = visita ? await db.solicitudes.get(visita.solicitud_id) : undefined;
    const cliente = solicitud ? await db.clientes.get(solicitud.cliente_id) : undefined;

    const versiones = await db.informe_versiones.where("informe_id").equals(informeId).toArray();

    // Enriquecer versiones con nombres
    const versionesEnriched = await Promise.all(
      versiones.map(async (v) => {
        const generador = v.generado_por_id ? await db.usuarios.get(v.generado_por_id) : undefined;
        const revisor = v.revisado_por_id ? await db.usuarios.get(v.revisado_por_id) : undefined;
        return { ...v, generador, revisor };
      })
    );

    const hoy = fechaIsoColombia();
    const vigente = informe.fecha_vencimiento >= hoy;

    return {
      informe,
      equipo,
      ubicacion,
      cliente,
      visita,
      solicitud,
      versiones: versionesEnriched.sort((a, b) => b.numero_version - a.numero_version),
      vigente,
    };
  }, [isReady, informeId]);

  if (!isReady || data === undefined) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <Loader2 className="w-10 h-10 text-primary animate-spin" />
        <p className="text-slate-500 font-bold">Cargando informe...</p>
      </div>
    );
  }

  if (!puedeVerInformes) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <ShieldCheck className="w-10 h-10 text-red-500" />
        <p className="text-slate-500 font-bold">Acceso restringido</p>
        <p className="text-slate-400 text-sm">No tienes permisos para ver informes.</p>
      </div>
    );
  }

  if (data === null) {
    return (
      <div className="space-y-6">
        <Link
          href="/dashboard/informes"
          className="flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-primary transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Volver a informes
        </Link>
        <div className="flex flex-col items-center justify-center py-20 gap-4">
          <AlertCircle className="w-10 h-10 text-red-500" />
          <p className="text-slate-500 font-bold">Informe no encontrado</p>
        </div>
      </div>
    );
  }

  const { informe, equipo, cliente, visita, solicitud, versiones, vigente } = data;
  const etiquetaVisita = solicitud?.numero_solicitud ?? "Visita";
  const versionActual = versiones.find((v) => v.numero_version === informe.version_actual);

  async function handleRegenerar() {
    if (!visita) return;
    try {
      // Un informe emitido antes del corte conserva su 2.8 "NO APLICA".
      const conceptoReferencia28 = await resolverConceptoReferencia28(visita.id!);
      const blob = await generarPreInforme(visita.id!, {
        usuarioGeneradorId: role?.usuarioId,
        conceptoReferencia28,
      });
      if (blob) {
        const url = URL.createObjectURL(blob);
        window.open(url, "_blank");
      }
    } catch (err) {
      console.error("[Informe] Error al regenerar PDF:", err);
    }
  }

  async function handlePublicar() {
    if (!informe.id || !visita?.id) return;
    setPublicando(true);
    setPublicarError(null);
    try {
      const result = await publicarVersionOficial(informe.id, visita.id, role?.usuarioId);
      if (!result.success) setPublicarError(result.error ?? "Error desconocido");
    } finally {
      setPublicando(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Navegación */}
      <Link
        href="/dashboard/informes"
        className="flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-primary transition-colors"
      >
        <ArrowLeft className="w-4 h-4" /> Volver a informes
      </Link>

      {/* Header */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 md:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-lg sm:text-xl md:text-2xl font-semibold text-slate-900 tracking-tight">
                {informe.numero_informe}
              </h2>
              <p className="text-sm text-slate-500 font-medium">{cliente?.nombre_cliente}</p>
              {visita?.id && (
                <p
                  data-testid="visita-del-informe"
                  className="flex items-center gap-1 text-xs text-slate-500 font-medium"
                >
                  <ClipboardCheck className="w-3 h-3" aria-hidden />
                  {puedeVerVisitas ? (
                    // <a> y no <Link>: navegación dura al workspace (ver
                    // src/lib/visita-nav.ts), que el Service Worker sirve offline.
                    <a
                      href={`/dashboard/visitas/${visita.id}`}
                      aria-label={`Ver visita ${etiquetaVisita}`}
                      className="font-mono text-primary hover:underline"
                    >
                      {etiquetaVisita}
                    </a>
                  ) : (
                    <span className="font-mono">{etiquetaVisita}</span>
                  )}
                </p>
              )}
            </div>
            <ConceptoGeneralBadge concepto={informe.concepto_general} />
          </div>

          {/* Metadata grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-400">Equipo</p>
              <p className="text-sm font-bold text-slate-700">
                {equipo?.gen_marca} {equipo?.gen_modelo}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-400">Fecha de informe</p>
              <p className="text-sm font-bold text-slate-700">{informe.fecha_emision}</p>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-400">Vencimiento</p>
              <p className={`text-sm font-bold ${vigente ? "text-emerald-600" : "text-red-600"}`}>
                {informe.fecha_vencimiento}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-400">QR Token</p>
              <p className="text-xs font-mono text-slate-500 truncate">
                {informe.qr_token.substring(0, 8)}...
              </p>
            </div>
          </div>

          {/* Versión oficial: hash / estado de publicación */}
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-100 space-y-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-slate-400" />
              <span className="text-xs font-medium text-slate-600">
                Versión oficial (v{informe.version_actual})
              </span>
            </div>
            {versionActual?.pdf_hash ? (
              <p className="text-[11px] font-mono text-slate-500 break-all">
                SHA-256: {versionActual.pdf_hash}
              </p>
            ) : (
              <p className="text-xs text-amber-600 font-bold">
                Aún no se ha publicado el PDF oficial con QR de verificación.
              </p>
            )}
            {publicarError && (
              <div className="flex items-center gap-2 text-xs text-red-600 font-bold">
                <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                {publicarError}
              </div>
            )}
          </div>

          {/* Acciones */}
          <div className="flex flex-wrap gap-3 pt-2">
            {!versionActual?.pdf_hash && puedePublicar && (
              <Button
                onClick={handlePublicar}
                disabled={publicando || !visita}
                className="rounded-lg font-medium bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {publicando ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4 mr-2" />
                )}
                Publicar versión oficial
              </Button>
            )}
            <Button
              onClick={handleRegenerar}
              variant="outline"
              className="rounded-lg font-medium border-slate-200"
            >
              <RefreshCw className="w-4 h-4 mr-2" />
              Regenerar PDF (vista rápida)
            </Button>
            {versionActual?.pdf_hash && (
              <a
                href={`/verificar/${informe.qr_token}`}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({
                  variant: "outline",
                  className: "rounded-lg font-medium border-slate-200",
                })}
              >
                <QrCode className="w-4 h-4 mr-2" />
                Ver página de verificación
              </a>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Historial de versiones */}
      <div>
        <h3 className="text-base md:text-xl font-semibold text-slate-800 tracking-tight mb-4">
          Historial de Versiones
        </h3>
        <div className="space-y-3">
          {versiones.map((version) => {
            const estadoBadge = VERSION_ESTADO_BADGE[version.estado ?? "borrador"];
            return (
              <Card
                key={version.id}
                className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden"
              >
                <CardContent className="p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-slate-900">
                          Versión {version.numero_version}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-medium ${estadoBadge.bg} ${estadoBadge.text} border ${estadoBadge.border}`}
                        >
                          {version.estado}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 font-medium">
                        {MOTIVO_LABELS[version.motivo_cambio ?? ""] ?? version.motivo_cambio}
                        {version.descripcion_cambio && ` — ${version.descripcion_cambio}`}
                      </p>
                      <div className="flex flex-wrap gap-x-4 text-[11px] text-slate-400 font-medium">
                        {version.generador && <span>Generado: {version.generador.nombre}</span>}
                        {version.revisor && <span>Revisado: {version.revisor.nombre}</span>}
                        <span>
                          {version.fecha_generacion
                            ? new Date(version.fecha_generacion).toLocaleDateString()
                            : ""}
                        </span>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}
