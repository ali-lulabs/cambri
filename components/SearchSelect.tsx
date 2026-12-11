"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { cn } from "./ui";

export type SelectOption = { value: string; label: string; group?: string };

/**
 * A dropdown you can type in to filter. Submits `name=value` like a <select>.
 * Pass `onCreate` to show an "Add new" row at the bottom of the list.
 */
export function SearchSelect({
  id,
  name,
  options,
  value,
  onChange,
  placeholder,
  required,
  createLabel = "a new item",
  onCreate,
}: {
  id: string;
  name: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  required?: boolean;
  createLabel?: string;
  /** Called with what the user typed when they pick the "Add new" row. */
  onCreate?: (typed: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = options.find((o) => o.value === value) ?? null;
  const q = query.trim().toLowerCase();
  const filtered = q
    ? options.filter((o) =>
        `${o.label} ${o.group ?? ""}`.toLowerCase().includes(q),
      )
    : options;
  const count = filtered.length + (onCreate ? 1 : 0);

  // Keep the highlighted row in view while using the arrow keys.
  useEffect(() => {
    if (open)
      listRef.current
        ?.querySelector('[data-active="true"]')
        ?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function close() {
    setOpen(false);
    setQuery("");
  }
  function pick(i: number) {
    if (i < filtered.length) onChange(filtered[i].value);
    else if (onCreate) onCreate(query.trim());
    close();
  }

  return (
    <div className="flex items-start gap-2">
      <div className="relative min-w-0 flex-1">
        <input type="hidden" name={name} value={value} />
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          autoComplete="off"
          required={required}
          // While open the box holds the search text; closed, it shows the chosen item.
          value={open ? query : (selected?.label ?? "")}
          placeholder={open && selected ? selected.label : placeholder}
          onFocus={() => {
            setOpen(true);
            setActive(0);
          }}
          onClick={() => setOpen(true)}
          onBlur={close}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(count - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter") {
              // Never submit the whole form from the search box.
              e.preventDefault();
              if (open && count > 0) pick(active);
            } else if (e.key === "Escape" && open) {
              e.preventDefault();
              close();
            }
          }}
          className="h-10 w-full rounded-lg border-0 bg-white pl-3 pr-9 text-sm text-slate-900 ring-1 ring-inset ring-slate-300 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
        />
        <ChevronDown
          className="pointer-events-none absolute right-3 top-3 size-4 text-slate-400"
          aria-hidden
        />

        {open && (
          <ul
            ref={listRef}
            id={`${id}-list`}
            role="listbox"
            // Keep focus in the input so a click on a row isn't swallowed by onBlur.
            onMouseDown={(e) => e.preventDefault()}
            className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-lg bg-white py-1 text-sm shadow-lg ring-1 ring-slate-200"
          >
            {filtered.map((o, i) => (
              <li key={o.value} role="presentation">
                {o.group && o.group !== filtered[i - 1]?.group && (
                  <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                    {o.group}
                  </p>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={o.value === value}
                  data-active={i === active}
                  tabIndex={-1}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(i)}
                  className={cn(
                    "block w-full px-3 py-2 text-left",
                    i === active
                      ? "bg-brand-50 text-brand-900"
                      : "text-slate-800",
                    o.value === value && "font-medium",
                  )}
                >
                  {o.label}
                </button>
              </li>
            ))}
            {filtered.length === 0 && (
              <li className="px-3 py-2 text-slate-500">
                {q
                  ? `Nothing found for "${query.trim()}".`
                  : "Nothing to choose yet."}
                {!onCreate && " Ask a manager to add it."}
              </li>
            )}
            {onCreate && (
              <li
                role="presentation"
                className={cn(
                  filtered.length > 0 && "mt-1 border-t border-slate-100 pt-1",
                )}
              >
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  data-active={active === filtered.length}
                  tabIndex={-1}
                  onMouseEnter={() => setActive(filtered.length)}
                  onClick={() => pick(filtered.length)}
                  className={cn(
                    "flex w-full items-center gap-2.5 px-3 py-2 text-left font-medium text-brand-700",
                    active === filtered.length && "bg-brand-50",
                  )}
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white">
                    <Plus className="size-4" aria-hidden />
                  </span>
                  {q
                    ? `Add "${query.trim()}" as ${createLabel}`
                    : `Add ${createLabel}`}
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
      {onCreate && (
        <button
          type="button"
          aria-label={`Add ${createLabel}`}
          title={`Add ${createLabel}`}
          // Keep the search text: a normal click would blur the box and clear it first.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onCreate(query.trim());
            close();
          }}
          className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white text-brand-700 ring-1 ring-inset ring-slate-300 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
        >
          <Plus className="size-5" aria-hidden />
        </button>
      )}
    </div>
  );
}
