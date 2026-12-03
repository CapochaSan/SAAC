import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { cn, useDebounce } from "@/lib/utils";

export interface SearchSuggestion {
  id: string | number;
  label: string;
  meta?: string;
}

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  onDebouncedChange?: (debouncedValue: string) => void;
  placeholder?: string;
  debounceMs?: number;
  suggestions?: SearchSuggestion[];
  onSelectSuggestion?: (suggestion: SearchSuggestion) => void;
  className?: string;
  autoFocus?: boolean;
}

/**
 * SearchInput with 300ms debounce, instant clear (X) button, and live suggestions popover.
 */
export function SearchInput({
  value,
  onChange,
  onDebouncedChange,
  placeholder = "Buscar por nombre o DNI...",
  debounceMs = 300,
  suggestions = [],
  onSelectSuggestion,
  className,
  autoFocus = false,
}: SearchInputProps) {
  const [focused, setFocused] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const debouncedValue = useDebounce(value, debounceMs);

  useEffect(() => {
    onDebouncedChange?.(debouncedValue);
  }, [debouncedValue, onDebouncedChange]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setFocused(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const showDropdown =
    focused && value.trim().length > 0 && suggestions.length > 0;

  return (
    <div ref={containerRef} className={cn("relative w-full", className)}>
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-stone-400" />
        <input
          type="text"
          value={value}
          autoFocus={autoFocus}
          onFocus={() => setFocused(true)}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light pl-10 pr-9 text-sm text-stone-900 placeholder:text-stone-400 focus:border-pine-500 focus:outline-none focus:ring-2 focus:ring-pine-500/20 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-100"
        />
        {value.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onChange("");
              onDebouncedChange?.("");
            }}
            aria-label="Limpiar búsqueda"
            className="absolute right-2.5 flex h-6 w-6 items-center justify-center rounded-lg text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {showDropdown && (
        <div className="absolute left-0 right-0 top-12 z-30 max-h-60 overflow-y-auto rounded-xl border border-stone-200 bg-surface-light py-1 shadow-md dark:border-stone-700 dark:bg-surface-dark">
          {suggestions.slice(0, 6).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSuggestion?.(item);
                setFocused(false);
              }}
              className="flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left text-sm transition hover:bg-surface-subtle dark:hover:bg-surface-darkSubtle"
            >
              <span className="truncate font-medium text-stone-900 dark:text-stone-100">
                {item.label}
              </span>
              {item.meta && (
                <span className="shrink-0 text-xs text-stone-500 dark:text-stone-400">
                  {item.meta}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
