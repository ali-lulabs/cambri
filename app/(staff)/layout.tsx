import Link from "next/link";
import { redirect } from "next/navigation";
import { STAFF_ROLES, getProfile, homeFor } from "@/lib/auth";
import { adminLabelFor } from "@/lib/permissions";
import { ROLE_LABEL } from "@/lib/roles";
import { Logo } from "@/components/Logo";
import { SignOutButton } from "@/components/SignOutButton";
import { StaffNav } from "./StaffNav";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const profile = await getProfile();
  if (!profile) redirect("/login?error=no-access");
  // Staff, plus store reps a manager gave admin rights to (they only reach the admin tabs).
  const adminLabel = adminLabelFor(profile);
  if (!STAFF_ROLES.includes(profile.role) && !adminLabel) redirect(homeFor(profile.role));
  return (
    <div className="min-h-dvh lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col bg-brand-800 px-4 py-5 lg:flex lg:sticky lg:top-0 lg:h-dvh">
        <Logo inverted />
        <div className="mt-8 flex-1">
          <StaffNav role={profile.role} adminLabel={adminLabel} />
        </div>
        <div className="border-t border-white/10 pt-4 text-sm">
          <p className="font-medium text-white">{profile.full_name}</p>
          <p className="mb-2 text-xs text-brand-100">{ROLE_LABEL[profile.role]}</p>
          <div className="flex items-center gap-4">
            <Link href="/account" className="text-sm font-medium text-brand-100 hover:underline">
              Account
            </Link>
            <SignOutButton className="text-brand-100" />
          </div>
        </div>
      </aside>

      {/* Mobile header */}
      <header className="bg-brand-800 px-4 pb-2 pt-3 lg:hidden">
        <div className="mb-2 flex items-center justify-between">
          <Logo inverted />
          <div className="flex items-center gap-4">
            <Link href="/account" className="text-sm font-medium text-brand-100 hover:underline">
              Account
            </Link>
            <SignOutButton className="text-brand-100" />
          </div>
        </div>
        <StaffNav role={profile.role} adminLabel={adminLabel} horizontal />
      </header>

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">{children}</main>
    </div>
  );
}
