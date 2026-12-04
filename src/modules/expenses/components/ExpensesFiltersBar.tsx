import { SearchableSelect } from "@/shared/components/ui/SearchableSelect";
import type {
  ExpenseCategory,
  ExpenseStatus,
} from '@/modules/expenses/types/expense'
import { Search } from 'lucide-react'
import { RetailFilterChips } from '@/shared/components/retail/RetailFilterChips'
import { getExpenseStatusLabel } from '@/modules/expenses/utils/format-expense'
import { SurfaceCard } from '@/shared/components/ui/SurfaceCard'
import styles from './ExpensesFiltersBar.module.css'
import { getExpenseCategoryLabel } from '@/modules/expenses/utils/expense-category-label'

type ExpensesFiltersBarProps = {
  categories: ExpenseCategory[]
  fromDate: string
  invalidRange: boolean
  searchValue: string
  selectedCategoryId: string
  selectedStatus: 'ALL' | ExpenseStatus
  toDate: string
  onCategoryChange: (value: string) => void
  onFromDateChange: (value: string) => void
  onReset: () => void
  onSearchChange: (value: string) => void
  onStatusChange: (value: 'ALL' | ExpenseStatus) => void
  onToDateChange: (value: string) => void
}

export function ExpensesFiltersBar({
  categories,
  fromDate,
  invalidRange,
  searchValue,
  selectedCategoryId,
  selectedStatus,
  toDate,
  onCategoryChange,
  onFromDateChange,
  onReset,
  onSearchChange,
  onStatusChange,
  onToDateChange,
}: ExpensesFiltersBarProps) {
  const selectedCategory = categories.find((category) => category.id === selectedCategoryId)
  const activeFilters = [
    ...(searchValue.trim() ? [{ id: 'search', label: searchValue.trim(), onRemove: () => onSearchChange('') }] : []),
    ...(selectedStatus !== 'ALL' ? [{ id: 'status', label: getExpenseStatusLabel(selectedStatus), onRemove: () => onStatusChange('ALL') }] : []),
    ...(selectedCategoryId ? [{ id: 'category', label: selectedCategory ? getExpenseCategoryLabel(selectedCategory.name) : 'Categoría', onRemove: () => onCategoryChange('') }] : []),
    ...(fromDate ? [{ id: 'from', label: `Desde ${fromDate.split('-').reverse().join('/')}`, onRemove: () => onFromDateChange('') }] : []),
    ...(toDate ? [{ id: 'to', label: `Hasta ${toDate.split('-').reverse().join('/')}`, onRemove: () => onToDateChange('') }] : []),
  ]

  return (
    <SurfaceCard className={styles.card}>
      <div className={styles.grid}>
        <label className={styles.field}>
          <span className={styles.label}>Buscar gasto</span>
          <span className={styles.inputWithIcon}>
            <Search aria-hidden="true" size={18} />
            <input
              placeholder="Concepto, proveedor..."
              type="search"
              value={searchValue}
              onChange={(event) => onSearchChange(event.target.value)}
            />
          </span>
        </label>

        <label className={styles.field}>
          <span className={styles.label}>Estado</span>
          <SearchableSelect
            aria-label="Estado del gasto"
            className={styles.select}
            value={selectedStatus}
            onChange={(event) =>
              onStatusChange(event.target.value as 'ALL' | ExpenseStatus)
            }
          >
            <option value="ALL">Todos</option>
            <option value="PAID">Pagados</option>
            <option value="PENDING">Pendientes</option>
            <option value="CANCELLED">Cancelados</option>
          </SearchableSelect>
        </label>

        <label className={styles.field}>
          <span className={styles.label}>Categoría</span>
          <SearchableSelect
            aria-label="Categoría del gasto"
            className={styles.select}
            value={selectedCategoryId}
            onChange={(event) => onCategoryChange(event.target.value)}
          >
            <option value="">Todas</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {getExpenseCategoryLabel(category.name)}
              </option>
            ))}
          </SearchableSelect>
        </label>

        <label className={styles.field}>
          <span className={styles.label}>Desde</span>
          <input
            aria-describedby={invalidRange ? 'expense-date-error' : undefined}
            aria-invalid={invalidRange || undefined}
            className={styles.input}
            type="date"
            value={fromDate}
            onChange={(event) => onFromDateChange(event.target.value)}
          />
        </label>

        <label className={styles.field}>
          <span className={styles.label}>Hasta</span>
          <input
            aria-describedby={invalidRange ? 'expense-date-error' : undefined}
            aria-invalid={invalidRange || undefined}
            className={styles.input}
            type="date"
            value={toDate}
            onChange={(event) => onToDateChange(event.target.value)}
          />
        </label>
      </div>
      {invalidRange && (
        <p className={styles.dateError} id="expense-date-error" role="alert">
          La fecha final debe ser igual o posterior a la inicial.
        </p>
      )}
      <RetailFilterChips filters={activeFilters} onClear={onReset} />
    </SurfaceCard>
  )
}
