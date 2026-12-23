"use client";

import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { AlertTriangle, Download, Loader2, ShieldCheck } from "lucide-react";
import { db } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { useDb } from "@/components/db-provider";
import { useRole } from "@/components/role-provider";
import { resumirInformeVisita } from "@/lib/informes/estado-informe-visita";
import { obtenerUrlPdfOficial } from "@/lib/informes/pdf-oficial";

// ============================================================
//  #271 — PDF oficial: con la visita aprobada o enviada no se genera ningún
//  PDF. Se descarga el archivo publicado (Storage, URL firmada) o, si la
//  versión actual no lo tiene (falló la subida), se ofrece publicarlo a quien
//  tiene `informes:editar`.
// ============================================================

const CLASE_BOTON = "rounded-lg font-medium h-12 px-6 flex-1";

function MensajeError({ texto }: { texto: string }) {
  return (
    <div
      role="alert"
      className="flex items-center gap-2 text-sm text-red-700 font-medium bg-red-50 rounded-lg p-3 border border-red-200"
    >
      <AlertTriangle className="w-4 h-4 flex-shrink-0" />
      {texto}
    </div>
  );
}

/** Botón que abre el PDF oficial guardado en `ruta` (`informe_versiones.pdf_url`). */
export function DescargarPdfOficialButton({
  ruta,
  className = CLASE_BOTON,
}: {
  ruta: string;
  className?: string;
}) {
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function descargar() {
    // La pestaña se abre SÍNCRONA, dentro del clic: abrirla después del await
    // de la URL firmada la bloquean los navegadores (Safari en particular).
    const pestaña = window.open("", "_blank");
    if (pestaña) pestaña.opener = null;
    void cargarEn(pestaña);
  }

  async function cargarEn(pestaña: Window | null) {
    setCargando(true);
    setError(null);
    try {
      const r = await obtenerUrlPdfOficial(ruta);
      if (!r.ok) {
        pestaña?.close();
        setError(r.error);
      } else if (pestaña) {
        pestaña.location.href = r.url;
      } else {
        // Ventana bloqueada: se abre en la misma pestaña.
        window.location.assign(r.url);
      }
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 flex-1">
      <Button
        onClick={descargar}
        disabled={cargando}
        className={`${className} bg-primary hover:bg-primary/90 text-white`}
      >
        {cargando ? (
          <Loader2 className="w-4 h-4 animate-spin mr-2" />
        ) : (
          <Download className="w-4 h-4 mr-2" />
        )}
        Descargar PDF oficial
      </Button>
      {error && <MensajeError texto={error} />}
    </div>
  );
}

/** Acciones del PDF oficial de la versión ACTUAL del informe de una visita cerrada. */
export function PdfOficialVisita({ visitaId }: { visitaId: string }) {
  const { isReady } = useDb();
  const { role, hasPermission } = useRole();
  const puedePublicar = hasPermission("informes", "editar");
  const [publicando, setPublicando] = useState(false);
  const [errorPublicar, setErrorPublicar] = useState<string | null>(null);

  const resumen = useLiveQuery(async () => {
    if (!isReady) return undefined;
    const informes = await db.informes.where("visita_id").equals(visitaId).toArray();
    const ids = informes.map((i) => i.id!).filter(Boolean);
    const versiones = ids.length
      ? await db.informe_versiones.where("informe_id").anyOf(ids).toArray()
      : [];
    return resumirInformeVisita(informes, versiones);
  }, [isReady, visitaId]);

  if (!resumen) return null;

  const ruta = resumen.versionActual?.pdf_url;
  if (ruta) return <DescargarPdfOficialButton ruta={ruta} />;

  const informeId = resumen.informe?.id;

  async function publicar() {
    if (!informeId) return;
    setPublicando(true);
    setErrorPublicar(null);
    try {
      // Import dinámico (como en visit-state-machine): jsPDF + Supabase solo al publicar.
      const { publicarVersionOficial } = await import("@/lib/workflow/publicar-informe");
      const r = await publicarVersionOficial(informeId, visitaId, role?.usuarioId);
      if (!r.success) setErrorPublicar(r.error ?? "No se pudo publicar el PDF oficial");
    } finally {
      setPublicando(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 flex-1" data-testid="pdf-oficial-pendiente">
      <div className="flex items-center gap-2 py-3 px-4 bg-amber-50 rounded-lg border border-amber-200">
        <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
        <span className="text-sm font-bold text-amber-700">
          PDF oficial pendiente
          {!(puedePublicar && informeId) &&
            " — un coordinador debe publicar la versión oficial del informe."}
        </span>
      </div>
      {puedePublicar && informeId && (
        <Button
          onClick={publicar}
          disabled={publicando}
          className={`${CLASE_BOTON} bg-emerald-600 hover:bg-emerald-700 text-white`}
        >
          {publicando ? (
            <Loader2 className="w-4 h-4 animate-spin mr-2" />
          ) : (
            <ShieldCheck className="w-4 h-4 mr-2" />
          )}
          Publicar versión oficial
        </Button>
      )}
      {errorPublicar && <MensajeError texto={errorPublicar} />}
    </div>
  );
}
