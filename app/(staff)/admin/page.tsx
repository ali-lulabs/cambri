import { redirect } from "next/navigation";
import { getProfile, homeFor } from "@/lib/auth";
import { adminTabsFor } from "@/lib/permissions";

export default async function AdminIndex() {
  const profile = await getProfile();
  if (!profile) redirect("/login?error=no-access");
  redirect(adminTabsFor(profile)[0]?.href ?? homeFor(profile.role));
}
