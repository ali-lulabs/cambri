"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { PERMISSIONS, PERMISSION_LABEL } from "@/lib/permissions";
import type { Permission } from "@/lib/types";
import { cn } from "./ui";

/**
 * Searchable multi-select for permissions. Chosen ones show as chips in the box;
 * typing filters the list. Submits one `permissions` value per chosen item.
 * `inline` puts the list in the page flow, for places that would clip a floating list (tables).
 */
export function PermissionSelect({
  id,
  selected: initial = [],
  inline = false,
}: {
  id: string;
  selected?: Permission[];
  inline?: boolean;
}) {
  const [selected, setSelected] = useState<Permission[]>(initial);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const q = query.trim().toLowerCase();
  const filtered = q
    ? PERMISSIONS.filter((p) => `${p.label} ${p.group} ${p.description}`.toLowerCase().includes(q))
    : PERMISSIONS;

  // The form clears itself after a successful save (e.g. "Add user"): clear the chips too.
  useEffect(() => {
    const form = rootRef.current?.closest("form");
    if (!form) return;
    const onReset = () => {
      setSelected(initial);
      setQuery("");
    };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (open) listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const toggle = (key: Permission) =>
    setSelected((s) => (s.includes(key) ? s.filter((k) => k !== key) : [...s, key]));

  function close() {
    setOpen(false);
    setQuery("");
  }

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      {selected.map((k) => (
        <input key={k} type="hidden" name="permissions" value={k} />
      ))}

      {/* The box: chips + search text */}
      <div
        onMouseDown={(e) => {
          // Clicking empty space in the box focuses the search field.
          if (e.target === e.currentTarget) {
            e.preventDefault();
            inputRef.current?.focus();
          }
        }}
        className="flex min-h-10 cursor-text flex-wrap items-center gap-1.5 rounded-lg bg-white py-1.5 pl-2 pr-8 ring-1 ring-inset ring-slate-300 focus-within:ring-2 focus-within:ring-brand-500"
      >
        {selected.map((k) => (
          <span
            key={k}
            className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-0.5 pl-2 pr-1 text-xs font-medium text-brand-800 ring-1 ring-inset ring-brand-200"
          >
            {PERMISSION_LABEL[k]}
            <button
              type="button"
              aria-label={`Remove ${PERMISSION_LABEL[k]}`}
              onClick={() => toggle(k)}
              className="rounded-full p-0.5 text-brand-700 hover:bg-brand-100"
            >
              <X className="size-3" aria-hidden />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          autoComplete="off"
          value={query}
          placeholder={selected.length ? "Add more…" : "Search permissions…"}
          onFocus={() => {
            setOpen(true);
            setActive(0);
          }}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(filtered.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter") {
              // Never submit the whole form from the search box.
              e.preventDefault();
              if (open && filtered[active]) {
                toggle(filtered[active].key);
                setQuery("");
                setActive(0);
              }
            } else if (e.key === "Escape" && open) {
              e.preventDefault();
              close();
            } else if (e.key === "Backspace" && !query && selected.length) {
              setSelected((s) => s.slice(0, -1));
            }
          }}
          className="h-6 min-w-24 flex-1 border-0 bg-transparent p-0 pl-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-0"
        />
      </div>
      <ChevronDown className="pointer-events-none absolute right-3 top-3 size-4 text-slate-400" aria-hidden />

      {open && (
        <ul
          ref={listRef}
          id={`${id}-list`}
          role="listbox"
          aria-multiselectable="true"
          // Keep focus in the search field so picking several in a row works.
          onMouseDown={(e) => e.preventDefault()}
          className={cn(
            "mt-1 max-h-72 w-full overflow-auto rounded-lg bg-white py-1 text-sm ring-1 ring-slate-200",
            inline ? "shadow-sm" : "absolute z-20 shadow-lg",
          )}
        >
          {filtered.map((p, i) => {
            const on = selected.includes(p.key);
            return (
              <li key={p.key} role="presentation">
                {p.group !== filtered[i - 1]?.group && (
                  <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{p.group}</p>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={on}
                  data-active={i === active}
                  tabIndex={-1}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => toggle(p.key)}
                  className={cn("flex w-full items-start gap-2.5 px-3 py-2 text-left", i === active && "bg-brand-50")}
                >
                  <span
                    className={cn(
                      "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded ring-1 ring-inset",
                      on ? "bg-brand-700 text-white ring-brand-700" : "bg-white ring-slate-300",
                    )}
                  >
                    {on && <Check className="size-3" aria-hidden />}
                  </span>
                  <span className="leading-tight">
                    <span className={cn("text-slate-800", on && "font-medium")}>{p.label}</span>
                    <span className="block text-xs text-slate-500">{p.description}</span>
                  </span>
                </button>
              </li>
            );
          })}
          {filtered.length === 0 && <li className="px-3 py-2 text-slate-500">Nothing found for &quot;{query.trim()}&quot;.</li>}
        </ul>
      )}
    </div>
  );
}
