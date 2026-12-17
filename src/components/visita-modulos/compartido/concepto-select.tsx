export type Concepto = "Conforme" | "No_conforme" | "No_aplica";

export function ConceptoSelect({
  value,
  onChange,
}: {
  value: string | undefined;
  onChange: (v: Concepto) => void;
}) {
  const color =
    value === "Conforme"
      ? "border-emerald-300 bg-emerald-50 text-emerald-700"
      : value === "No_conforme"
        ? "border-red-300 bg-red-50 text-red-700"
        : value === "No_aplica"
          ? "border-slate-300 bg-slate-50 text-slate-500"
          : "border-slate-200 bg-white text-slate-600";
  return (
    <select
      className={`rounded-lg font-bold text-xs h-9 px-2 border ${color} min-w-[120px]`}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value as Concepto)}
    >
      <option value="">Seleccionar</option>
      <option value="Conforme">Conforme</option>
      <option value="No_conforme">No conforme</option>
      <option value="No_aplica">No aplica</option>
    </select>
  );
}
