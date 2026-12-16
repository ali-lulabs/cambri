import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { adminLabelFor } from "@/lib/permissions";
import { Logo } from "@/components/Logo";
import { SignOutButton } from "@/components/SignOutButton";

export default async function RepLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireRole(["rep"]);
  const adminLabel = adminLabelFor(profile);
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 bg-brand-800 text-white shadow">
        <div className="mx-auto flex max-w-xl items-center justify-between px-4 py-3">
          <Link href="/rep" aria-label="My tickets">
            <Logo inverted />
          </Link>
          <div className="flex items-center gap-4">
            <Link href="/account" className="text-sm font-medium text-brand-100 hover:underline">
              Account
            </Link>
            <SignOutButton className="text-brand-100" />
          </div>
        </div>
        <div className="border-t border-white/10 bg-brand-900/40">
          <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-4 py-1.5 text-xs text-brand-100">
            <p className="truncate">
              {profile.full_name} · {profile.store?.name}
            </p>
            {adminLabel && (
              <Link href="/admin" className="shrink-0 font-medium text-white underline underline-offset-2">
                {adminLabel}
              </Link>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 pb-28 pt-5">{children}</main>
    </div>
  );
}
