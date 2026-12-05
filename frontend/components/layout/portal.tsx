"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  CalendarDays,
  Building2,
  Users,
  Clock3,
  Files,
  Pill,
  Mail,
  ClipboardCheck,
  Settings,
  LogOut,
  Menu,
  X,
  ChevronRight,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { Brand } from "./brand";
import { useAuth } from "@/features/auth/provider";
import {
  navigation,
  rolesFor,
  canManageEmailConfig,
} from "@/lib/permissions";
import { clinicsApi } from "@/lib/api";
import type { WorkspaceRole } from "@/types/api";
import { Button, ErrorState, Skeleton } from "@/components/ui";
const icons: Record<string, typeof LayoutDashboard> = {
  "/dashboard": LayoutDashboard,
  "/appointments": CalendarDays,
  "/clinics": Building2,
  "/book": CalendarDays,
  "/book/manual": CalendarDays,
  "/staff": Users,
  "/invitations": Mail,
  "/schedules": Clock3,
  "/closures": Clock3,
  "/leave": Clock3,
  "/medical-records": Files,
  "/prescriptions": Pill,
  "/users": Users,
  "/onboarding/clinic-requests": ClipboardCheck,
  "/operations": Settings,
  "email-config": Send,
};
export function Portal({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const allClinics = useQuery({
    queryKey: ["clinic-switcher"],
    queryFn: async () => {
      const first = await clinicsApi.list();
      let next = first.next;
      let page = 2;
      while (next) {
        const more = await clinicsApi.list({ page: page++ });
        first.results.push(...more.results);
        next = more.next;
      }
      return first;
    },
    enabled: !!auth.user?.is_platform_admin,
  });
  if (auth.loading)
    return (
      <main id="main" className="container section">
        <Skeleton />
      </main>
    );
  if (!auth.user)
    return (
      <main id="main" className="container section">
        <ErrorState error={auth.error} retry={() => void auth.reload()} />
        <Link href="/login" className="button primary">
          Sign in
        </Link>
      </main>
    );
  const u = auth.user;
  const clinics = u.is_platform_admin
    ? allClinics.data?.results.map((c) => ({ id: c.id, name: c.name })) || []
    : Array.from(
        new Map(
          u.memberships.map((m) => [
            m.clinic_id,
            { id: m.clinic_id, name: m.clinic_name },
          ]),
        ).values(),
      );
  const roles = rolesFor(u, auth.clinicId);
  const sidebarContent = (
    <>
      <div className="button-row" style={{ margin: 0 }}>
        <Brand />
        <Button
          className="drawer-toggle"
          variant="ghost"
          onClick={() => setOpen(false)}
          aria-label="Close sidebar"
        >
          <X size={19} />
        </Button>
      </div>
      <div>
        <p className="eyebrow">Your workspace</p>
        <nav aria-label="Workspace navigation">
          {navigation(auth.role).map(([label, href]) => {
            const Icon = icons[href] || ChevronRight;
            return (
              <Link
                key={href}
                href={href}
                className={
                  path === href ||
                  (href !== "/book" && path.startsWith(href + "/"))
                    ? "active"
                    : ""
                }
                onClick={() => setOpen(false)}
              >
                <Icon size={18} />
                {label}
              </Link>
            );
          })}
          {auth.clinicId &&
            canManageEmailConfig(u, auth.clinicId, auth.role) && (
            <Link
              key="email-config"
              href={`/clinics/${auth.clinicId}/email-config`}
              className={
                path === `/clinics/${auth.clinicId}/email-config` ||
                path.startsWith(`/clinics/${auth.clinicId}/email-config/`)
                  ? "active"
                  : ""
              }
              onClick={() => setOpen(false)}
            >
              <Send size={18} />
              Email config
            </Link>
          )}
        </nav>
      </div>
      <div className="sidebar-bottom">
        <Link href="/profile">Profile & memberships</Link>
        <Link href="/settings">Account settings</Link>
        <button
          className="button ghost"
          onClick={() =>
            void auth
              .logout()
              .catch(() => toast.error("Unable to sign out. Please retry."))
          }
        >
          <LogOut size={16} />
          Sign out
        </button>
        <small>CareSync · Care, connected</small>
      </div>
    </>
  );
  return (
    <div className="portal">
      <aside className="sidebar">{sidebarContent}</aside>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content
            className="mobile-sidebar"
            aria-describedby={undefined}
          >
            <Dialog.Title className="sr-only">Workspace menu</Dialog.Title>
            {sidebarContent}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <div className="portal-main">
        <header className="portal-top">
          <Button
            variant="ghost"
            className="drawer-toggle"
            onClick={() => setOpen(true)}
            aria-label="Open sidebar"
          >
            <Menu />
          </Button>
          <div className="context-controls">
            {clinics.length > 0 && (
              <label>
                Clinic
                <select
                  aria-label="Selected clinic"
                  value={auth.clinicId}
                  onChange={(e) => auth.setClinicId(e.target.value)}
                >
                  <option value="">Select clinic</option>
                  {clinics.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              View as
              <select
                aria-label="Workspace role"
                value={auth.role}
                onChange={(e) => auth.setRole(e.target.value as WorkspaceRole)}
              >
                {roles.map((role) => (
                  <option key={role} value={role}>
                    {role.replaceAll("_", " ").toLowerCase()}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <Link href="/profile" className="user-chip">
            <span className="avatar">
              {u.first_name[0]}
              {u.last_name[0]}
            </span>
            <span>
              <strong>
                {u.first_name} {u.last_name}
              </strong>
              <br />
              <small>My account</small>
            </span>
          </Link>
        </header>
        <main id="main" className="portal-content">
          {children}
        </main>
      </div>
    </div>
  );
}
