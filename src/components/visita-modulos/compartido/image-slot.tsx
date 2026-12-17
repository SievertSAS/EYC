import { useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { useImagenSrc } from "@/hooks/use-imagen-src";

export function ImageSlot({
  label,
  evidencia,
  onCapture,
  onRemove,
}: {
  label: string;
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
    <div className="space-y-2">
      <p className="text-xs font-medium text-slate-400">{label}</p>
      {preview ? (
        <div className="relative rounded-lg overflow-hidden border border-slate-200">
          <img src={preview} alt={label} className="w-full h-48 object-cover" />
          <button
            type="button"
            onClick={onRemove}
            className="absolute top-2 right-2 bg-red-500 text-white p-1.5 rounded-lg hover:bg-red-600"
          >
            <Trash2 className="w-3.5 h-3.5" />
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
          className={`w-full h-32 border-2 border-dashed rounded-lg flex flex-col items-center justify-center gap-2 transition-colors ${
            dragOver
              ? "border-primary text-primary bg-primary/5"
              : "border-slate-300 text-slate-400 hover:border-primary hover:text-primary"
          }`}
        >
          <Camera className="w-6 h-6" />
          <span className="text-xs font-bold">Tomar foto, elegir o arrastrar</span>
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
    </div>
  );
}
