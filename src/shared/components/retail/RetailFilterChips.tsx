import { X } from "lucide-react";
import styles from "./RetailFilterChips.module.css";

type ActiveFilter = {
  id: string;
  label: string;
  onRemove: () => void;
};

export function RetailFilterChips({
  filters,
  onClear,
}: {
  filters: ActiveFilter[];
  onClear: () => void;
}) {
  if (filters.length === 0) return null;

  return (
    <div className={styles.chips} role="group" aria-label="Filtros activos">
      {filters.map((filter) => (
        <button
          key={filter.id}
          aria-label={`Quitar filtro ${filter.label}`}
          type="button"
          onClick={filter.onRemove}
        >
          <span>{filter.label}</span>
          <X aria-hidden="true" />
        </button>
      ))}
      {filters.length > 1 && (
        <button className={styles.clear} type="button" onClick={onClear}>
          Limpiar filtros
        </button>
      )}
    </div>
  );
}
