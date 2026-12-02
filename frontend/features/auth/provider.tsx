/* Authentication changes deliberately reload the document to discard private in-memory state. */
/* eslint-disable @next/next/no-location-assign-relative-destination */
"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usersApi } from "@/lib/api";
import { sessionRequest } from "@/lib/api/client";
import type { User, WorkspaceRole } from "@/types/api";
import { rolesFor } from "@/lib/permissions";
import { ConfirmDialog } from "@/components/ui";
interface AuthContextValue {
  user: User | undefined;
  loading: boolean;
  error: unknown;
  clinicId: string;
  setClinicId: (id: string) => void;
  role: WorkspaceRole;
  setRole: (role: WorkspaceRole) => void;
  reload: () => Promise<unknown>;
  logout: () => Promise<void>;
}
const Context = createContext<AuthContextValue | null>(null);
export function AuthProvider({ children }: { children: ReactNode }) {
  const cache = useQueryClient();
  const [clinicId, setClinic] = useState("");
  const [selectedRole, setRole] = useState<WorkspaceRole | null>(null);
  const [expired, setExpired] = useState(false);
  const me = useQuery({
    queryKey: ["me"],
    queryFn: usersApi.me,
    retry: false,
    staleTime: 60000,
  });
  const user = me.data;
  const resolvedClinic = clinicId || user?.memberships[0]?.clinic_id || "";
  const roles = user ? rolesFor(user, resolvedClinic) : ["PATIENT" as const];
  const role =
    selectedRole && roles.includes(selectedRole) ? selectedRole : roles[0];
  const logout = useCallback(async () => {
    await sessionRequest("DELETE");
    cache.clear();
    sessionStorage.removeItem("caresync-payments");
    setClinic("");
    window.location.assign("/login");
  }, [cache]);
  useEffect(() => {
    const expire = () => {
      cache.clear();
      setExpired(true);
    };
    const updated = (event: Event) =>
      cache.setQueryData(["me"], (event as CustomEvent<User>).detail);
    const changed = () => {
      void cache.invalidateQueries({ queryKey: ["me"] });
    };
    window.addEventListener("session-expired", expire);
    window.addEventListener("session-user", updated);
    window.addEventListener("permissions-changed", changed);
    return () => {
      window.removeEventListener("session-expired", expire);
      window.removeEventListener("session-user", updated);
      window.removeEventListener("permissions-changed", changed);
    };
  }, [cache]);
  return (
    <Context.Provider
      value={{
        user,
        loading: me.isPending,
        error: me.error,
        clinicId: resolvedClinic,
        setClinicId: (id) => {
          setClinic(id);
          cache.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
        },
        role,
        setRole,
        reload: () => me.refetch(),
        logout,
      }}
    >
      {children}
      <ConfirmDialog
        open={expired}
        onOpenChange={setExpired}
        title="Your session has expired"
        description="Sign in again to continue. Unsaved changes may need to be entered again."
        onConfirm={() => window.location.assign("/login")}
        confirmLabel="Sign in"
      />
    </Context.Provider>
  );
}
export function useAuth() {
  const value = useContext(Context);
  if (!value) throw new Error("Authentication provider is required");
  return value;
}
