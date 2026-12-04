import {
  Children,
  Fragment,
  forwardRef,
  isValidElement,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { Check, Search } from "lucide-react";
import { joinClassNames } from "@/shared/utils/join-class-names";
import styles from "./SearchableSelect.module.css";

type SearchableOption = {
  disabled: boolean;
  key: string;
  label: string;
  value: string;
};

type SearchableSelectProps = Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  "multiple" | "size"
> & {
  emptyMessage?: string;
  searchPlaceholder?: string;
};

function getNodeText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }

  return Children.toArray(node).map(getNodeText).join("").trim();
}

function getOptions(children: ReactNode): SearchableOption[] {
  const options: SearchableOption[] = [];

  function visit(nodes: ReactNode) {
    Children.forEach(nodes, (node) => {
      if (!isValidElement(node)) {
        return;
      }

      if (node.type === Fragment || node.type === "optgroup") {
        visit(node.props.children as ReactNode);
        return;
      }

      if (node.type !== "option") {
        return;
      }

      const label = getNodeText(node.props.children as ReactNode);
      const value = String(node.props.value ?? label);
      options.push({
        disabled: Boolean(node.props.disabled),
        key: `${value}-${options.length}`,
        label,
        value,
      });
    });
  }

  visit(children);
  return options;
}

function normalizeValue(value: SelectHTMLAttributes<HTMLSelectElement>["value"]) {
  if (Array.isArray(value)) {
    return String(value[0] ?? "");
  }

  return value === undefined || value === null ? "" : String(value);
}

export const SearchableSelect = forwardRef<
  HTMLSelectElement,
  SearchableSelectProps
>(function SearchableSelect(
  {
    "aria-describedby": ariaDescribedBy,
    "aria-invalid": ariaInvalid,
    "aria-label": ariaLabel,
    "aria-labelledby": ariaLabelledBy,
    autoFocus,
    children,
    className,
    defaultValue,
    disabled,
    emptyMessage,
    id,
    onBlur,
    onChange,
    onFocus,
    required,
    searchPlaceholder,
    style,
    title,
    value,
    ...selectProps
  },
  forwardedRef,
) {
  const generatedId = useId();
  const selectId = id ?? `searchable-select-${generatedId}`;
  const listboxId = `${selectId}-listbox`;
  const nativeSelectRef = useRef<HTMLSelectElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const options = useMemo(() => getOptions(children), [children]);
  const fallbackValue =
    normalizeValue(defaultValue) || options.find((option) => !option.disabled)?.value || "";
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState(fallbackValue);
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [menuPosition, setMenuPosition] = useState<{
    left: number;
    width: number;
    top?: number;
    bottom?: number;
    maxHeight?: number;
  }>({ left: 0, top: 0, width: 240 });
  const currentValue = isControlled ? normalizeValue(value) : internalValue;
  const selectedOption = options.find((option) => option.value === currentValue);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filteredOptions = options.filter((option) =>
    option.label.toLocaleLowerCase().includes(normalizedQuery),
  );
  const isEnglish =
    typeof document !== "undefined" &&
    document.documentElement.lang.toLocaleLowerCase().startsWith("en");

  useImperativeHandle(forwardedRef, () => nativeSelectRef.current as HTMLSelectElement);

  useEffect(() => {
    if (autoFocus) {
      triggerRef.current?.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    if (isControlled || options.length === 0) {
      return;
    }

    const nativeValue = nativeSelectRef.current?.value;
    if (nativeValue !== undefined && nativeValue !== internalValue) {
      setInternalValue(nativeValue);
      return;
    }

    if (!options.some((option) => option.value === internalValue)) {
      setInternalValue(fallbackValue);
    }
  }, [fallbackValue, internalValue, isControlled, options]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function updatePosition() {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) {
        return;
      }

      const gutter = 8;
      const gap = 6;
      const width = Math.min(Math.max(rect.width, 220), window.innerWidth - gutter * 2);
      const spaceAbove = rect.top - gap - gutter;
      const spaceBelow = window.innerHeight - rect.bottom - gap - gutter;
      const openAbove = spaceBelow < 320 && spaceAbove > spaceBelow;

      setMenuPosition({
        left: Math.max(gutter, Math.min(rect.left, window.innerWidth - width - gutter)),
        top: openAbove ? undefined : Math.max(gutter, rect.bottom + gap),
        bottom: openAbove ? Math.max(gutter, window.innerHeight - rect.top + gap) : undefined,
        maxHeight: Math.max(0, openAbove ? spaceAbove : spaceBelow),
        width,
      });
    }

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (
        !rootRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setIsOpen(false);
      }
    }

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    document.addEventListener("mousedown", handlePointerDown);
    const focusFrame = window.requestAnimationFrame(() => searchRef.current?.focus({ preventScroll: true }));

    return () => {
      window.cancelAnimationFrame(focusFrame);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [isOpen]);

  function closeMenu({ restoreFocus = false } = {}) {
    setIsOpen(false);
    setQuery("");
    if (restoreFocus) {
      window.requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }

  function commitValue(nextValue: string) {
    if (!isControlled) {
      setInternalValue(nextValue);
    }

    const nativeSelect = nativeSelectRef.current;
    if (nativeSelect) {
      nativeSelect.value = nextValue;
      nativeSelect.dispatchEvent(new Event("change", { bubbles: true }));
    }

    closeMenu({ restoreFocus: true });
  }

  function handleNativeChange(event: ChangeEvent<HTMLSelectElement>) {
    if (!isControlled) {
      setInternalValue(event.target.value);
    }
    onChange?.(event);
  }

  return (
    <div className={styles.root} ref={rootRef}>
      <button
        aria-controls={listboxId}
        aria-describedby={ariaDescribedBy}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-invalid={ariaInvalid}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-required={required}
        className={joinClassNames(styles.trigger, className)}
        disabled={disabled}
        id={selectId}
        ref={triggerRef}
        style={style}
        title={title}
        type="button"
        onClick={() => {
          if (!disabled) {
            setQuery("");
            setIsOpen((current) => !current);
          }
        }}
        onFocus={() => {
          const nativeValue = nativeSelectRef.current?.value;
          if (!isControlled && nativeValue !== undefined) {
            setInternalValue(nativeValue);
          }
          nativeSelectRef.current?.dispatchEvent(
            new FocusEvent("focusin", { bubbles: true }),
          );
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setIsOpen(true);
          }
        }}
      >
        <span className={styles.value}>{selectedOption?.label ?? "—"}</span>
        <span
          aria-hidden="true"
          className={joinClassNames(
            styles.chevron,
            isOpen ? styles.chevronOpen : undefined,
          )}
        />
      </button>

      <select
        {...selectProps}
        aria-hidden="true"
        className={styles.nativeSelect}
        defaultValue={isControlled ? undefined : defaultValue}
        disabled={disabled}
        ref={nativeSelectRef}
        required={required}
        tabIndex={-1}
        value={isControlled ? value : undefined}
        onBlur={onBlur}
        onChange={handleNativeChange}
        onFocus={onFocus}
      >
        {children}
      </select>

      {isOpen && typeof document !== "undefined"
        ? createPortal(
            <div
              className={styles.menu}
              ref={menuRef}
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                event.preventDefault();
                event.stopPropagation();
                closeMenu({ restoreFocus: true });
              }}
              style={menuPosition}
            >
              <div className={styles.searchWrap}>
                <Search aria-hidden="true" className={styles.searchIcon} />
                <input
                  aria-controls={listboxId}
                  aria-expanded={true}
                  aria-label={searchPlaceholder ?? (isEnglish ? "Search options" : "Buscar opciones")}
                  className={styles.search}
                  placeholder={searchPlaceholder ?? (isEnglish ? "Search..." : "Buscar...")}
                  ref={searchRef}
                  role="combobox"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      const firstOption = filteredOptions.find((option) => !option.disabled);
                      if (firstOption) {
                        event.preventDefault();
                        commitValue(firstOption.value);
                      }
                    }
                  }}
                />
              </div>
              <div className={styles.options} id={listboxId} role="listbox">
                {filteredOptions.length > 0 ? (
                  filteredOptions.map((option) => (
                    <button
                      aria-selected={option.value === currentValue}
                      className={joinClassNames(
                        styles.option,
                        option.value === currentValue
                          ? styles.optionSelected
                          : undefined,
                      )}
                      disabled={option.disabled}
                      key={option.key}
                      role="option"
                      type="button"
                      onClick={() => commitValue(option.value)}
                    >
                      <span className={styles.optionLabel}>{option.label}</span>
                      {option.value === currentValue ? (
                        <Check aria-hidden="true" className={styles.optionCheck} />
                      ) : null}
                    </button>
                  ))
                ) : (
                  <p className={styles.empty}>
                    {emptyMessage ??
                      (isEnglish ? "No matching options" : "No hay opciones coincidentes")}
                  </p>
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
});
