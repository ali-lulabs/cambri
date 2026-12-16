import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { getProfile, homeFor } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/roles";
import { ChangePasswordForm } from "@/components/ChangePasswordForm";
import { Logo } from "@/components/Logo";
import { Card } from "@/components/ui";

export const metadata = { title: "Account" };

/** Every signed-in user: see who they are and change their password. */
export default async function AccountPage() {
  const profile = await getProfile();
  if (!profile) redirect("/login");

  return (
    <main className="flex min-h-dvh flex-col items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>
        <Link href={homeFor(profile.role)} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
          <ChevronLeft className="size-4" aria-hidden /> Back
        </Link>
        <Card className="p-6">
          <h1 className="text-lg font-semibold text-slate-900">Your account</h1>
          <p className="mb-5 mt-1 text-sm text-slate-500">
            {profile.full_name} · {ROLE_LABEL[profile.role]}
            <span className="block">{profile.email}</span>
          </p>
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Change password</h2>
          <ChangePasswordForm email={profile.email ?? ""} />
          <p className="mt-4 text-xs text-slate-500">Forgot your password? Ask a manager to set a new one for you.</p>
        </Card>
      </div>
    </main>
  );
}
