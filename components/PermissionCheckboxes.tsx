import { PERMISSIONS, PERMISSION_GROUPS } from "@/lib/permissions";
import type { Permission } from "@/lib/types";

/** Grouped checkboxes named "permissions". `idPrefix` keeps ids unique when shown more than once. */
export function PermissionCheckboxes({ idPrefix, selected = [] }: { idPrefix: string; selected?: Permission[] }) {
  return (
    <div className="space-y-3">
      {PERMISSION_GROUPS.map((group) => (
        <fieldset key={group}>
          <legend className="text-xs font-semibold uppercase tracking-wide text-slate-500">{group}</legend>
          <div className="mt-1.5 space-y-1.5">
            {PERMISSIONS.filter((p) => p.group === group).map((p) => {
              const id = `${idPrefix}-${p.key}`;
              return (
                <label key={p.key} htmlFor={id} className="flex cursor-pointer items-start gap-2.5 rounded-lg p-1.5 hover:bg-slate-50">
                  <input
                    id={id}
                    type="checkbox"
                    name="permissions"
                    value={p.key}
                    defaultChecked={selected.includes(p.key)}
                    className="mt-0.5 size-4 shrink-0 rounded border-slate-300 accent-brand-700"
                  />
                  <span className="text-sm leading-tight">
                    <span className="font-medium text-slate-800">{p.label}</span>
                    <span className="block text-xs text-slate-500">{p.description}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
