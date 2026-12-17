import { useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
  ComboboxValue,
} from "@/components/ui/combobox";
import { useImagenSrc } from "@/hooks/use-imagen-src";
import { CATALOGO_ELEMENTOS_PROTECCION_PERI } from "@/lib/equipos/periapical/inspeccion-items";

// ============================================================
//  Controles de la tabla de elementos de protección de PERIAPICAL (3.A.2):
//  selector sobre el catálogo del paquete y captura compacta de foto.
// ============================================================

/**
 * Selector de elemento de protección: Combobox buscable sobre el catálogo;
 * al elegir "Otro" habilita un input de texto libre. Controlado: el padre
 * pasa `value` (= `descripcion`) y recibe el texto efectivo.
 */
export function ElementoProteccionCombo({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const enCatalogo = CATALOGO_ELEMENTOS_PROTECCION_PERI.includes(value);
  const [modoOtro, setModoOtro] = useState(value !== "" && !enCatalogo);
  const seleccion = modoOtro ? "Otro" : value;

  return (
    <div className="space-y-1">
      <Combobox
        items={CATALOGO_ELEMENTOS_PROTECCION_PERI}
        value={seleccion || null}
        onValueChange={(v: string | null) => {
          if (v === "Otro") {
            setModoOtro(true);
            onChange("");
          } else {
            setModoOtro(false);
            onChange(v ?? "");
          }
        }}
      >
        <ComboboxTrigger className="w-full rounded-lg border border-slate-200 h-7 text-xs font-medium px-1.5 bg-white data-[placeholder]:text-slate-400">
          <ComboboxValue placeholder="Seleccionar elemento" />
        </ComboboxTrigger>
        <ComboboxContent>
          <ComboboxInput placeholder="Buscar..." />
          <ComboboxEmpty>Sin resultados.</ComboboxEmpty>
          <ComboboxList>
            {(item: string) => (
              <ComboboxItem key={item} value={item}>
                {item}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {modoOtro && (
        <Input
          aria-label="Especificar elemento"
          className="rounded-lg h-7 text-xs font-medium border-slate-200 w-full"
          placeholder="Especificar elemento"
          defaultValue={enCatalogo ? "" : value}
          onBlur={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );
}

/** Captura compacta de foto para una fila de tabla (elementos de protección) */
export function ElementoFotoCell({
  evidencia,
  onCapture,
  onRemove,
}: {
  evidencia?: { id?: string; blob_local?: Blob | null; url_storage?: string | null };
  onCapture: (file: File) => void;
  onRemove: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const preview = useImagenSrc(evidencia ?? {});

  function pick(file?: File | null) {
    if (file && file.type.startsWith("image/")) onCapture(file);
  }

  return (
    <>
      {preview ? (
        <div className="relative w-10 h-10">
          {/* eslint-disable-next-line @next/next/no-img-element -- blob local / signed URL, no optimizable */}
          <img
            src={preview}
            alt="Foto"
            className="w-10 h-10 object-cover rounded-lg border border-slate-200"
          />
          <button
            type="button"
            onClick={onRemove}
            className="absolute -top-1.5 -right-1.5 bg-red-500 text-white rounded-full p-0.5 hover:bg-red-600"
            aria-label="Quitar foto"
          >
            <Trash2 className="w-2.5 h-2.5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            pick(e.dataTransfer.files?.[0]);
          }}
          className={`w-10 h-10 border-2 border-dashed rounded-lg flex items-center justify-center transition-colors ${
            dragOver
              ? "border-primary text-primary bg-primary/5"
              : "border-slate-300 text-slate-400 hover:border-primary hover:text-primary"
          }`}
          aria-label="Tomar foto del elemento"
        >
          <Camera className="w-4 h-4" />
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </>
  );
}
