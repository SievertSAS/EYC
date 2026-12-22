import { AlertTriangle, CheckCircle2, CircleDashed, FileText, RotateCcw } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { EstadoInformeVisita } from "@/lib/informes/estado-informe-visita";
import type { IdentificacionVisita as Identificacion } from "@/lib/informes/cargar-informes-visitas";

const ESTILOS: Record<EstadoInformeVisita, { texto: string; clase: string; Icono: LucideIcon }> = {
  sin_informe: {
    texto: "Sin informe",
    clase: "bg-slate-100 text-slate-500 border-slate-200",
    Icono: CircleDashed,
  },
  aprobado_sin_pdf: {
    texto: "Aprobado — PDF pendiente",
    clase: "bg-amber-100 text-amber-700 border-amber-200",
    Icono: AlertTriangle,
  },
  oficial: {
    texto: "Oficial",
    clase: "bg-emerald-100 text-emerald-700 border-emerald-200",
    Icono: CheckCircle2,
  },
  en_correccion: {
    texto: "En corrección (cliente)",
    clase: "bg-blue-100 text-blue-700 border-blue-200",
    Icono: RotateCcw,
  },
};

/** #265: insignia del estado del informe de una visita. Sin hooks. */
export function EstadoInformeVisitaBadge({
  estado,
  className = "",
}: {
  estado: EstadoInformeVisita;
  className?: string;
}) {
  const { texto, clase, Icono } = ESTILOS[estado];
  return (
    <span
      data-testid="estado-informe-visita"
      data-estado={estado}
      className={`px-2.5 py-1 rounded-full text-xs font-medium border whitespace-nowrap ${clase} ${className}`.trim()}
    >
      <Icono className="w-3 h-3 inline mr-1" aria-hidden />
      {texto}
    </span>
  );
}

/**
 * #265: número de solicitud + número y estado del informe, compacto.
 * `hrefInforme` solo se pasa si el usuario puede ver informes (y fuera de
 * una tarjeta que ya es un enlace); sin él, el número queda como texto.
 */
export function IdentificacionVisita({
  identificacion,
  hrefInforme,
  className = "",
}: {
  identificacion: Identificacion | undefined;
  hrefInforme?: string;
  className?: string;
}) {
  const numeroSolicitud = identificacion?.numeroSolicitud;
  const resumen = identificacion?.resumen ?? { estado: "sin_informe" as const };
  const numeroInforme = resumen.numeroInforme;

  return (
    <div
      data-testid="identificacion-visita"
      className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs ${className}`.trim()}
    >
      <span
        data-testid="numero-solicitud"
        className="font-mono font-medium text-slate-600 whitespace-nowrap"
        title="Número de solicitud"
      >
        {numeroSolicitud ?? "—"}
      </span>
      {numeroInforme &&
        (hrefInforme ? (
          // <a> y no <Link>: navegación dura (ver src/lib/visita-nav.ts), que el
          // Service Worker sabe servir offline.
          <a
            href={hrefInforme}
            data-testid="numero-informe"
            className="inline-flex items-center gap-1 font-mono font-medium text-primary hover:underline whitespace-nowrap"
            title="Ver informe"
          >
            <FileText className="w-3 h-3" aria-hidden />
            {numeroInforme}
          </a>
        ) : (
          <span
            data-testid="numero-informe"
            className="inline-flex items-center gap-1 font-mono font-medium text-slate-600 whitespace-nowrap"
            title="Número de informe"
          >
            <FileText className="w-3 h-3" aria-hidden />
            {numeroInforme}
          </span>
        ))}
      <EstadoInformeVisitaBadge estado={resumen.estado} />
    </div>
  );
}
