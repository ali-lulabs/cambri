import { redirect } from "next/navigation";
import { getProfile, homeFor } from "@/lib/auth";
import { adminTabsFor } from "@/lib/permissions";
import { PageHeader } from "@/components/ui";
import { AdminTabs } from "./AdminTabs";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const profile = await getProfile();
  if (!profile) redirect("/login?error=no-access");
  // Managers see every tab; other users only the tabs a manager gave them rights on.
  // Each page checks its own tab again (a layout doesn't re-run on every navigation).
  const tabs = adminTabsFor(profile);
  if (!tabs.length) redirect(homeFor(profile.role));
  const manager = profile.role === "manager";
  return (
    <>
      <PageHeader
        title={manager ? "Admin" : "Stores & products"}
        subtitle={
          manager
            ? "Manage the stores, products, dispatchers and people using the app."
            : "You can manage the parts a manager has given you access to."
        }
      />
      <AdminTabs tabs={tabs} />
      {children}
    </>
  );
}
