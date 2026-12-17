import { AlertCircle } from "lucide-react";

/** Alerta amarilla — advertencia crítica (si no la sigues, invalidas la prueba o dañas algo) */
export function Alert({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2 p-3 bg-amber-50 rounded-lg border border-amber-200 text-xs text-amber-800 font-medium">
      <AlertCircle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
      <span>{children}</span>
    </div>
  );
}
