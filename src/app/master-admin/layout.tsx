import { Suspense } from "react";
import { AdminLoading } from "@/components/admin/Loading";
import { AdminShell } from "@/components/admin/AdminShell";
import type { NavItem } from "@/components/admin/AdminNav";
import { requireMasterAdmin } from "@/server/auth";

const nav: NavItem[] = [
  { href: "/master-admin", label: "Overview", icon: "home", exact: true },
  { href: "/master-admin/requests", label: "Business requests", icon: "user-check" },
  { href: "/master-admin/businesses", label: "Businesses", icon: "store" },
  { href: "/master-admin/users", label: "Users", icon: "users" },
  { href: "/master-admin/subscriptions", label: "Subscriptions", icon: "wallet" },
  { href: "/master-admin/plans", label: "Plans & pricing", icon: "layers" },
  { href: "/master-admin/platform", label: "Platform", icon: "shield" },
];

export default function MasterAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<AdminLoading label="Opening platform console…" />}>
      <MasterAdminShell>{children}</MasterAdminShell>
    </Suspense>
  );
}

async function MasterAdminShell({ children }: { children: React.ReactNode }) {
  const user = await requireMasterAdmin();
  return (
    <AdminShell
      user={user}
      nav={nav}
      homeHref="/master-admin"
      workspaceLabel="Platform console"
      workspaceMeta="A One Skills Tech Solution"
      backHref="/"
      backLabel="Public site"
    >
      {children}
    </AdminShell>
  );
}
